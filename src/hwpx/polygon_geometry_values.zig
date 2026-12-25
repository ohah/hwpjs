//! Intrinsic HWPX polygon points, in physical source order.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const names = @import("document_xml.zig");
const fields = @import("table_xml_fields.zig");

pub const Point = struct { x: ?i64 = null, y: ?i64 = null };

/// The caller owns the result. Preserve explicit closing points, duplicate
/// vertices and missing coordinates so display and editing can qualify them.
pub fn read(a: std.mem.Allocator, tree: *const Tree, node: usize, max_points: usize) ![]Point {
    if (node >= tree.elements.len or !fields.isPolygon(tree, node)) return error.InvalidPolygonGeometryNode;
    if (fields.childIs(tree, node, "arc")) return arcLine(a, tree, node, max_points);
    var points: std.ArrayList(Point) = .empty;
    errdefer points.deinit(a);
    var child = tree.elements[node].first_child;
    while (child) |index| : (child = tree.elements[index].next_sibling) {
        if (!tree.elements[index].is(names.core_uri, "pt")) continue;
        if (points.items.len >= max_points) return error.PolygonPointLimitExceeded;
        var point: Point = .{};
        if (try tree.attributeValue(a, index, "", "x")) |raw| point.x = try fields.margin(a, raw, 4096);
        if (try tree.attributeValue(a, index, "", "y")) |raw| point.y = try fields.margin(a, raw, 4096);
        try points.append(a, point);
    }
    return points.toOwnedSlice(a);
}

/// Without its three points an arc has no line.
fn arcLine(a: std.mem.Allocator, tree: *const Tree, node: usize, max_points: usize) ![]Point {
    const arcs = @import("../geometry/arc_points.zig");
    var kind: arcs.Kind = .normal;
    if (try tree.attributeValue(a, node, "", "type")) |raw| {
        const text = try raw.toUtf8(a, 4096);
        defer a.free(text);
        if (std.mem.eql(u8, text, "PIE")) kind = .pie else if (std.mem.eql(u8, text, "CHORD")) kind = .chord else if (!std.mem.eql(u8, text, "NORMAL")) return &.{};
    }
    var ends: [3]?[2]f64 = @splat(null);
    var child = tree.elements[node].first_child;
    while (child) |index| : (child = tree.elements[index].next_sibling) {
        for ([_][]const u8{ "center", "ax1", "ax2" }, &ends) |name, *end| if (tree.elements[index].is(names.core_uri, name)) {
            var point: [2]f64 = undefined;
            for ([_][]const u8{ "x", "y" }, &point) |axis, *value| value.* = @floatFromInt(try fields.margin(a, try tree.attributeValue(a, index, "", axis) orelse return &.{}, 4096));
            end.* = point;
        };
    }
    var buffer: arcs.Buffer = undefined;
    const line = arcs.read(kind, ends[0] orelse return &.{}, ends[1] orelse return &.{}, ends[2] orelse return &.{}, &buffer);
    if (line.len > max_points) return error.PolygonPointLimitExceeded;
    const points = try a.alloc(Point, line.len);
    for (line, points) |from, *to| to.* = .{ .x = @intFromFloat(@round(from[0])), .y = @intFromFloat(@round(from[1])) };
    return points;
}

test "HWPX arc is read as the points on its line" {
    const a = std.testing.allocator;
    var tree = try @import("section_tree.zig").parse(a, prefix ++
        "<p:arc type='PIE'><c:center x='0' y='0'/><c:ax1 x='0' y='9645'/><c:ax2 x='11411' y='0'/></p:arc><p:arc/></s:sec>", 0, 0, .{});
    defer tree.deinit(a);
    const points = try read(a, &tree, 1, 4096);
    defer a.free(points);
    try std.testing.expectEqualDeep(Point{ .x = 0, .y = 9645 }, points[0]);
    try std.testing.expectEqualDeep(Point{ .x = 11411, .y = 0 }, points[points.len - 3]);
    try std.testing.expectEqualDeep(Point{ .x = 0, .y = 0 }, points[points.len - 2]);
    try std.testing.expectEqual(@as(usize, 0), (try read(a, &tree, 5, 4096)).len);
}

const prefix = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph' xmlns:c='http://www.hancom.co.kr/hwpml/2011/core' xmlns:f='urn:foreign'>";

fn allocationCase(a: std.mem.Allocator) !void {
    var tree = try @import("section_tree.zig").parse(a, prefix ++
        "<p:polygon><f:pt x='999'/><c:pt x='&#48;' y='-1'/><c:pt x='4294967295'/><c:pt x='0' y='-1'/></p:polygon></s:sec>", 0, 0, .{});
    defer tree.deinit(a);
    const points = try read(a, &tree, 1, 3);
    defer a.free(points);
    try std.testing.expectEqualDeep(&[_]Point{ .{ .x = 0, .y = -1 }, .{ .x = 4294967295 }, .{ .x = 0, .y = -1 } }, points);
}

test "HWPX polygon geometry preserves explicit closure and missing coordinate" {
    try allocationCase(std.testing.allocator);
    try @import("../testing/allocation_failures.zig").check(allocationCase, .{});
}

test "HWPX polygon geometry rejects wrong owner malformed coordinates and point budget excess" {
    const a = std.testing.allocator;
    var tree = try @import("section_tree.zig").parse(a, prefix ++
        "<p:polygon><c:pt/><c:pt x='4294967296'/></p:polygon></s:sec>", 0, 0, .{});
    defer tree.deinit(a);
    try std.testing.expectError(error.InvalidPolygonGeometryNode, read(a, &tree, 2, 2));
    try std.testing.expectError(error.PolygonPointLimitExceeded, read(a, &tree, 1, 1));
    try std.testing.expectError(error.InvalidSignedOrUnsigned32, read(a, &tree, 1, 2));
}
