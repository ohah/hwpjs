//! 그림자 field의 sparse intent만 소유합니다. 원본 상태와 기본값을 혼합하지 않습니다.
const std = @import("std");
pub const Kind = enum(u2) { none, drop, continuous };
pub const Patch = struct { kind: ?Kind = null, offset_x: ?i32 = null, offset_y: ?i32 = null, color: ?u32 = null };
pub const Value = struct { kind_raw: u2, offset_x: i32, offset_y: i32, color_raw: u32 };
/// A shadow that is drawn: how far it falls, in percent of the letter, and its color as 0xRRGGBB.
pub const Shown = struct { kind: Kind, offset_x: i32, offset_y: i32, color: u32 };
pub const Row = struct { id: u32, kind: Kind, offsetX: i32, offsetY: i32, color: u32 };
pub fn row(id: u32, value: Shown) Row {
    return .{ .id = id, .kind = value.kind, .offsetX = value.offset_x, .offsetY = value.offset_y, .color = value.color };
}
/// Null for a letter without a shadow and for one that is not understood.
pub fn shown(value: ?Value) ?Shown {
    const current = value orelse return null;
    if (current.color_raw > 0xffffff) return null;
    return shownPatch(.{ .kind = switch (current.kind_raw) {
        1 => .drop,
        2 => .continuous,
        else => return null,
    }, .offset_x = current.offset_x, .offset_y = current.offset_y, .color = @import("rgb_color.zig").hwp5(current.color_raw) });
}
pub fn shownPatch(value: Patch) ?Shown {
    if (!complete(value) or value.kind.? == .none) return null;
    return .{ .kind = value.kind.?, .offset_x = value.offset_x.?, .offset_y = value.offset_y.?, .color = value.color.? };
}
pub fn has(patch: Patch) bool {
    return patch.kind != null or patch.offset_x != null or patch.offset_y != null or patch.color != null;
}
pub fn validate(patch: Patch) !void {
    for ([_]?i32{ patch.offset_x, patch.offset_y }) |value| if (value) |v| if (v < -100 or v > 100) return error.InvalidCharacterShadowOffset;
    if (patch.color) |value| try @import("rgb_color.zig").validate(value);
}
pub fn merge(before: Patch, requested: Patch) Patch {
    var result = before;
    inline for (@import("../reflection.zig").fields(Patch)) |field| if (@field(requested, field.name)) |value| {
        @field(result, field.name) = value;
    };
    return result;
}
pub fn complete(patch: Patch) bool {
    return patch.kind != null and patch.offset_x != null and patch.offset_y != null and patch.color != null;
}
pub fn matches(value: ?Value, patch: Patch) bool {
    if (!has(patch)) return true;
    const current = value orelse return false;
    if (current.kind_raw == 3) return false;
    return (patch.kind == null or @backingInt(patch.kind.?) == current.kind_raw) and (patch.offset_x == null or patch.offset_x.? == current.offset_x) and (patch.offset_y == null or patch.offset_y.? == current.offset_y) and (patch.color == null or (current.color_raw <= 0xffffff and patch.color.? == @import("rgb_color.zig").hwp5(current.color_raw)));
}

test "a shadow is shown only with a known kind, both offsets and a color" {
    const value: Value = .{ .kind_raw = 1, .offset_x = 10, .offset_y = -10, .color_raw = 0x00c0b2a1 };
    const expected: Shown = .{ .kind = .drop, .offset_x = 10, .offset_y = -10, .color = 0xa1b2c0 };
    try std.testing.expectEqual(@as(?Shown, expected), shown(value));
    var changed = value;
    changed.kind_raw = 2;
    try std.testing.expectEqual(Kind.continuous, shown(changed).?.kind);
    for ([_]u2{ 0, 3 }) |kind| {
        changed.kind_raw = kind;
        try std.testing.expect(shown(changed) == null);
    }
    changed = value;
    changed.color_raw = 0xffffffff;
    try std.testing.expect(shown(changed) == null);
    try std.testing.expect(shown(null) == null);
    try std.testing.expect(shownPatch(.{ .kind = .drop, .offset_x = 1, .offset_y = 1 }) == null);
    try std.testing.expect(shownPatch(.{ .kind = .none, .offset_x = 1, .offset_y = 1, .color = 0 }) == null);
}
