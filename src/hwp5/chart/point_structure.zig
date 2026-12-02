//! Point edits on the exact authored HWP5 XY profiles.
const std = @import("std");
const model = @import("../../hwpx/chart_create_data.zig");
const xml_edit = @import("literal_edit_xml.zig");
const profiles = @import("literal_edit_profile.zig");
const creator = @import("create_profile.zig");
const Tree = @import("../../hwpx/chart_tree.zig").Tree;
const uri = @import("../../hwpx/chart_namespace.zig").uri;

pub const Point = struct { x: []const u8, y: []const u8, size: ?[]const u8 = null };
pub const Change = union(enum) {
    append_point: struct { seriesNode: usize, point: Point },
    remove_point: struct { seriesNode: usize, pointIndex: usize, expected: Point },
};
pub const Binding = @import("category_structure.zig").Binding;
pub const Request = struct {
    binding: Binding,
    change: Change,
    rendered: @import("create_rendered_resources.zig").Payload,
};
pub const Series = struct { seriesNode: usize, name: []const u8, points: []const Point, minPoints: usize, maxPoints: usize };
pub const Capture = struct {
    binding: Binding,
    profile: profiles.Profile,
    series: []const Series,
    storage: std.heap.ArenaAllocator,

    pub fn deinit(self: *Capture) void {
        self.storage.deinit();
        self.* = undefined;
    }
};

const Admission = struct {
    nodes: []const usize,
    minimum: usize,
    additional: usize,
    bubble: bool,

    fn maximum(self: Admission, retained: usize) usize {
        return @min(model.max_categories, retained + self.additional);
    }
};

fn admit(current: *const xml_edit.Prepared) !Admission {
    const plots = current.values.plots.plots;
    if (!profiles.isXY(current.profile) or plots.len != 1 or
        current.data.data.categories.len != 0 or plots[0].series_nodes.len == 0 or
        plots[0].series_nodes.len != current.data.data.series.len)
        return error.UnsupportedChartPointStructure;
    const bubble = profiles.hasSize(current.profile);
    const slots: usize = if (bubble) 3 else 2;
    return .{
        .nodes = plots[0].series_nodes,
        .minimum = creator.minimumCoordinatePoints(profiles.createProfile(current.profile)),
        .additional = (model.max_points -| current.values.points.points.len) / slots,
        .bubble = bubble,
    };
}

fn pointAt(row: model.Series, index: usize) Point {
    return .{ .x = row.x_values.?[index], .y = row.values[index], .size = if (row.bubble_sizes) |size| size[index] else null };
}

pub fn capture(a: std.mem.Allocator, lease: *const @import("literal_edit_lease.zig").Lease) !Capture {
    const proof = try admit(&lease.context.patch);
    var storage = std.heap.ArenaAllocator.init(a);
    errdefer storage.deinit();
    const own = storage.allocator();
    const series = try own.alloc(Series, proof.nodes.len);
    for (proof.nodes, lease.context.patch.data.data.series, series) |node, row, *out| {
        const points = try own.alloc(Point, row.values.len);
        for (points, 0..) |*point, index| {
            const source = pointAt(row, index);
            point.* = .{
                .x = try own.dupe(u8, source.x),
                .y = try own.dupe(u8, source.y),
                .size = if (source.size) |size| try own.dupe(u8, size) else null,
            };
        }
        out.* = .{ .seriesNode = node, .name = try own.dupe(u8, row.name), .points = points, .minPoints = proof.minimum, .maxPoints = proof.maximum(points.len) };
    }
    return .{
        .binding = .{ .ticket = lease.binding, .target = lease.target, .source_xml_sha256 = lease.source_xml_sha256, .pixel_width = lease.context.input.width, .pixel_height = lease.context.input.height },
        .profile = lease.context.patch.profile,
        .series = series,
        .storage = storage,
    };
}

fn matches(actual: Point, expected: Point) bool {
    if (!std.mem.eql(u8, actual.x, expected.x) or !std.mem.eql(u8, actual.y, expected.y)) return false;
    if (actual.size) |size| return std.mem.eql(u8, size, expected.size orelse return false);
    return expected.size == null;
}

fn revised(a: std.mem.Allocator, source: []const []const u8, index: usize, tail: ?[]const u8) ![]const []const u8 {
    const target = try a.alloc([]const u8, if (tail != null) source.len + 1 else source.len - 1);
    @memcpy(target[0..index], source[0..index]);
    if (tail) |value| {
        target[index] = value;
    } else {
        @memcpy(target[index..], source[index + 1 ..]);
    }
    return target;
}

fn cacheSpan(tree: *const Tree, series: usize, bubble: bool) !struct { start: usize, end: usize } {
    var child = tree.elements[series].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling) {
        const x = tree.elements[node];
        if (!x.is(uri, "xVal")) continue;
        const y = tree.elements[x.next_sibling orelse return error.SourceBindingMismatch];
        if (!y.is(uri, "yVal") or x.end != y.start_tag.start) return error.SourceBindingMismatch;
        if (!bubble) return .{ .start = x.start_tag.start, .end = y.end };
        const size = tree.elements[y.next_sibling orelse return error.SourceBindingMismatch];
        if (!size.is(uri, "bubbleSize") or y.end != size.start_tag.start) return error.SourceBindingMismatch;
        return .{ .start = x.start_tag.start, .end = size.end };
    }
    return error.SourceBindingMismatch;
}

pub fn prepare(a: std.mem.Allocator, source: []const u8, binding: Binding, change: Change, limit: usize) !xml_edit.Prepared {
    var before = try xml_edit.prepare(a, source, binding.source_xml_sha256, &.{}, limit);
    defer before.deinit(a);
    const proof = try admit(&before);
    const node = switch (change) {
        .append_point => |append| append.seriesNode,
        .remove_point => |remove| remove.seriesNode,
    };
    const ordinal = std.mem.indexOfScalar(usize, proof.nodes, node) orelse return error.SourceBindingMismatch;
    const original = before.data.data.series[ordinal];
    const count = original.values.len;
    const index, const tail = switch (change) {
        .append_point => |append| blk: {
            if ((append.point.size != null) != proof.bubble) return error.InvalidChartPointStructure;
            if (count >= proof.maximum(count)) return error.LimitExceeded;
            break :blk .{ count, @as(?Point, append.point) };
        },
        .remove_point => |remove| blk: {
            if (remove.pointIndex >= count or !matches(pointAt(original, remove.pointIndex), remove.expected))
                return error.SourceBindingMismatch;
            if (count <= proof.minimum) return error.CannotRemoveBelowChartPointMinimum;
            break :blk .{ remove.pointIndex, @as(?Point, null) };
        },
    };
    var storage = std.heap.ArenaAllocator.init(a);
    defer storage.deinit();
    const scratch = storage.allocator();
    const series = try scratch.dupe(model.Series, before.data.data.series);
    const row = &series[ordinal];
    row.x_values = try revised(scratch, original.x_values.?, index, if (tail) |point| point.x else null);
    row.values = try revised(scratch, original.values, index, if (tail) |point| point.y else null);
    if (original.bubble_sizes) |size| row.bubble_sizes = try revised(scratch, size, index, if (tail) |point| point.size else null);
    try creator.validate(.{ .categories = &.{}, .series = series }, profiles.createProfile(before.profile));

    var tree = try @import("../../hwpx/chart_tree.zig").parse(a, source, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    defer tree.deinit(a);
    const span = try cacheSpan(&tree, node, proof.bubble);
    var writer: @import("../../hwpx/chart_create_writer.zig").Writer = .{ .a = scratch };
    try writer.literal("xVal", row.x_values.?, false);
    try writer.literal("yVal", row.values, false);
    if (row.bubble_sizes) |size| try writer.literal("bubbleSize", size, false);
    // All bytes outside the selected series' coordinate caches are copied.
    const bound = @min(limit, model.max_xml_bytes);
    const candidate = try @import("../../hwpx/xml_source_writer.zig").write(a, source, &.{.{ .start = span.start, .end = span.end, .text = "", .serialized_xml = writer.out.items }}, bound);
    defer a.free(candidate);
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(candidate, &digest, .{});
    var after = try xml_edit.prepare(a, candidate, digest, &.{}, bound);
    errdefer after.deinit(a);
    if (after.profile != before.profile) return error.SourceBindingMismatch;
    after.changed = true;
    return after;
}
