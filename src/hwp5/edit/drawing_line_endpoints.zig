//! 원본 선 좌표와 renderingInfo를 한 번 적용한 좌표. 페이지 원점은 포함하지 않습니다.
const std = @import("std");
pub const Endpoints = struct {
    component_node: usize,
    owner_node: usize,
    line_node: usize,
    attributes: u16,
    extra_bytes: usize,
    extra_nonzero: bool,
    raw_points: [2][2]i32,
    points: [2][2]f64,
};
pub fn read(a: std.mem.Allocator, raw: []const u8, version: @import("../version.zig").Version) ![]Endpoints {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    _ = try @import("../body/shape_validation.zig").inspect(tree);
    _ = try @import("../body/line_validation.zig").inspect(tree);
    var out: std.ArrayList(Endpoints) = .empty;
    errdefer out.deinit(a);
    for (tree.nodes, 0..) |node, index| {
        if (node.record.framing.tag != @import("../body/shape_line.zig").tag) continue;
        const parent = node.parent orelse return error.OrphanLine;
        const component = tree.nodes[parent];
        // 연결선은 같은 tag를 쓰지만 payload 계약이 다릅니다.
        if (try @import("../body/shape_component.zig").identity(component.record.framing.payload) != @import("../body/control_rules.zig").id("$lin")) continue;
        const owner = component.parent orelse return error.OrphanShapeComponent;
        const shape = try @import("../body/shape_component.zig").Component.parse(component.record.framing.payload, try @import("../body/shape_validation.zig").componentLayout(tree, parent));
        const line = try @import("../body/shape_line.zig").Line.parse(node.record.framing.payload);
        const matrix = try @import("../body/rendering_affine.zig").compose(shape.rendering);
        const raw_points: [2][2]i32 = .{ .{ line.start_x, line.start_y }, .{ line.end_x, line.end_y } };
        var points: [2][2]f64 = undefined;
        for (raw_points, &points) |point, *result| result.* = try @import("../../geometry/affine_row.zig").transformPoint(matrix, .{ @floatFromInt(point[0]), @floatFromInt(point[1]) });
        var nonzero = false;
        for (line.extra) |byte| nonzero = nonzero or byte != 0;
        try out.append(a, .{ .component_node = parent, .owner_node = owner, .line_node = index, .attributes = line.attributes, .extra_bytes = line.extra.len, .extra_nonzero = nonzero, .raw_points = raw_points, .points = points });
    }
    return out.toOwnedSlice(a);
}
test "HWP5 line endpoints actual transform once and allocation failures" {
    const a = std.testing.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/shapeline.hwp", a, .limited(8_000_000));
    defer a.free(input);
    var source = try @import("../text_source.zig").Source.open(a, input);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    const values = try read(a, raw, source.header.version());
    defer a.free(values);
    try std.testing.expectEqual(@as(usize, 2), values.len);
    try std.testing.expectEqualDeep([2][2]i32{ .{ 0, 0 }, .{ 2100, 2050 } }, values[0].raw_points);
    try std.testing.expectEqualDeep([2][2]i32{ .{ 0, 0 }, .{ 2400, 2350 } }, values[1].raw_points);
    try std.testing.expectApproxEqAbs(@as(f64, 14800), values[1].points[1][0], 0.01);
    try std.testing.expectApproxEqAbs(@as(f64, 2150), values[1].points[1][1], 0.01);
    for (values) |value| {
        try std.testing.expectEqual(@as(u16, 0), value.attributes);
        try std.testing.expectEqual(@as(usize, 2), value.extra_bytes);
    }
    try std.testing.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator, bytes: []const u8, version: @import("../version.zig").Version, expected: []const Endpoints) !void {
            const actual = try read(allocator, bytes, version);
            defer allocator.free(actual);
            try std.testing.expectEqualDeep(expected, actual);
        }
    }.run, .{ raw, source.header.version(), values });
}

const affine = @import("../../geometry/affine_row.zig");
const Connector = @import("../body/shape_connector.zig").Connector;

// Tag 78 also carries a connector. The selected path belongs to its own
// component. It cannot authorize changes to a referenced object or a line.
pub const ConnectorPath = struct {
    component_node: usize,
    owner_node: usize,
    connector_node: usize,
    border: @import("../body/shape_border.zig").Border,
    kind: u32,
    points: [4]?[2]f64,
};

fn unboundPath(c: Connector, matrix: affine.Matrix) !?[4]?[2]f64 {
    if (c.start_subject_id != 0 or c.end_subject_id != 0 or c.start_subject_index != 0 or c.end_subject_index != 0 or c.extra.len != 0) return null;
    const n = c.points.count();
    if (!(c.kind_raw == 1 and (n == 0 or n == 2)) and !(c.kind_raw == 4 and n == 4)) return null;
    var result: [4]?[2]f64 = @splat(null);
    for (0..@max(2, n)) |i| {
        const point = if (n == 0) (if (i == 0) c.start else c.end) else blk: {
            const control = c.points.get(i).?;
            const expected: u16 = if (i == 0) 3 else if (i == n - 1) 26 else 2;
            if (control.kind_raw != expected) return null;
            break :blk control.position;
        };
        result[i] = try affine.transformPoint(matrix, .{ @floatFromInt(point.x), @floatFromInt(point.y) });
    }
    return result;
}

pub fn readConnectors(a: std.mem.Allocator, raw: []const u8, version: @import("../version.zig").Version) ![]ConnectorPath {
    const component = @import("../body/shape_component.zig");
    const shapes = @import("../body/shape_validation.zig");
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    _ = try shapes.inspect(tree);
    _ = try @import("../body/line_validation.zig").inspect(tree);
    var out: std.ArrayList(ConnectorPath) = .empty;
    errdefer out.deinit(a);
    for (tree.nodes, 0..) |node, index| {
        if (node.record.framing.tag != @import("../body/shape_connector.zig").tag) continue;
        const parent = node.parent orelse return error.OrphanLine;
        const part = tree.nodes[parent];
        if (try component.identity(part.record.framing.payload) != @import("../body/control_rules.zig").id("$col")) continue;
        const owner = part.parent orelse return error.OrphanShapeComponent;
        const shape = try component.Component.parse(part.record.framing.payload, try shapes.componentLayout(tree, parent));
        if (version.raw != 0x05010001 or shape.extra.len != 43) continue;
        const style = try @import("../body/drawing_style.zig").Style.parseWithTail(shape.extra, .observed13, .alpha_shadow_metadata);
        if (style.fill.flags != 0 or style.tail != .known) continue;
        const tail = style.tail.known;
        const meta = tail.metadata orelse continue;
        if (tail.shadow.kind != 0 or tail.extra.len != 0 or meta.lineAlpha() != 0 or meta.shadow_alpha != 0) continue;
        const c = try Connector.parse(node.record.framing.payload);
        const points = try unboundPath(c, try @import("../body/rendering_affine.zig").compose(shape.rendering)) orelse continue;
        if (out.items.len == 100000) return error.LimitExceeded;
        try out.append(a, .{ .component_node = parent, .owner_node = owner, .connector_node = index, .border = style.border, .kind = c.kind_raw, .points = points });
    }
    return out.toOwnedSlice(a);
}

test "HWP5 connector path keeps transformed bends and refuses linked or unrecognized controls" {
    const t = std.testing;
    var bytes: [80]u8 = @splat(0);
    bytes[16] = 4;
    bytes[36] = 4;
    const matrix: affine.Matrix = .{ 2, 0, 10, 0, 3, 11 };
    for ([_][3]u8{ .{ 0, 0, 3 }, .{ 9, 0, 2 }, .{ 9, 7, 2 }, .{ 14, 7, 26 } }, 0..) |p, i| {
        for (p, 0..) |v, j| bytes[40 + i * 10 + j * 4] = v;
    }
    const c = try Connector.parse(&bytes);
    try t.expectEqualDeep([4]?[2]f64{ .{ 10, 11 }, .{ 28, 11 }, .{ 28, 32 }, .{ 38, 32 } }, (try unboundPath(c, matrix)).?);
    bytes[58] = 5;
    try t.expect(try unboundPath(c, matrix) == null);
    bytes[58] = 2;
    bytes[20] = 1;
    try t.expect(try unboundPath(try Connector.parse(&bytes), matrix) == null);
    bytes[20] = 0;
    bytes[16] = 1;
    bytes[36] = 0;
    bytes[8] = 100;
    bytes[12] = 100;
    try t.expect(try unboundPath(try Connector.parse(&bytes), matrix) == null);
    const straight = try Connector.parse(bytes[0..40]);
    try t.expectEqualDeep([4]?[2]f64{ .{ 0, 0 }, .{ 0, 3200 }, null, null }, (try unboundPath(straight, .{ 0, 0, 0, 0, 32, 0 })).?);
}
