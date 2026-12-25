//! The line of an arc record. Saved files have one byte for the kind and three points. The
//! published format gives the kind four bytes.
const std = @import("std");
const record = @import("../body/shape_arc.zig");
const points = @import("../../geometry/arc_points.zig");

pub const tag = record.tag;
pub const Buffer = points.Buffer;

pub fn read(payload: []const u8, buffer: *Buffer) ![]const [2]f64 {
    const layout: record.Layout = switch (payload.len) {
        25 => .reference_u8,
        28 => .specified_u32,
        else => return error.UnsupportedArcRecord,
    };
    const arc = try record.Arc.parse(payload, layout);
    const kind = std.enums.fromInt(points.Kind, arc.headerRaw()) orelse return error.UnsupportedArcRecord;
    var ends: [3][2]f64 = undefined;
    for ([_]record.Point{ arc.center, arc.axis1, arc.axis2 }, &ends) |point, *end| end.* = .{ @floatFromInt(point.x), @floatFromInt(point.y) };
    return points.read(kind, ends[0], ends[1], ends[2], buffer);
}
