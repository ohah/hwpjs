//! The reply buffer exists before the insertion commits, so nothing can fail after it.
const std = @import("std");
const size = 64;

pub fn reserve(a: std.mem.Allocator) ![]u8 {
    return a.alloc(u8, size);
}

/// JSON allows the trailing spaces that fill the rest of the buffer.
pub fn write(buffer: []u8, table_node: u32, paragraph: u32) []u8 {
    const text = std.fmt.bufPrint(buffer, "{{\"table_node\":{d},\"paragraph\":{d}}}", .{ table_node, paragraph }) catch unreachable;
    @memset(buffer[text.len..], ' ');
    return buffer;
}

test "source table reply holds the largest numbers and leaves the rest blank" {
    const a = std.testing.allocator;
    const buffer = try reserve(a);
    defer a.free(buffer);
    const Reply = struct { table_node: u32, paragraph: u32 };
    for ([_]Reply{ .{ .table_node = std.math.maxInt(u32), .paragraph = std.math.maxInt(u32) }, .{ .table_node = 7, .paragraph = 0 } }) |expected| {
        const parsed = try std.json.parseFromSlice(Reply, a, write(buffer, expected.table_node, expected.paragraph), .{});
        defer parsed.deinit();
        try std.testing.expectEqual(expected, parsed.value);
    }
}
