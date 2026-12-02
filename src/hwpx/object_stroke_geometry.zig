//! Verified bounds and resize for direct HWPX line and full ellipse components.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const xml = @import("document_xml.zig");
const editor = @import("editor_session.zig");
const t = @import("../model/object_geometry.zig");
const affine = @import("picture_transform_affine.zig");

pub const Kind = enum { line, ellipse };
pub fn kind(tree: *const Tree, node: usize) ?Kind {
    if (node >= tree.elements.len) return null;
    const element = tree.elements[node];
    if (element.is(xml.paragraph_uri, "line")) return .line;
    if (element.is(xml.paragraph_uri, "ellipse")) return .ellipse;
    return null;
}

const Host = @import("rectangle_display_host.zig").Host;
pub fn host(a: std.mem.Allocator, session: *const editor.Session, section: u32, node: usize, family: Kind) !Host {
    const part = &session.sections[section];
    const source = @import("drawing_display_host.zig");
    const invalid = error.InvalidObjectGeometryTarget;
    const policy: source.Policy = .{
        .local = @tagName(family),
        .kind = if (family == .line) .line else .ellipse,
        .invalid_node = invalid,
        .switch_host = invalid,
        .missing_paragraph = invalid,
        .unsupported_anchor = invalid,
    };
    var view = try @import("display_current_paragraphs.zig").read(a, part, session.options);
    defer view.deinit(a);
    const paragraph = try source.currentOrdinal(&part.tree, view.paragraphs, part.first_paragraph, node, policy);
    return .{
        .paragraph = paragraph,
        .anchor_node = try source.sourceAnchor(&part.tree, node, policy),
        .anchor_unit = try source.anchorUnit(a, &part.tree, &view.paragraphs[paragraph - part.first_paragraph], node, policy),
    };
}

pub fn frame(a: std.mem.Allocator, tree: *const Tree, node: usize, family: Kind) !t.Frame {
    const geometry = @import("picture_geometry_values.zig");
    const position = @import("picture_position_values.zig");
    const flow = @import("picture_flow_values.zig");
    const result = try @import("object_geometry_owner.zig").frame(if (family == .line) try geometry.readLine(a, tree, node) else try geometry.readEllipse(a, tree, node));
    const placement = if (family == .line) try position.readLine(a, tree, node) else try position.readEllipse(a, tree, node);
    const body_flow = if (family == .line) try flow.readLine(a, tree, node) else try flow.readEllipse(a, tree, node);
    if (result.treatAsCharacter or body_flow.text_wrap != 3 or
        !std.meta.eql(placement.relations, [4]?u32{ 0, 0, 0, 0 }))
        return error.InvalidObjectGeometryTarget;
    return result;
}

const Bounds = struct { lower: [2]f64, size: [2]f64 };
fn sourceBounds(a: std.mem.Allocator, tree: *const Tree, node: usize, family: Kind) !Bounds {
    if (family == .line) {
        const line = try @import("line_geometry_values.zig").read(a, tree, node);
        if (line.reverse_hv != false) return error.InvalidObjectGeometryTarget;
        const start = line.start orelse return error.InvalidObjectGeometryTarget;
        const end = line.end orelse return error.InvalidObjectGeometryTarget;
        const x1: f64 = @floatFromInt(start.x orelse return error.InvalidObjectGeometryTarget);
        const y1: f64 = @floatFromInt(start.y orelse return error.InvalidObjectGeometryTarget);
        const x2: f64 = @floatFromInt(end.x orelse return error.InvalidObjectGeometryTarget);
        const y2: f64 = @floatFromInt(end.y orelse return error.InvalidObjectGeometryTarget);
        return .{ .lower = .{ @min(x1, x2), @min(y1, y2) }, .size = .{ @abs(x2 - x1), @abs(y2 - y1) } };
    }
    var ellipse = try @import("ellipse_geometry_values.zig").read(a, tree, node);
    defer ellipse.deinit();
    if (!std.mem.eql(u8, ellipse.arc_type orelse "", "NORMAL") or !std.mem.eql(u8, ellipse.has_arc_properties orelse "", "0"))
        return error.InvalidObjectGeometryTarget;
    const center = ellipse.point(.center) orelse return error.InvalidObjectGeometryTarget;
    const axis1 = ellipse.point(.ax1) orelse return error.InvalidObjectGeometryTarget;
    const axis2 = ellipse.point(.ax2) orelse return error.InvalidObjectGeometryTarget;
    const cx: f64 = @floatFromInt(center.x orelse return error.InvalidObjectGeometryTarget);
    const cy: f64 = @floatFromInt(center.y orelse return error.InvalidObjectGeometryTarget);
    const ay: f64 = @floatFromInt(axis1.y orelse return error.InvalidObjectGeometryTarget);
    const ax: f64 = @floatFromInt(axis2.x orelse return error.InvalidObjectGeometryTarget);
    if (axis1.x != center.x or axis2.y != center.y) return error.InvalidObjectGeometryTarget;
    const rx = @abs(ax - cx);
    const ry = @abs(ay - cy);
    return .{ .lower = .{ cx - rx, cy - ry }, .size = .{ 2 * rx, 2 * ry } };
}

pub const Projection = struct {
    translation: affine.Matrix,
    scale: affine.Matrix,
    raw: Bounds,
    painted: Bounds,

    pub fn resized(self: Projection, before: t.Frame, after: t.Frame) Projection {
        var result = self;
        for ([_]u32{ before.width, before.height }, [_]u32{ after.width, after.height }, [2]usize{ 0, 4 }, [2]usize{ 2, 5 }, 0..) |old, new, diagonal, offset, axis| {
            if (old == new) continue;
            result.scale[diagonal] = @as(f64, @floatFromInt(new)) / self.raw.size[axis];
            result.translation[offset] = self.painted.lower[axis] - (result.scale[diagonal] * self.raw.lower[axis] + self.scale[offset]);
        }
        return result;
    }
};

pub fn projection(a: std.mem.Allocator, tree: *const Tree, node: usize, family: Kind, declared: t.Frame) !Projection {
    const transforms = @import("picture_transform_values.zig");
    var transform = if (family == .line) try transforms.readLine(a, tree, node, 3) else try transforms.readEllipse(a, tree, node, 3);
    defer transform.deinit(a);
    const invalid = error.UnsupportedObjectGeometryTransform;
    if (transform.angle != 0 or transform.flip[0] != false or transform.flip[1] != false or
        transform.reverse != null or
        transform.unknown_matrix_nodes != 0 or transform.matrices.len != 3) return invalid;
    const total = try affine.renderingMatrix(&transform);
    const trans = try affine.required(transform.matrices[0]);
    const scale = try affine.required(transform.matrices[1]);
    const rotate = try affine.required(transform.matrices[2]);
    if (trans[0] != 1 or trans[1] != 0 or trans[3] != 0 or trans[4] != 1 or
        scale[0] <= 0 or scale[1] != 0 or scale[3] != 0 or scale[4] <= 0 or
        !std.meta.eql(rotate, affine.Matrix{ 1, 0, 0, 0, 1, 0 })) return invalid;
    const raw = try sourceBounds(a, tree, node, family);
    const painted: Bounds = .{
        .lower = try affine.transformPoint(total, raw.lower),
        .size = .{ raw.size[0] * total[0], raw.size[1] * total[4] },
    };
    for (painted.size, painted.lower, [2]u32{ declared.width, declared.height }) |size, lower, expected| {
        if (!std.math.isFinite(size) or @abs(lower) > 0xFFFFFFFF or size <= 0 or @abs(size - @as(f64, @floatFromInt(expected))) > 1)
            return invalid;
    }
    return .{ .translation = trans, .scale = scale, .raw = raw, .painted = painted };
}

pub fn verify(before: Projection, after: Projection, old: t.Frame, new: t.Frame) !void {
    if (!std.meta.eql(before.raw, after.raw)) return error.InvalidObjectGeometryResult;
    for ([_]u32{ old.width, old.height }, [_]u32{ new.width, new.height }, 0..) |previous, intended, axis| {
        const size = if (previous == intended) before.painted.size[axis] else @as(f64, @floatFromInt(intended));
        const tolerance = 64 * std.math.floatEps(f64) * @max(1, @abs(size), @abs(before.painted.lower[axis]), @abs(before.scale[if (axis == 0) 2 else 5]));
        if (@abs(size - after.painted.size[axis]) > tolerance or
            @abs(before.painted.lower[axis] - after.painted.lower[axis]) > tolerance) return error.InvalidObjectGeometryResult;
    }
}
