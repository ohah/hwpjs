//! The line of a curve as points. A curve goes smoothly through its points, and one with a straight
//! part goes straight from point to point, as the drawings of a group are shown.
const std = @import("std");

const max_points = 4096;

/// The caller owns the result. `smooth` has one value for each part between two points.
pub fn read(a: std.mem.Allocator, points: []const [2]f64, smooth: []const bool) ![][2]f64 {
    if (points.len != smooth.len + 1 or points.len > max_points) return error.InvalidCurveLine;
    const spline = points.len > 2 and std.mem.indexOfScalar(bool, smooth, false) == null;
    if (!spline) return a.dupe([2]f64, points);
    const steps = std.math.clamp((max_points - 1) / smooth.len, 1, 16);
    const closed = std.meta.eql(points[0], points[points.len - 1]) and points.len > 3;
    const out = try a.alloc([2]f64, smooth.len * steps + 1);
    out[0] = points[0];
    for (smooth, 0..) |_, part| {
        const before = if (part > 0) points[part - 1] else if (closed) points[points.len - 2] else points[0];
        const from = points[part];
        const to = points[part + 1];
        const after = if (part + 2 < points.len) points[part + 2] else if (closed) points[1] else to;
        for (out[part * steps + 1 ..][0..steps], 1..) |*point, step| {
            const t = @as(f64, @floatFromInt(step)) / @as(f64, @floatFromInt(steps));
            const u = 1 - t;
            for (point, before, from, to, after) |*axis, b, p, q, n|
                axis.* = u * u * u * p + 3 * u * u * t * (p + (q - b) / 6) + 3 * u * t * t * (q - (n - p) / 6) + t * t * t * q;
        }
        // The points of the file stay what they are.
        out[(part + 1) * steps] = to;
    }
    return out;
}

test "a curve goes through its points, and one with a straight part keeps them" {
    const t = std.testing;
    const points = [_][2]f64{ .{ 0, 10 }, .{ 10, 0 }, .{ 20, 10 } };
    const line = try read(t.allocator, &points, &.{ true, true });
    defer t.allocator.free(line);
    try t.expectEqual(points[0], line[0]);
    try t.expectEqual(points[1], line[line.len / 2]);
    try t.expectEqual(points[2], line[line.len - 1]);
    const straight = try read(t.allocator, &points, &.{ true, false });
    defer t.allocator.free(straight);
    try t.expectEqualDeep(@as([]const [2]f64, &points), straight);
    try t.expectError(error.InvalidCurveLine, read(t.allocator, &points, &.{true}));
}
