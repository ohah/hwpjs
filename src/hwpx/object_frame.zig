//! The place and the size of an object, and the way the objects of a group go along with it.
const std = @import("std");
const model = @import("../model/section_rewrite.zig");
const fields = @import("table_xml_fields.zig");
const writer = @import("xml_source_writer.zig");
const Work = @import("section_rewrite.zig").Work;
const next = @import("object_group.zig").next;

pub const Read = struct {
    /// The nodes of `sz`, `curSz`, `rotationInfo` and `flip`.
    outer: usize,
    current: usize,
    info: usize,
    mirror: usize,
    rendering: @import("section_rewrite.zig").Rendering,
    shape: model.Shape,
};
/// The size of an object before it turned. `sz` holds the box around it.
pub fn read(w: *const Work, node: usize) !Read {
    const outer = try w.need(node, "sz");
    const current = try w.need(node, "curSz");
    const original = try w.need(node, "orgSz");
    const info = try w.need(node, "rotationInfo");
    const mirror = try w.need(node, "flip");
    const rendering = try w.rendering(node);
    if (rendering.pairs.len != 1) return error.UnsupportedObjectTransform;
    const box = [2]f64{ @floatFromInt(try w.unsigned(outer, "width")), @floatFromInt(try w.unsigned(outer, "height")) };
    const angle = @mod(try w.signed(info, "angle"), 360);
    var size = box;
    if (@mod(angle, 180) == 90) std.mem.swap(f64, &size[0], &size[1]) else if (@mod(angle, 180) != 0) inline for (.{ "width", "height" }, .{ 0, 4 }, 0..) |name, scale, axis| {
        const now = try w.signed(current, name);
        size[axis] = if (now != 0) @floatFromInt(@abs(now)) else @abs(@as(f64, @floatFromInt(try w.unsigned(original, name))) * rendering.pairs[0][0][scale]);
    };
    return .{ .outer = outer, .current = current, .info = info, .mirror = mirror, .rendering = rendering, .shape = .{
        .angle = angle,
        .flip = .{ try w.yes(mirror, "horizontal"), try w.yes(mirror, "vertical") },
        .box = box,
        .size = size,
        .translation = rendering.translation,
        .rotation = rendering.pairs[0][1],
    } };
}
pub fn known(w: *const Work, node: usize) bool {
    for ([_][]const u8{ "rect", "ellipse", "line", "arc", "polygon", "curve", "pic", "container" }) |name| if (fields.childIs(w.tree, node, name)) return true;
    return false;
}

/// Other distances of a floating drawing, picture, group or formula.
pub fn place(w: *Work, request: model.Request) !void {
    if (!known(w, request.node) and !fields.childIs(w.tree, request.node, "equation")) return error.UnsupportedObjectGeometryKind;
    try w.unlocked(request.node);
    const distance = try w.distance(request.node) orelse return error.UnsupportedObjectGeometryInlinePlacement;
    try w.add(try w.tag(distance.pos, &.{ "vertOffset", "horzOffset" }, .{ try w.wrapped(request.y), try w.wrapped(request.x) }));
    try w.flow(request.node);
}

/// How the text goes around an object, whether a line of the text holds it, and the room around it.
pub fn flow(w: *Work, request: model.Request) !void {
    const node = request.node;
    if (!known(w, node) and !fields.childIs(w.tree, node, "equation")) return error.UnsupportedObjectGeometryKind;
    try w.unlocked(node);
    switch (request.action) {
        .flow => try w.add(try w.tag(node, &.{"textWrap"}, .{([_][]const u8{ "SQUARE", "TOP_AND_BOTTOM", "BEHIND_TEXT", "IN_FRONT_OF_TEXT" })[@intCast(request.value)]})),
        .stand => try w.add(try w.tag(try w.need(node, "pos"), &.{"treatAsChar"}, .{if (request.value == 0) "0" else "1"})),
        else => {
            const values = .{ try w.print("{d}", .{request.x}), try w.print("{d}", .{request.y}), try w.print("{d}", .{request.width}), try w.print("{d}", .{request.height}) };
            if (w.child(node, "outMargin")) |at| {
                try w.add(try w.tag(at, &.{ "left", "right", "top", "bottom" }, values));
            } else try w.add(w.after(try w.need(node, "pos"), try w.print("<hp:outMargin xmlns:hp=\"{s}\" left=\"{s}\" right=\"{s}\" top=\"{s}\" bottom=\"{s}\"/>", .{ @import("document_xml.zig").paragraph_uri, values[0], values[1], values[2], values[3] })));
        },
    }
    try w.flow(node);
}

pub fn resize(w: *Work, request: model.Request) !void {
    const node = request.node;
    if (!known(w, node)) return error.UnsupportedObjectGeometryKind;
    const guards = try @import("object_geometry_owner.zig").protection(w.a, w.tree, node);
    if (guards.size or guards.locked) return error.ObjectGeometryReadOnly;
    const now = try read(w, node);
    const sized = try model.resize(now.shape, now.rendering.pairs[0][0], .{ request.width, request.height }, .{ request.x, request.y });
    try w.add(try w.tag(try w.need(node, "offset"), &.{ "x", "y" }, .{ try w.wrapped(sized.offset[0]), try w.wrapped(sized.offset[1]) }));
    try w.add(try w.tag(now.current, &.{ "width", "height" }, .{ try w.print("{d}", .{request.width}), try w.print("{d}", .{request.height}) }));
    try w.add(try w.tag(now.info, &.{ "centerX", "centerY" }, .{ try w.print("{d}", .{sized.box[0] / 2}), try w.print("{d}", .{sized.box[1] / 2}) }));
    try w.add(w.whole(now.rendering.node, try w.matrices(sized.translation, &.{sized.pair})));
    try w.add(try w.tag(now.outer, &.{ "width", "height" }, .{ try w.print("{d}", .{sized.box[0]}), try w.print("{d}", .{sized.box[1]}) }));
    try follow(w, node, sized.change);
    if (try w.distance(node)) |distance|
        try w.add(try w.relocate(distance, .{ @intFromFloat(now.shape.box[0]), @intFromFloat(now.shape.box[1]) }, sized.at, .{ sized.box[0], sized.box[1] }));
    try w.flow(node);
}

/// The objects of a group keep their places in it.
pub fn follow(w: *Work, group: usize, change: model.Change) !void {
    if (!fields.childIs(w.tree, group, "container")) return;
    var child = next(w, w.tree.elements[group].first_child);
    while (child) |node| : (child = next(w, w.tree.elements[node].next_sibling)) try carry(w, node, change);
}
/// One object of a group and all below it.
pub fn carry(w: *Work, node: usize, change: model.Change) anyerror!void {
    const rendering = try w.rendering(node);
    if (rendering.pairs.len < 2) return error.UnsupportedObjectTransform;
    const moved = try change.child(rendering.translation, rendering.pairs[0]);
    rendering.pairs[0] = moved.pair;
    try w.add(w.whole(rendering.node, try w.matrices(moved.translation, rendering.pairs)));
    const offset = try w.need(node, "offset");
    try w.add(try w.tag(offset, &.{ "x", "y" }, .{ try w.wrapped((try w.signed(offset, "x")) +| moved.shift[0]), try w.wrapped((try w.signed(offset, "y")) +| moved.shift[1]) }));
    if (change.stretch != null) {
        const current = try w.need(node, "curSz");
        const angle = if (w.child(node, "rotationInfo")) |info| try w.signed(info, "angle") else 0;
        const size = change.length(.{ @floatFromInt(try w.signed(current, "width")), @floatFromInt(try w.signed(current, "height")) }, angle);
        try w.add(try w.tag(current, &.{ "width", "height" }, .{ try w.print("{d}", .{@round(size[0])}), try w.print("{d}", .{@round(size[1])}) }));
    }
    try follow(w, node, change);
}
