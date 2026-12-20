//! A pending split of a single plain cell paragraph. The structure writer
//! supplies provenance and unique instance IDs. Recheck the actual LIST and
//! the three paragraph records on each side before rebasing any picture.
const std = @import("std");
const Tree = @import("../body/tree.zig").Tree;
const model = @import("../../model/document.zig");
const mismatch = error.SourceBindingMismatch;
const unsupported = error.UnsupportedPictureInsertionHost;

pub const record_count = 3;

fn content(tree: Tree, node: usize, parent: usize, last: bool) ![]const u8 {
    if (node >= tree.nodes.len or tree.nodes.len - node < record_count) return mismatch;
    const header = tree.nodes[node];
    if (header.parent != parent or header.record.value != .header or
        header.record.framing.level != 2 or header.subtree_end != node + record_count or
        header.record.value.header.countHighBit() != last or
        tree.nodes[node + 1].record.value != .text or tree.nodes[node + 2].record.value != .char_runs) return unsupported;
    _ = try @import("source_grid_paragraph.zig").inspect(tree, node, header.subtree_end, false, .strict_no_cache);
    const text = tree.nodes[node + 1].record.framing.payload;
    if (text.len < 2 or text.len / 2 != header.record.value.header.characterUnits() or
        header.record.value.header.char_shape_count != 1) return unsupported;
    return text[0 .. text.len - 2]; // validatePlain already checked the final PARA_BREAK.
}

pub fn verify(before: Tree, after: Tree, current: model.Section, index: usize, owner: usize) !void {
    if (owner == 0 or owner >= before.nodes.len or after.nodes.len != before.nodes.len + record_count) return mismatch;
    const first = if (current.paragraphs[index].source_node != null) index else std.math.sub(usize, index, 1) catch return mismatch;
    if (first + 1 >= current.paragraphs.len) return mismatch;
    const left = current.paragraphs[first];
    const right = current.paragraphs[first + 1];
    const parent = before.nodes[owner].parent orelse return mismatch;
    if (try left.originalNode() != owner or (left.parent_node orelse return mismatch) != parent or right.parent_node != left.parent_node or
        right.source_node != null or right.header_template != left.source_node or right.instance_id == 0 or
        right.break_before != null or right.restart_control_source != null) return mismatch;

    const list = before.nodes[owner - 1];
    const next = after.nodes[owner - 1];
    if (list.record.value != .list_header or list.parent != parent or list.subtree_end != owner or
        next.record.value != .list_header or next.parent != parent or next.subtree_end != owner or
        list.record.value.list_header.count_raw != 1 or next.record.value.list_header.count_raw != 2 or
        !std.mem.eql(u8, list.record.value.list_header.tail, next.record.value.list_header.tail)) return unsupported;

    const other = owner + record_count;
    const text = try content(before, owner, parent, true);
    const prefix = try content(after, owner, parent, false);
    const suffix = try content(after, other, parent, true);
    if (!std.mem.startsWith(u8, text, prefix) or !std.mem.eql(u8, text[prefix.len..], suffix)) return mismatch;
    const original = before.nodes[owner].record.value.header;
    if (original.instance_id != left.instance_id) return mismatch;
    for ([_]usize{ owner, other }, [_]u32{ left.instance_id, right.instance_id }) |node, id| {
        const header = after.nodes[node].record.value.header;
        if (header.instance_id != id or header.para_shape_id != original.para_shape_id or header.style_id != original.style_id or
            header.merge_tracking != original.merge_tracking or !std.mem.eql(u8, before.nodes[owner + 2].record.framing.raw, after.nodes[node + 2].record.framing.raw)) return mismatch;
    }
}
