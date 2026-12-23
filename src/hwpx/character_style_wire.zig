//! Display wire contract shared with HWP 5.
const std = @import("std");
const Range = @import("character_style_display_ranges.zig").Range;

/// One zero-width range is the shape the next character of an empty paragraph takes.
pub fn encode(a: std.mem.Allocator, spans: []const Range) ![]u8 {
    const Row = struct { start_unit: usize, end_unit: usize, char_shape_id: ?u32, insertion: bool };
    const rows = try a.alloc(Row, spans.len);
    defer a.free(rows);
    for (spans, rows) |span, *row| row.* = .{
        .start_unit = span.start_unit,
        .end_unit = span.end_unit,
        .char_shape_id = span.char_shape_id,
        .insertion = spans.len == 1 and span.end_unit == 0 and span.char_shape_id != null,
    };
    return @import("../wasm/character_ranges_wire.zig").encode(a, rows);
}

test "HWPX empty paragraph declares the shape its next character takes" {
    const a = std.testing.allocator;
    const flags = struct {
        fn of(spans: []const Range) !u32 {
            const bytes = try encode(a, spans);
            defer a.free(bytes);
            return std.mem.readInt(u32, bytes[20..24], .little);
        }
    }.of;
    const empty: Range = .{ .start_unit = 0, .end_unit = 0, .char_shape_id = 7 };
    try std.testing.expectEqual(@as(u32, 3), try flags(&.{empty}));
    try std.testing.expectEqual(@as(u32, 1), try flags(&.{ empty, empty }));
    try std.testing.expectEqual(@as(u32, 0), try flags(&.{.{ .start_unit = 0, .end_unit = 0, .char_shape_id = null }}));
    try std.testing.expectEqual(@as(u32, 1), try flags(&.{.{ .start_unit = 0, .end_unit = 1, .char_shape_id = 7 }}));
}
