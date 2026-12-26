//! The mark that stands at every letter of an emphasised text.
const std = @import("std");

/// In the order of the numbers of HWP.
pub const Mark = enum(u4) { none, dot_above, ring_above, caron, tilde, side, colon, grave_accent, acute_accent, circumflex, macron, hook_above, dot_below };
pub const Row = struct { id: u32, mark: Mark };

pub fn hwp5(raw: u4) Mark {
    return std.enums.fromInt(Mark, raw) orelse .none;
}
/// Unknown names show no mark.
pub fn hwpx(name: []const u8) Mark {
    var lower: [16]u8 = undefined;
    if (name.len > lower.len) return .none;
    return std.meta.stringToEnum(Mark, std.ascii.lowerString(&lower, name)) orelse .none;
}

test "emphasis marks have the numbers of HWP and the names of HWPX" {
    try std.testing.expectEqual(Mark.caron, hwp5(3));
    try std.testing.expectEqual(Mark.none, hwp5(15));
    try std.testing.expectEqual(Mark.tilde, hwpx("TILDE"));
    try std.testing.expectEqual(Mark.none, hwpx("A_NAME_FROM_LATER_ON"));
}
