//! The place and the size of an object, and the way the objects of a group go along with it.
const std = @import("std");
const model = @import("../../model/section_rewrite.zig");
const rewrite = @import("section_rewrite.zig");
const rules = @import("../body/control_rules.zig");
const part = @import("object_group.zig").part;
const Tag = rewrite.Tag;
const Common = rewrite.Common;
const Shape = rewrite.Shape;
const get = rewrite.get;
const put = rewrite.put;

pub const Read = struct { angle: i32, flip: [2]bool, box: [2]f64, size: [2]f64 };
/// The size of an object before it turned. The common record holds the box around it.
pub fn read(shape: Shape, common: []const u8) !Read {
    const box = [2]f64{ @floatFromInt(try get(u32, common, Common.width)), @floatFromInt(try get(u32, common, Common.height)) };
    const angle: i32 = @mod(@as(i32, shape.value.rotation_angle), 360);
    var size = box;
    if (@mod(angle, 180) == 90) {
        std.mem.swap(f64, &size[0], &size[1]);
    } else if (@mod(angle, 180) != 0) for (&size, [_]u32{ shape.value.current_width, shape.value.current_height }) |*side, value| {
        side.* = @floatFromInt(@abs(@as(i32, @bitCast(value))));
    };
    return .{ .angle = angle, .flip = .{ shape.value.horizontalFlip(), shape.value.verticalFlip() }, .box = box, .size = size };
}

/// Other distances of a floating drawing or formula.
pub fn place(s: *rewrite.Sheet, request: model.Request) !void {
    const id = try get(u32, s.payload(request.node), 0);
    if (id != rules.drawing_id and id != rules.equation_id) return error.UnsupportedObjectGeometryKind;
    const common = try s.own(request.node);
    if (try get(u32, common, Common.flags) & 1 != 0) return error.UnsupportedObjectGeometryInlinePlacement;
    put(i32, common, Common.across, request.x);
    put(i32, common, Common.down, request.y);
}

/// How the text goes around an object, whether a line of the text holds it, and the room around it.
pub fn flow(s: *rewrite.Sheet, request: model.Request) !void {
    const common = try s.own(request.node);
    if (!@import("../body/object_common.zig").supports(try get(u32, common, 0))) return error.UnsupportedObjectGeometryKind;
    const flags = try get(u32, common, Common.flags);
    const value: u32 = @intCast(request.value);
    switch (request.action) {
        .flow => put(u32, common, Common.flags, flags & ~@as(u32, 7 << 21) | value << 21),
        .stand => put(u32, common, Common.flags, flags & ~@as(u32, 1) | value),
        else => for ([_]i32{ request.x, request.y, @intCast(request.width), @intCast(request.height) }, 0..) |margin, index|
            put(i16, common, Common.order + 4 + index * 2, @intCast(margin)),
    }
}

pub fn resize(s: *rewrite.Sheet, request: model.Request) !void {
    const control = request.node;
    if (try get(u32, s.payload(control), 0) != rules.drawing_id) return error.UnsupportedObjectGeometryKind;
    const node = s.child(control, Tag.component) orelse return error.UnsupportedObjectGeometryKind;
    const shape = try Shape.read(s.a, s.payload(node), .double_id);
    if (shape.value.group_count != 0 or shape.pairs.len != 1) return error.UnsupportedObjectTransform;
    const common = try s.own(control);
    const flags = try get(u32, common, Common.flags);
    if (!@import("../body/object_common.zig").hasAbsoluteDimensions(flags)) return error.UnsupportedRelativeObjectGeometry;
    if ((flags >> 3) & 3 == 2 and flags & (1 << 20) != 0) return error.ObjectGeometryReadOnly;
    const now = try read(shape, common);
    const sized = try model.resize(.{ .angle = now.angle, .flip = now.flip, .box = now.box, .size = now.size, .translation = shape.translation, .rotation = shape.pairs[0][1] }, shape.pairs[0][0], .{ request.width, request.height }, .{ request.x, request.y });
    var next = shape;
    next.translation = sized.translation;
    next.pairs[0] = sized.pair;
    const bytes = try next.write(s.a, s.payload(node), .double_id, sized.offset, 0);
    const sizes = shape.value.current_size_offset;
    put(u32, bytes, sizes, request.width);
    put(u32, bytes, sizes + 4, request.height);
    put(u32, bytes, sizes + 14, sized.box[0] / 2);
    put(u32, bytes, sizes + 18, sized.box[1] / 2);
    try s.set(node, bytes);
    try follow(s, node, sized.change);
    try rewrite.stand(common, .{ @intFromFloat(now.box[0]), @intFromFloat(now.box[1]) }, sized.at, .{ sized.box[0], sized.box[1] });
    put(u32, common, Common.width, sized.box[0]);
    put(u32, common, Common.height, sized.box[1]);
}
/// The objects of a group keep their places in it.
pub fn follow(s: *rewrite.Sheet, group: usize, change: model.Change) !void {
    for (group + 1..s.tree.nodes[group].subtree_end) |node| {
        if (s.tag(node) == Tag.component and part(s, node, group)) try carry(s, node, change);
    }
}
/// One object of a group, without those below it.
pub fn carry(s: *rewrite.Sheet, node: usize, change: model.Change) !void {
    const shape = try Shape.read(s.a, s.payload(node), .single_id);
    if (shape.pairs.len < 2) return error.UnsupportedObjectTransform;
    const moved = try change.child(shape.translation, shape.pairs[0]);
    var next = shape;
    next.translation = moved.translation;
    next.pairs[0] = moved.pair;
    const bytes = try next.write(s.a, s.payload(node), .single_id, .{ shape.value.offset_x +| moved.shift[0], shape.value.offset_y +| moved.shift[1] }, shape.value.group_count);
    const size = change.length(.{ @floatFromInt(shape.value.current_width), @floatFromInt(shape.value.current_height) }, shape.value.rotation_angle);
    for (size, 0..) |side, axis| put(u32, bytes, shape.value.current_size_offset + axis * 4, std.math.lossyCast(u32, @round(side)));
    try s.set(node, bytes);
}
