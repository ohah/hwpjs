//! A single source paragraph split in place by the structure writer.
//! Bind its two current rows to both serialized members before using either.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const Paragraph = @import("paragraph_structure_values.zig").Paragraph;
const unsupported = error.UnsupportedPictureInsertionHost;
const mismatch = error.SourceBindingMismatch;
fn eq(a: []const u8, b: []const u8) bool {
    return std.mem.eql(u8, a, b);
}

pub const Pending = struct {
    index: usize,
    generated_id: u32,
};

pub fn pending(rows: []const Paragraph, at: usize, expected_text: []const u8) !?Pending {
    if (at >= rows.len) return mismatch;
    const current = rows[at];
    const index: usize = @intFromBool(current.generated_id != null);
    const start = std.math.sub(usize, at, index) catch return mismatch;
    if (start + 1 >= rows.len or rows[start + 1].template_element != rows[start].template_element) return null;
    const left = rows[start];
    const right = rows[start + 1];
    if (left.source_ordinal == null or left.generated_id != null or right.source_ordinal != null or
        right.generated_id == null or right.generated_id.? == 0) return unsupported;
    if (start + 2 < rows.len and rows[start + 2].template_element == left.template_element) return unsupported;
    for (rows[start..][0..2]) |row| {
        if (row.pieces != null or row.break_before != null or row.column_structure_changed or
            row.sites.items.len != 1 or row.sites.items[0].anchor_boundary) return unsupported;
    }
    // The shared resolver checks the serialized paragraph's decoded anchor
    // text against this same request. Check the live text owner before its
    // temporary paragraph view expires, including any freshly typed scalars.
    if (!eq(current.sites.items[0].text, expected_text)) return mismatch;
    return .{ .index = index, .generated_id = right.generated_id.? };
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

const Plain = struct { id: u32, style: [3]u32, text: []const u8 };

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
    return .{ .id = row[0], .style = .{ row[1], row[2], style[0] }, .text = text };
}

/// The first saved member retains the original's path. The second has its
/// own generated ID and must immediately follow the first in the same list.
pub fn verify(a: std.mem.Allocator, pair: Pending, before: *const Tree, source: usize, after: *const Tree, list: usize, selected: usize) !usize {
    const first = after.elements[list].first_child orelse return mismatch;
    const second = after.elements[first].next_sibling orelse return mismatch;
    if (after.elements[second].next_sibling != null or
        selected != (if (pair.index == 0) first else second)) return mismatch;
    const original = try plain(a, before, source);
    const left = try plain(a, after, first);
    const right = try plain(a, after, second);
    if (original.id != left.id or right.id != pair.generated_id or left.id == right.id or
        !std.meta.eql(left.style, original.style) or !std.meta.eql(right.style, original.style)) return mismatch;
    // Only the selected member may contain new text. The peer still has to
    // match its end of the original text, including entity spelling.
    if (pair.index == 0) {
        if (!std.mem.endsWith(u8, original.text, right.text)) return mismatch;
    } else if (!std.mem.startsWith(u8, original.text, left.text)) return mismatch;
    // Require the source section outside this one paragraph to be untouched.
    if (!eq(before.source[0..before.elements[source].start_tag.start], after.source[0..after.elements[first].start_tag.start]) or
        !eq(before.source[before.elements[source].end..], after.source[after.elements[second].end..])) return mismatch;
    return first;
}
