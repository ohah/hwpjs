//! HTP2/HTP3 HWPX and HTP5 HWP5 table placements. Parent presence is explicit.
const std = @import("std");
const Placement = @import("../hwpx/table_display_placements.zig").Placement;
pub fn encode(a: std.mem.Allocator, rows: []const Placement) ![]u8 {
    if (rows.len > 100000) return error.LimitExceeded;
    for (rows) |row| if (row.leading_char_shape_id != null) return encodeRows(a, rows, "HTP3");
    return encodeRows(a, rows, "HTP2");
}
pub fn encodeHwp5(a: std.mem.Allocator, rows: []const @import("../hwp5/edit/table_display_placements.zig").Placement) ![]u8 {
    return encodeRows(a, rows, "HTP5");
}
fn encodeRows(a: std.mem.Allocator, rows: anytype, magic: *const [4]u8) ![]u8 {
    const has_anchor = @hasField(std.meta.Child(@TypeOf(rows)), "anchor_unit");
    const has_shape = magic[3] == '3';
    const stride: usize = if (has_shape) 32 else if (has_anchor) 28 else 20;
    if (rows.len > 100000) return error.LimitExceeded;
    const bytes = try a.alloc(u8, 8 + rows.len * stride);
    errdefer a.free(bytes);
    @memcpy(bytes[0..4], magic);
    std.mem.writeInt(u32, bytes[4..8], @intCast(rows.len), .little);
    for (rows, 0..) |row, index| {
        if ((row.parent_table_node == null) != (row.parent_list_node == null)) return error.InvalidTablePlacement;
        const values = [_]usize{ row.table_node, row.paragraph, row.parent_table_node orelse 0, row.parent_list_node orelse 0, @intFromBool(row.parent_table_node != null) };
        for (values, 0..) |value, column| {
            const at = 8 + index * stride + column * 4;
            std.mem.writeInt(u32, bytes[at..][0..4], std.math.cast(u32, value) orelse return error.LimitExceeded, .little);
        }
        if (has_anchor) {
            const at = 8 + index * stride;
            std.mem.writeInt(u32, bytes[at + 20 ..][0..4], std.math.cast(u32, row.anchor_unit orelse 0) orelse return error.LimitExceeded, .little);
            const shaped = row.leading_char_shape_id != null;
            if (shaped and (!row.after_control or row.anchor_unit != 0)) return error.InvalidTablePlacement;
            if (has_shape) std.mem.writeInt(u32, bytes[at + 28 ..][0..4], row.leading_char_shape_id orelse 0, .little);
            const flags = @as(u32, @intFromBool(row.anchor_unit != null)) | @as(u32, @intFromBool(row.after_control)) << 1 | @as(u32, @intFromBool(shaped)) << 2;
            std.mem.writeInt(u32, bytes[at + 24 ..][0..4], flags, .little);
        }
    }
    return bytes;
}
test "HWPX placement wire preserves parent absence and rejects half bindings with allocation failures" {
    const a = std.testing.allocator;
    const rows = [_]Placement{.{ .table_node = 4, .paragraph = 1, .parent_table_node = null, .parent_list_node = null }};
    try std.testing.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator, source: []const Placement) !void {
            const bytes = try encode(allocator, source);
            defer allocator.free(bytes);
            try std.testing.expectEqualSlices(u8, "HTP2", bytes[0..4]);
            try std.testing.expectEqual(@as(usize, 36), bytes.len);
            try std.testing.expectEqual(@as(u32, 0), std.mem.readInt(u32, bytes[24..28], .little));
        }
    }.run, .{&rows});
    const below = try encode(a, &.{.{ .table_node = 4, .paragraph = 1, .parent_table_node = null, .parent_list_node = null, .anchor_unit = 0, .after_control = true }});
    defer a.free(below);
    try std.testing.expectEqual(@as(u32, 3), std.mem.readInt(u32, below[32..36], .little));
    var styled = rows[0];
    styled.leading_char_shape_id = 0;
    try std.testing.expectError(error.InvalidTablePlacement, encode(a, &.{styled}));
    styled.anchor_unit = 0;
    styled.after_control = true;
    const with_style = try encode(a, &.{ styled, rows[0] });
    defer a.free(with_style);
    try std.testing.expectEqualSlices(u8, "HTP3", with_style[0..4]);
    try std.testing.expectEqual(@as(usize, 72), with_style.len);
    try std.testing.expectEqual(@as(u32, 7), std.mem.readInt(u32, with_style[32..36], .little));
    try std.testing.expectEqual(@as(u32, 0), std.mem.readInt(u32, with_style[36..40], .little));
    try std.testing.expectEqual(@as(u32, 0), std.mem.readInt(u32, with_style[68..72], .little));
    var invalid = rows[0];
    invalid.parent_list_node = 3;
    try std.testing.expectError(error.InvalidTablePlacement, encode(a, &.{invalid}));
}

test "HWP5 placement wire preserves zero based host with allocation failures" {
    const rows = [_]@import("../hwp5/edit/table_display_placements.zig").Placement{.{ .table_node = 4, .paragraph = 0, .parent_table_node = null, .parent_list_node = null }};
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(a: std.mem.Allocator, source: []const @import("../hwp5/edit/table_display_placements.zig").Placement) !void {
            const bytes = try encodeHwp5(a, source);
            defer a.free(bytes);
            try std.testing.expectEqualSlices(u8, "HTP5", bytes[0..4]);
            try std.testing.expectEqual(@as(u32, 0), std.mem.readInt(u32, bytes[12..16], .little));
        }
    }.run, .{&rows});
}
