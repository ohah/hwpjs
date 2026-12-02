//! Chart-wide structural edits to proven authored categorical caches.
const std = @import("std");
const series = @import("chart_series_structure.zig");
const model = @import("chart_create_data.zig");
const profiles = @import("chart_create_profile.zig");
const tree_module = @import("chart_tree.zig");
const Tree = tree_module.Tree;
const Writer = @import("chart_create_writer.zig").Writer;
const source_writer = @import("xml_source_writer.zig");
const uri = @import("chart_namespace.zig").uri;
const unsupported = error.UnsupportedChartCategoryStructure;

pub const Value = struct { idx: u32, value: []const u8 };
pub const Change = union(enum) {
    add: struct { label: []const u8, values: []const Value },
    remove: struct { ordinal: u32, expected_label: []const u8 },
};

pub const View = struct {
    categories: []const []const u8,
    plots: []const series.Current,

    pub fn seriesCount(self: View) usize {
        var count: usize = 0;
        for (self.plots) |plot| count += plot.identities.len;
        return count;
    }

    pub fn canAdd(self: View) bool {
        if (self.categories.len == model.max_categories) return false;
        if (self.plots.len == 2)
            return 2 * (self.categories.len + 1) * self.seriesCount() <= model.max_points;
        const plot = self.plots[0];
        const slots: usize = if (plot.profile == null) 1 else 2;
        return slots * (self.categories.len + 1) * self.seriesCount() <= model.max_points;
    }

    pub fn canRemove(self: View) bool {
        const profile = self.plots[0].profile;
        const minimum: usize = if (profile != null and (profiles.isSurface(profile.?.kind) or profile.?.kind == .ofPieChart)) 2 else 1;
        return self.categories.len > minimum;
    }
};

/// The caller owns a scoped allocator for the reconstructed categories and plots.
pub fn read(a: std.mem.Allocator, xml: []const u8) !View {
    if (series.readCategories(a, xml)) |plot| {
        const plots = try a.alloc(series.Current, 1);
        plots[0] = plot;
        return .{ .categories = plot.data.categories, .plots = plots };
    } else |err| switch (err) {
        error.UnsupportedChartSeriesStructure => {},
        else => return err,
    }
    const discovery = try series.discoverCombo(a, xml);
    const plots = try a.alloc(series.Current, discovery.plots.len);
    for (discovery.plots, plots) |offer, *plot|
        plot.* = try series.readCombo(a, xml, .{ .node = offer.plotNode, .chart_sha256 = discovery.chartSha256 });
    return .{ .categories = plots[0].data.categories, .plots = plots };
}

fn updated(a: std.mem.Allocator, values: []const []const u8, change: Change, addition: []const u8) ![]const []const u8 {
    switch (change) {
        .add => {
            const result = try a.alloc([]const u8, values.len + 1);
            @memcpy(result[0..values.len], values);
            result[values.len] = addition;
            return result;
        },
        .remove => |remove| {
            const index = remove.ordinal;
            const result = try a.alloc([]const u8, values.len - 1);
            @memcpy(result[0..index], values[0..index]);
            @memcpy(result[index..], values[index + 1 ..]);
            return result;
        },
    }
}

fn inputValue(values: []const Value, idx: u32) ![]const u8 {
    var result: ?[]const u8 = null;
    for (values) |value| {
        if (value.idx != idx) continue;
        if (result != null) return error.InvalidChartCategoryValues;
        result = value.value;
    }
    return result orelse error.InvalidChartCategoryValues;
}

fn directChild(tree: *const Tree, parent: usize, name: []const u8) !usize {
    var child = tree.elements[parent].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling)
        if (tree.elements[node].is(uri, name)) return node;
    return unsupported;
}

fn attribute(a: std.mem.Allocator, tree: *const Tree, node: usize, prefix: []const u8, value: usize) !source_writer.Change {
    const element = tree.elements[node];
    const opening = tree.source[element.start_tag.start..element.start_tag.end];
    if (!std.mem.startsWith(u8, opening, prefix)) return unsupported;
    const end = std.mem.indexOfScalarPos(u8, opening, prefix.len, '"') orelse return unsupported;
    return .{
        .start = element.start_tag.start + prefix.len,
        .end = element.start_tag.start + end,
        .text = try std.fmt.allocPrint(a, "{d}", .{value}),
    };
}

fn editCache(a: std.mem.Allocator, tree: *const Tree, node: usize, count: usize, text: bool, change: Change, addition: []const u8, edits: *std.ArrayList(source_writer.Change)) !void {
    const cache = try directChild(tree, node, if (text) "strLit" else "numLit");
    const pt_count = try directChild(tree, cache, "ptCount");
    try edits.append(a, try attribute(a, tree, pt_count, "<c:ptCount val=\"", if (change == .add) count + 1 else count - 1));
    switch (change) {
        .add => {
            var point: Writer = .{ .a = a };
            try point.add("<c:pt idx=\"");
            try point.number(count);
            try point.add("\"><c:v>");
            if (text) try point.escaped(addition) else try point.add(addition);
            try point.add("</c:v></c:pt>");
            const boundary = (tree.elements[cache].end_tag orelse return unsupported).start;
            try edits.append(a, .{ .start = boundary, .end = boundary, .text = "", .serialized_xml = point.out.items });
        },
        .remove => |remove| {
            const index = remove.ordinal;
            var point = tree.elements[pt_count].next_sibling;
            var ordinal: usize = 0;
            while (point) |child| : (point = tree.elements[child].next_sibling) {
                const element = tree.elements[child];
                if (!element.is(uri, "pt")) return unsupported;
                if (ordinal == index) {
                    try edits.append(a, .{ .start = element.start_tag.start, .end = element.end, .text = "", .serialized_xml = "" });
                } else if (ordinal > index) {
                    try edits.append(a, try attribute(a, tree, child, "<c:pt idx=\"", ordinal - 1));
                }
                ordinal += 1;
            }
            if (ordinal != count) return unsupported;
        },
    }
}

pub fn write(a: std.mem.Allocator, xml: []const u8, change: Change) ![]u8 {
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const arena = scratch.allocator();
    const view = try read(arena, xml);
    const label = switch (change) {
        .add => |add| blk: {
            if (!view.canAdd()) return error.LimitExceeded;
            if (add.values.len != view.seriesCount()) return error.InvalidChartCategoryValues;
            break :blk add.label;
        },
        .remove => |remove| blk: {
            const index = remove.ordinal;
            if (index >= view.categories.len) return error.InvalidChartCategoryIndex;
            if (!std.mem.eql(u8, view.categories[index], remove.expected_label)) return error.StaleChartCategoryLabel;
            if (!view.canRemove()) return error.MinimumChartCategories;
            break :blk "";
        },
    };
    const next_categories = try updated(arena, view.categories, change, label);
    var tree = try tree_module.parse(arena, xml, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    var edits: std.ArrayList(source_writer.Change) = .empty;
    var cursor: usize = 0;
    for (view.plots) |plot| {
        const next_series = try arena.dupe(model.Series, plot.data.series);
        for (plot.identities, next_series) |identity, *row| {
            while (cursor < tree.elements.len and !tree.elements[cursor].is(uri, "ser")) cursor += 1;
            if (cursor == tree.elements.len) return unsupported;
            const node = cursor;
            cursor += 1;
            const addition = if (change == .add) try inputValue(change.add.values, identity.index) else "";
            row.values = try updated(arena, row.values, change, addition);
            try editCache(arena, &tree, try directChild(&tree, node, "cat"), view.categories.len, true, change, label, &edits);
            try editCache(arena, &tree, try directChild(&tree, node, "val"), view.categories.len, false, change, addition, &edits);
        }
        try model.validateFor(.{ .categories = next_categories, .series = next_series }, plot.profile);
        if (plot.profile) |profile| switch (profile.kind) {
            .pieChart, .pie3DChart, .ofPieChart => try @import("chart_category_circular.zig").validate(arena, next_series[0].values, profile.kind == .ofPieChart),
            else => {},
        };
    }
    const output = try source_writer.write(a, xml, edits.items, model.max_xml_bytes);
    errdefer a.free(output);
    _ = try read(arena, output);
    return output;
}

test "category structure updates both combo plots by stable series identity" {
    const t = std.testing;
    var scratch = std.heap.ArenaAllocator.init(t.allocator);
    defer scratch.deinit();
    const a = scratch.allocator();
    const xml = try @import("chart_create_xml.zig").createFor(a, .{
        .combo = .{},
        .categories = &.{ "same", "remove", "same" },
        .series = &.{
            .{ .name = "Column", .values = &.{ "1", "2", "3" }, .family = .column, .value_axis = .primary },
            .{ .name = "Line", .values = &.{ "4", "5", "6" }, .family = .line, .value_axis = .primary },
        },
    }, null);
    const label = "  새 <&> 😀  ";
    const added = try write(a, xml, .{ .add = .{ .label = label, .values = &.{
        .{ .idx = 1, .value = "20.50" },
        .{ .idx = 0, .value = "-0" },
    } } });
    const observed = try read(a, added);
    try t.expectEqual(@as(usize, 2), observed.plots.len);
    try t.expectEqualStrings(label, observed.categories[3]);
    try t.expectEqualStrings("-0", observed.plots[0].data.series[0].values[3]);
    try t.expectEqualStrings("20.50", observed.plots[1].data.series[0].values[3]);
    try t.expectEqualStrings(xml, try write(a, added, .{ .remove = .{ .ordinal = 3, .expected_label = label } }));
    try t.expectError(error.StaleChartCategoryLabel, write(a, added, .{ .remove = .{ .ordinal = 1, .expected_label = "same" } }));
    const removed = try read(a, try write(a, added, .{ .remove = .{ .ordinal = 1, .expected_label = "remove" } }));
    try t.expectEqualStrings("same", removed.categories[1]);
    try t.expectEqualStrings("3", removed.plots[0].data.series[0].values[1]);
    try t.expectEqualStrings("6", removed.plots[1].data.series[0].values[1]);
    try t.expectEqual(@as(u32, 1), removed.plots[1].identities[0].index);
    try t.expectError(error.InvalidChartCategoryValues, write(a, xml, .{ .add = .{
        .label = "duplicate",
        .values = &.{ .{ .idx = 0, .value = "1" }, .{ .idx = 0, .value = "2" } },
    } }));
}

test "category structure refuses removing the last category or shrinking a surface below two" {
    const t = std.testing;
    var scratch = std.heap.ArenaAllocator.init(t.allocator);
    defer scratch.deinit();
    const a = scratch.allocator();
    const create = @import("chart_create_xml.zig");
    const single = try create.createFor(a, .{
        .categories = &.{"A"},
        .series = &.{.{ .name = "S", .values = &.{"1"} }},
    }, null);
    const change: Change = .{ .remove = .{ .ordinal = 0, .expected_label = "A" } };
    try t.expect(!(try read(a, single)).canRemove());
    try t.expectError(error.MinimumChartCategories, write(a, single, change));
    const surface = try create.createFor(a, .{
        .categories = &.{ "A", "B" },
        .series = &.{ .{ .name = "S", .values = &.{ "1", "2" } }, .{ .name = "T", .values = &.{ "3", "4" } } },
    }, .{ .kind = .surfaceChart, .wireframe = false });
    try t.expect(!(try read(a, surface)).canRemove());
    try t.expectError(error.MinimumChartCategories, write(a, surface, change));
}

test "category structure recognizes exact own circular rows and automatic split only" {
    const t = std.testing;
    var scratch = std.heap.ArenaAllocator.init(t.allocator);
    defer scratch.deinit();
    const a = scratch.allocator();
    const data: model.Data = .{
        .categories = &.{ "A", "B" },
        .series = &.{.{ .name = "S", .values = &.{ "1", "2" } }},
    };
    const create = @import("chart_create_xml.zig");
    const pie = try create.createFor(a, data, .{ .kind = .pieChart });
    try t.expectError(error.UnsupportedChartSeriesStructure, series.readCurrent(a, pie));
    const styled = try std.mem.replaceOwned(u8, a, pie, "<c:cat>", "<c:dPt><c:idx val=\"0\"/></c:dPt><c:cat>");
    try t.expectError(error.SourceBindingMismatch, read(a, styled));
    const split = try create.createFor(a, data, .{ .kind = .ofPieChart, .of_pie_type = .pie });
    try t.expect(!(try read(a, split)).canRemove());
    const custom = try std.mem.replaceOwned(u8, a, split, "<c:splitType val=\"auto\"/>", "<c:splitType val=\"cust\"/><c:custSplit><c:secondPiePt val=\"1\"/></c:custSplit>");
    try t.expectError(error.UnsupportedChartSeriesStructure, read(a, custom));
}

test "category structure stock roles follow exact authored marker and shell rather than names" {
    const t = std.testing;
    var scratch = std.heap.ArenaAllocator.init(t.allocator);
    defer scratch.deinit();
    const a = scratch.allocator();
    const first: model.Data = .{ .categories = &.{"A"}, .series = &[_]model.Series{
        .{ .name = "close", .values = &.{"9"}, .stock_role = .high },
        .{ .name = "high", .values = &.{"1"}, .stock_role = .low },
        .{ .name = "low", .values = &.{"3"}, .stock_role = .close },
    } };
    const layout: profiles.Profile = .{ .kind = .stockChart, .stock_layout = .highLowClose };
    const base = try @import("chart_create_xml.zig").createFor(a, first, layout);
    const xml = try @import("chart_create_title.zig").insert(a, base, " 주가 😀 ");
    const before = try read(a, xml);
    try t.expectEqualDeep(@as(?profiles.Profile, layout), before.plots[0].profile);
    try t.expect(!before.canRemove());
    try t.expectError(error.UnsupportedChartSeriesStructure, series.readCurrent(a, xml));
    for (before.plots[0].data.series, [_]profiles.StockRole{ .high, .low, .close }) |row, role| {
        try t.expectEqual(@as(?profiles.StockRole, role), row.stock_role);
    }
    var values = [_]Value{ .{ .idx = 2, .value = "10" }, .{ .idx = 0, .value = "6" }, .{ .idx = 1, .value = "1" } };
    const add: Change = .{ .add = .{ .label = "B", .values = &values } };
    try t.expectError(error.InvalidChartStockValues, write(a, xml, add));
    values[0].value = "5";
    const added = try write(a, xml, add);
    try t.expectEqualStrings(xml, try write(a, added, .{ .remove = .{ .ordinal = 1, .expected_label = "B" } }));

    const marker = "<c:symbol val=\"dash\"/>";
    const at = std.mem.indexOf(u8, xml, marker) orelse return error.TestMarkerMissing;
    const malformed = try std.mem.concat(a, u8, &.{ xml[0..at], "<c:symbol val=\"none\"/>", xml[at + marker.len ..] });
    try t.expectError(error.SourceBindingMismatch, read(a, malformed));
    const tail = "<c:hiLowLines/>";
    const after_lines = (std.mem.indexOf(u8, xml, tail) orelse return error.TestMarkerMissing) + tail.len;
    const wrong_layout = try std.mem.concat(a, u8, &.{ xml[0..after_lines], "<c:upDownBars><c:gapWidth val=\"150\"/><c:upBars/><c:downBars/></c:upDownBars>", xml[after_lines..] });
    try t.expectError(error.UnsupportedChartSeriesStructure, series.readCategories(a, wrong_layout));
}
