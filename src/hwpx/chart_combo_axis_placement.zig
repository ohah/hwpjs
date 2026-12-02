//! Positive source observation for the bounded HWPX combination preview.
const std = @import("std");
const Tree = @import("chart_tree.zig").Tree;
const Axis = @import("chart_axis_values.zig").Axis;
const scalar = @import("chart_scalar_field.zig");
const uri = @import("chart_namespace.zig").uri;
const Option = enum { autoZero, between, min, max };
pub const Placement = enum { shared, distinct };

fn matches(a: std.mem.Allocator, tree: *const Tree, node: usize, expected: Option) !bool {
    const field = scalar.read(Option, a, tree, node, scalar.default_max_attribute_bytes, error.UnsupportedAxisPlacement) catch |err| switch (err) {
        error.UnsupportedAxisPlacement => return false,
        else => return err,
    };
    return field.value == expected;
}

pub fn read(a: std.mem.Allocator, tree: *const Tree, axes: []const Axis) !?Placement {
    if (axes.len != 2 and axes.len != 3) return null;
    const distinct = axes.len == 3;
    const category = for (axes) |axis| {
        if (axis.kind == .catAx) break axis;
    } else return null;
    const reversed = if (category.scaling) |scaling|
        if (scaling.orientation) |orientation| orientation.value == .maxMin else false
    else
        false;
    var right_count: usize = 0;
    for (axes) |axis| {
        if (axis.kind != .catAx and axis.kind != .valAx) return null;
        const right = distinct and axis.kind == .valAx and
            (if (axis.position) |position| position.value == .r else false);
        if (right) right_count += 1;
        const expected: Option = if (right) (if (reversed) .min else .max) else .autoZero;
        var crossing = false;
        var between = false;
        var child = tree.elements[axis.node].first_child;
        while (child) |node| : (child = tree.elements[node].next_sibling) {
            const element = tree.elements[node];
            if (element.is(uri, "crossesAt")) return null;
            if (element.is(uri, "crosses")) {
                if (crossing or !try matches(a, tree, node, expected)) return null;
                crossing = true;
            }
            if (element.is(uri, "crossBetween")) {
                if (axis.kind != .valAx or between or !try matches(a, tree, node, .between)) return null;
                between = true;
            }
        }
        if (!crossing or (axis.kind == .valAx and !between)) return null;
    }
    if (distinct and right_count != 1) return null;
    return if (distinct) .distinct else .shared;
}
