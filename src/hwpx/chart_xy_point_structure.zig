//! Append or remove one tuple in one series of an exact authored XY chart.
const std = @import("std");
const structure = @import("chart_series_structure.zig");
const model = @import("chart_create_data.zig");
const tree_module = @import("chart_tree.zig");
const literal = @import("chart_literal_point_splice.zig");
const source_writer = @import("xml_source_writer.zig");
const uri = @import("chart_namespace.zig").uri;

pub const Point = struct {
    x: []const u8,
    y: []const u8,
    size: ?[]const u8 = null,

    pub fn jsonStringify(self: Point, writer: anytype) !void {
        if (self.size) |size|
            try writer.write(.{ .x = self.x, .y = self.y, .size = size })
        else
            try writer.write(.{ .x = self.x, .y = self.y });
    }
};

pub const Change = union(enum) {
    add: Point,
    remove: struct { ordinal: u32, expected: Point },
};

pub fn selected(current: structure.Current, idx: u32) !usize {
    for (current.identities, 0..) |identity, ordinal|
        if (identity.index == idx) return ordinal;
    return error.InvalidChartXYSeriesIndex;
}

pub fn pointAt(row: model.Series, index: usize) Point {
    return .{
        .x = row.x_values.?[index],
        .y = row.values[index],
        .size = if (row.bubble_sizes) |values| values[index] else null,
    };
}

pub fn canAdd(current: structure.Current, row: model.Series) bool {
    if (row.values.len >= model.max_categories) return false;
    const arity: usize = if (row.bubble_sizes == null) 2 else 3;
    var slots: usize = 0;
    for (current.data.series) |series| slots += series.values.len * arity;
    return slots + arity <= model.max_points;
}

fn matches(a: Point, b: Point) bool {
    return std.mem.eql(u8, a.x, b.x) and std.mem.eql(u8, a.y, b.y) and
        if (a.size) |size| b.size != null and std.mem.eql(u8, size, b.size.?) else b.size == null;
}

pub fn write(a: std.mem.Allocator, xml: []const u8, idx: u32, change: Change) ![]u8 {
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const arena = scratch.allocator();
    const current = try structure.readXY(arena, xml);
    const chosen = try selected(current, idx);
    const rows = try arena.dupe(model.Series, current.data.series);
    const row = &rows[chosen];
    const count = row.values.len;
    switch (change) {
        .add => |point| {
            if ((point.size != null) != (row.bubble_sizes != null)) return error.InvalidChartXYPointSize;
            if (!canAdd(current, row.*)) return error.LimitExceeded;
        },
        .remove => |removal| {
            if (removal.ordinal >= count) return error.InvalidChartXYPointIndex;
            if (!matches(pointAt(row.*, removal.ordinal), removal.expected)) return error.StaleChartXYPoint;
            if (count == 1) return error.MinimumChartXYPoints;
        },
    }

    var tree = try tree_module.parse(arena, xml, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    var ordinal: usize = 0;
    const node = for (tree.elements, 0..) |element, i| {
        if (!element.is(uri, "ser")) continue;
        if (ordinal == chosen) break i;
        ordinal += 1;
    } else return error.UnsupportedChartSeriesStructure;

    var edits: std.ArrayList(source_writer.Change) = .empty;
    const x = cacheChange(change, if (change == .add) change.add.x else "");
    const y = cacheChange(change, if (change == .add) change.add.y else "");
    row.x_values = try literal.updated(arena, row.x_values.?, x);
    row.values = try literal.updated(arena, row.values, y);
    try literal.edit(arena, &tree, try literal.directChild(&tree, node, "xVal"), count, false, x, &edits);
    try literal.edit(arena, &tree, try literal.directChild(&tree, node, "yVal"), count, false, y, &edits);
    if (row.bubble_sizes) |sizes| {
        const size = cacheChange(change, if (change == .add) change.add.size.? else "");
        row.bubble_sizes = try literal.updated(arena, sizes, size);
        try literal.edit(arena, &tree, try literal.directChild(&tree, node, "bubbleSize"), count, false, size, &edits);
    }
    try model.validateFor(.{ .series = rows, .categories = &.{} }, current.profile);
    const output = try source_writer.write(a, xml, edits.items, model.max_xml_bytes);
    errdefer a.free(output);
    _ = try structure.readXY(arena, output);
    return output;
}

fn cacheChange(change: Change, add: []const u8) literal.Change {
    return if (change == .add) .{ .add = add } else .{ .remove = change.remove.ordinal };
}

test "XY point structure targets one canonical series and compares lexical tuple" {
    const t = std.testing;
    var scratch = std.heap.ArenaAllocator.init(t.allocator);
    defer scratch.deinit();
    const a = scratch.allocator();
    const create = @import("chart_create_xml.zig");
    for ([_]bool{ false, true }) |bubble| {
        const xml = try create.createFor(a, .{
            .categories = &.{},
            .series = &.{
                .{ .name = "Peer", .x_values = &.{"5"}, .values = &.{"6"}, .bubble_sizes = if (bubble) &.{"7"} else null },
                .{ .name = "Edit", .x_values = &.{ "-0", "7e1" }, .values = &.{ "1", "5" }, .bubble_sizes = if (bubble) &.{ "1", "2" } else null },
            },
        }, if (bubble) .{ .kind = .bubbleChart } else .{ .kind = .scatterChart, .scatter_style = .smoothMarker });
        const extra: Point = .{ .x = "11.50", .y = "-2e2", .size = if (bubble) "-0" else null };
        const added = try write(a, xml, 1, .{ .add = extra });
        const original = try structure.readXY(a, xml);
        const observed = try structure.readXY(a, added);
        try t.expectEqualDeep(original.data.series[0], observed.data.series[0]);
        try t.expectEqualDeep(original.identities, observed.identities);
        try t.expect(matches(extra, pointAt(observed.data.series[1], 2)));
        try t.expectEqualStrings(xml, try write(a, added, 1, .{ .remove = .{ .ordinal = 2, .expected = extra } }));
        var stale = pointAt(original.data.series[1], 0);
        stale.x = "0";
        try t.expectError(error.StaleChartXYPoint, write(a, xml, 1, .{ .remove = .{ .ordinal = 0, .expected = stale } }));
        try t.expectError(error.MinimumChartXYPoints, write(a, xml, 0, .{ .remove = .{
            .ordinal = 0,
            .expected = pointAt(original.data.series[0], 0),
        } }));
        try t.expectError(error.InvalidChartXYSeriesIndex, write(a, xml, 33, .{ .add = extra }));
    }
}
