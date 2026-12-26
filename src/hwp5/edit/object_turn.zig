//! Drawings, pictures and groups that turn around their middle or become their mirror image. The
//! text of a box stays readable in a mirrored one.
const std = @import("std");
const model = @import("../../model/section_rewrite.zig");
const rewrite = @import("section_rewrite.zig");
const frames = @import("object_frame.zig");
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
        // Pictures, rectangles, ellipses, lines, polygons, arcs, curves and groups.
        0x24706963, 0x24726563, 0x24656c6c, 0x246c696e, 0x24706f6c, 0x24617263, 0x24637572, 0x24636f6e => {},
        else => return error.UnsupportedTurnObject,
    }
    if (shape.value.group_count != 0 or shape.pairs.len != 1) return error.UnsupportedObjectTransform;
    const common = try s.own(control);
    if (!@import("../body/object_common.zig").hasAbsoluteDimensions(try get(u32, common, Common.flags))) return error.UnsupportedRelativeObjectGeometry;
    const now = try frames.read(shape, common);
    const size = now.size;
    const turned = try model.turn(.{ .angle = now.angle, .flip = now.flip, .box = now.box, .size = size, .translation = shape.translation, .rotation = shape.pairs[0][1] }, request.action, request.value);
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
    try frames.follow(s, node, turned.change);
    const outer = [2]i64{ @intFromFloat(now.box[0]), @intFromFloat(now.box[1]) };
    const inner = [2]i64{ turned.box[0], turned.box[1] };
    try rewrite.stand(common, outer, .{ @divTrunc(outer[0] - inner[0], 2), @divTrunc(outer[1] - inner[1], 2) }, inner);
    put(u32, common, Common.width, turned.box[0]);
    put(u32, common, Common.height, turned.box[1]);
}
