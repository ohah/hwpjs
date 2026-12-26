//! Edits that move whole objects of a section: a table that divides or joins the next one, an object
//! that turns, and objects that become one. Native adapters read and write the values.
const std = @import("std");
const affine = @import("../geometry/affine_row.zig");
pub const Matrix = affine.Matrix;
pub const identity: Matrix = .{ 1, 0, 0, 0, 1, 0 };
pub const Action = enum { table_divide, table_join, turn_by, turn_to, flip_horizontal, flip_vertical, group, ungroup };
/// An object of a new group and its place in the group.
pub const Member = struct { node: usize, x: i32, y: i32 };
pub const Request = struct {
    section: usize,
    action: Action,
    /// The table or the object. A new group stands where this member stood.
    node: usize,
    /// The first row of the second table, or degrees.
    value: i32 = 0,
    members: []const Member = &.{},
    revision: u64,
};
pub fn validate(request: Request) !void {
    if ((request.action == .group) != (request.members.len != 0) or request.members.len == 1 or request.members.len > 256) return error.InvalidSectionRewrite;
    switch (request.action) {
        .table_divide => if (request.value < 1) return error.InvalidTableDivision,
        .turn_by, .turn_to => if (request.value < -360 or request.value > 360) return error.InvalidSectionRewrite,
        else => if (request.value != 0) return error.InvalidSectionRewrite,
    }
    for (request.members, 0..) |member, index| {
        if (member.x < 0 or member.y < 0) return error.InvalidSectionRewrite;
        for (request.members[0..index]) |other| if (other.node == member.node) return error.InvalidSectionRewrite;
    }
    if (request.members.len != 0 and request.members[0].node != request.node) return error.InvalidSectionRewrite;
}

pub const RowCell = struct { row: u32, span: u32, height: u32 };
/// Merged cells give the height of the rows that have no cell of their own.
pub fn rowHeights(a: std.mem.Allocator, rows: u32, cells: []const RowCell) ![]u32 {
    const heights = try a.alloc(u32, rows);
    @memset(heights, 0);
    for (cells) |cell| {
        if (cell.span == 0 or cell.row >= rows or cell.span > rows - cell.row) return error.InvalidSourceTableGrid;
        if (cell.span == 1) heights[cell.row] = @max(heights[cell.row], cell.height);
    }
    for (cells) |cell| if (cell.span > 1) {
        var known: u64 = 0;
        var empty: u32 = 0;
        for (heights[cell.row..][0..cell.span]) |height| {
            known += height;
            empty += @intFromBool(height == 0);
        }
        if (empty == 0 or known >= cell.height) continue;
        for (heights[cell.row..][0..cell.span]) |*height| if (height.* == 0) {
            height.* = @intCast((cell.height - known) / empty);
        };
    };
    return heights;
}
pub fn sum(values: []const u32) !u32 {
    var result: u32 = 0;
    for (values) |value| result = try std.math.add(u32, result, value);
    return result;
}

pub const Align = enum { start, center, end };
/// The distance of a box that stands `at` inside another one, whose distance is known. Distances are
/// measured to the edge or the middle that the alignment names.
pub fn placed(alignment: Align, distance: i32, outer: i64, at: i64, inner: i64) !i32 {
    const move = switch (alignment) {
        .start => at,
        .center => at + @divTrunc(inner - outer, 2),
        .end => outer - at - inner,
    };
    return std.math.cast(i32, distance + move) orelse error.LimitExceeded;
}

/// Matrices act from the right: the scale first, then the rotation, then the translation.
pub const Shape = struct {
    angle: i32,
    flip: [2]bool,
    /// The upright box around the object, and the size that it has before it turns.
    box: [2]f64,
    size: [2]f64,
    translation: Matrix,
    rotation: Matrix,
};
pub const Turned = struct { angle: u16, flip: [2]bool, box: [2]u32, offset: [2]i32, translation: Matrix, rotation: Matrix };

/// Exact for right angles.
fn direction(angle: i32) [2]f64 {
    return switch (@mod(angle, 360)) {
        0 => .{ 1, 0 },
        90 => .{ 0, 1 },
        180 => .{ -1, 0 },
        270 => .{ 0, -1 },
        else => |degrees| blk: {
            const radians = std.math.degreesToRadians(@as(f64, @floatFromInt(degrees)));
            break :blk .{ @cos(radians), @sin(radians) };
        },
    };
}
/// The middle of the box stays where it is.
pub fn turn(shape: Shape, action: Action, value: i32) !Turned {
    if (shape.translation[0] != 1 or shape.translation[1] != 0 or shape.translation[3] != 0 or shape.translation[4] != 1) return error.UnsupportedObjectTransform;
    var flip = shape.flip;
    const mirrored = action == .flip_horizontal or action == .flip_vertical;
    const step: i32 = if (action == .turn_to) value - shape.angle else if (mirrored) 0 else value;
    const angle: u16 = @intCast(@mod(if (mirrored) -shape.angle else shape.angle + step, 360));
    const way = direction(step);
    var linear: [4]f64 = .{ way[0], -way[1], way[1], way[0] };
    if (action == .flip_horizontal) {
        linear[0] = -1;
        flip[0] = !flip[0];
    }
    if (action == .flip_vertical) {
        linear[3] = -1;
        flip[1] = !flip[1];
    }
    const now = direction(angle);
    var box: [2]u32 = undefined;
    var middle: [2]f64 = undefined;
    var offset: [2]i32 = undefined;
    for (0..2) |axis| {
        const span = @abs(shape.size[axis] * now[0]) + @abs(shape.size[1 - axis] * now[1]);
        box[axis] = std.math.lossyCast(u32, @round(span));
        middle[axis] = @as(f64, @floatFromInt(box[axis])) / 2;
        offset[axis] = std.math.lossyCast(i32, @round(middle[axis] - shape.size[axis] / 2));
    }
    const old = [2]f64{ shape.box[0] / 2, shape.box[1] / 2 };
    const around: Matrix = .{ linear[0], linear[1], middle[0] - linear[0] * old[0] - linear[1] * old[1], linear[2], linear[3], middle[1] - linear[2] * old[0] - linear[3] * old[1] };
    var rotation = try affine.multiply(around, try affine.multiply(shape.translation, shape.rotation));
    for (0..2) |axis| rotation[axis * 3 + 2] -= @floatFromInt(offset[axis]);
    // Many turns in a row add no error.
    for ([_]f64{ 1, -1 }) |across| for ([_]f64{ 1, -1 }) |down| {
        const exact = [4]f64{ now[0] * across, -now[1] * down, now[1] * across, now[0] * down };
        const places = [4]usize{ 0, 1, 3, 4 };
        for (places, exact) |place, number| {
            if (@abs(rotation[place] - number) > 1e-3) break;
        } else for (places, exact) |place, number| {
            rotation[place] = number + 0.0;
        }
    };
    return .{ .angle = angle, .flip = flip, .box = box, .offset = offset, .translation = moved(offset), .rotation = rotation };
}
pub fn moved(offset: [2]i32) Matrix {
    return .{ 1, 0, @floatFromInt(offset[0]), 0, 1, @floatFromInt(offset[1]) };
}

/// A scale and the rotation after it.
pub const Pair = [2]Matrix;
/// The matrix from the points of an object to its group.
pub fn compose(translation: Matrix, pairs: []const Pair) !Matrix {
    var result = translation;
    for (pairs) |pair| result = try affine.multiply(try affine.multiply(result, pair[1]), pair[0]);
    return result;
}
/// The upright box around an object of a size: left, top, right and bottom.
pub fn bounds(matrix: Matrix, size: [2]f64) ![4]f64 {
    var result = [4]f64{ std.math.inf(f64), std.math.inf(f64), -std.math.inf(f64), -std.math.inf(f64) };
    for ([_][2]f64{ .{ 0, 0 }, .{ size[0], 0 }, .{ size[0], size[1] }, .{ 0, size[1] } }) |corner| {
        const point = try affine.transformPoint(matrix, corner);
        for (0..2) |axis| {
            result[axis] = @min(result[axis], point[axis]);
            result[axis + 2] = @max(result[axis + 2], point[axis]);
        }
    }
    return result;
}
fn straight(matrix: Matrix) bool {
    return @abs(matrix[1]) < 1e-9 and @abs(matrix[3]) < 1e-9;
}
/// The matrices of an object that leaves its group. `pairs` begins with the pair of the group.
/// The result replaces the first two pairs and the translation.
pub fn leave(translation: Matrix, pairs: []const Pair, origin: [2]f64) !struct { translation: Matrix, pair: Pair } {
    if (pairs.len < 2) return error.UnsupportedObjectTransform;
    const group = pairs[0];
    const own = pairs[1];
    var pair: Pair = undefined;
    if (straight(own[1]) and own[1][0] > 0 and own[1][4] > 0) {
        pair = .{ try affine.multiply(group[0], try affine.multiply(own[1], own[0])), group[1] };
    } else {
        const wide = group[0][0];
        if (!straight(group[1]) or !straight(group[0]) or wide == 0 or @abs(wide - group[0][4]) > 1e-3 * @abs(wide)) return error.UnsupportedObjectTransform;
        const scale: Matrix = .{ wide, 0, 0, 0, group[0][4], 0 };
        const back: Matrix = .{ 1 / wide, 0, 0, 0, 1 / group[0][4], 0 };
        pair = .{ try affine.multiply(scale, own[0]), try affine.multiply(group[1], try affine.multiply(group[0], try affine.multiply(own[1], back))) };
    }
    var rest = translation;
    for (0..2) |axis| rest[axis * 3 + 2] -= origin[axis];
    // An object that did not turn keeps its place in the scale, as a new one does.
    if (pairs.len == 2 and std.meta.eql(pair[1], identity)) {
        for ([_]usize{ 2, 5 }) |place| pair[0][place] += rest[place];
        rest = identity;
    }
    return .{ .translation = rest, .pair = pair };
}

test "a turned object keeps its middle and comes back exactly" {
    const start: Shape = .{ .angle = 0, .flip = .{ false, false }, .box = .{ 8504, 17008 }, .size = .{ 8504, 17008 }, .translation = identity, .rotation = identity };
    // The values of a shape that Hancom Office turned by 30 degrees.
    const turned = try turn(start, .turn_by, 30);
    try std.testing.expectEqual([2]u32{ 15869, 18981 }, turned.box);
    try std.testing.expectEqual([2]i32{ 3683, 987 }, turned.offset);
    for ([_]f64{ 0.866025, -0.5, 4821.661621, 0.5, 0.866025, -986.676575 }, turned.rotation) |expected, actual| try std.testing.expectApproxEqAbs(expected, actual, 1.5);
    const again: Shape = .{ .angle = turned.angle, .flip = turned.flip, .box = .{ 15869, 18981 }, .size = start.size, .translation = turned.translation, .rotation = turned.rotation };
    const back = try turn(again, .turn_to, 0);
    try std.testing.expectEqual([2]u32{ 8504, 17008 }, back.box);
    try std.testing.expectEqual(@as(f64, 1), back.rotation[0]);
    try std.testing.expectApproxEqAbs(@as(f64, 0), back.rotation[2], 1);
    const mirror = try turn(again, .flip_horizontal, 0);
    try std.testing.expectEqual(@as(u16, 330), mirror.angle);
    try std.testing.expect(mirror.flip[0] and !mirror.flip[1]);
}
test "an object that leaves a scaled group shows the same box" {
    const pairs = [_]Pair{ .{ .{ 0.9, 0, 0, 0, 0.9, 0 }, identity }, .{ .{ 0.5, 0, 310, 0, 0.5, 0 }, identity } };
    const place = moved(.{ 100, 200 });
    const box = try bounds(try compose(place, &pairs), .{ 1000, 400 });
    const alone = try leave(place, &pairs, .{ box[0], box[1] });
    const after = try bounds(try compose(alone.translation, &.{alone.pair}), .{ 1000, 400 });
    for (0..2) |axis| {
        try std.testing.expectApproxEqAbs(@as(f64, 0), after[axis], 1e-6);
        try std.testing.expectApproxEqAbs(box[axis + 2] - box[axis], after[axis + 2], 1e-6);
    }
}
