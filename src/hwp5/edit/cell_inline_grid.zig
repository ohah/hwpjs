//! Closed physical LIST inventory shared by cell equation and chart edits.
//! Only direct, full-source writer pictures may accompany a chart or equation.
const std = @import("std");
const Tree = @import("../body/tree.zig").Tree;
const Version = @import("../version.zig").Version;
const lists = @import("../body/list_groups.zig");
const rules = @import("../body/control_rules.zig");
const anchor = @import("../body/object_anchor_write.zig");
const grids = @import("source_table_plain_grid.zig");
const unsupported = error.UnsupportedEquationHost;

pub const DrawingId = struct { instance: u32, ordinal: u16 };
const Box = @import("equation_create_request.zig").Box;
const Frame = struct { instance: u32, box: Box, original: ?Box = null, ordinal: ?u16 = null };

fn frame(a: std.mem.Allocator, tree: Tree, ctrl: usize, version: Version) !Frame {
    const control = tree.nodes[ctrl];
    if (control.record.value.control_header.id == rules.equation_id) {
        const o = try properties(tree, ctrl);
        return .{ .instance = o.instance_id, .box = .{ .width = o.width, .height = o.height } };
    }
    // A drawing marker alone is insufficient. Recreate all three immutable
    // record envelopes, including the original OLE extent and scale matrix.
    if (control.subtree_end != ctrl + 3 or tree.nodes[ctrl + 1].parent != ctrl or tree.nodes[ctrl + 2].parent != ctrl + 1) return unsupported;
    const leaf = tree.nodes[ctrl + 2].record.framing;
    if (leaf.tag == @import("../body/shape_picture.zig").tag) {
        try @import("source_grid_retained_picture.zig").validate(tree, ctrl - 3, ctrl);
        // Reuse the picture writer proof. The LIST extent and identity are
        // compared with the rest of this grid below, independently of order.
        const pic = try @import("image_cell_peer.zig").checkedFrame(tree, version, ctrl, std.math.maxInt(u32), std.math.maxInt(u32), null);
        return .{ .instance = pic.instance, .ordinal = pic.ordinal, .box = .{ .width = pic.width, .height = pic.height } };
    }
    const ole = leaf.payload;
    if (ole.len != 24) return unsupported;
    const o = try @import("../body/object_common.zig").parseControl(control.record.value.control_header);
    const original: Box = .{ .width = std.mem.readInt(u32, ole[2..6], .little), .height = std.mem.readInt(u32, ole[6..10], .little) };
    const box: Box = .{ .width = o.width, .height = o.height };
    const ordinal = std.mem.readInt(u16, ole[10..12], .little);
    const size = control.record.framing.raw.len + tree.nodes[ctrl + 1].record.framing.raw.len + tree.nodes[ctrl + 2].record.framing.raw.len;
    var expected = try @import("../chart/create_records.zig").forFrame(a, box, original, o.instance_id, 2, ordinal, size);
    defer expected.deinit();
    var bytes: []const u8 = expected.records;
    for (tree.nodes[ctrl..][0..3]) |child| {
        const raw = child.record.framing.raw;
        if (!std.mem.startsWith(u8, bytes, raw)) return unsupported;
        bytes = bytes[raw.len..];
    }
    if (bytes.len != 0) return unsupported;
    return .{ .instance = o.instance_id, .box = box, .original = original, .ordinal = ordinal };
}

// Exact writer profile. Only the script and color are editable in place.
fn properties(tree: Tree, ctrl: usize) !@import("../body/object_common.zig").Properties {
    const control = tree.nodes[ctrl];
    if (control.record.value != .control_header or control.record.value.control_header.id != rules.equation_id or
        control.record.framing.payload.len != 46 or control.subtree_end != ctrl + 2) return unsupported;
    const leaf = tree.nodes[ctrl + 1];
    if (leaf.parent != ctrl or leaf.record.framing.tag != 88 or leaf.record.framing.level != 4) return unsupported;
    const o = try @import("../body/object_common.zig").parseControl(control.record.value.control_header);
    if (o.flags != 0x000a0315 or o.width == 0 or o.height == 0 or o.offset_x != 0 or o.offset_y != 0 or
        o.instance_id == 0 or o.z_order != 0 or o.prevent_page_break != 0 or !std.mem.allEqual(i16, &o.margins, 0) or
        o.description_utf16 == null or o.description_utf16.?.len != 0 or o.extra.len != 0) return unsupported;

    const value = try @import("../body/equation.zig").Properties.parse(leaf.record.framing.payload, .with_font);
    const profile = comptime @import("equation_create_profile.zig").tail(.observed_eq60_hyhwpEQ_zero_word);
    const label = comptime std.unicode.utf8ToUtf16LeStringLiteral(profile.version);
    const font = comptime std.unicode.utf8ToUtf16LeStringLiteral(profile.font);
    if (value.attributes != 0 or value.font_size == 0 or value.font_size > std.math.maxInt(i32) or value.color > 0xffffff or
        value.script.len == 0 or value.unknown != profile.observed_word or value.extra.len != 0 or
        !std.mem.eql(u8, value.version_info, std.mem.sliceAsBytes(label[0..label.len])) or
        !std.mem.eql(u8, value.font_name orelse return unsupported, std.mem.sliceAsBytes(font[0..font.len]))) return unsupported;
    var pos: usize = 0;
    while (try @import("../../text/scalars.zig").read(value.script, pos, .utf16le)) |scalar| pos = scalar.end;
    return o;
}

// Dedicated read policy. Plain split, merge and picture-only insertion never call this.
pub fn memberRuns(tree: Tree, p: usize, group: lists.Group) !usize {
    const host = tree.nodes[p];
    if (group.header_node + 1 != group.begin or p < group.begin or
        group.memo != null or host.parent != group.parent_node or host.subtree_end > group.end or
        (host.subtree_end != p + 5 and host.subtree_end != p + 6) or host.record.framing.level != 2 or host.record.value != .header) return unsupported;
    const h = host.record.value.header;
    if (h.countHighBit() != (host.subtree_end == group.end) or (h.merge_tracking orelse 0) != 0 or
        h.range_tag_count != 0 or h.line_segment_count != 0 or h.extra.len != 0 or h.break_flags != 0) return unsupported;
    for (tree.nodes[p + 1 .. p + 4]) |child| if (child.parent != p or child.record.framing.level != 3) return unsupported;
    if (tree.nodes[p + 1].record.value != .text or tree.nodes[p + 2].record.value != .char_runs) return unsupported;
    const id = if (host.subtree_end == p + 5) rules.equation_id else rules.drawing_id;
    const ctrl = tree.nodes[p + 3];
    if (ctrl.record.value != .control_header or ctrl.record.value.control_header.id != id or ctrl.subtree_end != host.subtree_end) return unsupported;
    const raw = tree.nodes[p + 1].record.framing.payload;
    if (raw.len != @as(usize, h.characterUnits()) * 2) return unsupported;
    var parts = try @import("../body/text.zig").Iterator.init(raw);
    var seen: ?usize = null;
    var ended = false;
    var mask: u32 = 1 << 11;
    const marker = try anchor.create(id);
    while (try parts.next()) |part| {
        if (ended) return unsupported;
        switch (part.value) {
            .control => |c| switch (c.code) {
                10 => mask |= 1 << 10,
                13 => ended = true,
                11 => {
                    if (seen != null or !std.mem.eql(u8, part.raw, &marker)) return unsupported;
                    seen = part.start_unit;
                },
                else => return unsupported,
            },
            .text => |plain| {
                var at: usize = 0;
                while (try @import("../../text/scalars.zig").read(plain, at, .utf16le)) |c| at = c.end;
            },
        }
    }
    const at = seen orelse return unsupported;
    const runs = tree.nodes[p + 2].record.value.char_runs;
    if (!ended or h.control_mask != mask or runs.count() == 0 or runs.count() != h.char_shape_count) return unsupported;
    var prev: u32 = 0;
    for (0..runs.count()) |i| {
        const start = runs.get(i).?.start;
        if ((i == 0 and start != 0) or (i != 0 and start <= prev) or (start > at and start < at + 8) or start >= h.characterUnits()) return unsupported;
        try @import("plain_text_content.zig").boundary(raw, start);
        prev = start;
    }
    return p + 2;
}

pub fn tableGrid(scratch: std.mem.Allocator, tree: Tree, parent: usize, members: []const lists.Group, version: Version, reserved: ?DrawingId) !grids.Inventory {
    const ctrl = tree.nodes[parent];
    const body = ctrl.parent orelse return unsupported;
    const root = tree.nodes[body];
    if (root.parent != null or root.record.value != .header or root.record.framing.level != 0 or ctrl.record.framing.level != 1 or
        root.record.value.header.line_segment_count != 0 or root.record.value.header.range_tag_count != 0 or
        parent + 1 >= ctrl.subtree_end or tree.nodes[parent + 1].record.framing.level != 2) return unsupported;
    const h = root.record.value.header;
    if (h.control_mask & (1 << 11) == 0 or (h.merge_tracking orelse 0) != 0 or h.extra.len != 0 or h.break_flags != 0 or tree.nodes[parent + 1].record.value != .table or tree.nodes[parent + 1].parent != parent) return unsupported;
    try @import("source_grid_line_cache.zig").validate(tree, body);
    const grid = try grids.inlineObjectGrid(scratch, tree, members, parent + 1);
    const common = grid.common;
    const table = grid.marker.record.value.table;
    if (table.flags != 1 or table.zones == null or common.flags != 0x6a2211 or common.instance_id == 0 or common.offset_x != 0 or common.offset_y != 0 or
        !common.prevent_page_break_present or common.prevent_page_break != 0 or common.extra.len != 0 or !std.mem.allEqual(i16, &common.margins, 0)) return unsupported;
    var ids: std.AutoHashMapUnmanaged(u32, void) = .empty;
    var ordinals: std.AutoHashMapUnmanaged(u16, void) = .empty;
    try ids.put(scratch, common.instance_id, {});
    if (reserved) |chart| {
        if ((try ids.getOrPut(scratch, chart.instance)).found_existing) return unsupported;
        try ordinals.put(scratch, chart.ordinal, {});
    }
    // Check every original physical member, not just the selected LIST.
    var next = parent + 2;
    for (grid.cells) |cell| {
        const list = tree.nodes[cell.group.header_node];
        const view = try list.record.value.list_header.view(.observed8);
        if (cell.group.header_node != next or cell.group.memo != null or list.record.framing.level != 2 or list.subtree_end != cell.header or
            view.unknown != 0 or view.attributes & ~@import("cell_insets_plan.zig").use_cell_mask != 0) return unsupported;
        next = cell.header;
        var occupied = false;
        while (next < cell.group.end) {
            const member = tree.nodes[next];
            if (member.parent != parent or member.record.framing.level != 2 or member.record.value.header.countHighBit() != (member.subtree_end == cell.group.end)) return unsupported;
            if (member.record.value.header.control_mask & (1 << 11) != 0) {
                if (occupied) return unsupported;
                occupied = true;
                const obj = try frame(scratch, tree, next + 3, version);
                if ((try ids.getOrPut(scratch, obj.instance)).found_existing) return unsupported;
                if (obj.ordinal) |id| if ((try ordinals.getOrPut(scratch, id)).found_existing) return unsupported;
                const insets = @import("cell_insets_plan.zig");
                const pad = try @import("../../model/original_cell_insets.zig").effective(insets.sourceInsets(view.attributes, cell.value.margins, table.margins), .{ .width = cell.value.width, .height = cell.value.height });
                const width = cell.value.width - pad[0] - pad[1];
                const height = cell.value.height - pad[2] - pad[3];
                if (obj.box.width > width or obj.box.height > height) return unsupported;
                if (obj.original) |box| if (box.width > width or box.height > height) return unsupported;
            }
            next = member.subtree_end;
        }
    }
    if (next != ctrl.subtree_end) return unsupported;
    const geom = @import("source_table_cell_split_geometry.zig");
    const x = try geom.axis(scratch, grid.metadata, table.column_count, true);
    const y = try geom.axis(scratch, grid.metadata, table.row_count, false);
    if (x[table.column_count] != common.width or y[table.row_count] != common.height) return unsupported;
    return grid;
}

/// Call only after tableGrid established the paragraph boundaries and the
/// one-object limit for each LIST. Its anchor may be in any member.
pub fn objectMember(tree: Tree, group: lists.Group) ?usize {
    var p = group.begin;
    while (p < group.end) : (p = tree.nodes[p].subtree_end) {
        if (tree.nodes[p].record.value.header.control_mask & (1 << 11) != 0) return p;
    }
    return null;
}
