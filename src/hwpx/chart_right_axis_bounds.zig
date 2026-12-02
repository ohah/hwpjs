//! Explicit bounds of the authored right value axis linked to the line plot.
const std = @import("std");
const series = @import("chart_series_structure.zig");
const model = @import("chart_create_data.zig");
const decimal = @import("chart_create_decimal.zig");
const Tree = @import("chart_tree.zig").Tree;
const Writer = @import("chart_create_writer.zig").Writer;
const source_writer = @import("xml_source_writer.zig");
const Span = @import("xml_part_tree.zig").Span;
const unsupported = error.UnsupportedChartRightAxisBounds;
const invalid = error.InvalidChartCombinationBounds;

pub const Bounds = model.AxisBounds;
pub const Change = struct { expected: Bounds, value: Bounds };

pub fn same(a: Bounds, b: Bounds) bool {
    return std.mem.eql(u8, a.minimum, b.minimum) and std.mem.eql(u8, a.maximum, b.maximum);
}

pub fn validateRange(bounds: Bounds) !void {
    for ([_][]const u8{ bounds.minimum, bounds.maximum }) |text| {
        if (text.len > decimal.max_bytes) return error.LimitExceeded;
        try @import("chart_point_write.zig").validateNumeric(text);
    }
    if (try decimal.compare(bounds.minimum, bounds.maximum) != .lt) return invalid;
    const minimum = try std.fmt.parseFloat(f64, bounds.minimum);
    const maximum = try std.fmt.parseFloat(f64, bounds.maximum);
    const magnitude = @max(@abs(minimum), @abs(maximum));
    if (minimum >= maximum or !std.math.isFinite(maximum - minimum) or
        maximum / magnitude - minimum / magnitude <= 0) return invalid;
}

fn enclose(bounds: Bounds, rows: []const model.Series) !void {
    try validateRange(bounds);
    for (rows) |row| {
        for (row.values) |value| {
            if (try decimal.compare(value, bounds.minimum) == .lt or
                try decimal.compare(value, bounds.maximum) == .gt) return invalid;
        }
    }
}

fn boundSpan(tree: *const Tree, node: usize, prefix: []const u8) !Span {
    const raw = tree.sourceOf(node);
    if (!std.mem.startsWith(u8, raw, prefix)) return unsupported;
    const quote = std.mem.indexOfScalarPos(u8, raw, prefix.len, '"') orelse return unsupported;
    const offset = tree.elements[node].start_tag.start;
    return .{ .start = offset + prefix.len, .end = offset + quote };
}

pub const Site = struct {
    bounds: Bounds,
    minimum: Span,
    maximum: Span,
    line: model.Data,
};

/// Returned bounds borrow the already proven lexical Chart XML.
pub fn read(a: std.mem.Allocator, tree: *const Tree) !Site {
    const owned = try series.rightAxis(a, tree);
    const scaling = owned.axis.scaling orelse return unsupported;
    const min = scaling.minimum orelse return unsupported;
    const max = scaling.maximum orelse return unsupported;
    const minimum = try boundSpan(tree, min.node, "<c:min val=\"");
    const maximum = try boundSpan(tree, max.node, "<c:max val=\"");
    const bounds: Bounds = .{
        .minimum = tree.source[minimum.start..minimum.end],
        .maximum = tree.source[maximum.start..maximum.end],
    };
    // Validate numbers before interpolating lexical text in the canonical writer.
    try enclose(bounds, owned.line.series);
    var canonical: Writer = .{ .a = a };
    defer canonical.deinit();
    try @import("chart_create_combination.zig").writeSecondary(&canonical, bounds);
    if (!series.matchesAuthoredSource(canonical.out.items, tree.sourceOf(owned.axis.node), true)) return unsupported;
    return .{ .bounds = bounds, .minimum = minimum, .maximum = maximum, .line = owned.line };
}

pub fn validate(site: Site, change: Change) !void {
    if (!same(site.bounds, change.expected)) return error.StaleChartRightAxisBounds;
    try enclose(change.value, site.line.series);
}

pub fn write(a: std.mem.Allocator, tree: *const Tree, site: Site, change: Change, max_bytes: usize) ![]u8 {
    try validate(site, change);
    const output = try source_writer.write(a, tree.source, &.{
        .{ .start = site.maximum.start, .end = site.maximum.end, .text = change.value.maximum },
        .{ .start = site.minimum.start, .end = site.minimum.end, .text = change.value.minimum },
    }, max_bytes);
    errdefer a.free(output);
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const parsed = try @import("chart_tree.zig").parse(scratch.allocator(), output, 0, .{ .max_xml_bytes = max_bytes });
    const checked = try read(scratch.allocator(), &parsed);
    if (!same(checked.bounds, change.value)) return error.ChartRepresentationMismatch;
    return output;
}
