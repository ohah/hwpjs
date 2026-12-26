//! Drawings and pictures that turn around their middle or become their mirror image.
const std = @import("std");
const model = @import("../model/section_rewrite.zig");
const fields = @import("table_xml_fields.zig");
const Work = @import("section_rewrite.zig").Work;

pub fn turn(w: *Work, request: model.Request) !void {
    const node = request.node;
    for ([_][]const u8{ "rect", "ellipse", "line", "arc", "polygon", "curve", "pic" }) |name| {
        if (fields.childIs(w.tree, node, name)) break;
    } else return error.UnsupportedTurnObject;
    // A mirror would turn the letters of a box around.
    if ((request.action == .flip_horizontal or request.action == .flip_vertical) and w.child(node, "drawText") != null) return error.UnsupportedMirrorText;
    try w.unlocked(node);
    const size_node = try w.need(node, "sz");
    const current = try w.need(node, "curSz");
    const original = try w.need(node, "orgSz");
    const info = try w.need(node, "rotationInfo");
    const mirror = try w.need(node, "flip");
    const rendering = try w.rendering(node);
    if (rendering.pairs.len != 1) return error.UnsupportedObjectTransform;
    const box = [2]f64{ @floatFromInt(try w.unsigned(size_node, "width")), @floatFromInt(try w.unsigned(size_node, "height")) };
    const angle = @mod(try w.signed(info, "angle"), 360);
    var size = box;
    if (@mod(angle, 180) == 90) std.mem.swap(f64, &size[0], &size[1]) else if (@mod(angle, 180) != 0) inline for (.{ "width", "height" }, .{ 0, 4 }, 0..) |name, scale, axis| {
        const now = try w.signed(current, name);
        size[axis] = if (now != 0) @floatFromInt(@abs(now)) else @abs(@as(f64, @floatFromInt(try w.unsigned(original, name))) * rendering.pairs[0][0][scale]);
    };
    const turned = try model.turn(.{ .angle = angle, .flip = .{ try w.yes(mirror, "horizontal"), try w.yes(mirror, "vertical") }, .box = box, .size = size, .translation = rendering.translation, .rotation = rendering.pairs[0][1] }, request.action, request.value);
    if (turned.angle == angle and request.action != .flip_horizontal and request.action != .flip_vertical) return;
    try w.add(try w.tag(try w.need(node, "offset"), &.{ "x", "y" }, .{ try w.wrapped(turned.offset[0]), try w.wrapped(turned.offset[1]) }));
    // Files can leave the current size out as long as the object did not change.
    try w.add(try w.tag(current, &.{ "width", "height" }, .{ try w.print("{d}", .{@round(size[0])}), try w.print("{d}", .{@round(size[1])}) }));
    try w.add(try w.tag(mirror, &.{ "horizontal", "vertical" }, .{ if (turned.flip[0]) "1" else "0", if (turned.flip[1]) "1" else "0" }));
    try w.add(try w.tag(info, &.{ "angle", "centerX", "centerY" }, .{ try w.print("{d}", .{turned.angle}), try w.print("{d}", .{turned.box[0] / 2}), try w.print("{d}", .{turned.box[1] / 2}) }));
    try w.add(w.whole(rendering.node, try w.matrices(turned.translation, &.{.{ rendering.pairs[0][0], turned.rotation }})));
    try w.add(try w.tag(size_node, &.{ "width", "height" }, .{ try w.print("{d}", .{turned.box[0]}), try w.print("{d}", .{turned.box[1]}) }));
    if (try w.distance(node)) |distance| {
        const outer = [2]i64{ @intFromFloat(box[0]), @intFromFloat(box[1]) };
        const inner = [2]i64{ turned.box[0], turned.box[1] };
        try w.add(try w.relocate(distance, outer, .{ @divTrunc(outer[0] - inner[0], 2), @divTrunc(outer[1] - inner[1], 2) }, inner));
    }
    try w.flow(node);
}
