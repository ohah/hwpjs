//! Convert the two authored Cartesian plot kinds without rewriting their data.
const std = @import("std");
const Tree = @import("chart_tree.zig").Tree;
const Span = @import("xml_part_tree.zig").Span;
const structure = @import("chart_series_structure.zig");
const uri = @import("chart_namespace.zig").uri;
const unsupported = error.UnsupportedChartKindConversion;

pub const Dimension = enum { flat, depth };
pub const Kind = enum {
    lineChart,
    areaChart,
    line3DChart,
    area3DChart,

    pub fn dimension(self: Kind) Dimension {
        return switch (self) {
            .lineChart, .areaChart => .flat,
            .line3DChart, .area3DChart => .depth,
        };
    }
};
pub const Grouping = enum { standard, stacked, percentStacked };
pub const Change = struct { expected: Kind, value: Kind };
pub const Observation = struct { kind: Kind, grouping: Grouping };

const Site = struct {
    observation: Observation,
    open: Span,
    close: Span,
};

pub fn proveLineArea(a: std.mem.Allocator, tree: *const Tree, allow_depth: bool) !struct { plot: usize, current: structure.Current } {
    const plot = for (tree.elements, 0..) |_, node| {
        const candidate = @import("chart_plot_kind.zig").selected(tree, node) orelse continue;
        switch (candidate) {
            .lineChart, .areaChart => {},
            .line3DChart, .area3DChart => if (!allow_depth) return unsupported,
            else => return unsupported,
        }
        break node;
    } else return unsupported;
    const current = try structure.readCurrent(a, tree.source);
    // readCurrent proves the full shell and each row, with one exception for
    // inline spPr. Keep conversion scoped to exact authored rows.
    var plot_child = tree.elements[plot].first_child;
    while (plot_child) |row| : (plot_child = tree.elements[row].next_sibling) {
        if (!tree.elements[row].is(uri, "ser")) continue;
        var series_child = tree.elements[row].first_child;
        while (series_child) |child| : (series_child = tree.elements[child].next_sibling) {
            if (tree.elements[child].is(uri, "spPr")) return unsupported;
        }
    }

    return .{ .plot = plot, .current = current };
}

fn read(a: std.mem.Allocator, tree: *const Tree, dimension: Dimension) !Site {
    const proof = try proveLineArea(a, tree, dimension == .depth);
    const plot = proof.plot;
    const current = proof.current;
    const profile = current.profile orelse return unsupported;
    const kind = std.meta.stringToEnum(Kind, @tagName(profile.kind)) orelse return unsupported;
    if (kind.dimension() != dimension) return unsupported;
    const grouping: Grouping = switch (profile.grouping orelse return unsupported) {
        .standard => .standard,
        .stacked => .stacked,
        .percentStacked => .percentStacked,
        else => return unsupported,
    };

    if (dimension == .depth and grouping == .stacked) try validateStack(current.data);
    const element = tree.elements[plot];
    const start = element.start_tag;
    const end = element.end_tag orelse return unsupported;
    return .{
        .observation = .{ .kind = kind, .grouping = grouping },
        .open = .{ .start = start.start + "<c:".len, .end = start.end - ">".len },
        .close = .{ .start = end.start + "</c:".len, .end = end.end - ">".len },
    };
}

pub fn validateStack(data: @import("chart_create_data.zig").Data) !void {
    for (0..data.categories.len) |index| {
        var cumulative: f64 = 0;
        for (data.series) |series| {
            cumulative += try std.fmt.parseFloat(f64, series.values[index]);
            if (!std.math.isFinite(cumulative)) return error.ChartLineStackOverflow;
        }
    }
}

pub fn observe(a: std.mem.Allocator, tree: *const Tree, dimension: Dimension) !Observation {
    return (try read(a, tree, dimension)).observation;
}

pub fn write(a: std.mem.Allocator, tree: *const Tree, change: Change, limit: usize) ![]u8 {
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const arena = scratch.allocator();
    const dimension = change.expected.dimension();
    if (change.value.dimension() != dimension) return unsupported;
    const site = try read(arena, tree, dimension);
    if (site.observation.kind != change.expected) return error.StaleChartKind;
    const output = try @import("xml_source_writer.zig").write(a, tree.source, &.{
        .{ .start = site.open.start, .end = site.open.end, .text = @tagName(change.value) },
        .{ .start = site.close.start, .end = site.close.end, .text = @tagName(change.value) },
    }, limit);
    errdefer a.free(output);
    const parsed = try @import("chart_tree.zig").parse(arena, output, 0, .{ .max_xml_bytes = limit });
    const after = try observe(arena, &parsed, dimension);
    if (after.kind != change.value or after.grouping != site.observation.grouping)
        return error.ChartRepresentationMismatch;
    return output;
}

test "HWPX chart kind conversion changes only two plot names for all authored groupings" {
    const t = std.testing;
    var scratch = std.heap.ArenaAllocator.init(t.allocator);
    defer scratch.deinit();
    const a = scratch.allocator();
    const data: @import("chart_create_data.zig").Data = .{
        .categories = &.{ "A", "B", "C" },
        .series = &.{
            .{ .name = "One", .values = &.{ "4", "-4", "-0" } },
            .{ .name = "Two", .values = &.{ "-2", "2", "0" } },
        },
    };
    const create = @import("chart_create_xml.zig");
    const titles = @import("chart_create_title.zig");
    const parse = @import("chart_tree.zig").parse;
    for ([_]@import("chart_create_profile.zig").Grouping{ .standard, .stacked, .percentStacked }) |grouping| {
        const line = try titles.insert(a, try create.createFor(a, data, .{ .kind = .lineChart, .grouping = grouping }), "  제목 😀 &  ");
        const area = try titles.insert(a, try create.createFor(a, data, .{ .kind = .areaChart, .grouping = grouping }), "  제목 😀 &  ");
        const before = try parse(a, line, 0, .{});
        try t.expectEqualStrings(area, try write(a, &before, .{ .expected = .lineChart, .value = .areaChart }, 8 * 1024 * 1024));
        const after = try parse(a, area, 0, .{});
        try t.expectEqualStrings(line, try write(a, &after, .{ .expected = .areaChart, .value = .lineChart }, 8 * 1024 * 1024));
        try t.expectError(error.StaleChartKind, write(a, &before, .{ .expected = .areaChart, .value = .lineChart }, 8 * 1024 * 1024));
        const styled = try std.mem.replaceOwned(u8, a, line, "</c:tx><c:cat>", "</c:tx><c:spPr/><c:cat>");
        const style_tree = try parse(a, styled, 0, .{});
        try t.expectError(unsupported, observe(a, &style_tree, .flat));
    }
}

test "HWPX chart 3D kind conversion preserves signed groupings and depth shell" {
    const t = std.testing;
    var scratch = std.heap.ArenaAllocator.init(t.allocator);
    defer scratch.deinit();
    const a = scratch.allocator();
    const model = @import("chart_create_data.zig");
    const data: model.Data = .{
        .categories = &.{ "A", "B", "C" },
        .series = &.{
            .{ .name = "One", .values = &.{ "4", "-4", "-0" } },
            .{ .name = "Two", .values = &.{ "-2", "2", "0" } },
        },
    };
    const create = @import("chart_create_xml.zig");
    const titles = @import("chart_create_title.zig");
    const parse = @import("chart_tree.zig").parse;
    for ([_]@import("chart_create_profile.zig").Grouping{ .standard, .stacked, .percentStacked }) |grouping| {
        const line = try titles.insert(a, try create.createFor(a, data, .{ .kind = .line3DChart, .grouping = grouping }), "  깊이 😀 &  ");
        const area = try titles.insert(a, try create.createFor(a, data, .{ .kind = .area3DChart, .grouping = grouping }), "  깊이 😀 &  ");
        const before = try parse(a, line, 0, .{});
        const after = try parse(a, area, 0, .{});
        try t.expectEqualStrings(area, try write(a, &before, .{ .expected = .line3DChart, .value = .area3DChart }, model.max_xml_bytes));
        try t.expectEqualStrings(line, try write(a, &after, .{ .expected = .area3DChart, .value = .line3DChart }, model.max_xml_bytes));
        try t.expectError(unsupported, observe(a, &before, .flat));
        try t.expectError(unsupported, write(a, &before, .{ .expected = .line3DChart, .value = .areaChart }, model.max_xml_bytes));
    }
    const unbounded = try create.createFor(a, .{
        .categories = &.{ "A", "B" },
        .series = &.{
            .{ .name = "One", .values = &.{ "1e308", "-1e308" } },
            .{ .name = "Two", .values = &.{ "1e308", "-1e308" } },
        },
    }, .{ .kind = .area3DChart, .grouping = .stacked });
    const broken = try parse(a, unbounded, 0, .{});
    try t.expectError(error.ChartLineStackOverflow, observe(a, &broken, .depth));
}
