//! The line of an arc as points. An arc goes a quarter around its center, from one axis to the
//! other, so everything that draws, measures or picks a polygon can take it too.
const std = @import("std");

/// How the ends are joined, in the order of the numbers in HWP5.
pub const Kind = enum(u8) { normal, pie, chord };
const steps = 24;
pub const Buffer = [steps + 3][2]f64;

pub fn read(kind: Kind, center: [2]f64, first: [2]f64, second: [2]f64, buffer: *Buffer) []const [2]f64 {
    for (buffer[0 .. steps + 1], 0..) |*point, step| {
        const angle = std.math.pi / 2.0 * @as(f64, @floatFromInt(step)) / steps;
        for (point, center, first, second) |*axis, c, one, other| axis.* = c + @cos(angle) * (one - c) + @sin(angle) * (other - c);
    }
    // The ends are the points of the file, not what a cosine leaves of them.
    buffer[0] = first;
    buffer[steps] = second;
    switch (kind) {
        .normal => return buffer[0 .. steps + 1],
        .pie => {
            buffer[steps + 1] = center;
            buffer[steps + 2] = first;
            return buffer;
        },
        .chord => {
            buffer[steps + 1] = first;
            return buffer[0 .. steps + 2];
        },
    }
}

test "an arc keeps its ends and stays on its ellipse" {
    const t = std.testing;
    var buffer: Buffer = undefined;
    const line = read(.normal, .{ 0, 0 }, .{ 0, 9645 }, .{ 11411, 0 }, &buffer);
    try t.expectEqual([2]f64{ 0, 9645 }, line[0]);
    try t.expectEqual([2]f64{ 11411, 0 }, line[line.len - 1]);
    for (line) |point| try t.expectApproxEqAbs(1, std.math.hypot(point[0] / 11411, point[1] / 9645), 1e-9);
    const pie = read(.pie, .{ 5, 5 }, .{ 5, 0 }, .{ 0, 5 }, &buffer);
    try t.expectEqual([2]f64{ 5, 5 }, pie[pie.len - 2]);
    try t.expectEqual(pie[0], pie[pie.len - 1]);
    const chord = read(.chord, .{ 5, 5 }, .{ 5, 0 }, .{ 0, 5 }, &buffer);
    try t.expectEqual(chord[0], chord[chord.len - 1]);
}
