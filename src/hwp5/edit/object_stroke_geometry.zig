//! Local bounds of standalone ordinary lines, full ellipses and polygons.
const std = @import("std");
const affine = @import("../../geometry/affine_row.zig");
const Component = @import("../body/shape_component.zig").Component;
const Frame = @import("../../model/object_geometry.zig").Frame;

pub const Kind = enum { line, ellipse, polygon, arc, curve };
const Bounds = struct { lower: [2]f64, size: [2]f64 };
const unsupported = error.UnsupportedObjectGeometryTransform;

pub fn bounds(kind: Kind, payload: []const u8) !Bounds {
    switch (kind) {
        .line => {
            const line = try @import("../body/shape_line.zig").Line.parse(payload);
            if (line.attributes != 0) return unsupported;
            const start: [2]f64 = .{ @floatFromInt(line.start_x), @floatFromInt(line.start_y) };
            const end: [2]f64 = .{ @floatFromInt(line.end_x), @floatFromInt(line.end_y) };
            return .{ .lower = .{ @min(start[0], end[0]), @min(start[1], end[1]) }, .size = .{ @abs(start[0] - end[0]), @abs(start[1] - end[1]) } };
        },
        // The box of a curve is that of its points. The line can go past it.
        .polygon, .curve => {
            const polygon = if (kind == .polygon)
                (try @import("../body/shape_polygon.zig").Polygon.parse(payload, .observed_i32_points)).points
            else
                (try @import("../body/shape_curve.zig").Curve.parse(payload, .observed_i32_points)).points;
            if (polygon.count() < 3) return unsupported;
            var lower: [2]i32 = .{ std.math.maxInt(i32), std.math.maxInt(i32) };
            var upper: [2]i32 = .{ std.math.minInt(i32), std.math.minInt(i32) };
            for (0..polygon.count()) |i| {
                const point = polygon.get(i).?;
                lower = .{ @min(lower[0], point.x), @min(lower[1], point.y) };
                upper = .{ @max(upper[0], point.x), @max(upper[1], point.y) };
            }
            return .{
                .lower = .{ @floatFromInt(lower[0]), @floatFromInt(lower[1]) },
                .size = .{ @floatFromInt(@as(i64, upper[0]) - lower[0]), @floatFromInt(@as(i64, upper[1]) - lower[1]) },
            };
        },
        .arc => {
            const arcs = @import("arc_line.zig");
            var buffer: arcs.Buffer = undefined;
            const points = arcs.read(payload, &buffer) catch return unsupported;
            var lower = points[0];
            var upper = points[0];
            for (points[1..]) |point| for (point, &lower, &upper) |axis, *least, *most| {
                least.* = @min(least.*, axis);
                most.* = @max(most.*, axis);
            };
            return .{ .lower = lower, .size = .{ upper[0] - lower[0], upper[1] - lower[1] } };
        },
        .ellipse => {
            const ellipse = try @import("../body/shape_ellipse.zig").Ellipse.parse(payload);
            if (ellipse.attributes != 0) return unsupported;
            const first_vertical = ellipse.axis1.x == ellipse.center.x and ellipse.axis2.y == ellipse.center.y;
            if (!first_vertical and (ellipse.axis2.x != ellipse.center.x or ellipse.axis1.y != ellipse.center.y))
                return unsupported;
            const vertical = if (first_vertical) ellipse.axis1 else ellipse.axis2;
            const horizontal = if (first_vertical) ellipse.axis2 else ellipse.axis1;
            const center: [2]f64 = .{ @floatFromInt(ellipse.center.x), @floatFromInt(ellipse.center.y) };
            const rx = @abs(@as(f64, @floatFromInt(horizontal.x)) - center[0]);
            const ry = @abs(@as(f64, @floatFromInt(vertical.y)) - center[1]);
            return .{ .lower = .{ center[0] - rx, center[1] - ry }, .size = .{ 2 * rx, 2 * ry } };
        },
    }
}

const Projection = struct {
    translation: affine.Matrix,
    scale: affine.Matrix,
    painted: Bounds,
};

pub fn project(shape: Component, intrinsic: Bounds, frame: Frame) !Projection {
    if (shape.current_width != frame.width or shape.current_height != frame.height or shape.rendering.pairs.count() != 1)
        return unsupported;
    const pair = shape.rendering.pairs.get(0).?;
    var translation: affine.Matrix = undefined;
    var scale: affine.Matrix = undefined;
    var rotation: affine.Matrix = undefined;
    for (shape.rendering.translation.bits, &translation) |bits, *value| value.* = @bitCast(bits);
    for (pair.scale.bits, &scale) |bits, *value| value.* = @bitCast(bits);
    for (pair.rotation.bits, &rotation) |bits, *value| value.* = @bitCast(bits);
    if (translation[0] != 1 or translation[1] != 0 or translation[3] != 0 or translation[4] != 1 or
        scale[0] < 0 or scale[1] != 0 or scale[3] != 0 or scale[4] < 0 or
        !std.meta.eql(rotation, affine.Matrix{ 1, 0, 0, 0, 1, 0 })) return unsupported;
    const matrix = try @import("../body/rendering_affine.zig").compose(shape.rendering);
    const painted: Bounds = .{
        .lower = .{ matrix[0] * intrinsic.lower[0] + matrix[2], matrix[4] * intrinsic.lower[1] + matrix[5] },
        .size = .{ matrix[0] * intrinsic.size[0], matrix[4] * intrinsic.size[1] },
    };
    for (painted.lower, painted.size, [_]u32{ frame.width, frame.height }) |lower, size, nominal| {
        if (!std.math.isFinite(lower) or !std.math.isFinite(size) or @abs(lower) > 0xffffffff or
            (size <= 0) != (nominal == 0) or size < 0 or @abs(size - @as(f64, @floatFromInt(nominal))) > 1) return unsupported;
    }
    return .{ .translation = translation, .scale = scale, .painted = painted };
}

pub fn resize(a: std.mem.Allocator, payload: []const u8, intrinsic: Bounds, before: Frame, after: Frame) ![]u8 {
    const old = try project(try Component.parse(payload, .double_id), intrinsic, before);
    var translation = old.translation;
    var scale = old.scale;
    for ([_]u32{ before.width, before.height }, [_]u32{ after.width, after.height }, [_]usize{ 0, 4 }, [_]usize{ 2, 5 }, 0..) |previous, target, diagonal, offset, axis| {
        if (previous == target) continue;
        scale[diagonal] = @as(f64, @floatFromInt(target)) / intrinsic.size[axis];
        translation[offset] = old.painted.lower[axis] - (scale[diagonal] * intrinsic.lower[axis] + scale[offset]);
    }
    const writer = @import("drawing_matrix_payload.zig");
    const sized = try @import("drawing_current_size_payload.zig").write(a, payload, .double_id, .{ .width = after.width, .height = after.height }, payload.len);
    defer a.free(sized);
    const translated = try writer.write(a, sized, .double_id, .translation, translation, payload.len);
    defer a.free(translated);
    const result = try writer.write(a, translated, .double_id, .{ .scale = 0 }, scale, payload.len);
    errdefer a.free(result);
    const next = try project(try Component.parse(result, .double_id), intrinsic, after);
    for ([_]u32{ before.width, before.height }, [_]u32{ after.width, after.height }, 0..) |previous, target, axis| {
        const size = if (target == previous) old.painted.size[axis] else @as(f64, @floatFromInt(target));
        const lower = old.painted.lower[axis];
        const tolerance = 64 * std.math.floatEps(f64) * @max(1, @abs(lower), size);
        if (@abs(next.painted.lower[axis] - lower) > tolerance or @abs(next.painted.size[axis] - size) > tolerance)
            return error.InvalidObjectGeometryResult;
    }
    return result;
}
