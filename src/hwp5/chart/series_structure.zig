//! Series structure for the exact registered HWP5 column/line author profile.
const std = @import("std");
const data = @import("../../hwpx/chart_create_data.zig");
const xml_edit = @import("literal_edit_xml.zig");
const Tree = @import("../../hwpx/xml_part_tree.zig").Tree;

pub const PhysicalSeries = struct { seriesNode: usize, index: usize, order: usize };
pub const Offer = struct { seriesNode: usize, index: usize, order: usize, canRemove: bool, name: []const u8 };
pub const PlotOffer = struct { plotNode: usize, kind: enum { barChart, lineChart }, canAdd: bool, series: []const Offer };
pub const Change = union(enum) {
    append: struct { name: []const u8, values: []const []const u8 },
    remove: PhysicalSeries,
};
pub const Binding = struct {
    ticket: @import("../../model/history_mutation_epoch.zig").Ticket,
    target: @import("literal_edit_request.zig").Target,
    source_xml_sha256: [32]u8,
    plot_node: usize,
    pixel_width: u32,
    pixel_height: u32,
};
pub const Request = struct {
    binding: Binding,
    change: Change,
    rendered: @import("create_rendered_resources.zig").Payload,
};
pub const Inventory = struct {
    plots: [2]PlotOffer,
    categories: []const []const u8,
    rows: []Offer,
    storage: std.heap.ArenaAllocator,
    pub fn deinit(self: *Inventory) void {
        self.storage.deinit();
        self.* = undefined;
    }
};

pub fn inventory(a: std.mem.Allocator, current: *const xml_edit.Prepared) !Inventory {
    const plots = current.values.plots.plots;
    if (current.profile != .spec24_column_line_combo_literals_v1 or plots.len != 2)
        return error.UnsupportedChartSeriesStructure;
    const model = current.data.data;
    var storage = std.heap.ArenaAllocator.init(a);
    errdefer storage.deinit();
    const own = storage.allocator();
    const rows = try own.alloc(Offer, model.series.len);
    const categories = try own.alloc([]const u8, model.categories.len);
    for (categories, model.categories) |*out, text| out.* = try own.dupe(u8, text);
    const can_add = rows.len < data.max_series and
        2 * model.categories.len * (rows.len + 1) <= data.max_points;
    var offers: [2]PlotOffer = undefined;
    var ordinal: usize = 0;
    for (plots, &offers, 0..) |plot, *offer, i| {
        const begin = ordinal;
        for (plot.series_nodes) |node| {
            rows[ordinal] = .{
                .seriesNode = node,
                .index = ordinal,
                .order = ordinal,
                .canRemove = plot.series_nodes.len > 1,
                .name = try own.dupe(u8, model.series[ordinal].name),
            };
            ordinal += 1;
        }
        offer.* = .{ .plotNode = plot.node, .kind = if (i == 0) .barChart else .lineChart, .canAdd = can_add, .series = rows[begin..ordinal] };
    }
    return .{ .plots = offers, .categories = categories, .rows = rows, .storage = storage };
}

fn digest(bytes: []const u8) [32]u8 {
    var result: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &result, .{});
    return result;
}

pub fn prepare(a: std.mem.Allocator, source: []const u8, binding: Binding, change: Change, limit: usize) !xml_edit.Prepared {
    var before = try xml_edit.prepare(a, source, binding.source_xml_sha256, &.{}, limit);
    defer before.deinit(a);
    var rows = try inventory(a, &before);
    defer rows.deinit();
    const selected: usize = for (rows.plots, 0..) |plot, i| {
        if (plot.plotNode == binding.plot_node) break i;
    } else return error.SourceBindingMismatch;
    const plot = rows.plots[selected];
    const original = before.data.data;
    var next: [data.max_series]data.Series = undefined;
    const edit_index: usize, const inserted: bool = switch (change) {
        .append => |item| blk: {
            if (!plot.canAdd) return error.LimitExceeded;
            const at = plot.series[plot.series.len - 1].order + 1;
            @memcpy(next[0..at], original.series[0..at]);
            next[at] = .{
                .name = item.name,
                .values = item.values,
                .family = if (selected == 0) .column else .line,
                .value_axis = if (selected == 1 and original.combo.?.secondary_axis != null) .secondary else .primary,
            };
            @memcpy(next[at + 1 ..][0 .. original.series.len - at], original.series[at..]);
            break :blk .{ at, true };
        },
        .remove => |item| blk: {
            for (plot.series) |row| {
                if (item.seriesNode != row.seriesNode or item.index != row.index or item.order != row.order) continue;
                if (!row.canRemove) return error.CannotRemoveLastChartPlotSeries;
                const at = row.order;
                @memcpy(next[0..at], original.series[0..at]);
                @memcpy(next[at .. original.series.len - 1], original.series[at + 1 ..]);
                break :blk .{ at, false };
            }
            return error.SourceBindingMismatch;
        },
    };
    const count = if (inserted) original.series.len + 1 else original.series.len - 1;
    const candidate = try @import("create_profile.zig").createWithTitle(a, .{
        .categories = original.categories,
        .series = next[0..count],
        .combo = original.combo,
    }, .native_spec24_registered_png_column_line_combo, try xml_edit.authoredTitle(&before.values));
    defer a.free(candidate);
    var after = try xml_edit.prepare(a, candidate, digest(candidate), &.{}, limit);
    errdefer after.deinit(a);
    if (after.profile != before.profile or after.combo_placement != before.combo_placement)
        return error.ChartSeriesStructureVerificationFailed;
    try verify(a, source, candidate, &before, &after, edit_index, inserted);
    after.changed = true;
    return after;
}

fn verify(a: std.mem.Allocator, source: []const u8, candidate: []const u8, before: *const xml_edit.Prepared, after: *const xml_edit.Prepared, at: usize, inserted: bool) !void {
    const parser = @import("../../hwpx/chart_tree.zig");
    var old = try parser.parse(a, source, 0, .{ .max_xml_bytes = data.max_xml_bytes });
    defer old.deinit(a);
    var new = try parser.parse(a, candidate, 0, .{ .max_xml_bytes = data.max_xml_bytes });
    defer new.deinit(a);
    const old_plots = before.values.plots.plots;
    const new_plots = after.values.plots.plots;
    if (old_plots.len != 2 or new_plots.len != 2) return error.ChartSeriesStructureVerificationFailed;
    var old_end: usize = 0;
    var new_end: usize = 0;
    for (old_plots, new_plots) |left, right| {
        const old_start = old.elements[left.series_nodes[0]].start_tag.start;
        const new_start = new.elements[right.series_nodes[0]].start_tag.start;
        try exact(source[old_end..old_start], candidate[new_end..new_start]);
        old_end = try seriesEnd(&old, left.series_nodes);
        new_end = try seriesEnd(&new, right.series_nodes);
    }
    try exact(source[old_end..], candidate[new_end..]);
    var old_rows = try inventory(a, before);
    defer old_rows.deinit();
    var new_rows = try inventory(a, after);
    defer new_rows.deinit();
    for (old_rows.rows, 0..) |left, ordinal| {
        if (!inserted and ordinal == at) continue;
        const next = if (inserted and ordinal >= at) ordinal + 1 else if (!inserted and ordinal > at) ordinal - 1 else ordinal;
        const right = new_rows.rows[next];
        if (ordinal == next)
            try exact(old.sourceOf(left.seriesNode), new.sourceOf(right.seriesNode))
        else
            try exact(try afterIdentity(&old, left), try afterIdentity(&new, right));
    }
}

fn seriesEnd(tree: *const Tree, nodes: []const usize) !usize {
    var end = tree.elements[nodes[0]].start_tag.start;
    for (nodes) |node| {
        if (tree.elements[node].start_tag.start != end) return error.ChartSeriesStructureVerificationFailed;
        end = tree.elements[node].end;
    }
    return end;
}

fn afterIdentity(tree: *const Tree, row: Offer) ![]const u8 {
    var buffer: [128]u8 = undefined;
    const prefix = try std.fmt.bufPrint(&buffer, "<c:ser><c:idx val=\"{d}\"/><c:order val=\"{d}\"/>", .{ row.index, row.order });
    const raw = tree.sourceOf(row.seriesNode);
    if (!std.mem.startsWith(u8, raw, prefix)) return error.ChartSeriesStructureVerificationFailed;
    return raw[prefix.len..];
}

fn exact(left: []const u8, right: []const u8) !void {
    if (!std.mem.eql(u8, left, right)) return error.ChartSeriesStructureVerificationFailed;
}
