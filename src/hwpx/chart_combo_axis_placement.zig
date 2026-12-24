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

fn hidden(axis: Axis) bool {
    return axis.kind == .catAx and axis.deleted != null and (axis.deleted.?.value orelse false);
}

/// A right value axis usually comes with a category axis of its own that is
/// deleted. It takes no part in the picture.
pub fn read(a: std.mem.Allocator, tree: *const Tree, all: []const Axis) !?Placement {
    if (all.len < 2 or all.len > 4) return null;
    var kept: [3]Axis = undefined;
    var count: usize = 0;
    for (all) |axis| {
        if (all.len == 4 and hidden(axis)) continue;
        if (count == kept.len) return null;
        kept[count] = axis;
        count += 1;
    }
    if (all.len == 4 and count != 3) return null;
    const axes = kept[0..count];
    const distinct = count == 3;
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

test "a hidden category axis of the second value axis takes no part" {
    const a = std.testing.allocator;
    const head = "<c:chartSpace xmlns:c='http://schemas.openxmlformats.org/drawingml/2006/chart'><c:chart><c:plotArea>";
    const tail = "</c:plotArea></c:chart></c:chartSpace>";
    const left = "<c:catAx><c:axId val='1'/><c:axPos val='b'/><c:crossAx val='2'/><c:delete val='0'/><c:crosses val='autoZero'/></c:catAx>" ++
        "<c:valAx><c:axId val='2'/><c:axPos val='l'/><c:crossAx val='1'/><c:crosses val='autoZero'/><c:crossBetween val='between'/></c:valAx>";
    const right = "<c:valAx><c:axId val='4'/><c:axPos val='r'/><c:crossAx val='3'/><c:crosses val='max'/><c:crossBetween val='between'/></c:valAx>";
    const own = "<c:catAx><c:axId val='3'/><c:axPos val='b'/><c:crossAx val='4'/><c:delete val='{s}'/><c:crosses val='autoZero'/></c:catAx>";
    inline for (.{
        .{ left, Placement.shared },
        .{ left ++ right, Placement.distinct },
        .{ left ++ right ++ std.fmt.comptimePrint(own, .{"1"}), Placement.distinct },
        .{ left ++ right ++ std.fmt.comptimePrint(own, .{"0"}), null },
        .{ left ++ right ++ right, null },
    }) |case| {
        var tree = try @import("chart_tree.zig").parse(a, head ++ case[0] ++ tail, 0, .{});
        defer tree.deinit(a);
        var axes = try @import("chart_axis_values.zig").collect(a, &tree, .{});
        defer axes.deinit(a);
        try std.testing.expectEqual(@as(?Placement, case[1]), try read(a, &tree, axes.items));
    }
}
