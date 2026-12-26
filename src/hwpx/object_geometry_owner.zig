//! Current raw shape owners. Presentation coordinates never enter this module.
const std = @import("std");
const t = @import("../model/object_geometry.zig");
const editor = @import("editor_session.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const stroke = @import("object_stroke_geometry.zig");
const pair = @import("chart_pair_target.zig");
const Values = @import("picture_geometry_values.zig").Values;
pub fn frame(value: Values) !t.Frame {
    const result = try lineFrame(value);
    try t.validateFrame(result);
    return result;
}
pub fn lineFrame(value: Values) !t.Frame {
    if (value.width_relative != 4 or value.height_relative != 2) return error.UnsupportedRelativeObjectGeometry;
    const result: t.Frame = .{
        .width = value.width orelse return error.MissingObjectGeometry,
        .height = value.height orelse return error.MissingObjectGeometry,
        .horizontalOffset = try @import("picture_frame_write.zig").signed(value.horizontal_offset orelse return error.MissingObjectGeometry),
        .verticalOffset = try @import("picture_frame_write.zig").signed(value.vertical_offset orelse return error.MissingObjectGeometry),
        .treatAsCharacter = value.treat_as_character orelse return error.MissingObjectGeometry,
    };
    try t.validateLineFrame(result);
    return result;
}
fn attribute(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) ![]u8 {
    const raw = try tree.attributeValue(a, node, "", name) orelse return error.MissingObjectGeometryLink;
    const value = try raw.toUtf8(a, 4096);
    errdefer a.free(value);
    if (value.len == 0) return error.MissingObjectGeometryLink;
    return value;
}
/// Rebinding compares source-declared links; unique anchors are verified separately.
pub fn link(a: std.mem.Allocator, tree: *const Tree, selector: t.Selector) ![]u8 {
    if (selector.node >= tree.elements.len) return error.InvalidObjectGeometryTarget;
    if (selector.kind == .chart) {
        const owners = try pair.objects(tree, selector.node);
        const chart = try attribute(a, tree, owners.chart, "chartIDRef");
        defer a.free(chart);
        const ole = try attribute(a, tree, owners.ole, "binaryItemIDRef");
        defer a.free(ole);
        // Length framing avoids delimiter collisions in source attributes.
        return std.fmt.allocPrint(a, "chart:{d}:{s}{d}:{s}", .{ chart.len, chart, ole.len, ole });
    }
    const kind = if (selector.kind == .picture) "pic" else if (stroke.kind(tree, selector.node)) |family| stroke.elementName(tree, selector.node, family) else "rect";
    if (!fields.childIs(tree, selector.node, kind)) return error.InvalidObjectGeometryTarget;
    const id = try attribute(a, tree, selector.node, "id");
    defer a.free(id);
    return std.fmt.allocPrint(a, "{s}:{s}", .{ kind, id });
}
pub const Protection = struct { size: bool, locked: bool };
pub fn protection(a: std.mem.Allocator, tree: *const Tree, node: usize) !Protection {
    var result: Protection = .{ .size = false, .locked = false };
    if (try tree.attributeValue(a, node, "", "lock")) |raw| result.locked = try fields.boolean(a, raw, 4096);
    var missing: usize = 0;
    var duplicate: usize = 0;
    const size = fields.uniqueChild(tree, node, "sz", &missing, &duplicate);
    if (duplicate != 0) return error.DuplicateObjectGeometryChild;
    if (size) |index| if (try tree.attributeValue(a, index, "", "protect")) |raw| {
        result.size = try fields.boolean(a, raw, 4096);
    };
    return result;
}
/// The authored ChartType carries only scalar ShapeObject geometry. A partial
/// component or a chart with additional children stays on the affine path.
pub fn scalarChart(a: std.mem.Allocator, tree: *const Tree, node: usize) !bool {
    if (!fields.childIs(tree, node, "chart")) return false;
    for ([_][]const u8{ "reverse", "groupLevel" }) |name| {
        if (try tree.attributeValue(a, node, "", name) != null) return false;
    }
    var next = tree.elements[node].first_child;
    for ([_][]const u8{ "sz", "pos", "outMargin" }) |name| {
        const child = next orelse return false;
        if (!fields.childIs(tree, child, name) or tree.elements[child].end_tag != null) return false;
        next = tree.elements[child].next_sibling;
    }
    return next == null;
}

fn scalarChartFallback(a: std.mem.Allocator, tree: *const Tree, chart: usize, ole: usize, value: *const @import("picture_transform_values.zig").Values, current: t.Frame) !bool {
    if (value.matrices.len != 3) return false;
    const affine = @import("picture_transform_affine.zig");
    const identity = affine.Matrix{ 1, 0, 0, 0, 1, 0 };
    if (!std.meta.eql(try affine.required(value.matrices[0]), identity) or
        !std.meta.eql(try affine.required(value.matrices[2]), identity)) return false;
    if (((try fields.optionalUnsigned(a, tree, ole, "groupLevel", 4096)) orelse 0) != 0) return false;
    const position = @import("picture_position_values.zig");
    const declared_position = try position.readChart(a, tree, chart);
    if (!std.meta.eql(declared_position, try position.readOle(a, tree, ole))) return false;
    for (declared_position.relations) |relation| if (relation == null) return false;
    const scale = try affine.required(value.matrices[1]);
    for ([_][]const u8{ "orgSz", "curSz" }, [_][2]f64{ .{ scale[0], scale[4] }, .{ 1, 1 } }) |name, factors| {
        var missing: usize = 0;
        var duplicate: usize = 0;
        const child = fields.uniqueChild(tree, ole, name, &missing, &duplicate) orelse return false;
        if (duplicate != 0) return false;
        const size = try fields.optionalUnsignedPair(a, tree, child, .{ "width", "height" }, 4096);
        for (size, factors, [_]u32{ current.width, current.height }) |dimension, factor, expected| {
            const measured = @as(f64, @floatFromInt(dimension orelse return false)) * factor;
            if (!std.math.isFinite(measured) or @abs(measured - @as(f64, @floatFromInt(expected))) > 0.000001) return false;
        }
    }
    return true;
}

fn standaloneDrawing(a: std.mem.Allocator, tree: *const Tree, node: usize, element_name: []const u8, anchor: @import("run_anchor.zig").Kind, in_line: bool) !bool {
    const xml = @import("document_xml.zig");
    if (@import("run_anchor.zig").kind(tree, node) != anchor) return error.InvalidObjectGeometryTarget;
    const run = tree.elements[node].parent.?;
    const paragraph = tree.elements[run].parent.?;
    const section = tree.elements[paragraph].parent orelse return error.InvalidObjectGeometryTarget;
    if (((try fields.optionalUnsigned(a, tree, node, "groupLevel", 4096)) orelse 0) != 0) return error.InvalidObjectGeometryTarget;
    if (!tree.elements[section].is(xml.section_uri, "sec") or tree.elements[section].parent != null) {
        // Only a line of the text gives a place in other text than that of the body.
        if (!in_line) return error.InvalidObjectGeometryTarget;
        @import("inline_object_owner.zig").validateText(a, tree, paragraph) catch |err| switch (err) {
            error.UnsupportedInlineObjectOwner => return error.InvalidObjectGeometryTarget,
            error.ProtectedInlineObjectOwner => return error.ObjectGeometryReadOnly,
            else => return err,
        };
    }
    const id = try attribute(a, tree, node, "id");
    defer a.free(id);
    const support = @import("drawing_delete.zig");
    support.validateStandaloneGeometryPayload(a, tree, node, anchor) catch |err| switch (err) {
        error.UnsupportedDrawingDeleteOwner => return error.InvalidObjectGeometryTarget,
        else => return err,
    };
    for (tree.elements, 0..) |element, candidate| {
        if (candidate == node or !element.is(xml.paragraph_uri, element_name)) continue;
        const raw = try tree.attributeValue(a, candidate, "", "id") orelse continue;
        const value = try raw.toUtf8(a, 4096);
        defer a.free(value);
        if (std.mem.eql(u8, id, value)) return error.AmbiguousObjectGeometryOwner;
    }
    support.validateConnectorSubjects(a, tree, node, id) catch |err| switch (err) {
        error.ReferencedDrawingDeleteOwner => return error.ObjectGeometryReadOnly,
        else => return err,
    };
    var next: ?usize = run;
    while (next) |ancestor| : (next = tree.elements[ancestor].parent) {
        if (try tree.attributeValue(a, ancestor, "", "lock")) |raw| if (try fields.boolean(a, raw, 4096)) return false;
    }
    return true;
}

/// Paragraph and unit of a picture whose place in the text is certain.
fn pictureHost(a: std.mem.Allocator, session: *const editor.Session, selector: t.Selector) !?[2]usize {
    const sites = try @import("picture_display_sites.zig").read(a, session, selector.section);
    defer a.free(sites);
    for (sites) |site| if (site.picture_node == selector.node and site.state == .located)
        return .{ site.paragraph orelse return null, site.anchor_unit orelse return null };
    return null;
}

pub fn observe(a: std.mem.Allocator, session: *const editor.Session, selector: t.Selector, revision: u64, binding: t.Binding) !t.Observation {
    if (selector.section >= session.sections.len) return error.InvalidSectionIndex;
    const tree = &session.sections[selector.section].tree;
    const source_link = try link(a, tree, selector);
    errdefer a.free(source_link);
    var paragraph: usize = undefined;
    var unit: usize = undefined;
    var owner_node: usize = selector.node;
    var component_node: ?u32 = null;
    var current: t.Frame = undefined;
    var safe = true;
    // An object that turned keeps its size, but it can go elsewhere.
    var turned = false;
    var size_protected = false;
    var locked = false;
    var fixed_placement = false;
    if (selector.kind == .chart) {
        // Validate actual OPF/archive association as well as XML wrapper shape.
        var document = try @import("package.zig").inspectDocument(a, session.source, .{});
        defer document.deinit(a);
        var evidence = try pair.resolve(a, &document, tree, selector.node);
        defer evidence.deinit(a);
        const owners = try pair.objects(tree, selector.node);
        const chart_protection = try protection(a, tree, owners.chart);
        const ole_protection = try protection(a, tree, owners.ole);
        size_protected = chart_protection.size or ole_protection.size;
        locked = chart_protection.locked or ole_protection.locked;
        owner_node = owners.ole;
        component_node = @intCast(owners.chart);
        const declared = try frame(try @import("picture_geometry_values.zig").readChart(a, tree, owners.chart));
        current = try frame(try @import("picture_geometry_values.zig").readOle(a, tree, owners.ole));
        if (!std.meta.eql(declared, current)) return error.InconsistentChartObjectGeometry;
        const transforms = @import("picture_transform_values.zig");
        var ole_transform = try transforms.readOle(a, tree, owners.ole, 1024);
        defer ole_transform.deinit(a);
        if (try scalarChart(a, tree, owners.chart)) {
            safe = try supportedTransform(&ole_transform) and try scalarChartFallback(a, tree, owners.chart, owners.ole, &ole_transform, current);
        } else {
            var chart_transform = try transforms.readChart(a, tree, owners.chart, 1024);
            defer chart_transform.deinit(a);
            safe = try supportedTransform(&chart_transform) and try supportedTransform(&ole_transform);
        }
        const sites = try @import("chart_display_sites.zig").read(a, session, selector.section);
        defer a.free(sites);
        var found = false;
        for (sites) |site| if (site.wrapper == selector.node) {
            if (found or site.error_name != null) return error.AmbiguousObjectGeometryOwner;
            found = true;
            paragraph = site.paragraph orelse return error.MissingObjectGeometryOwner;
            unit = site.anchorUnit orelse return error.MissingObjectGeometryOwner;
        };
        if (!found) return error.MissingObjectGeometryOwner;
    } else if (selector.kind == .picture) {
        const section = &session.sections[selector.section];
        if (try @import("grouped_shape_context.zig").read(tree, selector.node) != null) return error.InvalidObjectGeometryTarget;
        current = try frame(try @import("picture_current_geometry.zig").read(a, tree, &section.picture_dimensions, &section.picture_frames, selector.node));
        const host = try pictureHost(a, session, selector) orelse return error.MissingObjectGeometryOwner;
        paragraph = host[0];
        unit = host[1];
        locked = (try protection(a, tree, selector.node)).locked;
        fixed_placement = true;
    } else if (stroke.kind(tree, selector.node)) |family| {
        current = try stroke.frame(a, tree, selector.node, family);
        const ancestors_writable = try standaloneDrawing(a, tree, selector.node, stroke.elementName(tree, selector.node, family), stroke.anchorKind(family), current.treatAsCharacter);
        const host = try stroke.host(a, session, selector.section, selector.node, family);
        if (host.anchor_node != selector.node) return error.InvalidObjectGeometryTarget;
        paragraph = host.paragraph;
        unit = host.anchor_unit;
        turned = try isTurned(a, tree, selector.node);
        if (turned) safe = false else _ = try stroke.projection(a, tree, selector.node, family, current);
        const guards = try protection(a, tree, selector.node);
        size_protected = guards.size;
        locked = guards.locked or !ancestors_writable;
        fixed_placement = true;
    } else {
        const host = try @import("rectangle_display_host.zig").read(a, session, selector.section, selector.node);
        paragraph = host.paragraph;
        unit = host.anchor_unit;
        const guards = try protection(a, tree, selector.node);
        size_protected = guards.size;
        locked = guards.locked;
        const source = try @import("rectangle_rendering_source.zig").read(a, tree, selector.node);
        current = try frame(source.geometry);
        var transform = try @import("picture_transform_values.zig").readRectangle(a, tree, selector.node, 1024);
        defer transform.deinit(a);
        safe = source.group_context == null and try supportedTransform(&transform);
        turned = !safe and source.group_context == null and try isTurned(a, tree, selector.node);
        fixed_placement = (try @import("drawing_text_values.zig").read(a, tree, selector.node)) == null;
        if (fixed_placement) {
            if (host.anchor_node != selector.node) return error.InvalidObjectGeometryTarget;
            if (source.rendering_corners) |points| {
                const left = points[0][0];
                const top = points[0][1];
                const right = points[2][0];
                const bottom = points[2][1];
                safe = safe and right > left and bottom > top and
                    std.meta.eql(points[1], [2]f64{ right, top }) and
                    std.meta.eql(points[3], [2]f64{ left, bottom });
            } else safe = false;
            const ancestors_writable = try standaloneDrawing(a, tree, selector.node, "rect", .rectangle, current.treatAsCharacter);
            locked = locked or !ancestors_writable;
        }
    }
    // Native protection policy remains authoritative, independently of UI state.
    const exterior = @import("field_source_outside_positions.zig").prepareAction(session, selector.section, paragraph, @intCast(unit), @intCast(try std.math.add(usize, unit, 1)), .splice) catch |err| switch (err) {
        error.ProtectedFieldRange => return error.ObjectGeometryReadOnly,
        else => return err,
    };
    if (exterior) |positions| session.allocator.free(positions);
    const editable = safe and !locked;
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(tree.source, &digest, .{});
    const session_binding = try a.dupe(u8, binding.session);
    errdefer a.free(session_binding);
    const serial_binding = try a.dupe(u8, binding.serial);
    return .{ .format = .hwpx, .selector = selector, .owner = .{ .ownerNode = @intCast(owner_node), .componentNode = component_node, .paragraph = @intCast(paragraph), .anchorUnit = @intCast(unit), .sourceSha256 = digest, .link = source_link }, .frame = current, .editable = .{ .size = editable and !size_protected and selector.kind != .picture, .position = (editable or (turned and !locked)) and !(fixed_placement and selector.kind == .drawing and current.treatAsCharacter), .inlinePlacement = if (fixed_placement) false else null }, .reason = if (!safe) "UnsupportedObjectGeometryTransform" else if (locked) "ObjectGeometryReadOnly" else if (size_protected) "ObjectGeometrySizeProtected" else null, .historyRevision = revision, .binding = .{ .session = session_binding, .serial = serial_binding } };
}
pub fn isTurned(a: std.mem.Allocator, tree: *const Tree, node: usize) !bool {
    for ([_][]const u8{ "rotationInfo", "flip", "flip" }, [_][]const u8{ "angle", "horizontal", "vertical" }) |name, field| {
        var missing: usize = 0;
        var duplicate: usize = 0;
        const child = fields.uniqueChild(tree, node, name, &missing, &duplicate) orelse continue;
        const raw = try tree.attributeValue(a, child, "", field) orelse continue;
        if (try fields.margin(a, raw, 4096) != 0) return true;
    }
    return false;
}
/// Known non-grouped, non-rotated transforms use the existing affine resize math.
/// Unknown rotation/group is never treated as identity or granted write authority.
fn supportedTransform(value: *const @import("picture_transform_values.zig").Values) !bool {
    if (value.angle != 0 or value.flip[0] != false or value.flip[1] != false or value.reverse != null) return false;
    const matrix = try @import("picture_transform_affine.zig").renderingMatrix(value);
    return matrix[0] > 0 and matrix[4] > 0 and matrix[1] == 0 and matrix[2] == 0 and matrix[3] == 0 and matrix[5] == 0;
}
pub fn validate(a: std.mem.Allocator, session: *const editor.Session, request: t.Request) !void {
    var current = try observe(a, session, request.selector, request.historyRevision, request.binding);
    defer current.deinit(a);
    if (!std.meta.eql(current.frame, request.expected) or current.owner.ownerNode != request.owner.ownerNode or current.owner.componentNode != request.owner.componentNode or current.owner.paragraph != request.owner.paragraph or current.owner.anchorUnit != request.owner.anchorUnit or !std.mem.eql(u8, &current.owner.sourceSha256, &request.owner.sourceSha256) or !std.mem.eql(u8, current.owner.link, request.owner.link)) return error.StaleObjectGeometryOwner;
    if (request.patch.treatAsCharacter) |value| {
        if (current.editable.inlinePlacement == false and value != current.frame.treatAsCharacter) return error.ObjectGeometryReadOnly;
    }
    if ((request.patch.width != null or request.patch.height != null) and !current.editable.size) return error.ObjectGeometryReadOnly;
    if ((request.patch.horizontalOffset != null or request.patch.verticalOffset != null or request.patch.treatAsCharacter != null) and !current.editable.position) return error.ObjectGeometryReadOnly;
}
