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
    var group_owner: ?usize = null;
    var group_valid = false;
    for (tree.nodes, 0..) |node, index| {
        if (node.record.framing.tag != ellipse.tag or node.subtree_end != index + 1) continue;
        const component_node = node.parent orelse continue;
        const component = tree.nodes[component_node];
        if (component.record.framing.tag != components.tag or
            try components.identity(component.record.framing.payload) != rules.id("$ell") or
            component_node + 1 != index or component.subtree_end != index + 1)
            continue;
        const owner_node = component.parent orelse continue;
        const layout = @import("../body/shape_validation.zig").componentLayout(tree, component_node) catch continue;
        const shape = components.Component.parse(component.record.framing.payload, layout) catch continue;
        switch (layout) {
            .double_id => {
                if (!rootControl(tree, owner_node, component_node, index + 1) or
                    shape.second_id != shape.id or shape.group_count != 0) continue;
            },
            .single_id => {
                if (group_owner != owner_node) {
                    group_owner = owner_node;
                    group_valid = provedGroupChain(tree, owner_node);
                }
                if (!group_valid) continue;
            },
        }
        if (shape.rotation_angle != 0 or shape.horizontalFlip() or shape.verticalFlip()) continue;
        const geometry = fullGeometry(shape, node.record.framing.payload) catch continue;
        try out.append(a, .{
            .owner_node = owner_node,
            .component_node = component_node,
            .ellipse_node = index,
            .raw_points = geometry.raw_points,
            .points = geometry.points,
        });
    }
    return out.toOwnedSlice(a);
}

const Tree = @import("../body/tree.zig").Tree;

fn rootControl(tree: Tree, owner_node: usize, child: usize, end: usize) bool {
    const owner = tree.nodes[owner_node];
    if (owner.record.value != .control_header or owner.record.value.control_header.id != rules.drawing_id or
        owner_node + 1 != child or owner.subtree_end != end) return false;
    const host = tree.nodes[owner.parent orelse return false];
    // The page decides which text gives the ellipse a place.
    if (host.record.value != .header) return false;
    const common = @import("../body/object_common.zig").parseControl(owner.record.value.control_header) catch return false;
    return !common.hasCaption() and common.instance_id != 0;
}

fn provedGroupChain(tree: Tree, owner_node: usize) bool {
    var node = owner_node;
    while (true) {
        const group = tree.nodes[node];
        const parent = group.parent orelse return false;
        const layout = @import("../body/shape_validation.zig").componentLayout(tree, node) catch return false;
        const component = components.Component.parse(group.record.framing.payload, layout) catch return false;
        if (component.id != rules.id("$con")) return false;
        const declaration = @import("../body/group_info.zig").Info.parse(component.extra, .with_instance) catch return false;
        if (declaration.extra.len != 0 or declaration.ids.count() == 0) return false;
        var child = node + 1;
        while (child < group.subtree_end) : (child = tree.nodes[child].subtree_end) {
            if (tree.nodes[child].record.framing.tag != components.tag) return false;
        }
        var report: @import("../body/group_validation.zig").Report = .{};
        report.add(tree, node, component) catch return false;
        if (layout == .double_id)
            return component.second_id == component.id and component.group_count == 0 and
                rootControl(tree, parent, node, group.subtree_end);
        node = parent;
    }
}

const Geometry = struct { raw_points: [3][2]i32, points: [3][2]f64 };

fn fullGeometry(shape: components.Component, payload: []const u8) !Geometry {
    const parsed = try ellipse.Ellipse.parse(payload);
    if (parsed.attributes != 0 or parsed.extra.len != 0) return error.UnsupportedFullEllipse;
    const raw_points: [3][2]i32 = .{
        .{ parsed.center.x, parsed.center.y },
        .{ parsed.axis1.x, parsed.axis1.y },
        .{ parsed.axis2.x, parsed.axis2.y },
    };
    const matrix = try @import("../body/rendering_affine.zig").compose(shape.rendering);
    var points: [3][2]f64 = undefined;
    for (raw_points, &points) |point, *projected|
        projected.* = try @import("../../geometry/affine_row.zig").transformPoint(matrix, .{
            @floatFromInt(point[0]), @floatFromInt(point[1]),
        });
    const u = [2]f64{ points[1][0] - points[0][0], points[1][1] - points[0][1] };
    const v = [2]f64{ points[2][0] - points[0][0], points[2][1] - points[0][1] };
    const determinant = u[0] * v[1] - u[1] * v[0];
    if (determinant == 0 or !std.math.isFinite(determinant)) return error.UnsupportedFullEllipse;
    return .{ .raw_points = raw_points, .points = points };
}
