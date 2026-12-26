//! The points of a drawing, the caption and the numbers of an object, and objects inside a group.
const std = @import("std");
const model = @import("../../model/section_rewrite.zig");
const rewrite = @import("section_rewrite.zig");
const frames = @import("object_frame.zig");
const part = @import("object_group.zig").part;
const Sheet = rewrite.Sheet;
const Shape = rewrite.Shape;
const Tag = rewrite.Tag;
const Common = rewrite.Common;
const get = rewrite.get;
const put = rewrite.put;
const group_id = 0x24636f6e;
const polygon_id = 0x24706f6c;
const curve_id = 0x24637572;

pub fn caption(s: *Sheet, request: model.Request) !void {
    const control = request.node;
    if (!@import("../body/object_common.zig").supports(try get(u32, s.payload(control), 0))) return error.UnsupportedObjectGeometryKind;
    const node = s.child(control, Tag.list) orelse return error.MissingObjectCaption;
    // The first list of a table without a caption is a cell.
    if (s.child(control, Tag.table)) |table| if (table < node) return error.MissingObjectCaption;
    const bytes = try s.own(node);
    // After the count, the attributes and two more bytes of the list.
    const at = 8;
    if (bytes.len < at + 14) return error.UnsupportedObjectStructure;
    const flags = try get(u32, bytes, at);
    put(u32, bytes, at, flags & ~@as(u32, 7) | @as(u32, @intCast(request.value)) | @as(u32, @intCast(request.y)) << 2);
    if (request.width != 0) put(u32, bytes, at + 4, request.width);
    put(i16, bytes, at + 8, @intCast(request.x));
    // The lines of the caption get another width.
    for (node + 1..s.tree.nodes[control].subtree_end) |index| {
        if (s.tag(index) == Tag.component or s.tag(index) == Tag.table or s.tag(index) == Tag.list) break;
        if (s.tag(index) != Tag.lines) continue;
        try s.cut(s.start(index), s.end(index));
        const paragraph = s.tree.nodes[index].parent orelse return error.UnsupportedObjectStructure;
        const header = try s.own(paragraph);
        // The number of saved lines, after the shapes and the ranges.
        put(u16, header, 16, 0);
    }
}
pub fn numberKind(s: *Sheet, request: model.Request) !void {
    const common = try s.own(request.node);
    if (!@import("../body/object_common.zig").supports(try get(u32, common, 0))) return error.UnsupportedObjectGeometryKind;
    const flags = try get(u32, common, Common.flags);
    put(u32, common, Common.flags, flags & ~@as(u32, 7 << 26) | @as(u32, @intCast(request.value)) << 26);
}

/// HWP has no name for the box of a first letter. Its text begins at its edge.
pub fn dropCap(s: *Sheet, request: model.Request) !void {
    const component_node = s.child(request.node, Tag.component) orelse return error.UnsupportedDropCap;
    const list = s.child(component_node, Tag.list) orelse return error.UnsupportedDropCap;
    const bytes = try s.own(list);
    if (bytes.len < 20) return error.UnsupportedDropCap;
    // The margins of the text stand after the count, the attributes and two more bytes.
    for (0..4) |side| put(u16, bytes, 8 + side * 2, 0);
    const width = try get(u32, s.payload(request.node), Common.width);
    put(u32, bytes, 16, width);
}

/// Other points of an upright polygon or curve. Its box becomes the one around them.
pub fn points(s: *Sheet, request: model.Request) !void {
    const control = request.node;
    const node = s.child(control, Tag.component) orelse return error.UnsupportedPointEdit;
    const shape = try Shape.read(s.a, s.payload(node), .double_id);
    const smooth = shape.value.id == curve_id;
    if (!smooth and shape.value.id != polygon_id) return error.UnsupportedPointEdit;
    if (shape.value.group_count != 0 or shape.pairs.len != 1) return error.UnsupportedObjectTransform;
    const common = try s.own(control);
    const flags = try get(u32, common, Common.flags);
    if (!@import("../body/object_common.zig").hasAbsoluteDimensions(flags)) return error.UnsupportedRelativeObjectGeometry;
    if ((flags >> 3) & 3 == 2 and flags & (1 << 20) != 0) return error.ObjectGeometryReadOnly;
    const now = try frames.read(shape, common);
    if (now.angle != 0 or now.flip[0] or now.flip[1]) return error.UnsupportedObjectTransform;
    const leaf = s.child(node, if (smooth) 83 else 82) orelse return error.UnsupportedPointEdit;
    var out: std.ArrayList(u8) = .empty;
    try rewrite.number(s.a, &out, u32, @intCast(request.points.len));
    for (request.points) |point| for (point[0..2]) |axis| try rewrite.number(s.a, &out, i32, axis);
    for (request.points[0 .. request.points.len - 1]) |point| {
        if (smooth) try out.append(s.a, @intCast(point[2])) else if (point[2] != 0) return error.UnsupportedPointEdit;
    }
    try rewrite.number(s.a, &out, u32, 0);
    try s.set(leaf, out.items);
    var next = shape;
    next.translation = model.identity;
    next.pairs[0] = .{ model.identity, model.identity };
    const bytes = try next.write(s.a, s.payload(node), .double_id, .{ 0, 0 }, 0);
    try size(s, node, bytes, shape.value.current_size_offset, .{ request.width, request.height }, .{ request.width, request.height });
    try rewrite.stand(common, .{ @intFromFloat(now.box[0]), @intFromFloat(now.box[1]) }, .{ request.x, request.y }, .{ request.width, request.height });
    put(u32, common, Common.width, request.width);
    put(u32, common, Common.height, request.height);
}
/// The original and the current size, and the middle that a turn goes around.
fn size(s: *Sheet, node: usize, bytes: []u8, at: usize, original: [2]u32, current: [2]u32) !void {
    for (0..2) |axis| {
        put(u32, bytes, at - 8 + axis * 4, original[axis]);
        put(u32, bytes, at + axis * 4, current[axis]);
        put(u32, bytes, at + 14 + axis * 4, current[axis] / 2);
    }
    try s.set(node, bytes);
}

/// The place of a component among those of its control.
pub fn ordinal(tree: @import("../body/tree.zig").Tree, control: usize, node: usize) !usize {
    var seen: usize = 0;
    for (control + 1..tree.nodes[control].subtree_end) |index| {
        if (tree.nodes[index].record.framing.tag != Tag.component) continue;
        if (index == node) return seen;
        seen += 1;
    }
    return error.InvalidGroupTarget;
}
pub fn component(s: *const Sheet, control: usize, nth: usize) !usize {
    var seen: usize = 0;
    for (control + 1..s.tree.nodes[control].subtree_end) |index| {
        if (s.tag(index) != Tag.component) continue;
        if (seen == nth) return index;
        seen += 1;
    }
    return error.InvalidGroupTarget;
}

/// Another place or size of an object inside its group, or none at all. The group fits around its
/// objects again.
pub fn arrange(s: *Sheet, request: model.Request) !void {
    const control = request.node;
    const group = s.child(control, Tag.component) orelse return error.InvalidGroupTarget;
    if (try get(u32, s.payload(group), 0) != group_id) return error.InvalidGroupTarget;
    const shape = try Shape.read(s.a, s.payload(group), .double_id);
    const common = try s.own(control);
    const now = try frames.read(shape, common);
    if (now.angle != 0 or now.flip[0] or now.flip[1] or shape.pairs.len != 1) return error.UnsupportedObjectTransform;
    // A group in the group goes along as a whole.
    var piece = request.inside.?;
    while (s.tree.nodes[piece].parent) |parent| {
        if (parent == group) break;
        piece = parent;
    } else return error.InvalidGroupTarget;
    const gone = request.action == .part_remove;
    const change = model.partChange(try bounds(s, piece), request);
    var box: ?[4]f64 = null;
    var place: usize = 0;
    var count: usize = 0;
    var next = group + 1;
    while (next < s.tree.nodes[group].subtree_end) : (next = s.tree.nodes[next].subtree_end) {
        if (s.tag(next) != Tag.component) continue;
        defer count += 1;
        if (next == piece) place = count;
        if (next == piece and gone) continue;
        const own = try bounds(s, next);
        box = model.enclosing(box, if (next == piece) model.changed(change, own) else own, .{ 0, 0 });
    }
    // Nothing stays of a group without objects.
    const fitted = model.fitted(box orelse return error.EmptyObjectGroup);
    const step = [2]i32{ -fitted.at[0], -fitted.at[1] };
    next = group + 1;
    while (next < s.tree.nodes[group].subtree_end) : (next = s.tree.nodes[next].subtree_end) {
        if (s.tag(next) != Tag.component) continue;
        if (next == piece and gone) {
            try s.cut(s.start(next), s.end(next));
            continue;
        }
        if (next != piece and step[0] == 0 and step[1] == 0) continue;
        const own: model.Change = if (next == piece) model.further(change, step) else .{ .matrix = model.moved(step) };
        for (next..s.tree.nodes[next].subtree_end) |node| if (s.tag(node) == Tag.component and part(s, node, group))
            try frames.carry(s, node, own);
    }
    const scale = shape.pairs[0][0];
    const bytes = if (gone) try without(s, group, place, count) else try s.own(group);
    try size(s, group, bytes, shape.value.current_size_offset, .{ model.unscaled(fitted.size[0], scale[0]), model.unscaled(fitted.size[1], scale[4]) }, fitted.size);
    try rewrite.stand(common, .{ @intFromFloat(now.box[0]), @intFromFloat(now.box[1]) }, .{ fitted.at[0], fitted.at[1] }, .{ fitted.size[0], fitted.size[1] });
    put(u32, common, Common.width, fitted.size[0]);
    put(u32, common, Common.height, fitted.size[1]);
}
fn bounds(s: *const Sheet, node: usize) ![4]f64 {
    const own = try Shape.read(s.a, s.payload(node), .single_id);
    return model.bounds(try model.compose(own.translation, own.pairs), .{ @floatFromInt(own.value.original_width), @floatFromInt(own.value.original_height) });
}
/// The record of a group counts its objects and names the kind of each.
fn without(s: *const Sheet, group: usize, place: usize, count: usize) ![]u8 {
    const bytes = s.payload(group);
    const at = bytes.len - (try @import("../body/shape_component.zig").Component.parse(bytes, .double_id)).extra.len;
    if (try get(u16, bytes, at) != count or bytes.len < at + 2 + count * 4) return error.UnsupportedObjectStructure;
    const kinds = at + 2 + place * 4;
    const result = try std.mem.concat(s.a, u8, &.{ bytes[0..kinds], bytes[kinds + 4 ..] });
    put(u16, result, at, @intCast(count - 1));
    return result;
}
