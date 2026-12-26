//! Fixed-topology drawing edits retain live paragraph/table intents in their current Section.
const std = @import("std");
const t = @import("../../model/object_geometry.zig");
const Version = @import("../version.zig").Version;
const Section = @import("../../model/document.zig").Section;
const component = @import("../body/shape_component.zig");
const affine = @import("../../geometry/affine_row.zig");
const strokes = @import("object_stroke_geometry.zig");

const max_section = 32 * 1024 * 1024;
fn strokeKind(id: u32) ?strokes.Kind {
    return switch (id) {
        0x246c696e => .line,
        0x24656c6c => .ellipse,
        0x24706f6c => .polygon,
        0x24617263 => .arc,
        0x24637572 => .curve,
        else => null,
    };
}

pub fn observe(a: std.mem.Allocator, decoded: []const []u8, version: Version, part: Section, selector: t.Selector, revision: u64, binding: t.Binding, read_only: bool) !t.Observation {
    if (selector.section >= decoded.len) return error.InvalidSection;
    const raw = decoded[selector.section];
    const paragraphs = part.paragraphs;
    // An arbitrary OLE is not proof of a HWP5 chart. Keep this gap explicit.
    if (selector.kind == .chart) return error.UnsupportedHwp5ChartGeometryOwner;
    const picture = selector.kind == .picture;
    // A picture resized earlier keeps its new size beside the source until it is saved.
    const sized: ?[]u8 = if (picture) (if (part.picture_current_sizes) |sizes| try @import("picture_current_size_section.zig").writeAll(a, raw, version, sizes, max_section) else null) else null;
    defer if (sized) |bytes| a.free(bytes);
    const sources = try @import("drawing_sources.zig").read(a, sized orelse raw, version);
    defer a.free(sources);
    var selected: ?@import("drawing_sources.zig").Source = null;
    for (sources) |source| if (source.component_node == selector.node) {
        if (selected != null) return error.AmbiguousObjectGeometryOwner;
        selected = source;
    };
    const source = selected orelse return error.InvalidObjectGeometryTarget;
    const stroke = if (picture) null else strokeKind(source.kind_id);
    if (source.kind_id != @as(u32, if (picture) 0x24706963 else 0x24726563) and stroke == null) return error.UnsupportedObjectGeometryKind;
    const bodies = try @import("drawing_list_sources.zig").read(a, raw, version);
    defer a.free(bodies);
    var body_count: usize = 0;
    for (bodies) |body| if (body.kind == .body and body.owner_node == selector.node and body.control_node == source.control_node) {
        body_count += 1;
    };
    if (body_count > 1 or ((picture or stroke != null) and body_count != 0)) return error.MissingObjectGeometryTextOwner;
    const bare = !picture and body_count == 0;
    const anchors = try @import("drawing_anchor_positions.zig").read(a, raw, version, paragraphs);
    defer a.free(anchors);
    var anchor: ?@import("drawing_anchor_positions.zig").Anchor = null;
    for (anchors) |item| if (item.component_node == selector.node and item.control_node == source.control_node) {
        if (anchor != null) return error.AmbiguousObjectGeometryOwner;
        anchor = item;
    };
    const host = anchor orelse return error.MissingObjectGeometryOwner;
    if (!@import("../body/object_common.zig").hasAbsoluteDimensions(source.flags)) return error.UnsupportedRelativeObjectGeometry;
    const frame: t.Frame = .{ .width = source.width, .height = source.height, .horizontalOffset = source.offset_x, .verticalOffset = source.offset_y, .treatAsCharacter = source.flags & 1 != 0 };
    const line = if (stroke) |kind| kind == .line else false;
    try (if (line) t.validateLineFrame(frame) else t.validateFrame(frame));
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const shape = try component.Component.parse(tree.nodes[source.component_node].record.framing.payload, .double_id);
    const matrix = try @import("../body/rendering_affine.zig").compose(shape.rendering);
    // Moving a picture leaves its size, crop and matrices untouched.
    const safe = picture or shape.group_count == 0 and shape.rotation_angle == 0 and !shape.horizontalFlip() and !shape.verticalFlip() and
        shape.offset_x == 0 and shape.offset_y == 0 and (matrix[0] > 0 or (line and matrix[0] == 0)) and (matrix[4] > 0 or (line and matrix[4] == 0)) and matrix[1] == 0 and matrix[3] == 0 and (stroke != null or (matrix[2] == 0 and matrix[5] == 0));
    const common = try @import("../body/object_common.zig").parseControl(tree.nodes[source.control_node].record.value.control_header);
    // An object that turned keeps its size, but it can go elsewhere.
    const turned = !picture and shape.group_count == 0 and shape.rendering.pairs.count() == 1 and (shape.rotation_angle != 0 or shape.horizontalFlip() or shape.verticalFlip());
    if (bare) {
        const drawing = @import("drawing_delete_session.zig");
        const owner = try drawing.shape(tree, source.control_node);
        const expected_kind: @TypeOf(owner.kind) = if (stroke) |kind| switch (kind) {
            .line => .line,
            .ellipse => .ellipse,
            .polygon, .arc, .curve => .polygon,
        } else .rectangle;
        if (owner.component != selector.node or owner.kind != expected_kind or owner.body != null or shape.second_id != shape.id or
            source.paragraph_node >= tree.nodes.len or host.paragraph >= paragraphs.len or
            try paragraphs[host.paragraph].originalNode() != source.paragraph_node)
            return error.UnsupportedObjectGeometryOwner;
        if (tree.nodes[source.paragraph_node].parent != null) {
            // Only a line of the text gives a place in other text than that of the body.
            if (!frame.treatAsCharacter) return error.UnsupportedObjectGeometryOwner;
            _ = try @import("cell_object_host.zig").findText(a, tree, source.paragraph_node);
        } else if (paragraphs[host.paragraph].parent_node != null) return error.UnsupportedObjectGeometryOwner;
        for (sources) |peer| {
            if (peer.control_node != source.control_node and peer.instance_id == source.instance_id)
                return error.AmbiguousObjectGeometryOwner;
        }
        var links = try @import("../body/control_links.zig").Links.build(a, tree);
        defer links.deinit(a);
        for (links.items) |link| {
            if (link.control_node == source.control_node and link.paragraph_node == source.paragraph_node and
                link.start_unit == host.source_unit and link.code == 11 and link.identity == .exact and
                link.id == @import("../body/control_rules.zig").drawing_id) break;
        } else return error.SourceBindingMismatch;
        var protection = try @import("text_source_protection.zig").read(a, decoded, version, selector.section, part);
        defer protection.deinit(a);
        if (host.paragraph >= protection.protected_paragraphs.len or protection.protected_paragraphs[host.paragraph])
            return error.ObjectGeometryReadOnly;
        drawing.refuseUnprovedConnectorDependencies(decoded) catch |err| switch (err) {
            error.UnsupportedDrawingDeletionConnectorDependency => return error.UnsupportedObjectGeometryConnectorDependency,
            else => return err,
        };
        if ((!safe and !turned) or shape.rendering.pairs.count() == 0) return error.UnsupportedObjectGeometryTransform;
        const leaf = tree.nodes[owner.component + 1].record.framing.payload;
        if (stroke) |kind| {
            const wrap = (common.flags >> 21) & 7;
            if (!frame.treatAsCharacter and ((common.flags >> 5) & 7 != 0 or (common.flags >> 10) & 7 != 0 or
                (wrap != 3 and !((kind == .polygon or kind == .arc or kind == .curve) and wrap == 2)) or (common.flags >> 3) & 3 > 2))
                return error.UnsupportedObjectGeometryOwner;
            if (!turned) _ = try strokes.project(shape, try strokes.bounds(kind, leaf), frame);
        } else if (!turned and !try exactBareFrame(leaf, shape, matrix, frame)) return error.UnsupportedObjectGeometryTransform;
    }
    if (picture) {
        var protection = try @import("text_source_protection.zig").read(a, decoded, version, selector.section, part);
        defer protection.deinit(a);
        if (host.paragraph >= protection.protected_paragraphs.len or protection.protected_paragraphs[host.paragraph])
            return error.ObjectGeometryReadOnly;
    }
    const spans = try @import("local_field_spans.zig").collectReadableBound(a, raw, version, .{ .paragraphs = @constCast(paragraphs), .source_record_count = tree.nodes.len });
    defer a.free(spans);
    const object_end = try std.math.add(u32, host.current_unit, 8);
    var protected_field = false;
    for (spans) |span| {
        const starts_before_end = span.begin.paragraph < host.paragraph or (span.begin.paragraph == host.paragraph and span.begin.unit < object_end);
        const ends_after_start = span.end.paragraph > host.paragraph or (span.end.paragraph == host.paragraph and span.end.unit > host.current_unit);
        if (starts_before_end and ends_after_start) protected_field = true;
    }
    const editable = safe and !read_only and !protected_field;
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(raw, &digest, .{});
    const link = try std.fmt.allocPrint(a, "gso:{d}:{s}:{d}", .{ source.instance_id, if (picture) "picture" else if (stroke) |kind| @tagName(kind) else "rect", source.component_node });
    errdefer a.free(link);
    const session_binding = try a.dupe(u8, binding.session);
    errdefer a.free(session_binding);
    const serial_binding = try a.dupe(u8, binding.serial);
    return .{ .format = .hwp5, .selector = selector, .frame = frame, .owner = .{ .ownerNode = @intCast(source.control_node), .componentNode = @intCast(source.component_node), .paragraph = @intCast(host.paragraph), .anchorUnit = host.current_unit, .sourceSha256 = digest, .link = link }, .editable = .{ .size = editable and !picture and !common.sizeProtected(), .position = (editable or (turned and !read_only and !protected_field)) and !(bare and frame.treatAsCharacter), .inlinePlacement = if (bare or picture) false else null }, .reason = if (!safe) "UnsupportedObjectGeometryTransform" else if (read_only or protected_field) "ObjectGeometryReadOnly" else if (picture) null else if (common.sizeProtected()) "ObjectGeometrySizeProtected" else null, .historyRevision = revision, .binding = .{ .session = session_binding, .serial = serial_binding } };
}
fn exactBareFrame(rectangle: []const u8, shape: component.Component, matrix: affine.Matrix, frame: t.Frame) !bool {
    if (shape.current_width != frame.width or shape.current_height != frame.height) return false;
    const points = (try @import("../body/shape_rectangle.zig").Rectangle.parse(rectangle, .observed_points)).points;
    if (points[0].x != 0 or points[0].y != 0 or points[1].x <= 0 or points[1].y != 0 or
        points[2].x != points[1].x or points[2].y != points[3].y or points[3].x != 0 or points[3].y <= 0)
        return false;
    const width: f64 = @floatFromInt(frame.width);
    const height: f64 = @floatFromInt(frame.height);
    const tolerance = 32 * std.math.floatEps(f64);
    return @abs(matrix[0] * @as(f64, @floatFromInt(points[1].x)) - width) <= tolerance * width and
        @abs(matrix[4] * @as(f64, @floatFromInt(points[3].y)) - height) <= tolerance * height;
}
fn resize(a: std.mem.Allocator, payload: []const u8, rectangle: []const u8, target: [2]u32) ![]u8 {
    const shape = try component.Component.parse(payload, .double_id);
    const points = (try @import("../body/shape_rectangle.zig").Rectangle.parse(rectangle, .observed_points)).points;
    const matrix = try @import("../body/rendering_affine.zig").compose(shape.rendering);
    const origin: [2]f64 = .{ @floatFromInt(points[0].x), @floatFromInt(points[0].y) };
    const basis: [2][2]f64 = .{
        .{ @as(f64, @floatFromInt(points[1].x)) - origin[0], @as(f64, @floatFromInt(points[1].y)) - origin[1] },
        .{ @as(f64, @floatFromInt(points[3].x)) - origin[0], @as(f64, @floatFromInt(points[3].y)) - origin[1] },
    };
    var axes: [2]f64 = undefined;
    for (basis, &axes) |direction, *length| length.* = std.math.hypot(matrix[0] * direction[0] + matrix[1] * direction[1], matrix[3] * direction[0] + matrix[4] * direction[1]);
    const change = try @import("../../geometry/resize_axes.zig").correction(basis, axes, target);
    const desired = try @import("../../geometry/resize_axes.zig").resizeInBasis(matrix, origin, change);
    const unanchored = try affine.multiply(matrix, change);
    const count = shape.rendering.pairs.count();
    if (count == 0) return error.MissingPictureMatrix;
    var translation: affine.Matrix = undefined;
    var scale: affine.Matrix = undefined;
    for (shape.rendering.translation.bits, &translation) |bits, *value| value.* = @bitCast(bits);
    for (shape.rendering.pairs.get(count - 1).?.scale.bits, &scale) |bits, *value| value.* = @bitCast(bits);
    translation[2] += desired[2] - unanchored[2];
    translation[5] += desired[5] - unanchored[5];
    const sized = try @import("drawing_current_size_payload.zig").write(a, payload, .double_id, .{ .width = target[0], .height = target[1] }, payload.len);
    defer a.free(sized);
    const translated = try @import("drawing_matrix_payload.zig").write(a, sized, .double_id, .translation, translation, payload.len);
    defer a.free(translated);
    const result = try @import("drawing_matrix_payload.zig").write(a, translated, .double_id, .{ .scale = count - 1 }, try affine.multiply(scale, change), payload.len);
    // Preserve the source-coordinate rotation center, as picture resize does.
    return result;
}
pub fn write(a: std.mem.Allocator, decoded: []const []u8, version: Version, part: Section, request: t.Request, read_only: bool) !?[]u8 {
    var current = try observe(a, decoded, version, part, request.selector, request.historyRevision, request.binding, read_only);
    defer current.deinit(a);
    if (!std.meta.eql(current.frame, request.expected) or current.owner.ownerNode != request.owner.ownerNode or current.owner.componentNode != request.owner.componentNode or current.owner.paragraph != request.owner.paragraph or current.owner.anchorUnit != request.owner.anchorUnit or !std.mem.eql(u8, &current.owner.sourceSha256, &request.owner.sourceSha256) or !std.mem.eql(u8, current.owner.link, request.owner.link)) return error.StaleObjectGeometryOwner;
    if (current.editable.inlinePlacement == false and request.patch.treatAsCharacter != null)
        return error.UnsupportedObjectGeometryInlinePlacement;
    const size_changed = request.patch.width != null or request.patch.height != null;
    const position_changed = request.patch.horizontalOffset != null or request.patch.verticalOffset != null or request.patch.treatAsCharacter != null;
    if ((size_changed and !current.editable.size) or (position_changed and !current.editable.position)) return error.ObjectGeometryReadOnly;
    const after = try t.after(current.frame, request.patch);
    if (std.meta.eql(current.frame, after)) return null;
    const raw = decoded[request.selector.section];
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const control = tree.nodes[current.owner.ownerNode].record.framing;
    const shape = tree.nodes[request.selector.node].record.framing;
    const output = try a.dupe(u8, raw);
    errdefer a.free(output);
    const control_offset = control.offset + control.raw.len - control.payload.len;
    if (after.width != current.frame.width or after.height != current.frame.height) {
        const sized = try @import("object_size_payload.zig").write(a, control.payload, .{ after.width, after.height }, control.payload.len);
        defer a.free(sized);
        @memcpy(output[control_offset..][0..sized.len], sized);
        const stroke = strokeKind((try component.Component.parse(shape.payload, .double_id)).id);
        const leaf_node = if (stroke != null) request.selector.node + 1 else (try @import("../body/owned_record.zig").find(tree, request.selector.node, @import("../body/shape_rectangle.zig").tag)) orelse return error.MissingObjectGeometryPoint;
        const leaf = tree.nodes[leaf_node].record.framing.payload;
        const resized = if (stroke) |kind|
            try strokes.resize(a, shape.payload, try strokes.bounds(kind, leaf), current.frame, after)
        else
            try resize(a, shape.payload, leaf, .{ after.width, after.height });
        defer a.free(resized);
        const offset = shape.offset + shape.raw.len - shape.payload.len;
        @memcpy(output[offset..][0..resized.len], resized);
    }
    const flags = std.mem.readInt(u32, output[control_offset + 4 ..][0..4], .little);
    std.mem.writeInt(u32, output[control_offset + 4 ..][0..4], (flags & ~@as(u32, 1)) | @as(u32, @intFromBool(after.treatAsCharacter)), .little);
    std.mem.writeInt(i32, output[control_offset + 8 ..][0..4], after.verticalOffset, .little);
    std.mem.writeInt(i32, output[control_offset + 12 ..][0..4], after.horizontalOffset, .little);
    return output;
}
