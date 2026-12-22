//! Table 62 derived paragraph layout. Remove known caches; never invent metrics.
const std = @import("std");
const body = @import("../body/reader.zig");
const Tree = @import("../body/tree.zig").Tree;
const known_flags: u32 = 3 | (0x3f << 16) | 0x80000000;
fn admitCacheParagraph(tree: Tree, paragraph: usize) !void {
    var p = paragraph;
    var depth: usize = 0;
    while (tree.nodes[p].parent) |control| {
        depth += 1;
        if (depth > 64) return error.UnsupportedSourceLineCache;
        const value = tree.nodes[control].record.value;
        if (value != .control_header or value.control_header.id != @import("../body/control_rules.zig").id("tbl ")) return error.UnsupportedSourceLineCache;
        p = tree.nodes[control].parent orelse return error.UnsupportedSourceLineCache;
        if (tree.nodes[p].record.value != .header) return error.UnsupportedSourceLineCache;
    }
}
pub fn validate(tree: Tree, paragraph: usize) !void {
    try validateRecords(tree, paragraph, false);
}

/// Only for verbatim retention outside a fixed inline table. Header/footer
/// lines are not table-owned and must never go through the removal writer.
pub fn validateRetained(tree: Tree, paragraph: usize) !void {
    const node = tree.nodes[paragraph];
    if (node.record.value != .header or node.record.value.header.line_segment_count == 0) return error.UnsupportedSourceLineCache;
    if (node.parent) |index| {
        const parent = tree.nodes[index];
        const rules = @import("../body/control_rules.zig");
        if (parent.record.value != .control_header) return error.UnsupportedSourceLineCache;
        const id = parent.record.value.control_header.id;
        if (id != rules.id("head") and id != rules.id("foot")) return error.UnsupportedSourceLineCache;
        const body_owner = parent.parent orelse return error.UnsupportedSourceLineCache;
        if (tree.nodes[body_owner].parent != null or tree.nodes[body_owner].record.value != .header) return error.UnsupportedSourceLineCache;
    }
    try validateRecords(tree, paragraph, true);
}

fn validateRecords(tree: Tree, paragraph: usize, retained: bool) !void {
    const header = tree.nodes[paragraph].record.value.header;
    const children = try @import("../body/paragraph_children.zig").collect(tree, paragraph);
    // A derived cache can be retired only when it owns no opaque subtree.
    // Keep association in paragraph_children; never reparent or drop descendants.
    if (children.line_node) |index| {
        const cache = tree.nodes[index];
        if (cache.parent != paragraph or cache.subtree_end != index + 1) return error.UnsupportedSourceLineCache;
    }
    const count = if (children.metadata.lines) |lines| lines.count() else 0;
    if (!retained and (children.metadata.lines != null or header.line_segment_count != 0)) try admitCacheParagraph(tree, paragraph);
    if (count != header.line_segment_count) return error.UnsupportedSourceLineCache;
    if (children.metadata.lines) |lines| {
        var previous: u32 = 0;
        for (0..lines.count()) |i| {
            const v = lines.get(i).?;
            if (v.start > header.characterUnits() or (i != 0 and v.start < previous) or v.height <= 0 or v.text_height <= 0 or v.width < 0 or v.baseline < 0 or v.baseline > v.height or (v.flags & ~known_flags) != 0) return error.UnsupportedSourceLineCache;
            previous = v.start;
        }
    }
}
pub fn write(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version, limit: usize) ![]u8 {
    var tree = try @import("source_tree.zig").parse(a, source, version, .{});
    defer tree.deinit(a);
    var out: std.ArrayList(u8) = .empty;
    defer out.deinit(a);
    try appendUncached(a, &out, tree, 0, tree.nodes.len, limit);
    return a.dupe(u8, out.items);
}

/// Notes, headers, footers, master pages and drawings lay out their own text.
/// Its line positions do not depend on the size of a body table.
fn ownsLayout(tree: Tree, paragraph: usize) bool {
    const rules = @import("../body/control_rules.zig");
    var node = tree.nodes[paragraph].parent orelse return false;
    while (true) {
        switch (tree.nodes[node].record.value) {
            .control_header => |control| switch (control.id) {
                rules.id("head"), rules.id("foot"), rules.id("fn  "), rules.id("en  "), rules.section_id, rules.drawing_id => return true,
                rules.table_id => {},
                else => return false,
            },
            else => {},
        }
        node = tree.nodes[node].parent orelse return false;
    }
}

/// Appends whole paragraphs without the known line caches of the body flow.
pub fn appendUncached(a: std.mem.Allocator, out: *std.ArrayList(u8), tree: Tree, begin: usize, end: usize, limit: usize) !void {
    for (tree.nodes[begin..end], begin..) |node, i| if (node.record.value == .header and !ownsLayout(tree, i)) try validate(tree, i);
    for (tree.nodes[begin..end], begin..) |node, i| {
        const record = node.record.framing;
        const separate = switch (node.record.value) {
            .header => ownsLayout(tree, i),
            .line_segments => ownsLayout(tree, node.parent orelse return error.UnsupportedSourceLineCache),
            else => false,
        };
        if (node.record.value == .line_segments and !separate) {
            const parent = node.parent orelse return error.UnsupportedSourceLineCache;
            if (tree.nodes[parent].record.value != .header) return error.UnsupportedSourceLineCache;
            continue;
        }
        if (record.raw.len > limit -| out.items.len) return error.LimitExceeded;
        if (node.record.value == .header and !separate and node.record.value.header.line_segment_count != 0) {
            const start = out.items.len;
            try out.appendSlice(a, record.raw);
            const at = start + record.raw.len - record.payload.len + body.Header.line_segment_count_offset;
            std.mem.writeInt(u16, out.items[at..][0..2], 0, .little);
        } else try out.appendSlice(a, record.raw);
    }
}
