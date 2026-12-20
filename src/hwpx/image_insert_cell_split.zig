//! A single source paragraph split in place by the structure writer.
//! Bind all current rows to their ordered serialized members before insertion.
const std = @import("std");
const Section = @import("editor_session.zig").Section;
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const Paragraph = @import("paragraph_structure_values.zig").Paragraph;
const unsupported = error.UnsupportedPictureInsertionHost;
const mismatch = error.SourceBindingMismatch;
fn eq(a: []const u8, b: []const u8) bool {
    return std.mem.eql(u8, a, b);
}

pub const Pending = struct {
    start: usize,
    count: usize,
    index: usize,
};

pub fn pending(rows: []const Paragraph, at: usize, expected_text: []const u8) !?Pending {
    if (at >= rows.len) return mismatch;
    const template = rows[at].template_element;
    var start = at;
    while (start > 0 and rows[start - 1].template_element == template) start -= 1;
    var end = at + 1;
    while (end < rows.len and rows[end].template_element == template) end += 1;
    if (end - start == 1) return null;
    for (rows[start..end], 0..) |row, i| {
        if (i == 0) {
            if (row.source_ordinal == null or row.generated_id != null) return unsupported;
        } else if (row.source_ordinal != null or (row.generated_id orelse 0) == 0) return unsupported;
        if (row.pieces != null or row.break_before != null or row.column_structure_changed or
            row.sites.items.len != 1 or row.sites.items[0].anchor_boundary) return unsupported;
    }
    if (!eq(rows[at].sites.items[0].text, expected_text)) return mismatch;
    return .{ .start = start, .count = end - start, .index = at - start };
}

fn singleChild(tree: *const Tree, p: usize, name: []const u8) !usize {
    const child = tree.elements[p].first_child orelse return unsupported;
    if (tree.elements[child].next_sibling != null or !fields.childIs(tree, child, name) or
        !@import("element_whitespace_gaps.zig").empty(tree, p)) return unsupported;
    return child;
}

fn attributes(a: std.mem.Allocator, tree: *const Tree, node: usize, comptime names: []const []const u8) ![names.len]u32 {
    var tag = try @import("xml_part_attributes.zig").parseStartTag(a, tree, node);
    defer tag.deinit(a);
    if (tag.attributes.len != names.len) return unsupported;
    var result: [names.len]u32 = undefined;
    inline for (names, 0..) |key, i| result[i] = try fields.optionalUnsigned(a, tree, node, key, 4096) orelse return unsupported;
    return result;
}

const Plain = struct { id: u32, style: [3]u32, leaf: usize };

fn plain(a: std.mem.Allocator, tree: *const Tree, p: usize) !Plain {
    if (!fields.childIs(tree, p, "p") or tree.elements[p].name.local.encoding != .utf8) return unsupported;
    const row = try attributes(a, tree, p, &.{ "id", "paraPrIDRef", "styleIDRef", "pageBreak", "columnBreak", "merged" });
    if (!std.mem.allEqual(u32, row[3..], 0)) return unsupported;
    const run = try singleChild(tree, p, "run");
    const style = try attributes(a, tree, run, &.{"charPrIDRef"});
    const leaf = try singleChild(tree, run, "t");
    _ = try attributes(a, tree, leaf, &.{});
    const t = tree.elements[leaf];
    const end = t.end_tag orelse return unsupported;
    if (t.first_child != null or t.start_tag.end > end.start) return unsupported;
    const text = tree.source[t.start_tag.end..end.start];
    if (std.mem.indexOfScalar(u8, text, '<') != null) return unsupported;
    return .{ .id = row[0], .leaf = leaf, .style = .{ row[1], row[2], style[0] } };
}

/// The original starts the list. Each following member must have the
/// generated ID of the current row at that position, even if an earlier
/// paragraph was split again and the IDs are no longer in numerical order.
pub fn verify(a: std.mem.Allocator, group: Pending, live: *const Section, source: usize, saved: *const Section, list: usize, selected: usize) !usize {
    const before = &live.tree;
    const after = &saved.tree;
    const rows = (live.structure_values orelse return mismatch).paragraphs;
    if (group.start >= rows.len or group.count > rows.len - group.start or group.index >= group.count or
        saved.structure_values != null) return mismatch;
    const original = try plain(a, before, source);
    const first = after.elements[list].first_child orelse return mismatch;
    var next: ?usize = first;
    var last = first;
    var ids = std.AutoHashMap(u32, void).init(a);
    defer ids.deinit();
    // The fresh section's decoded text sites are in source byte order.
    // Walk them once, matching each complete hp:t including an empty one.
    var sites: []const @import("text_sites.zig").Site = saved.sites.items;
    for (rows[group.start..][0..group.count], 0..) |row, i| {
        const node = next orelse return mismatch;
        if (row.template_element != source or row.sites.items.len != 1 or
            (i == group.index and node != selected)) return mismatch;
        const current = try plain(a, after, node);
        const id = if (i == 0) original.id else row.generated_id orelse return mismatch;
        if (current.id != id or (try ids.getOrPut(id)).found_existing or
            !std.meta.eql(current.style, original.style)) return mismatch;
        const leaf = after.elements[current.leaf];
        while (sites.len != 0 and sites[0].start < leaf.start_tag.end) sites = sites[1..];
        if (sites.len == 0 or sites[0].element_index != current.leaf or sites[0].start != leaf.start_tag.end or
            sites[0].end != leaf.end_tag.?.start or !eq(sites[0].text, row.sites.items[0].text)) return mismatch;
        sites = sites[1..];
        last = node;
        next = after.elements[node].next_sibling;
    }
    if (next != null) return mismatch;
    // Require the source section outside this one paragraph to be untouched.
    if (!eq(before.source[0..before.elements[source].start_tag.start], after.source[0..after.elements[first].start_tag.start]) or
        !eq(before.source[before.elements[source].end..], after.source[after.elements[last].end..])) return mismatch;
    return first;
}
