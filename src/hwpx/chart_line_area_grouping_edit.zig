//! Exact grouping scalar edits for the authored line/area families.
const std = @import("std");
const Tree = @import("chart_tree.zig").Tree;
const Span = @import("xml_part_tree.zig").Span;
const model = @import("chart_create_data.zig");
const kind_edit = @import("chart_kind_edit.zig");
const uri = @import("chart_namespace.zig").uri;
const unsupported = error.UnsupportedChartLineAreaGrouping;

pub const Grouping = kind_edit.Grouping;
pub const Kind = enum { lineChart, areaChart, line3DChart, area3DChart };
pub const Change = struct { expected: Grouping, value: Grouping };
pub const Observation = struct { plot_kind: Kind, grouping: Grouping };

const Site = struct { observation: Observation, span: Span, data: model.Data };

fn read(a: std.mem.Allocator, tree: *const Tree) !Site {
    const proof = kind_edit.proveLineArea(a, tree, true) catch |err| switch (err) {
        error.UnsupportedChartKindConversion => return unsupported,
        else => return err,
    };
    const profile = proof.current.profile orelse return unsupported;
    const plot_kind = std.meta.stringToEnum(Kind, @tagName(profile.kind)) orelse return unsupported;
    const grouping = std.meta.stringToEnum(Grouping, @tagName(profile.grouping orelse return unsupported)) orelse return unsupported;
    var child = tree.elements[proof.plot].first_child;
    const node = while (child) |node| : (child = tree.elements[node].next_sibling) {
        if (tree.elements[node].is(uri, "grouping")) break node;
    } else return unsupported;
    const prefix = "<c:grouping val=\"";
    const suffix = "\"/>";
    const source = tree.sourceOf(node);
    if (!std.mem.startsWith(u8, source, prefix) or !std.mem.endsWith(u8, source, suffix)) return unsupported;
    return .{
        .observation = .{ .plot_kind = plot_kind, .grouping = grouping },
        .span = .{ .start = tree.elements[node].start_tag.start + prefix.len, .end = tree.elements[node].end - suffix.len },
        .data = proof.current.data,
    };
}

fn validateStack(data: model.Data) !void {
    for (0..data.categories.len) |index| {
        var cumulative: f64 = 0;
        for (data.series) |series| {
            cumulative += try std.fmt.parseFloat(f64, series.values[index]);
            if (!std.math.isFinite(cumulative)) return error.ChartLineStackOverflow;
        }
    }
}

pub fn observe(a: std.mem.Allocator, tree: *const Tree) !Observation {
    const site = try read(a, tree);
    if (site.observation.grouping == .stacked) try validateStack(site.data);
    return site.observation;
}

pub fn write(a: std.mem.Allocator, tree: *const Tree, change: Change, limit: usize) ![]u8 {
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const arena = scratch.allocator();
    const site = try read(arena, tree);
    if (site.observation.grouping != change.expected) return error.StaleChartLineAreaGrouping;
    if (change.value == .stacked) try validateStack(site.data);
    const output = try @import("xml_source_writer.zig").write(a, tree.source, &.{.{
        .start = site.span.start,
        .end = site.span.end,
        .text = @tagName(change.value),
    }}, limit);
    errdefer a.free(output);
    const parsed = try @import("chart_tree.zig").parse(arena, output, 0, .{ .max_xml_bytes = limit });
    const after = try observe(arena, &parsed);
    if (after.grouping != change.value or after.plot_kind != site.observation.plot_kind) return error.ChartRepresentationMismatch;
    return output;
}

test "HWPX line area grouping changes only the authored scalar in every family" {
    const t = std.testing;
    var scratch = std.heap.ArenaAllocator.init(t.allocator);
    defer scratch.deinit();
    const a = scratch.allocator();
    const profiles = @import("chart_create_profile.zig");
    const create = @import("chart_create_xml.zig");
    const title = @import("chart_create_title.zig");
    const parse = @import("chart_tree.zig").parse;
    const data: model.Data = .{
        .categories = &.{ "A", "B", "C" },
        .series = &.{
            .{ .name = "One", .values = &.{ "4", "-4", "-0" } },
            .{ .name = "Two", .values = &.{ "-2", "2", "0" } },
        },
    };
    const groups = [_]Grouping{ .standard, .stacked, .percentStacked };
    for ([_]@import("chart_plot_kind.zig").Kind{ .lineChart, .areaChart, .line3DChart, .area3DChart }) |kind| {
        for (groups) |from| {
            const source = try title.insert(a, try create.createFor(a, data, .{ .kind = kind, .grouping = std.meta.stringToEnum(profiles.Grouping, @tagName(from)).? }), "  영역 😀 &  ");
            const tree = try parse(a, source, 0, .{});
            for (groups) |to| {
                if (from == to) continue;
                const target = try title.insert(a, try create.createFor(a, data, .{ .kind = kind, .grouping = std.meta.stringToEnum(profiles.Grouping, @tagName(to)).? }), "  영역 😀 &  ");
                try t.expectEqualStrings(target, try write(a, &tree, .{ .expected = from, .value = to }, model.max_xml_bytes));
            }
        }
    }
}

test "HWPX line area grouping rejects intermediate signed overflow before cancellation" {
    const t = std.testing;
    for ([_][2][]const u8{ .{ "1e308", "-1e308" }, .{ "-1e308", "1e308" } }) |values| {
        var scratch = std.heap.ArenaAllocator.init(t.allocator);
        defer scratch.deinit();
        const a = scratch.allocator();
        const xml = try @import("chart_create_xml.zig").createFor(a, .{
            .categories = &.{ "A", "B" },
            .series = &.{
                .{ .name = "One", .values = &.{ values[0], "-0" } },
                .{ .name = "Two", .values = &.{ values[0], "0" } },
                .{ .name = "Three", .values = &.{ values[1], "0" } },
            },
        }, .{ .kind = .line3DChart, .grouping = .standard });
        const tree = try @import("chart_tree.zig").parse(a, xml, 0, .{});
        try t.expectError(error.ChartLineStackOverflow, write(a, &tree, .{ .expected = .standard, .value = .stacked }, model.max_xml_bytes));
        _ = try write(a, &tree, .{ .expected = .standard, .value = .percentStacked }, model.max_xml_bytes);
    }
}
