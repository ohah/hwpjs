//! Drawings and pictures that turn around their middle or become their mirror image.
const std = @import("std");
const model = @import("../../model/section_rewrite.zig");
const rewrite = @import("section_rewrite.zig");
const Tag = rewrite.Tag;
const Common = rewrite.Common;
const get = rewrite.get;
const put = rewrite.put;

pub fn turn(s: *rewrite.Sheet, request: model.Request) !void {
    const control = request.node;
    if (try get(u32, s.payload(control), 0) != @import("../body/control_rules.zig").drawing_id) return error.UnsupportedTurnObject;
    const node = s.child(control, Tag.component) orelse return error.UnsupportedTurnObject;
    const shape = try rewrite.Shape.read(s.a, s.payload(node), .double_id);
    switch (shape.value.id) {
        // Pictures, rectangles, ellipses, lines, polygons, arcs and curves.
        0x24706963, 0x24726563, 0x24656c6c, 0x246c696e, 0x24706f6c, 0x24617263, 0x24637572 => {},
        else => return error.UnsupportedTurnObject,
    }
    // A mirror would turn the letters of a box around.
    if ((request.action == .flip_horizontal or request.action == .flip_vertical) and s.child(node, Tag.list) != null) return error.UnsupportedMirrorText;
    if (shape.value.group_count != 0 or shape.pairs.len != 1) return error.UnsupportedObjectTransform;
    const common = try s.own(control);
    if (!@import("../body/object_common.zig").hasAbsoluteDimensions(try get(u32, common, Common.flags))) return error.UnsupportedRelativeObjectGeometry;
    const box = [2]f64{ @floatFromInt(try get(u32, common, Common.width)), @floatFromInt(try get(u32, common, Common.height)) };
    const angle: i32 = @mod(@as(i32, shape.value.rotation_angle), 360);
    var size = box;
    if (@mod(angle, 180) == 90) {
        std.mem.swap(f64, &size[0], &size[1]);
    } else if (@mod(angle, 180) != 0) for (&size, [_]u32{ shape.value.current_width, shape.value.current_height }) |*side, value| {
        side.* = @floatFromInt(@abs(@as(i32, @bitCast(value))));
    };
    const turned = try model.turn(.{ .angle = angle, .flip = .{ shape.value.horizontalFlip(), shape.value.verticalFlip() }, .box = box, .size = size, .translation = shape.translation, .rotation = shape.pairs[0][1] }, request.action, request.value);
    shape.pairs[0][1] = turned.rotation;
    var next = shape;
    next.translation = turned.translation;
    const bytes = try next.write(s.a, s.payload(node), .double_id, turned.offset, 0);
    const sizes = shape.value.current_size_offset;
    put(u32, bytes, sizes, @intFromFloat(@round(size[0])));
    put(u32, bytes, sizes + 4, @intFromFloat(@round(size[1])));
    put(u32, bytes, sizes + 8, (shape.value.attributes & ~@as(u32, 3)) | @intFromBool(turned.flip[0]) | @as(u32, @intFromBool(turned.flip[1])) << 1);
    put(i16, bytes, sizes + 12, @intCast(turned.angle));
    put(u32, bytes, sizes + 14, turned.box[0] / 2);
    put(u32, bytes, sizes + 18, turned.box[1] / 2);
    try s.set(node, bytes);
    const outer = [2]i64{ @intFromFloat(box[0]), @intFromFloat(box[1]) };
    const inner = [2]i64{ turned.box[0], turned.box[1] };
    try rewrite.stand(common, outer, .{ @divTrunc(outer[0] - inner[0], 2), @divTrunc(outer[1] - inner[1], 2) }, inner);
    put(u32, common, Common.width, turned.box[0]);
    put(u32, common, Common.height, turned.box[1]);
}
