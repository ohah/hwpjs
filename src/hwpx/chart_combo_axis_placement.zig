//! Positive source observation for the bounded HWPX combination preview.
const std = @import("std");
const Tree = @import("chart_tree.zig").Tree;
const Axis = @import("chart_axis_values.zig").Axis;
const scalar = @import("chart_scalar_field.zig");
const uri = @import("chart_namespace.zig").uri;
const Option = enum { autoZero, between };

fn matches(a: std.mem.Allocator, tree: *const Tree, node: usize, expected: Option) !bool {
    const field = scalar.read(Option, a, tree, node, scalar.default_max_attribute_bytes, error.UnsupportedAxisPlacement) catch |err| switch (err) {
        error.UnsupportedAxisPlacement => return false,
        else => return err,
    };
    return field.value == expected;
}

pub fn read(a: std.mem.Allocator, tree: *const Tree, axes: []const Axis) !bool {
    if (axes.len != 2) return false;
    for (axes) |axis| {
        if (axis.kind != .catAx and axis.kind != .valAx) return false;
        var automatic = false;
        var between = false;
        var child = tree.elements[axis.node].first_child;
        while (child) |node| : (child = tree.elements[node].next_sibling) {
            const element = tree.elements[node];
            if (element.is(uri, "crossesAt")) return false;
            if (element.is(uri, "crosses")) {
                if (automatic or !try matches(a, tree, node, .autoZero)) return false;
                automatic = true;
            }
            if (element.is(uri, "crossBetween")) {
                if (axis.kind != .valAx or between or !try matches(a, tree, node, .between)) return false;
                between = true;
            }
        }
        if (!automatic or (axis.kind == .valAx and !between)) return false;
    }
    return true;
}
