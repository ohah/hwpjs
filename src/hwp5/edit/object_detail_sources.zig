//! What the window of an object shows beside its look: the caption, what the object is counted with,
//! and its sides before it turned.
const std = @import("std");
const rewrite = @import("section_rewrite.zig");
const rules = @import("../body/control_rules.zig");
const Tag = rewrite.Tag;
const get = rewrite.get;
const model = @import("../../model/section_rewrite.zig");
const group_id = 0x24636f6e;

pub const Row = struct {
    /// The control, its component and the record of its shape.
    nodes: [3]usize,
    locked: bool = false,
    number: u32,
    drop: u32 = 0,
    caption: ?struct { side: u32, gap: i32, width: u32, whole: bool },
    sides: ?[2]f64,
    /// Clockwise, in degrees.
    angle: i32 = 0,
    /// The outermost group around an object, the group that it stands in, and its corners there.
    group: ?usize = null,
    parent: ?usize = null,
    corners: ?[4][2]f64 = null,
    text: bool,
};
pub fn read(a: std.mem.Allocator, raw: []const u8, version: @import("../version.zig").Version) ![]Row {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const s: rewrite.Sheet = .{ .a = arena.allocator(), .raw = raw, .version = version, .tree = try @import("source_tree.zig").parse(arena.allocator(), raw, version, .{}), .ids = &.{} };
    var rows: std.ArrayList(Row) = .empty;
    errdefer rows.deinit(a);
    for (s.tree.nodes, 0..) |node, control| {
        if (node.record.value != .control_header) continue;
        const common = s.payload(control);
        const id = get(u32, common, 0) catch continue;
        if (id != rules.drawing_id and id != rules.equation_id) continue;
        const component = s.child(control, Tag.component);
        const flags = get(u32, common, rewrite.Common.flags) catch continue;
        const caption = if (s.child(control, Tag.list)) |list| s.payload(list) else null;
        var sides: ?[2]f64 = null;
        var angle: i32 = 0;
        if (component) |at| if (rewrite.Shape.read(s.a, s.payload(at), .double_id)) |shape| {
            if (@import("object_frame.zig").read(shape, common)) |now| {
                if (shape.value.id == 0x24636f6e or now.angle != 0 or now.flip[0] or now.flip[1]) sides = now.size;
                angle = now.angle;
            } else |_| {}
        } else |err| if (err == error.OutOfMemory) return error.OutOfMemory;
        try rows.append(a, .{
            .nodes = .{ control, component orelse control, if (component) |at| (if (at + 1 < s.tree.nodes[control].subtree_end) at + 1 else at) else control },
            .number = @min((flags >> 26) & 7, 3),
            .caption = if (caption) |bytes| if (bytes.len >= 22) .{
                .side = try get(u32, bytes, 8) & 3,
                .width = try get(u32, bytes, 12),
                .gap = try get(i16, bytes, 16),
                .whole = try get(u32, bytes, 8) & 4 != 0,
            } else null else null,
            .sides = sides,
            .angle = angle,
            .text = if (component) |at| s.child(at, Tag.list) != null else false,
        });
        const root = component orelse continue;
        if ((get(u32, s.payload(root), 0) catch 0) != group_id) continue;
        for (root + 1..s.tree.nodes[control].subtree_end) |at| {
            if (s.tag(at) != Tag.component) continue;
            const parent = s.tree.nodes[at].parent orelse continue;
            // A text box of a group can hold another drawing.
            if (s.tag(parent) != Tag.component or !@import("object_group.zig").part(&s, at, root)) continue;
            const shape = rewrite.Shape.read(s.a, s.payload(at), .single_id) catch |err| if (err == error.OutOfMemory) return error.OutOfMemory else continue;
            const matrix = model.compose(shape.translation, shape.pairs) catch continue;
            try rows.append(a, .{
                .nodes = .{ at, at, if (at + 1 < s.tree.nodes[at].subtree_end) at + 1 else at },
                .number = 0,
                .caption = null,
                .sides = null,
                .group = root,
                .parent = parent,
                .corners = model.corners(matrix, .{ @floatFromInt(shape.value.original_width), @floatFromInt(shape.value.original_height) }) catch null,
                .text = s.child(at, Tag.list) != null,
            });
        }
    }
    return rows.toOwnedSlice(a);
}
