//! Chart-wide changes to the mirrored category/value caches of exact authored HWP5 charts.
const std = @import("std");
const model = @import("../../hwpx/chart_create_data.zig");
const xml_edit = @import("literal_edit_xml.zig");
const profiles = @import("literal_edit_profile.zig");
const create_profile = @import("create_profile.zig");
const namespace = @import("../../hwpx/chart_namespace.zig").uri;
const Tree = @import("../../hwpx/chart_tree.zig").Tree;

pub const Series = struct { seriesNode: usize, plotNode: usize, name: []const u8 };
pub const Value = struct { seriesNode: usize, value: []const u8 };
pub const Change = union(enum) {
    append_category: struct { label: []const u8, values: []const Value },
    remove_category: struct { categoryIndex: usize, expectedLabel: []const u8 },
};
pub const Binding = struct {
    ticket: @import("../../model/history_mutation_epoch.zig").Ticket,
    target: @import("literal_edit_request.zig").Target,
    source_xml_sha256: [32]u8,
    pixel_width: u32,
    pixel_height: u32,
};
pub const Request = struct {
    binding: Binding,
    change: Change,
    rendered: @import("create_rendered_resources.zig").Payload,
};
pub const Capture = struct {
    binding: Binding,
    profile: profiles.Profile,
    categories: []const []const u8,
    series: []const Series,
    min_categories: usize,
    max_categories: usize,
    storage: std.heap.ArenaAllocator,

    pub fn deinit(self: *Capture) void {
        self.storage.deinit();
        self.* = undefined;
    }
};

fn categoryFloor(profile: create_profile.Profile) usize {
    if (profile == .native_spec24_registered_png_column_line_combo) return 2;
    const typed = create_profile.chartProfile(profile) orelse return 1;
    return switch (typed.kind) {
        .radarChart => 3,
        .lineChart, .line3DChart, .areaChart, .area3DChart, .surfaceChart, .surface3DChart, .ofPieChart => 2,
        else => 1,
    };
}

fn categoryCeiling(current: *const xml_edit.Prepared) usize {
    const carrier = profiles.createProfile(current.profile);
    const caches: usize = if (create_profile.chartProfile(carrier) == null and current.data.data.combo == null) 1 else 2;
    return @min(model.max_categories, model.max_points / (current.data.data.series.len * caches));
}

fn admit(current: *const xml_edit.Prepared) !void {
    if (profiles.isXY(current.profile) or current.data.data.categories.len == 0 or current.data.data.series.len == 0)
        return error.UnsupportedChartCategoryStructure;
}

pub fn capture(a: std.mem.Allocator, lease: *const @import("literal_edit_lease.zig").Lease) !Capture {
    const current = &lease.context.patch;
    try admit(current);
    var storage = std.heap.ArenaAllocator.init(a);
    errdefer storage.deinit();
    const own = storage.allocator();
    const data = current.data.data;
    const categories = try own.alloc([]const u8, data.categories.len);
    for (categories, data.categories) |*label, source| label.* = try own.dupe(u8, source);
    const series = try own.alloc(Series, data.series.len);
    var ordinal: usize = 0;
    for (current.values.plots.plots) |plot| {
        for (plot.series_nodes) |node| {
            if (ordinal >= series.len) return error.SourceBindingMismatch;
            series[ordinal] = .{ .seriesNode = node, .plotNode = plot.node, .name = try own.dupe(u8, data.series[ordinal].name) };
            ordinal += 1;
        }
    }
    if (ordinal != series.len) return error.SourceBindingMismatch;
    return .{
        .binding = .{ .ticket = lease.binding, .target = lease.target, .source_xml_sha256 = lease.source_xml_sha256, .pixel_width = lease.context.input.width, .pixel_height = lease.context.input.height },
        .profile = current.profile,
        .categories = categories,
        .series = series,
        .min_categories = categoryFloor(profiles.createProfile(current.profile)),
        .max_categories = categoryCeiling(current),
        .storage = storage,
    };
}

fn replaceRow(target: [][]const u8, source: []const []const u8, index: usize, tail: ?[]const u8) void {
    @memcpy(target[0..index], source[0..index]);
    if (tail) |value| {
        target[index] = value;
    } else {
        @memcpy(target[index..], source[index + 1 ..]);
    }
}

fn cacheSpan(tree: *const Tree, series: usize) !struct { start: usize, end: usize } {
    var child = tree.elements[series].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling) {
        const cat = tree.elements[node];
        if (!cat.is(namespace, "cat")) continue;
        const val = tree.elements[cat.next_sibling orelse return error.SourceBindingMismatch];
        if (!val.is(namespace, "val") or cat.end != val.start_tag.start) return error.SourceBindingMismatch;
        return .{ .start = cat.start_tag.start, .end = val.end };
    }
    return error.SourceBindingMismatch;
}

pub fn prepare(a: std.mem.Allocator, source: []const u8, binding: Binding, change: Change, limit: usize) !xml_edit.Prepared {
    var before = try xml_edit.prepare(a, source, binding.source_xml_sha256, &.{}, limit);
    defer before.deinit(a);
    try admit(&before);
    const original = before.data.data;
    const carrier = profiles.createProfile(before.profile);
    const count, const index = switch (change) {
        .append_category => |append| blk: {
            if (append.values.len != original.series.len) return error.InvalidChartCategoryStructure;
            if (original.categories.len >= categoryCeiling(&before)) return error.LimitExceeded;
            break :blk .{ original.categories.len + 1, original.categories.len };
        },
        .remove_category => |remove| blk: {
            if (remove.categoryIndex >= original.categories.len or
                !std.mem.eql(u8, original.categories[remove.categoryIndex], remove.expectedLabel)) return error.SourceBindingMismatch;
            if (original.categories.len <= categoryFloor(carrier)) return error.CannotRemoveBelowChartCategoryMinimum;
            break :blk .{ original.categories.len - 1, remove.categoryIndex };
        },
    };
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    const categories = try scratch.alloc([]const u8, count);
    replaceRow(categories, original.categories, index, if (change == .append_category) change.append_category.label else null);
    const series = try scratch.dupe(model.Series, original.series);
    const replacements = try scratch.alloc(@import("../../hwpx/xml_source_writer.zig").Change, series.len);
    var tree = try @import("../../hwpx/chart_tree.zig").parse(a, source, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    defer tree.deinit(a);
    var ordinal: usize = 0;
    for (before.values.plots.plots) |plot| {
        for (plot.series_nodes) |node| {
            if (ordinal >= series.len) return error.SourceBindingMismatch;
            const replacement = if (change == .append_category) blk: {
                const cell = change.append_category.values[ordinal];
                if (cell.seriesNode != node) return error.SourceBindingMismatch;
                break :blk cell.value;
            } else null;
            const values = try scratch.alloc([]const u8, count);
            replaceRow(values, series[ordinal].values, index, replacement);
            series[ordinal].values = values;
            const span = try cacheSpan(&tree, node);
            replacements[ordinal] = .{ .start = span.start, .end = span.end, .text = "" };
            ordinal += 1;
        }
    }
    if (ordinal != series.len) return error.SourceBindingMismatch;
    const next: model.Data = .{ .categories = categories, .series = series, .combo = original.combo };
    try create_profile.validate(next, carrier);
    // This is a span edit: all bytes outside the adjacent cat/val caches retain
    // their original spelling, including title, axes, series identity and style.
    var replacement_bytes: usize = 0;
    const bound = @min(limit, model.max_xml_bytes);
    for (replacements, series) |*span, row| {
        var writer: @import("../../hwpx/chart_create_writer.zig").Writer = .{ .a = scratch };
        try writer.categories(next, row);
        if (writer.out.items.len > bound -| replacement_bytes) return error.LimitExceeded;
        replacement_bytes += writer.out.items.len;
        span.serialized_xml = writer.out.items;
    }
    const candidate = try @import("../../hwpx/xml_source_writer.zig").write(a, source, replacements, bound);
    defer a.free(candidate);
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(candidate, &digest, .{});
    var after = try xml_edit.prepare(a, candidate, digest, &.{}, bound);
    errdefer after.deinit(a);
    if (after.profile != before.profile or after.combo_placement != before.combo_placement)
        return error.SourceBindingMismatch;
    after.changed = true;
    return after;
}
