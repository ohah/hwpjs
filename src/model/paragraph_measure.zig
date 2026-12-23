//! 문단 여백과 비율이 아닌 줄 간격의 저장 단위.
//!
//! 두 형식 모두 실제 거리(HWPUNIT)의 두 배를 저장한다. 홀수는 거리가 아니라 글자 크기에 대한
//! 비율이며 (값 - 1) / 2가 그 비율이다(100이 한 글자). HWPX의 HwpUnitChar 분기는 같은 값을
//! 단위와 함께 풀어 적는다. 근거는 docs/paragraph-measure-units.md에 있다.
const std = @import("std");

pub const half_unit = "half-HWPUNIT";
pub const relative_unit = "character-relative";

pub fn unitName(value: i64) []const u8 {
    return if (@rem(value, 2) == 0) half_unit else relative_unit;
}

/// HWPX의 HwpUnitChar 분기에 적을 값과 단위.
pub const Explicit = struct { value: i32, unit: []const u8 };
pub fn explicit(value: i32) Explicit {
    return if (@rem(value, 2) == 0)
        .{ .value = @divExact(value, 2), .unit = "HWPUNIT" }
    else
        .{ .value = @divFloor(value, 2), .unit = "CHAR" };
}

test "paragraph measures split into a distance or a character ratio" {
    const cases = [_]struct { i32, i32, []const u8 }{
        .{ 0, 0, "HWPUNIT" },
        .{ 2000, 1000, "HWPUNIT" },
        .{ -5240, -2620, "HWPUNIT" },
        // 한글이 저장한 문서에서 확인한 짝이다.
        .{ 201, 100, "CHAR" },
        .{ -1579, -790, "CHAR" },
        .{ -519, -260, "CHAR" },
        .{ std.math.minInt(i32), std.math.minInt(i32) / 2, "HWPUNIT" },
        .{ std.math.maxInt(i32), (std.math.maxInt(i32) - 1) / 2, "CHAR" },
    };
    for (cases) |case| {
        const result = explicit(case[0]);
        try std.testing.expectEqual(case[1], result.value);
        try std.testing.expectEqualStrings(case[2], result.unit);
        try std.testing.expectEqualStrings(if (std.mem.eql(u8, case[2], "CHAR")) relative_unit else half_unit, unitName(case[0]));
    }
}
