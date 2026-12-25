//! Drawings and pictures end with fields that the version of the document decides.
//! A drawing that comes from another version gets the ending of this one.
const std = @import("std");
const Version = @import("../version.zig").Version;
const Fill = @import("../docinfo/fill.zig").Fill;
const picture_prefix: usize = 78;

fn append(out: *std.ArrayList(u8), a: std.mem.Allocator, comptime T: type, value: T) !void {
    var bytes: [@sizeOf(T)]u8 = undefined;
    std.mem.writeInt(T, &bytes, value, .little);
    try out.appendSlice(a, &bytes);
}

/// How transparent the fill is, the shadow, and the number of the drawing.
fn hasPaint(version: Version) bool {
    return version.raw >= 0x05000300;
}

/// `fill` was read from `payload`. Memory belongs to an arena.
pub fn drawing(a: std.mem.Allocator, payload: []u8, fill: Fill, from: Version, to: Version, instance: u32) ![]u8 {
    if (hasPaint(from) == hasPaint(to)) return payload;
    const known = switch (fill.data) {
        .unknown => return error.UnsupportedInsertFill,
        .known => |value| value,
    };
    const end = @intFromPtr(known.extra.ptr) - @intFromPtr(payload.ptr);
    if (!hasPaint(to)) return payload[0..end];
    if (known.extra.len != 0) return error.UnsupportedInsertFill;
    var out: std.ArrayList(u8) = .empty;
    try out.appendSlice(a, payload);
    try out.appendNTimes(a, 0, @popCount(fill.flags & 7));
    // No shadow.
    try out.appendNTimes(a, 0, 16);
    try append(&out, a, u32, instance);
    try out.appendNTimes(a, 0, 2);
    return out.items;
}

/// The size of the picture file, and how transparent the picture is.
fn sizeBytes(version: Version) usize {
    return if (version.raw >= 0x05010000) 9 else if (version.raw >= 0x05000304) 8 else 0;
}

pub fn picture(a: std.mem.Allocator, payload: []u8, from: Version, to: Version, instance: u32) ![]u8 {
    const Picture = @import("../body/shape_picture.zig").Picture;
    if (hasPaint(from) == hasPaint(to) and sizeBytes(from) == sizeBytes(to)) return payload;
    const value = try Picture.parse(payload, .interleaved, .base73);
    // Before the first of them a picture ends with its own number, and earlier with its source.
    if (!hasPaint(to)) return payload[0..@min(payload.len, if (to.raw >= 0x05000204) picture_prefix else 73)];
    var out: std.ArrayList(u8) = .empty;
    var size = [2]u32{ @bitCast(value.crop[2]), @bitCast(value.crop[3]) };
    if (hasPaint(from)) {
        var r: @import("../../binary/reader.zig").Reader = .{ .bytes = payload, .offset = picture_prefix };
        _ = try @import("../body/picture_effects.zig").Effects.read(&r);
        try out.appendSlice(a, payload[0..r.offset]);
        if (sizeBytes(from) != 0) size = .{ try r.readInt(u32), try r.readInt(u32) };
    } else {
        try out.appendSlice(a, payload[0..73]);
        try out.append(a, 0);
        try append(&out, a, u32, instance);
        // No effects.
        try append(&out, a, u32, 0);
    }
    if (sizeBytes(to) != 0) for (size) |side| try append(&out, a, u32, side);
    if (sizeBytes(to) == 9) try out.append(a, 0);
    return out.items;
}
