//! Exact full-ellipse local source geometry; placement remains a UI concern.
const std = @import("std");
const components = @import("../body/shape_component.zig");
const ellipse = @import("../body/shape_ellipse.zig");
const rules = @import("../body/control_rules.zig");

pub const Points = struct {
    owner_node: usize,
    component_node: usize,
    ellipse_node: usize,
    raw_points: [3][2]i32,
    points: [3][2]f64,
};

pub fn read(a: std.mem.Allocator, raw: []const u8, version: @import("../version.zig").Version) ![]Points {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    var out: std.ArrayList(Points) = .empty;
    defer out.deinit(a);
    ellipses: for (tree.nodes, 0..) |node, index| {
        if (node.record.framing.tag != ellipse.tag or node.subtree_end != index + 1) continue;
        const component_node = node.parent orelse continue;
        const component = tree.nodes[component_node];
        if (component.record.framing.tag != components.tag or
            try components.identity(component.record.framing.payload) != rules.id("$ell") or
            component_node + 1 != index or component.subtree_end != index + 1)
            continue;
        const owner_node = component.parent orelse continue;
        const owner = tree.nodes[owner_node];
        if (owner.record.value != .control_header or owner.record.value.control_header.id != rules.drawing_id or
            owner_node + 1 != component_node or owner.subtree_end != index + 1)
            continue;
        const host = tree.nodes[owner.parent orelse continue];
        if (host.parent != null or host.record.value != .header) continue;
        const common = @import("../body/object_common.zig").parseControl(owner.record.value.control_header) catch continue;
        const shape = components.Component.parse(component.record.framing.payload, .double_id) catch continue;
        if (common.hasCaption() or common.instance_id == 0 or shape.second_id != shape.id or shape.group_count != 0 or
            shape.rotation_angle != 0 or shape.horizontalFlip() or shape.verticalFlip())
            continue;
        const parsed = ellipse.Ellipse.parse(node.record.framing.payload) catch continue;
        if (parsed.attributes != 0 or parsed.extra.len != 0) continue;
        const raw_points: [3][2]i32 = .{
            .{ parsed.center.x, parsed.center.y },
            .{ parsed.axis1.x, parsed.axis1.y },
            .{ parsed.axis2.x, parsed.axis2.y },
        };
        const matrix = @import("../body/rendering_affine.zig").compose(shape.rendering) catch continue;
        var points: [3][2]f64 = undefined;
        for (raw_points, &points) |point, *projected|
            projected.* = @import("../../geometry/affine_row.zig").transformPoint(matrix, .{
                @floatFromInt(point[0]), @floatFromInt(point[1]),
            }) catch continue :ellipses;
        const u = [2]f64{ points[1][0] - points[0][0], points[1][1] - points[0][1] };
        const v = [2]f64{ points[2][0] - points[0][0], points[2][1] - points[0][1] };
        const determinant = u[0] * v[1] - u[1] * v[0];
        if (determinant == 0 or !std.math.isFinite(determinant)) continue;
        try out.append(a, .{
            .owner_node = owner_node,
            .component_node = component_node,
            .ellipse_node = index,
            .raw_points = raw_points,
            .points = points,
        });
    }
    return out.toOwnedSlice(a);
}
