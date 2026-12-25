//! Known derived arrays on explicit physical paragraph owners only. Unknown
//! ownership rejects the whole edit; opaque source is never a deletion target.
const std = @import("std");
const trees = @import("xml_part_tree.zig");
const fields = @import("table_xml_fields.zig");
const caches = @import("line_segments.zig");
const writer = @import("xml_source_writer.zig");
const known_flags: u32 = 3 | (0x3f << 16) | 0x80000000;
/// Text that lays itself out keeps its own lines, wherever its owner stands.
pub fn validateText(a: std.mem.Allocator, t: *const trees.Tree, paragraph: usize) !void {
    return check(a, t, paragraph, !ownsLayout(t, paragraph));
}
pub fn validate(a: std.mem.Allocator, t: *const trees.Tree, paragraph: usize) !void {
    return check(a, t, paragraph, true);
}
fn check(a: std.mem.Allocator, t: *const trees.Tree, paragraph: usize, in_grid: bool) !void {
    var seen = false;
    var child = t.elements[paragraph].first_child;
    while (child) |node| : (child = t.elements[node].next_sibling) {
        if (!fields.childIs(t, node, "linesegarray")) continue;
        if (in_grid) try @import("source_table_grid_owner_path.zig").admitCacheParagraph(t, paragraph);
        if (seen or !@import("element_whitespace_gaps.zig").empty(t, node)) return error.UnsupportedSourceLineCache;
        seen = true;
        var report: caches.Report = .{};
        var tag = try @import("xml_part_attributes.zig").parseStartTag(a, t, node);
        defer tag.deinit(a);
        try caches.noteArrayTag(tag, .{}, &report);
        if (report.array_other_attributes != 0) return error.UnsupportedSourceLineCache;
        var segment = t.elements[node].first_child;
        var previous: u32 = 0;
        var count: usize = 0;
        while (segment) |i| : (segment = t.elements[i].next_sibling) {
            if (!fields.childIs(t, i, "lineseg") or t.elements[i].first_child != null or !@import("element_whitespace_gaps.zig").empty(t, i)) return error.UnsupportedSourceLineCache;
            var st = try @import("xml_part_attributes.zig").parseStartTag(a, t, i);
            defer st.deinit(a);
            try caches.noteSegmentTag(a, st, .{}, &report);
            if (report.segment_other_attributes != 0) return error.UnsupportedSourceLineCache;
            for (report.field_missing) |missing| if (missing != 0) return error.UnsupportedSourceLineCache;
            const start = (try fields.optionalUnsigned(a, t, i, "textpos", 4096)).?;
            const height = try signed(a, t, i, "vertsize");
            const text_height = try signed(a, t, i, "textheight");
            const width = try signed(a, t, i, "horzsize");
            const baseline = try signed(a, t, i, "baseline");
            const flags = (try fields.optionalUnsigned(a, t, i, "flags", 4096)).?;
            if ((count != 0 and start < previous) or height <= 0 or text_height <= 0 or width < 0 or baseline < 0 or baseline > height or flags & ~known_flags != 0) return error.UnsupportedSourceLineCache;
            previous = start;
            count += 1;
        }
    }
}
/// Removes the caches of the paragraphs in one list that was already validated.
pub fn appendValidatedListRemovals(a: std.mem.Allocator, t: *const trees.Tree, list: usize, changes: *std.ArrayList(writer.Change)) !void {
    var paragraph = t.elements[list].first_child;
    while (paragraph) |p| : (paragraph = t.elements[p].next_sibling) {
        var child = t.elements[p].first_child;
        while (child) |node| : (child = t.elements[node].next_sibling) {
            if (!fields.childIs(t, node, "linesegarray")) continue;
            const e = t.elements[node];
            try changes.append(a, .{ .start = e.start_tag.start, .end = e.end, .text = "", .serialized_xml = "" });
        }
    }
}
/// Appends the content of a validated list without the caches of its paragraphs.
pub fn appendListWithoutCaches(a: std.mem.Allocator, t: *const trees.Tree, list: usize, out: *std.ArrayList(u8), limit: usize) !void {
    const element = t.elements[list];
    const end = element.end_tag orelse return error.UnsupportedSourceTableStructure;
    var removals: std.ArrayList(writer.Change) = .empty;
    defer removals.deinit(a);
    try appendValidatedListRemovals(a, t, list, &removals);
    try removals.append(a, .{ .start = end.start, .end = end.start, .text = "" });
    var cursor = element.start_tag.end;
    for (removals.items) |removal| {
        const bytes = t.source[cursor..removal.start];
        if (bytes.len > limit -| out.items.len) return error.LimitExceeded;
        try out.appendSlice(a, bytes);
        cursor = removal.end;
    }
}
fn signed(a: std.mem.Allocator, t: *const trees.Tree, node: usize, name: []const u8) !i64 {
    const v = try t.attributeValue(a, node, "", name) orelse return error.UnsupportedSourceLineCache;
    return fields.margin(a, v, 4096);
}
/// Notes, headers, footers, comments and drawings lay out their own text. Its
/// line positions do not depend on the size of a body table.
fn ownsLayout(t: *const trees.Tree, paragraph: usize) bool {
    var node = paragraph;
    while (t.elements[node].parent) |parent| : (node = parent) {
        if (!fields.childIs(t, node, "subList")) continue;
        for ([_][]const u8{ "drawText", "header", "footer", "footNote", "endNote", "hiddenComment", "fieldBegin" }) |name| {
            if (fields.childIs(t, parent, name)) return true;
        }
        const owner = t.elements[parent].parent orelse return false;
        if (fields.childIs(t, parent, "caption") and !fields.childIs(t, owner, "tbl")) return true;
    }
    return false;
}

pub fn write(a: std.mem.Allocator, source: []const u8, limit: usize) ![]u8 {
    var t = try @import("section_tree.zig").parse(a, source, 0, 0, .{ .max_xml_bytes = limit });
    defer t.deinit(a);
    var changes: std.ArrayList(writer.Change) = .empty;
    defer changes.deinit(a);
    for (t.elements, 0..) |e, i| if (fields.childIs(&t, i, "linesegarray")) {
        const parent = e.parent orelse return error.UnsupportedSourceLineCache;
        if (!fields.childIs(&t, parent, "p")) return error.UnsupportedSourceLineCache;
        if (ownsLayout(&t, parent)) continue;
        try validate(a, &t, parent);
        try changes.append(a, .{ .start = e.start_tag.start, .end = e.end, .text = "", .serialized_xml = "" });
    };
    return writer.write(a, source, changes.items, limit);
}
