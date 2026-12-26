//! Floating drawings and pictures that become one object, and a group that becomes its members again.
const std = @import("std");
const model = @import("../../model/section_rewrite.zig");
const rewrite = @import("section_rewrite.zig");
const Sheet = rewrite.Sheet;
const Shape = rewrite.Shape;
const Tag = rewrite.Tag;
const Common = rewrite.Common;
const get = rewrite.get;
const put = rewrite.put;
const drawing_id = @import("../body/control_rules.zig").drawing_id;
const group_id = 0x24636f6e;

/// The component of a floating drawing. Nothing else may belong to the control, because a group
/// has no place for it.
fn component(s: *const Sheet, control: usize) !usize {
    const bytes = s.payload(control);
    if (try get(u32, bytes, 0) != drawing_id or bytes.len < Common.size) return error.UnsupportedGroupObject;
    if (try get(u32, bytes, Common.flags) & 1 != 0) return error.UnsupportedInlineGroup;
    if (!@import("../body/object_common.zig").hasAbsoluteDimensions(try get(u32, bytes, Common.flags))) return error.UnsupportedRelativeObjectGeometry;
    if (s.child(control, Tag.list) != null) return error.UnsupportedGroupCaption;
    const node = control + 1;
    if (node >= s.tree.nodes[control].subtree_end or s.tag(node) != Tag.component or s.tree.nodes[node].subtree_end != s.tree.nodes[control].subtree_end) return error.UnsupportedGroupObject;
    return node;
}
fn unit(links: @import("../body/control_links.zig").Links, control: usize) !usize {
    for (links.items) |link| if (link.control_node == control) return link.start_unit;
    return error.SourceBindingMismatch;
}

pub fn group(s: *Sheet, request: model.Request) !void {
    const Entry = struct { member: model.Member, component: usize, order: i32, size: [2]u32 };
    const links = try @import("../body/control_links.zig").Links.build(s.a, s.tree);
    var entries: std.ArrayList(Entry) = .empty;
    var size = [2]i64{ 0, 0 };
    for (request.members) |member| {
        const node = try component(s, member.node);
        switch ((try Shape.read(s.a, s.payload(node), .double_id)).value.id) {
            0x24706963, 0x24726563, 0x24656c6c, 0x246c696e, 0x24706f6c, 0x24617263, 0x24637572, group_id => {},
            else => return error.UnsupportedGroupObject,
        }
        const bytes = s.payload(member.node);
        const own = [2]u32{ try get(u32, bytes, Common.width), try get(u32, bytes, Common.height) };
        size = .{ @max(size[0], @as(i64, member.x) + own[0]), @max(size[1], @as(i64, member.y) + own[1]) };
        try entries.append(s.a, .{ .member = member, .component = node, .order = try get(i32, bytes, Common.order), .size = own });
    }
    const width = std.math.cast(u31, size[0]) orelse return error.LimitExceeded;
    const height = std.math.cast(u31, size[1]) orelse return error.LimitExceeded;
    const anchor = entries.items[0];
    std.sort.block(Entry, entries.items, {}, struct {
        fn less(_: void, left: Entry, right: Entry) bool {
            return left.order < right.order;
        }
    }.less);
    // The description of the first member is not that of the group.
    const common = try std.mem.concat(s.a, u8, &.{ s.payload(anchor.member.node)[0..Common.size], &.{ 0, 0 } });
    try rewrite.stand(common, .{ anchor.size[0], anchor.size[1] }, .{ -@as(i64, anchor.member.x), -@as(i64, anchor.member.y) }, size);
    put(u32, common, Common.width, width);
    put(u32, common, Common.height, height);
    put(i32, common, Common.order, entries.items[entries.items.len - 1].order);
    put(u32, common, Common.instance, try s.id());
    var own: std.ArrayList(u8) = .empty;
    for ([_]u32{ group_id, group_id, 0, 0, 1 << 16, width, height, width, height, 0x00090000 }) |value| try rewrite.number(s.a, &own, u32, value);
    try rewrite.number(s.a, &own, u16, 0);
    for ([_]u32{ width / 2, height / 2 }) |value| try rewrite.number(s.a, &own, u32, value);
    try rewrite.number(s.a, &own, u16, 1);
    for (0..3) |_| try rewrite.matrices(s.a, &own, model.identity);
    try rewrite.number(s.a, &own, u16, @intCast(entries.items.len));
    for (entries.items) |entry| try rewrite.number(s.a, &own, u32, try get(u32, s.payload(entry.component), 0));
    try rewrite.number(s.a, &own, u32, try s.id());
    const level: usize = s.level(anchor.member.node);
    var out: std.ArrayList(u8) = .empty;
    try s.record(&out, Tag.control, level, common);
    try s.record(&out, Tag.component, level + 1, own.items);
    for (entries.items) |entry| try move(s, &out, entry.component, level + 2, .{ .enter = .{ entry.member.x, entry.member.y } });
    try s.insert(s.start(anchor.member.node), out.items);
    var hosts: std.ArrayList(usize) = .empty;
    for (entries.items) |entry| {
        try s.cut(s.start(entry.member.node), s.end(entry.member.node));
        const host = try s.host(entry.member.node);
        if (std.mem.indexOfScalar(usize, hosts.items, host) == null) try hosts.append(s.a, host);
    }
    for (hosts.items) |host| {
        var units: std.ArrayList(usize) = .empty;
        for (entries.items) |entry| if (entry.member.node != anchor.member.node and try s.host(entry.member.node) == host) try units.append(s.a, try unit(links, entry.member.node));
        if (units.items.len != 0) try s.retext(host, units.items, null);
    }
}
const Move = union(enum) {
    /// Into a group, at this place.
    enter: [2]i32,
    /// Out of a group, whose place for the object was this one.
    leave: struct { origin: [2]f64, turn: model.Turn },
};
/// Writes a component and everything below it on another level.
fn move(s: *const Sheet, out: *std.ArrayList(u8), node: usize, level: usize, way: Move) !void {
    const from = s.level(node);
    for (node..s.tree.nodes[node].subtree_end) |at| {
        const next = @as(usize, s.level(at)) - from + level;
        if (s.tag(at) != Tag.component or !part(s, at, node)) {
            try s.record(out, s.tag(at), next, s.payload(at));
            continue;
        }
        const own = at == node;
        const layout: @import("../body/shape_component.zig").Layout = if (own and way == .enter) .double_id else .single_id;
        var shape = try Shape.read(s.a, s.payload(at), layout);
        var offset = [2]i32{ shape.value.offset_x, shape.value.offset_y };
        var depth = shape.value.group_count;
        var turn: ?model.Turn = null;
        switch (way) {
            .enter => |place| {
                for (0..2) |axis| {
                    offset[axis] = try std.math.add(i32, offset[axis], place[axis]);
                    shape.translation[axis * 3 + 2] += @floatFromInt(place[axis]);
                }
                shape.pairs = try std.mem.concat(s.a, model.Pair, &.{ &.{.{ model.identity, model.identity }}, shape.pairs });
                depth = try std.math.add(u16, depth, 1);
            },
            .leave => |place| {
                const alone = try model.leave(shape.translation, shape.pairs, place.origin);
                if (own) turn = model.together(place.turn, .{ .angle = shape.value.rotation_angle, .flip = .{ shape.value.horizontalFlip(), shape.value.verticalFlip() } });
                shape.pairs = shape.pairs[1..];
                shape.pairs[0] = alone.pair;
                shape.translation = alone.translation;
                offset = .{ whole(alone.translation[2]), whole(alone.translation[5]) };
                depth = try std.math.sub(u16, depth, 1);
            },
        }
        const wide = own and way == .leave;
        const bytes = try shape.write(s.a, s.payload(at), if (wide) .double_id else .single_id, offset, depth);
        if (turn) |value| {
            const sizes = shape.value.current_size_offset + 4;
            put(u32, bytes, sizes + 8, (shape.value.attributes & ~@as(u32, 3)) | @intFromBool(value.flip[0]) | @as(u32, @intFromBool(value.flip[1])) << 1);
            put(i16, bytes, sizes + 12, @intCast(value.angle));
        }
        try s.record(out, Tag.component, next, bytes);
    }
}
/// A drawing in the text of a box is no member of the group around the box.
pub fn part(s: *const Sheet, node: usize, root: usize) bool {
    var next = node;
    while (next != root) next = parent: {
        const above = s.tree.nodes[next].parent orelse return false;
        if (s.tag(above) != Tag.component) return false;
        break :parent above;
    };
    return true;
}
fn whole(value: f64) i32 {
    return std.math.lossyCast(i32, @round(value));
}

pub fn ungroup(s: *Sheet, control: usize) !void {
    const node = try component(s, control);
    if (try get(u32, s.payload(node), 0) != group_id) return error.InvalidGroupTarget;
    const links = try @import("../body/control_links.zig").Links.build(s.a, s.tree);
    const outside = (try Shape.read(s.a, s.payload(node), .double_id)).value;
    const whole_turn: model.Turn = .{ .angle = outside.rotation_angle, .flip = .{ outside.horizontalFlip(), outside.verticalFlip() } };
    const common = s.payload(control);
    const outer = [2]i64{ try get(u32, common, Common.width), try get(u32, common, Common.height) };
    const order = try get(i32, common, Common.order);
    const level: usize = s.level(control);
    var out: std.ArrayList(u8) = .empty;
    var count: i32 = 0;
    var next = node + 1;
    while (next < s.tree.nodes[node].subtree_end) : (next = s.tree.nodes[next].subtree_end) {
        if (s.tag(next) != Tag.component) return error.UnsupportedObjectStructure;
        const shape = try Shape.read(s.a, s.payload(next), .single_id);
        const bounds = try model.bounds(try model.compose(shape.translation, shape.pairs), .{ @floatFromInt(shape.value.original_width), @floatFromInt(shape.value.original_height) });
        const at = [2]i64{ whole(bounds[0]), whole(bounds[1]) };
        const size = [2]i64{ whole(bounds[2]) - at[0], whole(bounds[3]) - at[1] };
        const bytes = try std.mem.concat(s.a, u8, &.{ common[0..Common.size], &.{ 0, 0 } });
        try rewrite.stand(bytes, outer, at, size);
        put(u32, bytes, Common.width, std.math.cast(u32, size[0]) orelse return error.LimitExceeded);
        put(u32, bytes, Common.height, std.math.cast(u32, size[1]) orelse return error.LimitExceeded);
        put(i32, bytes, Common.order, order + count);
        put(u32, bytes, Common.instance, try s.id());
        try s.record(&out, Tag.control, level, bytes);
        try move(s, &out, next, level + 1, .{ .leave = .{ .origin = .{ bounds[0], bounds[1] }, .turn = whole_turn } });
        count += 1;
    }
    if (count == 0) return error.UnsupportedObjectStructure;
    // The members need places of their own below the objects that covered the group.
    if (count > 1) for (s.tree.nodes, 0..) |_, other| if (s.order(other)) |value| if (value > order) {
        put(i32, try s.own(other), Common.order, try std.math.add(i32, value, count - 1));
    };
    try s.insert(s.start(control), out.items);
    try s.cut(s.start(control), s.end(control));
    if (count > 1) try s.retext(try s.host(control), &.{}, .{ .unit = try unit(links, control), .times = @intCast(count - 1) });
}
