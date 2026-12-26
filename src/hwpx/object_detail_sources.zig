//! What the window of an object shows beside its look: the protection, the caption, what the object is
//! counted with, whether it holds a first letter, and its sides before it turned.
const std = @import("std");
const fields = @import("table_xml_fields.zig");
const frames = @import("object_frame.zig");
const Work = @import("section_rewrite.zig").Work;

const Row = struct {
    nodes: [1]usize,
    locked: bool,
    number: ?usize,
    drop: usize,
    caption: ?struct { side: usize, gap: i32, width: u32, whole: bool },
    sides: ?[2]f64,
    /// Clockwise, in degrees.
    angle: i32 = 0,
    /// The outermost group around an object, the group that it stands in, and its corners there.
    group: ?usize = null,
    parent: ?usize = null,
    corners: ?[4][2]f64 = null,
    text: bool,
};
fn index(w: *const Work, node: usize, name: []const u8, values: []const []const u8) !?usize {
    const text = try w.text(node, name) orelse return null;
    for (values, 0..) |value, at| if (std.ascii.eqlIgnoreCase(text, value)) return at;
    return null;
}
const Around = struct { root_anchor: usize, parent_container: usize };
fn around(tree: *const @import("xml_part_tree.zig").Tree, node: usize) ?Around {
    const parent = tree.elements[node].parent orelse return null;
    if (!fields.childIs(tree, parent, "container")) return null;
    var root = parent;
    while (tree.elements[root].parent) |above| {
        if (!fields.childIs(tree, above, "container")) break;
        root = above;
    }
    return .{ .root_anchor = root, .parent_container = parent };
}
fn corners(w: *const Work, node: usize) ![4][2]f64 {
    const original = try w.need(node, "orgSz");
    const rendering = try w.rendering(node);
    const size = [2]f64{ @floatFromInt(try w.unsigned(original, "width")), @floatFromInt(try w.unsigned(original, "height")) };
    return @import("../model/section_rewrite.zig").corners(try @import("../model/section_rewrite.zig").compose(rendering.translation, rendering.pairs), size);
}
pub fn encode(a: std.mem.Allocator, session: *const @import("editor_session.zig").Session, section: usize) ![]u8 {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    const tree = &session.sections[section].tree;
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const w: Work = .{ .a = arena.allocator(), .tree = tree, .limit = 0, .ids = &.{}, .order = 0 };
    var rows: std.ArrayList(Row) = .empty;
    for (0..tree.elements.len) |node| {
        const group = fields.childIs(tree, node, "container");
        if (!frames.known(&w, node) and !fields.childIs(tree, node, "equation")) continue;
        if (rows.items.len >= 100000) return error.LimitExceeded;
        const found = w.child(node, "caption");
        var angle: i32 = 0;
        if (frames.read(&w, node)) |now| angle = now.shape.angle else |err| if (err == error.OutOfMemory) return error.OutOfMemory;
        // Objects of a group and values that are not understood have no sides of their own.
        const sides: ?[2]f64 = if (frames.read(&w, node)) |now| (if (group or now.shape.angle != 0 or now.shape.flip[0] or now.shape.flip[1]) now.shape.size else null) else |err| switch (err) {
            error.OutOfMemory => return error.OutOfMemory,
            else => null,
        };
        const context = around(tree, node);
        try rows.append(w.a, .{
            .group = if (context) |own| own.root_anchor else null,
            .parent = if (context) |own| own.parent_container else null,
            .corners = if (context != null) (corners(&w, node) catch null) else null,
            .text = w.child(node, "drawText") != null,
            .nodes = .{node},
            .locked = (@import("object_geometry_owner.zig").protection(w.a, tree, node) catch |err| switch (err) {
                error.OutOfMemory => return error.OutOfMemory,
                else => continue,
            }).locked,
            .number = try index(&w, node, "numberingType", &.{ "NONE", "PICTURE", "TABLE", "EQUATION" }),
            .drop = try index(&w, node, "dropcapstyle", &.{ "None", "DoubleLine", "TripleLine", "Margin" }) orelse 0,
            .caption = if (found) |caption| .{
                .side = try index(&w, caption, "side", &.{ "LEFT", "RIGHT", "TOP", "BOTTOM" }) orelse 3,
                .gap = w.signed(caption, "gap") catch 0,
                .width = w.unsigned(caption, "width") catch 0,
                .whole = w.yes(caption, "fullSz") catch false,
            } else null,
            .sides = sides,
            .angle = angle,
        });
    }
    return std.json.Stringify.valueAlloc(a, rows.items, .{});
}
