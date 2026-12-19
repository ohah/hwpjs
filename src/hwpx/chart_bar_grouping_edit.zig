//! Change only the authored grouping and its direction-independent overlap.
const std = @import("std");
const bar = @import("chart_bar_direction_edit.zig");
const Tree = @import("chart_tree.zig").Tree;
const source_writer = @import("xml_source_writer.zig");
const model = @import("chart_create_data.zig");

pub const Grouping = bar.Grouping;
pub const Change = struct { expected: Grouping, value: Grouping };

fn validateStack(data: model.Data) !void {
    // Mirror the preview: each category has independent signed totals.
    for (0..data.categories.len) |index| {
        var positive: f64 = 0;
        var negative: f64 = 0;
        for (data.series) |series| {
            const value = try std.fmt.parseFloat(f64, series.values[index]);
            if (value < 0) negative += value else positive += value;
        }
        if (!std.math.isFinite(positive) or !std.math.isFinite(negative)) return error.ChartStackOverflow;
    }
}

pub fn observe(a: std.mem.Allocator, tree: *const Tree) !bar.Observation {
    const site = try bar.read(a, tree);
    if (site.observation.grouping == .stacked) try validateStack(site.data);
    return site.observation;
}

pub fn write(a: std.mem.Allocator, tree: *const Tree, change: Change, limit: usize) ![]u8 {
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const arena = scratch.allocator();
    const site = try bar.read(arena, tree);
    if (site.observation.grouping != change.expected) return error.StaleChartBarGrouping;
    if (change.value == .stacked) try validateStack(site.data);
    if (change.value == .standard and site.observed != null) return error.UnsupportedChartBarGrouping;
    const overlap = if (change.value == .clustered or change.value == .standard) "0" else "100";
    const tag_end = "\"/>".len;
    var edits: [2]source_writer.Change = undefined;
    edits[0] = .{ .start = site.grouping.start, .end = site.grouping.end, .text = @tagName(change.value) };
    var len: usize = 1;
    if (site.observation.plot_kind == .barChart) {
        if (site.overlap) |span| {
            edits[1] = if (site.observed != null and change.value == .clustered)
                .{ .start = site.after_gap, .end = span.end + tag_end, .text = "", .serialized_xml = "" }
            else
                .{ .start = span.start, .end = span.end, .text = overlap };
            len = 2;
        } else if (change.value != .clustered) {
            // The observed clustered envelope did not write an overlap leaf.
            edits[1] = .{ .start = site.after_gap, .end = site.after_gap, .text = "", .serialized_xml = "<c:overlap val=\"100\"/>" };
            len = 2;
        }
    }
    const output = try source_writer.write(a, tree.source, edits[0..len], limit);
    errdefer a.free(output);
    const parsed = try @import("chart_tree.zig").parse(arena, output, 0, .{ .max_xml_bytes = limit });
    const after = try observe(arena, &parsed);
    if (after.grouping != change.value or after.direction != site.observation.direction or after.plot_kind != site.observation.plot_kind)
        return error.ChartRepresentationMismatch;
    return output;
}

test "HWPX bar grouping preserves every typed direction and all unrelated source" {
    const t = std.testing;
    var scratch = std.heap.ArenaAllocator.init(t.allocator);
    defer scratch.deinit();
    const a = scratch.allocator();
    const profiles = @import("chart_create_profile.zig");
    const create = @import("chart_create_xml.zig");
    const parse = @import("chart_tree.zig").parse;
    const data: model.Data = .{
        .categories = &.{ "A", "B", "C" },
        .series = &.{
            .{ .name = "One", .values = &.{ "4", "-4", "-0" } },
            .{ .name = "Two", .values = &.{ "-2", "2", "0" } },
        },
    };
    const groups = [_]Grouping{ .standard, .clustered, .stacked, .percentStacked };
    for (groups) |from| {
        const source = try create.legacyBar(a, data, .col, std.meta.stringToEnum(profiles.Grouping, @tagName(from)).?);
        const tree = try parse(a, source, 0, .{});
        for (groups) |to| {
            const target = try create.legacyBar(a, data, .col, std.meta.stringToEnum(profiles.Grouping, @tagName(to)).?);
            try t.expectEqualStrings(target, try write(a, &tree, .{ .expected = from, .value = to }, model.max_xml_bytes));
        }
    }
    for ([_]@import("chart_plot_kind.zig").Kind{ .barChart, .bar3DChart }) |kind| {
        for ([_]profiles.Direction{ .col, .bar }) |direction| {
            for (groups) |from| {
                const source = try create.createFor(a, data, .{ .kind = kind, .bar_direction = direction, .grouping = std.meta.stringToEnum(profiles.Grouping, @tagName(from)).? });
                const tree = try parse(a, source, 0, .{});
                for (groups) |to| {
                    if (from == to) continue;
                    const target = try create.createFor(a, data, .{ .kind = kind, .bar_direction = direction, .grouping = std.meta.stringToEnum(profiles.Grouping, @tagName(to)).? });
                    try t.expectEqualStrings(target, try write(a, &tree, .{ .expected = from, .value = to }, model.max_xml_bytes));
                }
            }
        }
    }
}

test "HWPX bar grouping refuses signed overflow in either stack" {
    const t = std.testing;
    for ([_][]const u8{ "1e308", "-1e308" }) |large| {
        var scratch = std.heap.ArenaAllocator.init(t.allocator);
        defer scratch.deinit();
        const a = scratch.allocator();
        const xml = try @import("chart_create_xml.zig").create(a, .{
            .categories = &.{ "A", "B" },
            .series = &.{
                .{ .name = "One", .values = &.{ large, "-0" } },
                .{ .name = "Two", .values = &.{ large, "0" } },
            },
        });
        const tree = try @import("chart_tree.zig").parse(a, xml, 0, .{});
        try t.expectError(error.ChartStackOverflow, write(a, &tree, .{ .expected = .clustered, .value = .stacked }, model.max_xml_bytes));
        _ = try write(a, &tree, .{ .expected = .clustered, .value = .percentStacked }, model.max_xml_bytes);
    }
}
