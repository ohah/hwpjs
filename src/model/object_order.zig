//! The order in which floating objects cover each other. Native adapters read and write the values.
const std = @import("std");
/// Values are the numbers of the WASM command.
pub const Place = enum(u32) { front, forward, backward, back };
pub const Request = struct {
    section: usize,
    /// The node that names the object in the current source.
    node: usize,
    place: Place,
    /// The object to go past, for a single step. Null for the next one.
    past: ?usize = null,
    revision: u64,
};
pub const Item = struct { node: usize, order: i32 };

fn less(_: void, left: Item, right: Item) bool {
    return left.order < right.order;
}
/// `items` are in the order of the source, which decides between equal values. Only the objects whose
/// value changes come back, the moved one first. Values stay at zero or above, as in saved documents.
pub fn plan(a: std.mem.Allocator, items: []const Item, request: Request) ![]Item {
    const sorted = try a.dupe(Item, items);
    defer a.free(sorted);
    std.sort.block(Item, sorted, {}, less);
    const from = index(sorted, request.node) orelse return error.InvalidObjectOrderTarget;
    const moved = sorted[from];
    std.mem.copyForwards(Item, sorted[from .. sorted.len - 1], sorted[from + 1 ..]);
    const others = sorted[0 .. sorted.len - 1];
    const past = if (request.past) |node| index(others, node) orelse return error.InvalidObjectOrderTarget else null;
    const to: usize = switch (request.place) {
        .front => others.len,
        .back => 0,
        .forward => @min((past orelse from) + 1, others.len),
        .backward => past orelse (from -| 1),
    };
    // A step never goes the other way.
    if (to == from or (request.place == .forward and to < from) or (request.place == .backward and to > from))
        return a.alloc(Item, 0);
    var changes: std.ArrayList(Item) = .empty;
    errdefer changes.deinit(a);
    const above: ?i32 = if (to < others.len) others[to].order else null;
    var last: i32 = if (to > 0)
        std.math.add(i32, others[to - 1].order, 1) catch return error.LimitExceeded
    else if (above.? > 0) above.? - 1 else @max(0, above.?);
    try changes.append(a, .{ .node = moved.node, .order = last });
    for (others[to..]) |item| {
        if (item.order > last) break;
        last = std.math.add(i32, last, 1) catch return error.LimitExceeded;
        try changes.append(a, .{ .node = item.node, .order = last });
    }
    return changes.toOwnedSlice(a);
}
fn index(items: []const Item, node: usize) ?usize {
    for (items, 0..) |item, at| if (item.node == node) return at;
    return null;
}

test "object order changes as few values as the new place needs" {
    const a = std.testing.allocator;
    const items = [_]Item{ .{ .node = 1, .order = 0 }, .{ .node = 2, .order = 1 }, .{ .node = 3, .order = 2 }, .{ .node = 4, .order = 9 } };
    const Case = struct { node: usize, place: Place, past: ?usize = null, expected: []const Item };
    for ([_]Case{
        .{ .node = 1, .place = .front, .expected = &.{.{ .node = 1, .order = 10 }} },
        .{ .node = 4, .place = .front, .expected = &.{} },
        .{ .node = 1, .place = .back, .expected = &.{} },
        .{ .node = 4, .place = .back, .expected = &.{ .{ .node = 4, .order = 0 }, .{ .node = 1, .order = 1 }, .{ .node = 2, .order = 2 }, .{ .node = 3, .order = 3 } } },
        .{ .node = 1, .place = .forward, .expected = &.{ .{ .node = 1, .order = 2 }, .{ .node = 3, .order = 3 } } },
        .{ .node = 1, .place = .forward, .past = 3, .expected = &.{.{ .node = 1, .order = 3 }} },
        .{ .node = 4, .place = .backward, .past = 2, .expected = &.{ .{ .node = 4, .order = 1 }, .{ .node = 2, .order = 2 }, .{ .node = 3, .order = 3 } } },
        .{ .node = 3, .place = .forward, .past = 1, .expected = &.{} },
    }) |case| {
        const changes = try plan(a, &items, .{ .section = 0, .node = case.node, .place = case.place, .past = case.past, .revision = 0 });
        defer a.free(changes);
        try std.testing.expectEqualSlices(Item, case.expected, changes);
    }
    try std.testing.expectError(error.InvalidObjectOrderTarget, plan(a, &items, .{ .section = 0, .node = 7, .place = .front, .revision = 0 }));
}
test "objects with one value go by their place in the source" {
    const a = std.testing.allocator;
    const items = [_]Item{ .{ .node = 1, .order = 0 }, .{ .node = 2, .order = 0 }, .{ .node = 3, .order = 0 } };
    const up = try plan(a, &items, .{ .section = 0, .node = 1, .place = .forward, .revision = 0 });
    defer a.free(up);
    try std.testing.expectEqualSlices(Item, &.{ .{ .node = 1, .order = 1 }, .{ .node = 3, .order = 2 } }, up);
    const down = try plan(a, &items, .{ .section = 0, .node = 3, .place = .back, .revision = 0 });
    defer a.free(down);
    try std.testing.expectEqualSlices(Item, &.{ .{ .node = 3, .order = 0 }, .{ .node = 1, .order = 1 }, .{ .node = 2, .order = 2 } }, down);
}
