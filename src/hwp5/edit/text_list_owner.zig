//! The list that holds a paragraph: a table cell or caption, a header, a footer,
//! a note or the text of a drawing. Its control stands in another paragraph.
const std = @import("std");
const body = @import("../body/reader.zig");
const rules = @import("../body/control_rules.zig");
const Tree = @import("../body/tree.zig").Tree;
const component = @import("../body/shape_component.zig").tag;

pub const Owner = struct {
    kind: enum { table, page_area, note, drawing },
    /// CTRL_HEADER of the list and the paragraph that holds it.
    control: usize,
    host: usize,
};

/// Null for a body paragraph and for every other list, such as the caption of a drawing.
pub fn find(tree: Tree, paragraph: usize) ?Owner {
    const parent = tree.nodes[paragraph].parent orelse return null;
    var control = parent;
    while (tree.nodes[control].record.framing.tag == component) control = tree.nodes[control].parent orelse return null;
    if (tree.nodes[control].record.value != .control_header) return null;
    const direct = control == parent;
    const host = tree.nodes[control].parent orelse return null;
    if (tree.nodes[host].record.value != .header) return null;
    return .{ .control = control, .host = host, .kind = switch (tree.nodes[control].record.value.control_header.id) {
        rules.table_id => if (direct) .table else return null,
        rules.id("head"), rules.id("foot") => if (direct) .page_area else return null,
        rules.id("fn  "), rules.id("en  ") => if (direct) .note else return null,
        rules.drawing_id => if (direct) return null else .drawing,
        else => return null,
    } };
}

/// The control that stands in the body around a nested node. Null in the body itself.
fn outermost(tree: Tree, node: usize) !?Owner {
    var at = node;
    while (tree.nodes[at].record.value != .header) at = tree.nodes[at].parent orelse return error.SourceBindingMismatch;
    var last: ?Owner = null;
    var depth: usize = 0;
    while (tree.nodes[at].parent != null) : (depth += 1) {
        if (depth == 64) return error.LimitExceeded;
        last = find(tree, at) orelse return error.UnsupportedSourceLineCache;
        at = last.?.host;
    }
    return last;
}

/// Whether a cell around the paragraph, at any depth, refuses edits.
pub fn inProtectedCell(tree: Tree, paragraph: usize) !bool {
    var at = paragraph;
    for (0..64) |_| {
        const owner = find(tree, at) orelse return false;
        if (owner.kind == .table) {
            // LIST_HEADER and its paragraphs are siblings, so the last one before counts.
            var list: ?usize = null;
            var child = owner.control + 1;
            while (child < at) : (child = tree.nodes[child].subtree_end) if (tree.nodes[child].record.value == .list_header) {
                list = child;
            };
            const view = try tree.nodes[list orelse return error.SourceBindingMismatch].record.value.list_header.view(.observed8);
            if (body.CellAttributes.fromList(view).isProtected()) return true;
        }
        at = owner.host;
    }
    return error.LimitExceeded;
}

/// Drops the stored lines of everything that a changed table can move: all text of
/// the outermost control around it and the body line that this control stands in. The
/// line of a header or of a note mark keeps its height.
/// `node` is any record in the paragraph of the table. The caller frees the result.
pub fn retireLines(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version, node: usize, limit: usize) ![]u8 {
    var tree = try @import("source_tree.zig").parse(a, source, version, .{});
    defer tree.deinit(a);
    if (node >= tree.nodes.len) return error.SourceBindingMismatch;
    const owner = try outermost(tree, node) orelse return a.dupe(u8, source);
    const end = tree.nodes[owner.control].subtree_end;
    const Range = struct {
        begin: usize,
        end: usize,
        host: ?usize,
        fn holds(self: @This(), index: usize) bool {
            return (index >= self.begin and index < self.end) or index == self.host;
        }
    };
    const moved: Range = .{ .begin = owner.control, .end = end, .host = if (owner.kind == .page_area or owner.kind == .note) null else owner.host };
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    for (tree.nodes, 0..) |entry, index| {
        const record = entry.record.framing;
        if (entry.record.value == .line_segments) {
            const paragraph = entry.parent orelse return error.UnsupportedSourceLineCache;
            if (moved.holds(paragraph)) {
                if (entry.subtree_end != index + 1) return error.UnsupportedSourceLineCache;
                continue;
            }
        }
        if (record.raw.len > limit -| out.items.len) return error.LimitExceeded;
        const start = out.items.len;
        try out.appendSlice(a, record.raw);
        if (entry.record.value == .header and moved.holds(index) and entry.record.value.header.line_segment_count != 0) {
            const at = start + record.raw.len - record.payload.len + body.Header.line_segment_count_offset;
            std.mem.writeInt(u16, out.items[at..][0..2], 0, .little);
        }
    }
    return out.toOwnedSlice(a);
}
