//! What the lines across a cell are, and the two codecs of it. A bent diagonal goes level in the
//! middle of the cell, and a centre line divides the cell into equal halves.
const std = @import("std");
pub const Directions = enum { none, rising, falling, cross, rising_bent, falling_bent, cross_bent, center_horizontal, center_vertical, center_cross };

/// Bits 2-4 rising, 5-7 falling, 8-9 which of both bend, 10 falling bends, 11-12 turned around,
/// 13 centre line. Hancom Office draws the diagonal whenever the middle one of its three bits is
/// set, and nothing for the others or for a turn.
pub const hwp5_mask: u16 = 0x3ffc;
const middle = 2;
const center: u16 = 1 << 13;
const bent = [2]u16{ 1 << 8, 1 << 9 };
const falling_bent: u16 = 1 << 10;

pub fn fromHwp5(attributes: u16) ?Directions {
    if (attributes & ~(hwp5_mask | 3) != 0) return null;
    const bends = attributes & (bent[0] | bent[1]);
    if (attributes & center != 0) {
        if (bends != 0 and attributes & falling_bent == 0) return .center_horizontal;
        return if (bends == 0 and attributes & falling_bent != 0) .center_vertical else .center_cross;
    }
    return drawn((attributes >> 2) & middle != 0, (attributes >> 5) & middle != 0, bends != 0, (attributes & (bent[0] | bent[1] | falling_bent)) != 0);
}
/// One pair of bits tells which diagonal bends, but a bend belongs to the only one there is.
fn drawn(rising: bool, falling: bool, rising_bends: bool, falling_bends: bool) Directions {
    if (rising and falling) return if (rising_bends or falling_bends) .cross_bent else .cross;
    if (rising) return if (rising_bends) .rising_bent else .rising;
    if (falling) return if (falling_bends) .falling_bent else .falling;
    return .none;
}

pub fn hwp5Bits(directions: Directions) u16 {
    return switch (directions) {
        .none => 0,
        .rising => 0x0008,
        .falling => 0x0040,
        .cross => 0x0048,
        .rising_bent => 0x0008 | bent[0],
        .falling_bent => 0x0040 | bent[1],
        .cross_bent => 0x0048 | bent[0] | bent[1],
        .center_horizontal => center | bent[0] | bent[1],
        .center_vertical => center | falling_bent,
        .center_cross => center | bent[0] | bent[1] | falling_bent,
    };
}

pub fn writeHwp5(attributes: u16, directions: Directions) !u16 {
    const now = fromHwp5(attributes) orelse return error.UnsupportedHwp5DiagonalDirections;
    // 3D and shadow stay, and so do the bits of a line that does not change.
    return if (now == directions) attributes else (attributes & ~hwp5_mask) | hwp5Bits(directions);
}

/// The values that HWPX spreads over two elements and the resource itself.
pub const Hwpx = struct {
    slash: bool = false,
    slash_crooked: []const u8 = "0",
    back_slash: bool = false,
    back_slash_crooked: []const u8 = "0",
    center_line: []const u8 = "NONE",
};
/// Hancom Office gives the bits of HWP on as they are, so `Crooked` of the slash is 0 to 3.
/// It names a centre line by how it divides: VERTICAL puts one half above the other.
pub fn hwpx(directions: Directions) Hwpx {
    return switch (directions) {
        .none => .{},
        .rising => .{ .slash = true },
        .falling => .{ .back_slash = true },
        .cross => .{ .slash = true, .back_slash = true },
        .rising_bent => .{ .slash = true, .slash_crooked = "1" },
        .falling_bent => .{ .back_slash = true, .slash_crooked = "2" },
        .cross_bent => .{ .slash = true, .back_slash = true, .slash_crooked = "3" },
        .center_horizontal => .{ .center_line = "VERTICAL", .slash_crooked = "3" },
        .center_vertical => .{ .center_line = "HORIZONTAL", .back_slash_crooked = "1" },
        .center_cross => .{ .center_line = "CROSS", .slash_crooked = "3", .back_slash_crooked = "1" },
    };
}
/// Null for a value that the format does not have. Without `type` there is no line.
pub fn fromHwpx(center_line: ?[]const u8, slash: ?[]const u8, slash_crooked: ?[]const u8, back_slash: ?[]const u8, back_slash_crooked: ?[]const u8) ?Directions {
    const line = std.meta.stringToEnum(enum { NONE, VERTICAL, HORIZONTAL, CROSS }, center_line orelse "NONE") orelse return null;
    const rising = shape(slash) orelse return null;
    const falling = shape(back_slash) orelse return null;
    const slash_bends = flag(slash_crooked) orelse return null;
    const falling_bends = flag(back_slash_crooked) orelse return null;
    return switch (line) {
        .NONE => drawn(rising, falling, slash_bends, slash_bends or falling_bends),
        .VERTICAL => .center_horizontal,
        .HORIZONTAL => .center_vertical,
        .CROSS => .center_cross,
    };
}
fn shape(value: ?[]const u8) ?bool {
    const kind = std.meta.stringToEnum(enum { NONE, CENTER, CENTER_BELOW, CENTER_ABOVE, ALL }, value orelse "NONE") orelse return null;
    return kind != .NONE;
}
fn flag(value: ?[]const u8) ?bool {
    const text = value orelse return false;
    if (std.mem.eql(u8, text, "true") or std.mem.eql(u8, text, "false")) return text[0] == 't';
    if (text.len != 1 or text[0] < '0' or text[0] > '3') return null;
    return text[0] != '0';
}

test "both codecs give every line across a cell back" {
    for (std.enums.values(Directions)) |to| {
        try std.testing.expectEqual(to, fromHwp5(hwp5Bits(to) | 3).?);
        const v = hwpx(to);
        try std.testing.expectEqual(to, fromHwpx(v.center_line, if (v.slash) "CENTER" else "NONE", v.slash_crooked, if (v.back_slash) "CENTER" else "NONE", v.back_slash_crooked).?);
        for (std.enums.values(Directions)) |from| try std.testing.expectEqual(to, fromHwp5(try writeHwp5(hwp5Bits(from) | 1, to)).?);
    }
    // Only the middle bit of a shape draws; a turned shape draws the same.
    try std.testing.expectEqual(Directions.none, fromHwp5(0x0004 | 0x0800).?);
    try std.testing.expectEqual(Directions.cross, fromHwp5(0x001c | 0x00e0 | 0x1800).?);
    try std.testing.expectEqual(@as(u16, 0x1804), try writeHwp5(0x1804, .none));
    try std.testing.expectEqual(@as(?Directions, null), fromHwp5(0x4000));
    try std.testing.expectEqual(Directions.falling_bent, fromHwpx("NONE", "NONE", "2", "CENTER", "0").?);
    try std.testing.expectEqual(Directions.none, fromHwpx(null, null, null, null, null).?);
    try std.testing.expectEqual(@as(?Directions, null), fromHwpx("BOTH", "NONE", "0", "NONE", "0"));
}
