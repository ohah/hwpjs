//! Drawings, pictures and groups that turn around their middle or become their mirror image. The
//! text of a box stays readable in a mirrored one.
const std = @import("std");
const model = @import("../model/section_rewrite.zig");
const frames = @import("object_frame.zig");
const Work = @import("section_rewrite.zig").Work;

pub fn turn(w: *Work, request: model.Request) !void {
    const node = request.node;
    if (!frames.known(w, node)) return error.UnsupportedTurnObject;
    try w.unlocked(node);
    const now = try frames.read(w, node);
    const box = now.shape.box;
    const size = now.shape.size;
    const turned = try model.turn(now.shape, request.action, request.value);
    if (turned.angle == now.shape.angle and request.action != .flip_horizontal and request.action != .flip_vertical) return;
    try w.add(try w.tag(try w.need(node, "offset"), &.{ "x", "y" }, .{ try w.wrapped(turned.offset[0]), try w.wrapped(turned.offset[1]) }));
    // Files can leave the current size out as long as the object did not change.
    try w.add(try w.tag(now.current, &.{ "width", "height" }, .{ try w.print("{d}", .{@round(size[0])}), try w.print("{d}", .{@round(size[1])}) }));
    try w.add(try w.tag(now.mirror, &.{ "horizontal", "vertical" }, .{ if (turned.flip[0]) "1" else "0", if (turned.flip[1]) "1" else "0" }));
    try w.add(try w.tag(now.info, &.{ "angle", "centerX", "centerY" }, .{ try w.print("{d}", .{turned.angle}), try w.print("{d}", .{turned.box[0] / 2}), try w.print("{d}", .{turned.box[1] / 2}) }));
    try w.add(w.whole(now.rendering.node, try w.matrices(turned.translation, &.{.{ now.rendering.pairs[0][0], turned.rotation }})));
    try w.add(try w.tag(now.outer, &.{ "width", "height" }, .{ try w.print("{d}", .{turned.box[0]}), try w.print("{d}", .{turned.box[1]}) }));
    try frames.follow(w, node, turned.change);
    if (try w.distance(node)) |distance| {
        const outer = [2]i64{ @intFromFloat(box[0]), @intFromFloat(box[1]) };
        const inner = [2]i64{ turned.box[0], turned.box[1] };
        try w.add(try w.relocate(distance, outer, .{ @divTrunc(outer[0] - inner[0], 2), @divTrunc(outer[1] - inner[1], 2) }, inner));
    }
    try w.flow(node);
}
