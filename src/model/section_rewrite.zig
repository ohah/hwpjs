//! Edits that move whole objects of a section: a table that divides or joins the next one, an object
//! that turns, and objects that become one. Native adapters read and write the values.
const std = @import("std");
const affine = @import("../geometry/affine_row.zig");
pub const Matrix = affine.Matrix;
pub const identity: Matrix = .{ 1, 0, 0, 0, 1, 0 };
pub const Action = enum { table_divide, table_join, turn_by, turn_to, flip_horizontal, flip_vertical, group, ungroup, place, resize, table_flip_rows, table_flip_columns, table_transpose, table_size, table_line, picture_look, shadow, fix_size, lock, line_look, fill, flow, stand, margins, caption, number_kind, drop_cap, points, shift, part_remove };
/// An object of a new group and its place in the group.
pub const Member = struct { node: usize, x: i32, y: i32 };
pub const Request = struct {
    section: usize,
    action: Action,
    /// The table or the object. A new group stands where this member stood.
    node: usize,
    /// The first row of the second table, degrees, or how far a line between columns moves.
    value: i32 = 0,
    members: []const Member = &.{},
    /// An object inside the group `node` that the edit is for.
    inside: ?usize = null,
    /// The points of a polygon or a curve from the corner of the new box, and 1 where a curve goes on
    /// to the next point.
    points: []const [3]i32 = &.{},
    /// The new size of an object before it turns, the width of its line, the margins above and below it,
    /// or in `width` the column behind the line that moves.
    width: u32 = 0,
    height: u32 = 0,
    /// The new distances of a floating object, the side that a new size leaves alone (0 is the start,
    /// 1 the middle and 2 the end), the brightness and the contrast of a picture, the distances of a
    /// shadow, the margins to the left and the right, or the rows from `x` to `y` in which a line moves.
    x: i32 = 0,
    y: i32 = 0,
    /// Of a shadow, a line or a fill, as 0xRRGGBB.
    color: u32 = 0,
    /// Of the lines of a pattern, or where a gradient ends.
    second: u32 = 0,
    revision: u64,
};
pub fn validate(request: Request) !void {
    if ((request.action == .group) != (request.members.len != 0) or request.members.len == 1 or request.members.len > 256) return error.InvalidSectionRewrite;
    switch (request.action) {
        .table_divide => if (request.value < 1) return error.InvalidTableDivision,
        .turn_by, .turn_to => if (request.value < -360 or request.value > 360) return error.InvalidSectionRewrite,
        // The effects of a picture, and the kinds of a shadow.
        .picture_look => if (request.value < 0 or request.value > 2 or @abs(request.x) > 100 or @abs(request.y) > 100) return error.InvalidSectionRewrite,
        // Beside the text, above and below it, behind it or in front of it.
        .flow => if (request.value < 0 or request.value > 3) return error.InvalidSectionRewrite,
        // None, solid, dots, dashes, and dashes with one or two dots.
        .line_look => if (request.value < 0 or request.value > 5 or request.color > 0xffffff) return error.InvalidSectionRewrite,
        .fill => if (request.value < 0 or request.value > 11 or @max(request.color, request.second) > 0xffffff or request.width >= 360 or @min(request.x, request.y) < 0 or @max(request.x, request.y) > 100) return error.InvalidSectionRewrite,
        .margins => if (request.x < 0 or request.y < 0 or @max(request.x, request.y) > std.math.maxInt(i16) or @max(request.width, request.height) > std.math.maxInt(i16)) return error.InvalidSectionRewrite,
        // On the left, on the right, above or below. The gap is `x`, and `y` is 1 for a caption that takes
        // the margins too.
        .caption => if (request.value < 0 or request.value > 3 or request.x < 0 or request.x > std.math.maxInt(i16) or request.y < 0 or request.y > 1 or request.width > std.math.maxInt(i32)) return error.InvalidSectionRewrite,
        // Nothing, pictures, tables or formulas.
        .number_kind => if (request.value < 0 or request.value > 3) return error.InvalidSectionRewrite,
        // None, two lines, three lines, or in the margin.
        .drop_cap => if (request.value < 0 or request.value > 3) return error.InvalidSectionRewrite,
        .points => try validatePoints(request),
        .table_line => if (request.value == 0 or request.x < 0 or request.y <= request.x or request.width == 0 or request.height != 0) return error.InvalidTableLine,
        .stand, .fix_size, .lock => if (request.value < 0 or request.value > 1) return error.InvalidSectionRewrite,
        .shadow => if (request.value < 0 or request.value > 8 or request.color > 0xffffff) return error.InvalidSectionRewrite,
        else => if (request.value != 0) return error.InvalidSectionRewrite,
    }
    for (request.members, 0..) |member, index| {
        if (member.x < 0 or member.y < 0) return error.InvalidSectionRewrite;
        for (request.members[0..index]) |other| if (other.node == member.node) return error.InvalidSectionRewrite;
    }
    if (request.members.len != 0 and request.members[0].node != request.node) return error.InvalidSectionRewrite;
    switch (request.action) {
        .margins, .line_look, .caption, .points, .table_line, .fill => {},
        .shift => if (@max(request.width, request.height) > std.math.maxInt(i32)) return error.InvalidSectionRewrite,
        else => if ((request.action == .resize or request.action == .table_size) != (request.width != 0 or request.height != 0)) return error.InvalidSectionRewrite,
    }
    if ((request.action == .points) != (request.points.len != 0)) return error.InvalidSectionRewrite;
    if (request.inside != null) switch (request.action) {
        .line_look, .fill, .shadow, .picture_look, .shift, .part_remove => {},
        else => return error.InvalidSectionRewrite,
    } else if (request.action == .shift or request.action == .part_remove) return error.InvalidSectionRewrite;
    if (request.action == .resize and (request.x < 0 or request.x > 2 or request.y < 0 or request.y > 2 or @max(request.width, request.height) > std.math.maxInt(i32))) return error.InvalidSectionRewrite;
}

pub const Gradient = enum { LINEAR, RADIAL, CONICAL, SQUARE };
pub const Hatch = @import("border_fill_patch.zig").Hatch;
/// A fill is none (0), one color (1), a pattern (2 to 7) or a gradient (8 to 11), whose angle is the
/// width and whose middle is `x` and `y` in hundredths.
pub const Fill = union(enum) { none, solid, hatch: Hatch, gradient: Gradient };
pub fn fillOf(value: i32) Fill {
    if (value <= 0) return .none;
    if (value == 1) return .solid;
    return if (value < 8) .{ .hatch = @enumFromInt(value - 2) } else .{ .gradient = @enumFromInt(value - 8) };
}
/// How soon a new gradient goes from one color to the other.
pub const gradient_step = 100;

pub const max_points = 1024;
/// The points reach every side of their box, because moves and sizes are measured by it.
fn validatePoints(request: Request) !void {
    const invalid = error.InvalidSectionRewrite;
    if (request.points.len > max_points) return error.LimitExceeded;
    if (request.points.len < 2 or request.width == 0 or request.height == 0 or @max(request.width, request.height) > std.math.maxInt(i32)) return invalid;
    const size = [2]i32{ @intCast(request.width), @intCast(request.height) };
    for (0..2) |axis| {
        var least: i32 = std.math.maxInt(i32);
        var most: i32 = 0;
        for (request.points) |point| {
            if (point[axis] < 0 or point[2] < 0 or point[2] > 1) return invalid;
            least = @min(least, point[axis]);
            most = @max(most, point[axis]);
        }
        if (least != 0 or most != size[axis]) return invalid;
    }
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

pub const Place = struct { row: u32, column: u32, row_span: u32, column_span: u32, width: u32, height: u32 };
/// Where the cells of a table go when its rows or columns change ends or trade places.
pub const Flip = struct {
    action: Action,
    rows: u32,
    columns: u32,
    /// New sizes when rows become columns: the table keeps its width, and every row has one height.
    widths: []const u32 = &.{},
    row_height: u32 = 0,
    height: ?u32 = null,

    pub fn place(self: Flip, cell: Place) Place {
        var next = cell;
        switch (self.action) {
            .table_flip_rows => next.row = self.rows - cell.row - cell.row_span,
            .table_flip_columns => next.column = self.columns - cell.column - cell.column_span,
            else => {
                next = .{ .row = cell.column, .column = cell.row, .row_span = cell.column_span, .column_span = cell.row_span, .width = 0, .height = self.row_height * cell.column_span };
                for (self.widths[next.column..][0..next.column_span]) |width| next.width += width;
            },
        }
        return next;
    }
};
pub fn flipTable(a: std.mem.Allocator, action: Action, size: [2]u32, width: u32, heights: []const u32) !Flip {
    if (action != .table_transpose) return .{ .action = action, .rows = size[0], .columns = size[1] };
    const widths = try a.alloc(u32, size[0]);
    for (widths, 0..) |*value, index| value.* = @intCast(@as(u64, width) * (index + 1) / size[0] - @as(u64, width) * index / size[0]);
    const row_height = std.mem.max(u32, heights);
    return .{ .action = action, .rows = size[1], .columns = size[0], .widths = widths, .row_height = row_height, .height = try std.math.mul(u32, row_height, size[1]) };
}

/// Moves a line between columns in some rows only. All rows share the lines of a table, so its columns
/// are counted anew: the other cells cover the new column, and a line that no cell ends at goes.
/// Merged cells at the line go along as a whole. Changes `cells` and returns the number of columns.
pub fn moveLine(a: std.mem.Allocator, cells: []Place, columns: u32, line: u32, between: [2]u32, distance: i32) !u32 {
    if (line == 0 or line >= columns) return error.InvalidTableLine;
    const edges = try a.alloc(i64, columns + 1);
    @memset(edges, 0);
    for (1..edges.len) |column| {
        edges[column] = edges[column - 1];
        for (cells) |cell| if (cell.column + cell.column_span == column) {
            edges[column] = @max(edges[column], edges[cell.column] + cell.width);
        };
    }
    var rows = between;
    var found = false;
    var grown = true;
    while (grown) {
        grown = false;
        for (cells) |cell| {
            const end = cell.row + cell.row_span;
            if (cell.column != line and cell.column + cell.column_span != line) continue;
            if (cell.row >= rows[1] or end <= rows[0]) continue;
            found = true;
            if (cell.row >= rows[0] and end <= rows[1]) continue;
            rows = .{ @min(rows[0], cell.row), @max(rows[1], end) };
            grown = true;
        }
    }
    if (!found) return error.InvalidTableLine;
    const sides = try a.alloc([2]i64, cells.len);
    var marks: std.ArrayList(i64) = .empty;
    for (sides, cells) |*side, cell| {
        const ends = [2]u32{ cell.column, cell.column + cell.column_span };
        for (side, ends) |*value, column| {
            value.* = edges[column];
            if (column == line and cell.row >= rows[0] and cell.row < rows[1]) value.* += distance;
        }
        if (side[0] < 0 or side[1] <= side[0]) return error.InvalidTableLine;
        try marks.appendSlice(a, side);
    }
    std.mem.sort(i64, marks.items, {}, std.sort.asc(i64));
    var count: usize = 0;
    for (marks.items) |mark| if (count == 0 or marks.items[count - 1] != mark) {
        marks.items[count] = mark;
        count += 1;
    };
    for (cells, sides) |*cell, side| {
        const first = std.mem.indexOfScalar(i64, marks.items[0..count], side[0]).?;
        const last = std.mem.indexOfScalar(i64, marks.items[0..count], side[1]).?;
        cell.column = @intCast(first);
        cell.column_span = @intCast(last - first);
        cell.width = std.math.cast(u32, side[1] - side[0]) orelse return error.LimitExceeded;
    }
    return @intCast(count - 1);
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
pub const Turned = struct {
    angle: u16,
    flip: [2]bool,
    box: [2]u32,
    offset: [2]i32,
    translation: Matrix,
    rotation: Matrix,
    /// What happened to the points of the old box.
    change: Change,
};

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
    return .{ .angle = angle, .flip = flip, .box = box, .offset = offset, .translation = moved(offset), .rotation = rotation, .change = .{ .matrix = around } };
}

pub const Sized = struct {
    box: [2]u32,
    offset: [2]i32,
    translation: Matrix,
    pair: Pair,
    /// The place of the new box in the old one.
    at: [2]i64,
    change: Change,
};
/// Another size along the sides of an object. A side or the middle stays where it is on the page.
pub fn resize(shape: Shape, scale: Matrix, to: [2]u32, stays: [2]i32) !Sized {
    const old = try affine.multiply(shape.translation, shape.rotation);
    const back = try inverse(old);
    // Turns and mirrors have no size of their own.
    if (@abs(@abs(old[0] * old[4] - old[1] * old[3]) - 1) > 1e-3) return error.UnsupportedObjectTransform;
    const way = direction(shape.angle);
    const middle = [2]f64{ shape.box[0] / 2, shape.box[1] / 2 };
    const center = try affine.transformPoint(back, middle);
    var side: [2]f64 = undefined;
    var stretch: Matrix = identity;
    for (0..2) |axis| {
        side[axis] = @floatFromInt(to[axis]);
        const factor = if (shape.size[axis] > 0) side[axis] / shape.size[axis] else 1;
        stretch[axis * 4] = factor;
        stretch[axis * 3 + 2] = side[axis] / 2 - factor * center[axis];
    }
    var result: Sized = undefined;
    var rotation = old;
    for (0..2) |axis| {
        const row = axis * 3;
        const span = side[0] * @abs(old[row]) + side[1] * @abs(old[row + 1]);
        result.box[axis] = std.math.lossyCast(u32, @round(span));
        const half = @as(f64, @floatFromInt(result.box[axis])) / 2;
        result.offset[axis] = std.math.lossyCast(i32, @round(half - side[axis] / 2));
        rotation[row + 2] = half - @as(f64, @floatFromInt(result.offset[axis])) - old[row] * side[0] / 2 - old[row + 1] * side[1] / 2;
        const turned = [2]f64{ if (axis == 0) way[0] else way[1], if (axis == 0) -way[1] else way[0] };
        var corner = middle[axis] - half;
        for (0..2) |other| corner += turned[other] * @as(f64, @floatFromInt(stays[other] - 1)) / 2 * (shape.size[other] - side[other]);
        result.at[axis] = std.math.lossyCast(i64, @round(corner));
    }
    result.translation = moved(result.offset);
    result.pair = .{ try affine.multiply(stretch, scale), rotation };
    const now = try affine.multiply(result.translation, rotation);
    result.change = .{ .matrix = try affine.multiply(now, try affine.multiply(stretch, back)), .stretch = .{ stretch[0], stretch[4] } };
    return result;
}
fn inverse(matrix: Matrix) !Matrix {
    const size = matrix[0] * matrix[4] - matrix[1] * matrix[3];
    if (@abs(size) < 1e-12) return error.UnsupportedObjectTransform;
    const a = matrix[4] / size;
    const b = -matrix[1] / size;
    const c = -matrix[3] / size;
    const d = matrix[0] / size;
    return .{ a, b, -a * matrix[2] - b * matrix[5], c, d, -c * matrix[2] - d * matrix[5] };
}
/// How a group moves the points of its box, and with them every object below it.
pub const Change = struct {
    matrix: Matrix,
    /// Another size of the group, along its own sides.
    stretch: ?[2]f64 = null,

    pub const Child = struct { translation: Matrix, pair: Pair, shift: [2]i32 };
    /// `pair` is that of the group in the matrices of the object.
    pub fn child(self: Change, translation: Matrix, pair: Pair) !Child {
        if (translation[0] != 1 or translation[1] != 0 or translation[3] != 0 or translation[4] != 1) return error.UnsupportedObjectTransform;
        const old = [2]f64{ translation[2], translation[5] };
        const point = try affine.transformPoint(self.matrix, old);
        var linear = self.matrix;
        linear[2] = 0;
        linear[5] = 0;
        var next: Child = .{ .translation = identity, .pair = pair, .shift = undefined };
        for (0..2) |axis| {
            next.translation[axis * 3 + 2] = point[axis];
            next.shift[axis] = std.math.lossyCast(i32, @round(point[axis]) - @round(old[axis]));
        }
        if (self.stretch) |factors| {
            const at = try affine.transformPoint(linear, .{ pair[1][2], pair[1][5] });
            next.pair[1][2] = at[0];
            next.pair[1][5] = at[1];
            next.pair[0] = try affine.multiply(.{ factors[0], 0, 0, 0, factors[1], 0 }, pair[0]);
        } else next.pair[1] = try affine.multiply(linear, pair[1]);
        return next;
    }
    /// The size of an object below, along sides that turned by an angle of their own.
    pub fn length(self: Change, size: [2]f64, angle: i32) [2]f64 {
        const factors = self.stretch orelse return size;
        const way = direction(angle);
        return .{
            size[0] * std.math.hypot(factors[0] * way[0], factors[1] * way[1]),
            size[1] * std.math.hypot(factors[0] * way[1], factors[1] * way[0]),
        };
    }
};
/// What an object of a group does whose box there is `box`: it goes `x` and `y` away, and a side with
/// a new length gets that.
pub fn partChange(box: [4]f64, request: Request) Change {
    const step = [2]i32{ request.x, request.y };
    const to = [2]u32{ request.width, request.height };
    var matrix = identity;
    var factors = [2]f64{ 1, 1 };
    for (0..2) |axis| {
        const side = box[axis + 2] - box[axis];
        if (to[axis] != 0 and side >= 1) factors[axis] = @as(f64, @floatFromInt(to[axis])) / side;
        matrix[axis * 4] = factors[axis];
        matrix[axis * 3 + 2] = box[axis] * (1 - factors[axis]) + @as(f64, @floatFromInt(step[axis]));
    }
    return .{ .matrix = matrix, .stretch = if (factors[0] == 1 and factors[1] == 1) null else factors };
}
/// A change and a step after it.
pub fn further(change: Change, step: [2]i32) Change {
    var next = change;
    for (0..2) |axis| next.matrix[axis * 3 + 2] += @floatFromInt(step[axis]);
    return next;
}
/// The box after a change that turns nothing.
pub fn changed(change: Change, box: [4]f64) [4]f64 {
    var result: [4]f64 = undefined;
    for (0..4) |side| result[side] = change.matrix[(side % 2) * 4] * box[side] + change.matrix[(side % 2) * 3 + 2];
    return result;
}
/// The turn of an object that leaves a group which itself had turned.
pub const Turn = struct { angle: i32, flip: [2]bool };
pub fn together(group: Turn, own: Turn) Turn {
    const mirrored = group.flip[0] != group.flip[1];
    return .{ .angle = @mod(group.angle + if (mirrored) -own.angle else own.angle, 360), .flip = .{ group.flip[0] != own.flip[0], group.flip[1] != own.flip[1] } };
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
pub fn corners(matrix: Matrix, size: [2]f64) ![4][2]f64 {
    var result = [4][2]f64{ .{ 0, 0 }, .{ size[0], 0 }, .{ size[0], size[1] }, .{ 0, size[1] } };
    for (&result) |*corner| corner.* = try affine.transformPoint(matrix, corner.*);
    return result;
}
/// The upright box around an object of a size: left, top, right and bottom.
pub fn bounds(matrix: Matrix, size: [2]f64) ![4]f64 {
    var result = [4]f64{ std.math.inf(f64), std.math.inf(f64), -std.math.inf(f64), -std.math.inf(f64) };
    for (try corners(matrix, size)) |point| {
        for (0..2) |axis| {
            result[axis] = @min(result[axis], point[axis]);
            result[axis + 2] = @max(result[axis + 2], point[axis]);
        }
    }
    return result;
}
/// The box around another box and what came before.
pub fn enclosing(old: ?[4]f64, box: [4]f64, step: [2]i32) [4]f64 {
    var result = box;
    for (0..2) |axis| {
        const move: f64 = @floatFromInt(step[axis]);
        result[axis] += move;
        result[axis + 2] += move;
        if (old) |known| {
            result[axis] = @min(result[axis], known[axis]);
            result[axis + 2] = @max(result[axis + 2], known[axis + 2]);
        }
    }
    return result;
}
pub fn fitted(box: [4]f64) struct { at: [2]i32, size: [2]u32 } {
    var at: [2]i32 = undefined;
    var size: [2]u32 = undefined;
    for (0..2) |axis| {
        at[axis] = std.math.lossyCast(i32, @round(box[axis]));
        size[axis] = @max(1, std.math.lossyCast(u32, @round(box[axis + 2]) - @round(box[axis])));
    }
    return .{ .at = at, .size = size };
}
pub fn unscaled(size: u32, scale: f64) u32 {
    return if (scale == 0) size else @max(1, std.math.lossyCast(u32, @round(@as(f64, @floatFromInt(size)) / @abs(scale))));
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
        if (!straight(group[0]) or wide == 0 or @abs(wide - group[0][4]) > 1e-3 * @abs(wide)) return error.UnsupportedObjectTransform;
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
test "another size leaves the opposite corner of a turned object alone" {
    const start: Shape = .{ .angle = 0, .flip = .{ false, false }, .box = .{ 8000, 4000 }, .size = .{ 8000, 4000 }, .translation = identity, .rotation = identity };
    const turned = try turn(start, .turn_by, 30);
    const shape: Shape = .{ .angle = 30, .flip = turned.flip, .box = .{ @floatFromInt(turned.box[0]), @floatFromInt(turned.box[1]) }, .size = start.size, .translation = turned.translation, .rotation = turned.rotation };
    const half: Matrix = .{ 0.5, 0, 0, 0, 0.5, 0 };
    const sized = try resize(shape, half, .{ 10000, 6000 }, .{ 0, 0 });
    const before = try compose(shape.translation, &.{.{ half, shape.rotation }});
    const now = try compose(sized.translation, &.{sized.pair});
    const corner = try affine.transformPoint(now, .{ 0, 0 });
    const old = try affine.transformPoint(before, .{ 0, 0 });
    for (0..2) |axis| try std.testing.expectApproxEqAbs(old[axis], corner[axis] + @as(f64, @floatFromInt(sized.at[axis])), 1);
    const box = try bounds(now, .{ 16000, 8000 });
    for (0..2) |axis| {
        try std.testing.expectApproxEqAbs(@as(f64, 0), box[axis], 1);
        try std.testing.expectApproxEqAbs(@as(f64, @floatFromInt(sized.box[axis])), box[axis + 2], 1);
    }
}
test "a group takes the objects in it along" {
    const start: Shape = .{ .angle = 0, .flip = .{ false, false }, .box = .{ 8000, 4000 }, .size = .{ 8000, 4000 }, .translation = identity, .rotation = identity };
    const place = moved(.{ 1000, 500 });
    const pairs = [_]Pair{ .{ identity, identity }, .{ .{ 2, 0, 0, 0, 2, 0 }, identity } };
    const corner = try affine.transformPoint(try compose(place, &pairs), .{ 100, 100 });
    const turned = try turn(start, .turn_by, 30);
    const child = try turned.change.child(place, pairs[0]);
    const now = try affine.transformPoint(try compose(child.translation, &.{ child.pair, pairs[1] }), .{ 100, 100 });
    const expected = try affine.transformPoint(turned.change.matrix, corner);
    for (expected, now) |left, right| try std.testing.expectApproxEqAbs(left, right, 1e-6);
    const again: Shape = .{ .angle = 30, .flip = turned.flip, .box = .{ @floatFromInt(turned.box[0]), @floatFromInt(turned.box[1]) }, .size = start.size, .translation = turned.translation, .rotation = turned.rotation };
    const sized = try resize(again, identity, .{ 16000, 4000 }, .{ 0, 0 });
    const wide = try sized.change.child(child.translation, child.pair);
    const last = try affine.transformPoint(try compose(wide.translation, &.{ wide.pair, pairs[1] }), .{ 100, 100 });
    const target = try affine.transformPoint(sized.change.matrix, now);
    for (target, last) |left, right| try std.testing.expectApproxEqAbs(left, right, 1e-6);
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
