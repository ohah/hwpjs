//! Border and fill references of the current HWP5 paragraph shapes. The fills
//! themselves come from the existing BORDER_FILL source query.
const std = @import("std");
const info = @import("../docinfo/reader.zig");

pub const Shape = struct {
    id: u32,
    border_fill_id: u16,
    /// left, right, top, bottom in HWPUNIT.
    offsets: [4]i16,
    connect: bool,
    ignore_margin: bool,
};
const connect_mask: u32 = 1 << 28;
const ignore_margin_mask: u32 = 1 << 29;

/// The same of the current character shapes. A border of theirs has no offsets.
pub fn readCharacters(a: std.mem.Allocator, bytes: []const u8, version: @import("../version.zig").Version) ![]Shape {
    var output: std.ArrayList(Shape) = .empty;
    defer output.deinit(a);
    var iterator = try info.Iterator.init(bytes, version, .{});
    var id: u32 = 0;
    while (try iterator.next()) |record| {
        if (record.value != .char_shape) continue;
        defer id += 1;
        if (id >= 100_000) return error.LimitExceeded;
        const reference = record.value.char_shape.border_fill_id orelse continue;
        if (reference == 0) continue;
        try output.append(a, .{ .id = id, .border_fill_id = reference, .offsets = @splat(0), .connect = false, .ignore_margin = false });
    }
    return output.toOwnedSlice(a);
}

pub fn read(a: std.mem.Allocator, bytes: []const u8, version: @import("../version.zig").Version) ![]Shape {
    var output: std.ArrayList(Shape) = .empty;
    defer output.deinit(a);
    var iterator = try info.Iterator.init(bytes, version, .{});
    var id: u32 = 0;
    while (try iterator.next()) |record| {
        if (record.value != .para_shape) continue;
        defer id += 1;
        if (id >= 100_000) return error.LimitExceeded;
        const shape = record.value.para_shape;
        if (shape.border_fill_id == 0) continue;
        try output.append(a, .{
            .id = id,
            .border_fill_id = shape.border_fill_id,
            .offsets = shape.border_spacing,
            .connect = shape.attributes & connect_mask != 0,
            .ignore_margin = shape.attributes & ignore_margin_mask != 0,
        });
    }
    return output.toOwnedSlice(a);
}

test "HWP5 paragraph border sources read the reference offsets and both flags" {
    const a = std.testing.allocator;
    var bytes: [92]u8 = @splat(0);
    for ([_]usize{ 0, 46 }) |start| std.mem.writeInt(u32, bytes[start..][0..4], 25 | (1 << 10) | (42 << 20), .little);
    std.mem.writeInt(u32, bytes[50..54], connect_mask | ignore_margin_mask, .little);
    std.mem.writeInt(u16, bytes[82..84], 4, .little);
    for ([_]i16{ 1, -2, 1133, 5 }, 0..) |value, i| std.mem.writeInt(i16, bytes[84 + i * 2 ..][0..2], value, .little);
    const shapes = try read(a, &bytes, .{ .raw = 0x05000100 });
    defer a.free(shapes);
    try std.testing.expectEqualDeep(&[_]Shape{.{ .id = 1, .border_fill_id = 4, .offsets = .{ 1, -2, 1133, 5 }, .connect = true, .ignore_margin = true }}, shapes);
}
