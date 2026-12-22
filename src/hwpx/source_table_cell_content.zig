//! Content rules of the cells in a table edit, equal to HWP5. A cell that stays
//! keeps its source bytes and a deleted cell takes its content with it. A formula
//! depends on cell addresses and an unknown object might, so both refuse.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const attributes = @import("source_table_grid.zig").attributes;
const unsupported = error.UnsupportedSourceTableStructure;

const controls = [_][]const u8{ "colPr", "fieldBegin", "fieldEnd", "bookmark", "footNote", "endNote", "autoNum", "newNum", "header", "footer", "pageNum", "pageNumCtrl", "pageHiding", "indexmark", "hiddenComment" };
const drawings = [_][]const u8{ "arc", "curve", "textart", "video", "chart" };
const units = [_][]const u8{ "tab", "lineBreak", "hypen", "hyphen", "nbSpace", "fwSpace", "markpenBegin", "markpenEnd", "titleMark", "insertBegin", "insertEnd", "deleteBegin", "deleteEnd" };

fn named(t: *const Tree, node: usize, names: []const []const u8) bool {
    for (names) |name| if (fields.childIs(t, node, name)) return true;
    return false;
}

fn onlyNamed(t: *const Tree, parent: usize, names: []const []const u8) bool {
    var cursor = t.elements[parent].first_child;
    while (cursor) |node| : (cursor = t.elements[node].next_sibling) if (!named(t, node, names)) return false;
    return true;
}

/// Every object of the paragraph has a known kind. Its own content is opaque.
pub fn validateParagraph(t: *const Tree, paragraph: usize) !void {
    var cursor = t.elements[paragraph].first_child;
    var runs: usize = 0;
    while (cursor) |run| : (cursor = t.elements[run].next_sibling) {
        if (named(t, run, &.{ "linesegarray", "metaTag" })) continue;
        if (!fields.childIs(t, run, "run")) return unsupported;
        runs += 1;
        var object = t.elements[run].first_child;
        while (object) |node| : (object = t.elements[node].next_sibling) {
            const known = if (fields.childIs(t, node, "t"))
                onlyNamed(t, node, &units)
            else if (fields.childIs(t, node, "ctrl"))
                onlyNamed(t, node, &controls)
            else
                named(t, node, &drawings) or (@import("run_anchor.zig").kind(t, node) orelse return unsupported) != .unknown_object;
            if (!known) return unsupported;
        }
    }
    if (runs == 0) return unsupported;
}

/// The cell of `table` that holds `node`, and whether `node` belongs to a
/// paragraph of that cell and not to a table inside it.
const Owner = struct { cell: ?usize = null, direct: bool = false };

fn ownerOf(t: *const Tree, node: usize, table: usize) Owner {
    var current = node;
    var direct = true;
    while (t.elements[current].parent) |parent| : (current = parent) {
        if (fields.childIs(t, current, "tc")) {
            const above = t.elements[parent].parent orelse return .{};
            if (above == table) return .{ .cell = current, .direct = direct };
            direct = false;
        }
    }
    return .{};
}

/// A field must start and end in the same cell. Fields outside the table do not
/// change.
pub fn validateFields(a: std.mem.Allocator, t: *const Tree, table: usize, limit: usize) !void {
    var report = try @import("field_markers.zig").inspectSection(a, t, .{ .max_owned_bytes = limit, .retain_raw_xml = false });
    defer report.deinit();
    for (report.markers) |marker| {
        const owner = ownerOf(t, marker.element_index, table);
        const other: Owner = if (marker.matched_marker_index) |index| ownerOf(t, report.markers[index].element_index, table) else .{};
        if (owner.cell == null and other.cell == null) continue;
        if (marker.matched_marker_index == null or owner.cell != other.cell) return error.ProtectedFieldRange;
        const begin = marker.begin orelse continue;
        if (owner.direct and (begin.type_known != true or std.mem.eql(u8, begin.type_raw.?, "FORMULA"))) return error.ProtectedFieldRange;
    }
}

fn child(t: *const Tree, parent: usize, name: []const u8) !?usize {
    var missing: usize = 0;
    var duplicate: usize = 0;
    const node = fields.uniqueChild(t, parent, name, &missing, &duplicate);
    if (duplicate != 0) return unsupported;
    return node;
}

/// Zero for an object that does not stand in the text.
fn inlineWidth(a: std.mem.Allocator, t: *const Tree, node: usize) !u32 {
    const object = if (fields.childIs(t, node, "switch")) (@import("chart_pair_target.zig").objects(t, node) catch return unsupported).chart else node;
    const position = try child(t, object, "pos") orelse return 0;
    const flag = try t.attributeValue(a, position, "", "treatAsChar") orelse return 0;
    if (!try fields.boolean(a, flag, 4096)) return 0;
    const size = try child(t, object, "sz") orelse return unsupported;
    return try fields.optionalUnsigned(a, t, size, "width", 4096) orelse unsupported;
}

fn innerWidth(a: std.mem.Allocator, t: *const Tree, table: usize, cell: usize, width: u32) !u32 {
    var defaults: [4]?i64 = @splat(null);
    if (try child(t, table, "inMargin")) |node| for (fields.margin_names, &defaults) |name, *value| {
        if (try t.attributeValue(a, node, "", name)) |raw| value.* = try fields.margin(a, raw, 4096);
    };
    const own = try @import("table_cell_margin_values.zig").read(a, t, cell);
    const insets = @import("../model/original_cell_insets.zig").effective(
        .{ .use_cell = own.has_margin, .cell = own.margin orelse @splat(null), .table = defaults },
        .{ .width = width, .height = std.math.maxInt(u32) },
    ) catch return unsupported;
    return width - insets[0] - insets[1];
}

/// The objects of a cell still fit on their lines after an edit makes it
/// narrower. Text wraps and the row can grow.
pub fn requireWidth(a: std.mem.Allocator, t: *const Tree, table: usize, cell: usize, list: usize, width: u32) !void {
    var widest: u32 = 0;
    var paragraph = t.elements[list].first_child;
    while (paragraph) |p| : (paragraph = t.elements[p].next_sibling) {
        var line: u32 = 0;
        var cursor = t.elements[p].first_child;
        while (cursor) |run| : (cursor = t.elements[run].next_sibling) {
            if (!fields.childIs(t, run, "run")) continue;
            var node = t.elements[run].first_child;
            while (node) |i| : (node = t.elements[i].next_sibling) {
                if (fields.childIs(t, i, "t")) {
                    var unit = t.elements[i].first_child;
                    while (unit) |u| : (unit = t.elements[u].next_sibling) if (fields.childIs(t, u, "lineBreak")) {
                        line = 0;
                    };
                } else if (!fields.childIs(t, i, "ctrl")) {
                    line = std.math.add(u32, line, try inlineWidth(a, t, i)) catch return unsupported;
                    widest = @max(widest, line);
                }
            }
        }
    }
    if (widest != 0 and widest > try innerWidth(a, t, table, cell, width)) return unsupported;
}

/// One empty paragraph with the paragraph shape and the first character shape of
/// `paragraph`. A shell with unknown attributes could hold an identity, so it is
/// not copied.
pub fn blankParagraph(a: std.mem.Allocator, t: *const Tree, paragraph: usize, id: u32, limit: usize) ![]u8 {
    const upsert = @import("xml_scalar_attributes_upsert.zig").write;
    var run = t.elements[paragraph].first_child orelse return unsupported;
    while (!fields.childIs(t, run, "run")) run = t.elements[run].next_sibling orelse return unsupported;
    try attributes(a, t, paragraph, &.{ "id", "paraPrIDRef", "styleIDRef", "pageBreak", "columnBreak", "merged" });
    try attributes(a, t, run, &.{"charPrIDRef"});
    var breaks = false;
    inline for (.{ "pageBreak", "columnBreak", "merged" }) |name| {
        if (try t.attributeValue(a, paragraph, "", name)) |value| breaks = breaks or try fields.boolean(a, value, 4096);
    }
    const scalar = try std.fmt.allocPrint(a, "{d}", .{id});
    const opening = if (breaks)
        try upsert(a, t, paragraph, &.{ "id", "pageBreak", "columnBreak", "merged" }, .{ scalar, "0", "0", "0" }, limit)
    else
        try upsert(a, t, paragraph, &.{"id"}, .{scalar}, limit);
    const p = t.elements[paragraph];
    const r = t.elements[run];
    const tag = t.source[r.start_tag.start..r.start_tag.end];
    var input = try @import("../xml/input.zig").Input.init(tag, .utf8, .{ .max_bytes = tag.len, .max_characters = tag.len });
    const name = (try @import("../xml/tags.zig").parse(a, &input, .{ .max_bytes = tag.len })).name.raw;
    if (!std.mem.endsWith(u8, name, "run")) return unsupported;
    const end = p.end_tag orelse return unsupported;
    const run_opening = if (r.end_tag != null) tag else try std.fmt.allocPrint(a, "{s}>", .{tag[0 .. tag.len - 2]});
    return std.fmt.allocPrint(a, "{s}{s}<{s}t/></{s}>{s}", .{ opening, run_opening, name[0 .. name.len - 3], name, t.source[end.start..end.end] });
}
