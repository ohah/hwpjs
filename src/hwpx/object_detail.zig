//! The points of a drawing, the caption and the numbers of an object, and objects inside a group.
const std = @import("std");
const model = @import("../model/section_rewrite.zig");
const fields = @import("table_xml_fields.zig");
const frames = @import("object_frame.zig");
const Work = @import("section_rewrite.zig").Work;
const Tree = @import("xml_part_tree.zig").Tree;
const next = @import("object_group.zig").next;
const uri = @import("document_xml.zig").paragraph_uri;

pub fn caption(w: *Work, request: model.Request) !void {
    try w.unlocked(request.node);
    const node = w.child(request.node, "caption") orelse return error.MissingObjectCaption;
    const width = if (request.width != 0) request.width else try w.unsigned(node, "width");
    try w.add(try w.tag(node, &.{ "side", "fullSz", "width", "gap" }, .{
        ([_][]const u8{ "LEFT", "RIGHT", "TOP", "BOTTOM" })[@intCast(request.value)], if (request.y == 0) "0" else "1",
        try w.print("{d}", .{width}),                                                 try w.print("{d}", .{request.x}),
    }));
    // The lines of the caption get another width.
    for (w.tree.elements[node..], node..) |element, at| {
        if (element.start_tag.start >= w.tree.elements[node].end) break;
        if (fields.childIs(w.tree, at, "linesegarray")) try w.add(w.whole(at, ""));
    }
    try w.flow(request.node);
}
pub fn numberKind(w: *Work, request: model.Request) !void {
    try w.unlocked(request.node);
    try w.add(try w.tag(request.node, &.{"numberingType"}, .{([_][]const u8{ "NONE", "PICTURE", "TABLE", "EQUATION" })[@intCast(request.value)]}));
}
pub fn dropCap(w: *Work, request: model.Request) !void {
    if (!fields.childIs(w.tree, request.node, "rect")) return error.UnsupportedDropCap;
    try w.unlocked(request.node);
    try w.add(try w.tag(request.node, &.{"dropcapstyle"}, .{([_][]const u8{ "None", "DoubleLine", "TripleLine", "Margin" })[@intCast(request.value)]}));
    // The letter fills its box.
    const text = w.child(request.node, "drawText") orelse return error.UnsupportedDropCap;
    if (w.child(text, "textMargin")) |margin| try w.add(try w.tag(margin, &.{ "left", "right", "top", "bottom" }, .{ "0", "0", "0", "0" }));
}

/// Other points of an upright polygon or curve. Its box becomes the one around them.
pub fn points(w: *Work, request: model.Request) !void {
    const node = request.node;
    const smooth = fields.childIs(w.tree, node, "curve");
    if (!smooth and !fields.childIs(w.tree, node, "polygon")) return error.UnsupportedPointEdit;
    const guards = try @import("object_geometry_owner.zig").protection(w.a, w.tree, node);
    if (guards.size or guards.locked) return error.ObjectGeometryReadOnly;
    const now = try frames.read(w, node);
    if (now.shape.angle != 0 or now.shape.flip[0] or now.shape.flip[1]) return error.UnsupportedObjectTransform;
    var out: std.Io.Writer.Allocating = .init(w.a);
    const xml = &out.writer;
    if (smooth) {
        for (request.points[0 .. request.points.len - 1], request.points[1..]) |from, to|
            xml.print("<hp:seg xmlns:hp=\"{s}\" type=\"{s}\" x1=\"{d}\" y1=\"{d}\" x2=\"{d}\" y2=\"{d}\"/>", .{ uri, if (from[2] == 1) "CURVE" else "LINE", from[0], from[1], to[0], to[1] }) catch return error.OutOfMemory;
    } else for (request.points) |point| {
        if (point[2] != 0) return error.UnsupportedPointEdit;
        xml.print("<hc:pt xmlns:hc=\"{s}\" x=\"{d}\" y=\"{d}\"/>", .{ @import("document_xml.zig").core_uri, point[0], point[1] }) catch return error.OutOfMemory;
    }
    var first = true;
    var child = w.tree.elements[node].first_child;
    while (child) |at| : (child = w.tree.elements[at].next_sibling) {
        if (if (smooth) !fields.childIs(w.tree, at, "seg") else !w.tree.elements[at].is(@import("document_xml.zig").core_uri, "pt")) continue;
        try w.add(w.whole(at, if (first) out.written() else ""));
        first = false;
    }
    if (first) return error.UnsupportedObjectStructure;
    const size = [2][]u8{ try w.print("{d}", .{request.width}), try w.print("{d}", .{request.height}) };
    try w.add(try w.tag(try w.need(node, "offset"), &.{ "x", "y" }, .{ "0", "0" }));
    for ([_][]const u8{ "orgSz", "curSz" }) |name| try w.add(try w.tag(try w.need(node, name), &.{ "width", "height" }, size));
    try w.add(try w.tag(now.outer, &.{ "width", "height" }, size));
    try w.add(try w.tag(now.info, &.{ "centerX", "centerY" }, .{ try w.print("{d}", .{request.width / 2}), try w.print("{d}", .{request.height / 2}) }));
    try w.add(w.whole(now.rendering.node, try w.matrices(model.identity, &.{.{ model.identity, model.identity }})));
    if (try w.distance(node)) |distance|
        try w.add(try w.relocate(distance, .{ @intFromFloat(now.shape.box[0]), @intFromFloat(now.shape.box[1]) }, .{ request.x, request.y }, .{ request.width, request.height }));
    try w.flow(node);
}

/// The same object of the group in another copy of the section.
pub fn inside(a: std.mem.Allocator, from: *const Tree, group: usize, node: usize, to: *const Tree, saved: usize) !usize {
    const Count = struct {
        fn at(allocator: std.mem.Allocator, tree: *const Tree, root: usize, wanted: ?usize, nth: usize) !?usize {
            const w: Work = .{ .a = allocator, .tree = tree, .limit = 0, .ids = &.{}, .order = 0 };
            var seen: usize = 0;
            for (tree.elements[root + 1 ..], root + 1..) |element, index| {
                if (element.start_tag.start >= tree.elements[root].end) break;
                if (!frames.known(&w, index)) continue;
                if (wanted) |target| {
                    if (index == target) return seen;
                } else if (seen == nth) return index;
                seen += 1;
            }
            return null;
        }
    };
    if (!fields.childIs(from, group, "container") or node >= from.elements.len) return error.InvalidGroupTarget;
    const nth = try Count.at(a, from, group, node, 0) orelse return error.InvalidGroupTarget;
    return try Count.at(a, to, saved, null, nth) orelse error.StaleObjectOrderTarget;
}

/// Another place or size of an object inside its group, or none at all. The group fits around its
/// objects again.
pub fn arrange(w: *Work, request: model.Request) !void {
    const group = request.node;
    const node = request.inside.?;
    try w.unlocked(group);
    try w.unlocked(node);
    const now = try frames.read(w, group);
    if (now.shape.angle != 0 or now.shape.flip[0] or now.shape.flip[1]) return error.UnsupportedObjectTransform;
    // A group in the group goes along as a whole.
    var part = node;
    while (w.tree.elements[part].parent) |parent| {
        if (parent == group) break;
        part = parent;
    } else return error.InvalidGroupTarget;
    const gone = request.action == .part_remove;
    const change = model.partChange(try bounds(w, part), request);
    var box: ?[4]f64 = null;
    var child = next(w, w.tree.elements[group].first_child);
    while (child) |at| : (child = next(w, w.tree.elements[at].next_sibling)) {
        if (at == part and gone) continue;
        const own = try bounds(w, at);
        box = model.enclosing(box, if (at == part) model.changed(change, own) else own, .{ 0, 0 });
    }
    // Nothing stays of a group without objects.
    const fitted = model.fitted(box orelse return error.EmptyObjectGroup);
    const step = [2]i32{ -fitted.at[0], -fitted.at[1] };
    child = next(w, w.tree.elements[group].first_child);
    while (child) |at| : (child = next(w, w.tree.elements[at].next_sibling)) {
        if (at == part and gone) {
            try w.add(w.whole(at, ""));
        } else if (at == part) {
            try frames.carry(w, at, model.further(change, step));
        } else if (step[0] != 0 or step[1] != 0) try frames.carry(w, at, .{ .matrix = model.moved(step) });
    }
    const size = [2][]u8{ try w.print("{d}", .{fitted.size[0]}), try w.print("{d}", .{fitted.size[1]}) };
    const scale = now.rendering.pairs[0][0];
    try w.add(try w.tag(try w.need(group, "orgSz"), &.{ "width", "height" }, .{ try w.print("{d}", .{model.unscaled(fitted.size[0], scale[0])}), try w.print("{d}", .{model.unscaled(fitted.size[1], scale[4])}) }));
    try w.add(try w.tag(now.current, &.{ "width", "height" }, size));
    try w.add(try w.tag(now.outer, &.{ "width", "height" }, size));
    try w.add(try w.tag(now.info, &.{ "centerX", "centerY" }, .{ try w.print("{d}", .{fitted.size[0] / 2}), try w.print("{d}", .{fitted.size[1] / 2}) }));
    if (try w.distance(group)) |distance|
        try w.add(try w.relocate(distance, .{ @intFromFloat(now.shape.box[0]), @intFromFloat(now.shape.box[1]) }, .{ fitted.at[0], fitted.at[1] }, .{ fitted.size[0], fitted.size[1] }));
    try w.flow(group);
}
fn bounds(w: *const Work, node: usize) ![4]f64 {
    const rendering = try w.rendering(node);
    const original = try w.need(node, "orgSz");
    return model.bounds(try model.compose(rendering.translation, rendering.pairs), .{ @floatFromInt(try w.unsigned(original, "width")), @floatFromInt(try w.unsigned(original, "height")) });
}
