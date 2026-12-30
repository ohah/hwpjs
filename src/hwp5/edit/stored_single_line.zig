//! Measurements of an unchanged, single-line body paragraph. The original
//! vertical position is not a page break and never leaves this reader.
const std = @import("std");
const model = @import("../../model/document.zig");
const body = @import("../body/reader.zig");
const Tree = @import("../body/tree.zig").Tree;

pub const Line = struct {
    height: i32,
    spacing: i32,
    width: i32,
};

fn measurement(raw: []const u8) ?Line {
    const lines = body.Segments.parse(raw) catch return null;
    if (lines.count() != 1) return null;
    const line = lines.get(0) orelse return null;
    if (line.start != 0 or line.x != 0 or line.width <= 0 or line.flags != 0x60000) return null;
    if (line.height <= 0 or line.text_height != line.height or line.baseline <= 0 or line.baseline > line.height or line.spacing < 0) return null;
    if (@as(i64, line.height) + line.spacing > std.math.maxInt(i32)) return null;
    return .{ .height = line.height, .spacing = line.spacing, .width = line.width };
}

fn singleColumn(properties: []const u8) bool {
    const column = body.column_def.Definition.parse(properties) catch return false;
    return column.count() == 1 and column.kind() == 0 and column.direction() == 0 and column.extra.len == 0;
}

fn sameText(p: model.Paragraph, raw: []const u8, initial: bool) bool {
    if (raw.len < 4 or raw.len % 2 != 0 or raw.len / 2 != p.declared_units or !std.mem.endsWith(u8, raw, &.{ 13, 0 })) return false;
    var cursor: usize = 0;
    for (p.tokens) |token| {
        if (token.encoding != .utf16le or token.start_unit != cursor / 2 or token.raw.len == 0 or token.raw.len % 2 != 0) return false;
        if (!std.mem.startsWith(u8, raw[cursor..], token.raw)) return false;
        if (token.kind == .control and cursor + token.raw.len != raw.len) {
            // A later declaration must be the only prefix, at unit zero.
            if (token.raw.len != 16 or (cursor != 0 and cursor != 16)) return false;
            const id = std.mem.readInt(u32, token.raw[2..6], .little);
            if (!initial and (cursor != 0 or id != body.column_def.control_id)) return false;
            if (id != body.section_def.control_id and id != body.column_def.control_id) return false;
        }
        cursor += token.raw.len;
    }
    return cursor == raw.len;
}

fn sameRuns(p: model.Paragraph, raw: []const u8) bool {
    const runs = body.Runs.parse(raw) catch return false;
    if (runs.count() == 0 or runs.count() != p.character_runs.len) return false;
    for (p.character_runs, 0..) |run, index| {
        const original = runs.get(index) orelse return false;
        if (original.start != run.start_unit or original.char_shape_id != run.char_shape_id) return false;
    }
    return true;
}

pub fn read(tree: Tree, p: model.Paragraph) ?Line {
    const index = p.originalNode() catch return null;
    if (index >= tree.nodes.len or p.parent_node != null or p.break_before != null or p.restart_control_source != null) return null;
    const node = tree.nodes[index];
    if (node.parent != null or node.record.value != .header or node.subtree_end > tree.nodes.len) return null;
    const header = node.record.value.header;
    if (header.line_segment_count != 1 or header.range_tag_count != 0 or (header.merge_tracking orelse 0) != 0 or header.extra.len != 0) return null;
    if (header.para_shape_id != p.para_shape_id or header.style_id != p.style_id or header.char_shape_count != p.character_runs.len or header.characterUnits() != p.declared_units) return null;
    var child: usize = @as(usize, index) + 1;
    var text = false;
    var runs = false;
    var later_column = false;
    var line: ?Line = null;
    while (child < node.subtree_end) {
        const entry = tree.nodes[child];
        if (entry.parent != index or entry.subtree_end <= child or entry.subtree_end > node.subtree_end) return null;
        const record = entry.record.framing;
        if (record.tag != 71 and entry.subtree_end != child + 1) return null;
        switch (record.tag) {
            67 => {
                if (text or !sameText(p, record.payload, index == 0)) return null;
                text = true;
            },
            68 => {
                if (runs or !sameRuns(p, record.payload)) return null;
                runs = true;
            },
            69 => {
                if (line != null) return null;
                line = measurement(record.payload) orelse return null;
            },
            71 => {
                const control = body.ControlHeader.parse(record.payload) catch return null;
                if (index == 0) {
                    if (control.id != body.section_def.control_id and control.id != body.column_def.control_id) return null;
                } else {
                    if (later_column or control.id != body.column_def.control_id or entry.subtree_end != child + 1 or !singleColumn(control.properties)) return null;
                    later_column = true;
                }
            },
            else => return null,
        }
        child = entry.subtree_end;
    }
    if (index != 0) {
        const prefixed = p.tokens.len > 0 and p.tokens[0].kind == .control and p.tokens[0].raw.len == 16;
        if (later_column != prefixed) return null;
    }
    return if (text and runs) line else null;
}

test "HWP5 single body line accepts only complete positive text measurements" {
    var bytes: [36]u8 = undefined;
    for ([_]i32{ 0, 81000, 1200, 1200, 1020, 1200, 0, 48188, 0x60000 }, 0..) |v, i| std.mem.writeInt(i32, bytes[i * 4 ..][0..4], v, .little);
    try std.testing.expectEqual(Line{ .height = 1200, .spacing = 1200, .width = 48188 }, measurement(&bytes).?);
    try std.testing.expect(measurement(bytes[0..35]) == null);
    try std.testing.expect(measurement(&(bytes ++ bytes)) == null);
    for ([_]struct { usize, i32 }{ .{ 0, 1 }, .{ 2, 0 }, .{ 3, 1199 }, .{ 4, 1201 }, .{ 5, -1 }, .{ 5, std.math.maxInt(i32) }, .{ 6, 1 }, .{ 7, 0 }, .{ 8, 0x60001 } }) |pair| {
        var invalid = bytes;
        std.mem.writeInt(i32, invalid[4 * pair[0] ..][0..4], pair[1], .little);
        try std.testing.expect(measurement(&invalid) == null);
    }
}

test "single body line checks subsequent column count and complete properties" {
    var properties: [13]u8 = @splat(0);
    properties[0] = 4;
    properties[1] = 16;
    try std.testing.expect(singleColumn(properties[0..12]));
    try std.testing.expect(!singleColumn(properties[0..11]));
    try std.testing.expect(!singleColumn(&properties));
    for ([_]u8{ 0, 5, 6, 8 }) |flags| {
        properties[0] = flags;
        try std.testing.expect(!singleColumn(properties[0..12]));
    }
}
