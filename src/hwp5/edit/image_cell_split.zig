//! A pending split of a single plain cell paragraph. The structure writer
//! supplies provenance and unique instance IDs. Recheck the actual LIST and
//! the three records of every member before rebasing any picture.
const std = @import("std");
const Tree = @import("../body/tree.zig").Tree;
const model = @import("../../model/document.zig");
const mismatch = error.SourceBindingMismatch;
const unsupported = error.UnsupportedPictureInsertionHost;

pub const record_count = 3;

fn validateContent(tree: Tree, node: usize, parent: usize, last: bool) !void {
    if (node >= tree.nodes.len or tree.nodes.len - node < record_count) return mismatch;
    const header = tree.nodes[node];
    if (header.parent != parent or header.record.value != .header or
        header.record.framing.level != tree.nodes[parent].record.framing.level + 1 or header.subtree_end != node + record_count or
        header.record.value.header.countHighBit() != last or
        tree.nodes[node + 1].record.value != .text or tree.nodes[node + 2].record.value != .char_runs) return unsupported;
    _ = try @import("source_grid_paragraph.zig").inspect(tree, node, header.subtree_end, false, .strict_no_cache);
    const text = tree.nodes[node + 1].record.framing.payload;
    if (text.len < 2 or text.len / 2 != header.record.value.header.characterUnits() or
        header.record.value.header.char_shape_count != 1) return unsupported;
}

// The user may type in any member after splitting. Match the
// writer's entire record to the same live tokens used by the History ticket,
// including the final PARA_BREAK. Do not assemble a second copy of the text.
fn checkCurrent(row: model.Paragraph, raw: []const u8) !void {
    var offset: usize = 0;
    for (row.tokens) |token| {
        if (token.encoding != .utf16le or token.start_unit != offset / 2 or token.raw.len % 2 != 0 or
            !std.mem.startsWith(u8, raw[offset..], token.raw)) return mismatch;
        offset += token.raw.len;
    }
    if (offset != raw.len) return mismatch;
}

/// Return the number of extra physical paragraphs inserted at this LIST.
/// Derive the count from the writer, then independently verify it against
/// the live contiguous group and the serialized list header.
pub fn verify(a: std.mem.Allocator, before: Tree, after: Tree, current: model.Section, index: usize, owner: usize) !usize {
    if (owner == 0 or owner >= before.nodes.len or after.nodes.len <= before.nodes.len or index >= current.paragraphs.len) return mismatch;
    const extra = after.nodes.len - before.nodes.len;
    if (extra % record_count != 0) return mismatch;
    const count = extra / record_count + 1;
    var first = index;
    while (first > 0 and current.paragraphs[first].source_node == null) first -= 1;
    if (count > current.paragraphs.len - first or index - first >= count) return mismatch;
    const left = current.paragraphs[first];
    const parent = before.nodes[owner].parent orelse return mismatch;
    if (try left.originalNode() != owner or (left.parent_node orelse return mismatch) != parent) return mismatch;
    const list = before.nodes[owner - 1];
    const next = after.nodes[owner - 1];
    if (list.record.value != .list_header or list.parent != parent or list.subtree_end != owner or
        next.record.value != .list_header or next.parent != parent or next.subtree_end != owner or
        list.record.value.list_header.count_raw != 1 or
        !std.mem.eql(u8, list.record.value.list_header.tail, next.record.value.list_header.tail)) return unsupported;

    if (next.record.value.list_header.count_raw != count) return mismatch;
    try validateContent(before, owner, parent, true);
    const original = before.nodes[owner].record.value.header;
    if (original.instance_id != left.instance_id) return mismatch;
    var ids = std.AutoHashMap(u32, void).init(a);
    defer ids.deinit();
    for (current.paragraphs[first..][0..count], 0..) |row, ordinal| {
        if (ordinal != 0 and (row.parent_node != left.parent_node or row.source_node != null or
            row.header_template != left.source_node or row.instance_id == 0 or
            row.break_before != null or row.restart_control_source != null)) return mismatch;
        if ((try ids.getOrPut(row.instance_id)).found_existing) return mismatch;
        const node = owner + ordinal * record_count;
        try validateContent(after, node, parent, ordinal + 1 == count);
        try checkCurrent(row, after.nodes[node + 1].record.framing.payload);
        const header = after.nodes[node].record.value.header;
        if (header.instance_id != row.instance_id or header.para_shape_id != original.para_shape_id or header.style_id != original.style_id or
            header.merge_tracking != original.merge_tracking or !std.mem.eql(u8, before.nodes[owner + 2].record.framing.raw, after.nodes[node + 2].record.framing.raw)) return mismatch;
    }
    return count - 1;
}
