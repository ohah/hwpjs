//! RGB-only edit for a proved visible part of an original standalone drawing.
const std = @import("std");
const editor = @import("editor_session.zig");
const geometry = @import("../model/object_geometry.zig");
const owners = @import("object_geometry_owner.zig");
const package = @import("package.zig");
const rgb = @import("../model/rgb_color.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const xml = @import("../xml/root.zig");
const writer = @import("xml_source_writer.zig");
const strokes = @import("line_stroke_values.zig");
const unsupported = error.UnsupportedDrawingOutlineColorOwner;
pub const Part = enum {
    outline,
    fill,

    pub fn stale(self: Part) anyerror {
        return if (self == .outline) error.StaleDrawingOutlineColorLease else error.StaleDrawingFillColorLease;
    }

    fn unsupportedOwner(self: Part) anyerror {
        return if (self == .outline) unsupported else error.UnsupportedDrawingFillColorOwner;
    }
};

pub const Binding = struct {
    section: u32,
    node: u32,
    scope: u64,
    revision: u32,
    serial: u64,
    source_sha256: [32]u8,
    color_rgb: u32,
    part: Part = .outline,
};
pub const Request = struct { binding: Binding, expected_color_rgb: u32, color_rgb: u32 };
const Source = struct { start: usize, color: u32 };
const placeholder: geometry.Binding = .{ .session = "drawing-outline-color", .serial = "0" };

fn readOutline(a: std.mem.Allocator, tree: *const Tree, node: usize) !Source {
    const stroke = switch (@import("run_anchor.zig").kind(tree, node) orelse return unsupported) {
        .line => try strokes.read(a, tree, node),
        .rectangle => try readRectangleOutline(a, tree, node),
        else => return unsupported,
    };
    const style = stroke.style orelse return unsupported;
    if (style == 0 or style > strokes.max_simple_style or (stroke.width orelse 0) == 0) return unsupported;
    var placement = try @import("line_shape_values.zig").collect(a, tree, node, 4096);
    defer placement.deinit();
    const line_shape = placement.node orelse return unsupported;
    if (placement.unknown_enums != 0 or tree.elements[line_shape].first_child != null or
        !@import("element_whitespace_gaps.zig").empty(tree, line_shape) or
        !std.mem.eql(u8, placement.attributes.alpha orelse "", "0")) return unsupported;
    var tag = try @import("xml_part_attributes.zig").parseStartTag(a, tree, line_shape);
    defer tag.deinit(a);
    for (tag.attributes) |attribute| {
        if (try xml.namespaces.isDeclaration(attribute.name)) continue;
        const name = try xml.qname.parse(attribute.name);
        if (name.prefix != null) return unsupported;
        const known = for (@typeInfo(@import("line_shape_values.zig").Attributes).@"struct".field_names) |field| {
            if (name.local.equals(field, false)) break true;
        } else false;
        if (!known) return unsupported;
    }
    const source = try readRgb(a, tree, line_shape, "color", unsupported);
    if (stroke.color != source.color) return unsupported;
    return source;
}

pub fn validateOutline(a: std.mem.Allocator, tree: *const Tree, node: usize) !void {
    _ = try readOutline(a, tree, node);
}

fn readRectangleOutline(a: std.mem.Allocator, tree: *const Tree, node: usize) !strokes.Values {
    if ((try @import("drawing_text_values.zig").read(a, tree, node)) != null) return unsupported;
    const rectangle = try @import("rectangle_rendering_source.zig").read(a, tree, node);
    if (rectangle.stroke_error != null or rectangle.group_context != null or
        rectangle.flow.text_wrap != 3 or rectangle.transform_identity != true or
        rectangle.geometry.treat_as_character != false or
        rectangle.geometry.width_relative != 4 or rectangle.geometry.height_relative != 2 or
        !std.meta.eql(rectangle.position.relations, [4]?u32{ 0, 0, 0, 0 }))
        return unsupported;
    // Fill (including a hatch) is independent and remains byte-identical.
    return rectangle.stroke orelse unsupported;
}

fn readFill(a: std.mem.Allocator, tree: *const Tree, node: usize) !Source {
    const invalid = error.UnsupportedDrawingFillColorOwner;
    if (@import("run_anchor.zig").kind(tree, node) != .rectangle) return invalid;
    if ((try @import("drawing_text_values.zig").read(a, tree, node)) != null) return invalid;
    const rectangle = try @import("rectangle_rendering_source.zig").read(a, tree, node);
    if (rectangle.stroke_error != null or (rectangle.stroke orelse return invalid).style != 0 or
        rectangle.flow.text_wrap != 3 or rectangle.group_context != null) return invalid;
    const brush = rectangle.paint.fill_node orelse return invalid;
    var report = try @import("fill_brush.zig").inspectBrush(a, tree, brush, .{});
    defer report.deinit(a);
    if (report.brushes.len != 1 or report.nodes.len != 1) return invalid;
    const source = report.brushes[0];
    const win = report.nodes[0];
    if (source.element_index != brush or source.parent_element_index != node or
        source.other_attributes != 0 or source.direct_children != 1 or
        win.kind != .win_brush or win.brush_index != 0 or win.parent_node_index != null or
        tree.elements[win.element_index].parent != brush or win.other_attributes != 0 or
        win.direct_children != 0 or win.unknown_enums != 0 or win.get(.hatch_style) != null or
        !std.mem.eql(u8, win.get(.win_alpha) orelse "", "0"))
        return invalid;
    const whitespace = @import("element_whitespace_gaps.zig");
    if (!whitespace.empty(tree, brush) or !whitespace.empty(tree, win.element_index)) return invalid;
    return readRgb(a, tree, win.element_index, "faceColor", invalid);
}

fn readRgb(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8, invalid: anyerror) !Source {
    const attr = (try tree.attributeValue(a, node, "", name)) orelse return invalid;
    const raw = attr.borrowedNormalizedUtf8() orelse return invalid;
    const color = rgb.xml(raw) orelse return invalid;
    const start = @intFromPtr(raw.ptr) - @intFromPtr(tree.source.ptr);
    const span = tree.elements[node].start_tag;
    if (start <= span.start or start + raw.len >= span.end) return invalid;
    return .{ .start = start, .color = color };
}

fn read(a: std.mem.Allocator, tree: *const Tree, node: usize, part: Part) !Source {
    return if (part == .outline) readOutline(a, tree, node) else readFill(a, tree, node);
}

pub fn observeOwner(a: std.mem.Allocator, session: *const editor.Session, section: u32, node: u32, revision: u32, paint_part: Part) !geometry.Observation {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    const part = &session.sections[section];
    try part.validateSourceBasis();
    const invalid = paint_part.unsupportedOwner();
    if (part.original_basis == null) return invalid;
    const tree = &part.tree;
    const kind = @import("run_anchor.zig").kind(tree, node) orelse return invalid;
    if (kind != .rectangle and !(paint_part == .outline and kind == .line)) return invalid;
    var observed = try owners.observe(a, session, .{ .kind = .drawing, .section = section, .node = node }, revision, placeholder);
    errdefer observed.deinit(a);
    if (!observed.editable.position or !observed.editable.size) return if (paint_part == .outline) error.DrawingOutlineColorReadOnly else error.DrawingFillColorReadOnly;
    if (observed.editable.inlinePlacement != false or observed.owner.ownerNode != node) return invalid;
    return observed;
}

pub fn observe(a: std.mem.Allocator, session: *const editor.Session, scope: u64, revision: u32, section: u32, node: u32) !Binding {
    return observePart(a, session, scope, revision, section, node, .outline);
}

pub fn observePart(a: std.mem.Allocator, session: *const editor.Session, scope: u64, revision: u32, section: u32, node: u32, paint_part: Part) !Binding {
    for (session.sections) |part| {
        if (part.created_tables.entries.items.len != 0) return error.UnsupportedInsertPendingTable;
    }
    var observed = try observeOwner(a, session, section, node, revision, paint_part);
    defer observed.deinit(a);
    const source = try read(a, &session.sections[section].tree, node, paint_part);
    return .{
        .section = section,
        .node = node,
        .scope = scope,
        .revision = revision,
        .serial = session.mutation_serial,
        .source_sha256 = observed.owner.sourceSha256,
        .color_rgb = source.color,
        .part = paint_part,
    };
}

pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, request: Request) !?editor.Session {
    try rgb.validate(request.expected_color_rgb);
    try rgb.validate(request.color_rgb);
    const binding = request.binding;
    const stale = binding.part.stale();
    if (session.mutation_serial != binding.serial or request.expected_color_rgb != binding.color_rgb) return stale;
    var observed = try observeOwner(a, session, binding.section, binding.node, binding.revision, binding.part);
    defer observed.deinit(a);
    if (!std.mem.eql(u8, &observed.owner.sourceSha256, &binding.source_sha256)) return stale;
    const query: geometry.Request = .{
        .selector = observed.selector,
        .owner = observed.owner,
        .expected = observed.frame,
        .historyRevision = observed.historyRevision,
        .binding = observed.binding,
        .patch = .{},
    };
    var current = try editor.open(a, before, session.options);
    defer current.deinit();
    const publish = @import("object_geometry_write.zig");
    const rebound = try publish.rebindSaved(a, &current, query);
    const tree = &current.sections[binding.section].tree;
    if (!std.mem.eql(u8, session.sections[binding.section].tree.sourceOf(binding.node), tree.sourceOf(rebound.node))) return stale;
    const previous = try read(a, tree, rebound.node, binding.part);
    if (previous.color != request.expected_color_rgb) return stale;
    var doc = try package.inspectDocument(a, before, .{});
    defer doc.deinit(a);
    const security = @import("file_transform_security.zig");
    try security.validate(a, &doc, session.options.max_xml_bytes);
    if (current.original_header) |*header| try security.validateTree(header);
    for (current.sections) |part| try security.validateTree(&part.tree);
    const entry = try @import("original_object_delete_package.zig").sectionEntry(&doc, tree, if (binding.part == .outline) error.AmbiguousDrawingOutlineColorOwner else error.AmbiguousDrawingFillColorOwner);
    if (previous.color == request.color_rgb) return null;

    // The paint color does not change geometry, stroke metrics, or line caches.
    var buffer: [6]u8 = undefined;
    const hex = std.fmt.bufPrint(&buffer, "{x:0>6}", .{request.color_rgb}) catch unreachable;
    const changed = try writer.write(a, tree.source, &.{.{
        .start = previous.start + 1,
        .end = previous.start + 7,
        .text = "",
        .serialized_xml = hex,
    }}, session.options.max_xml_bytes);
    defer a.free(changed);
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = entry, .bytes = changed }}, .{ .max_output_bytes = session.options.max_output_bytes });
    defer a.free(bytes);
    var candidate = try editor.open(a, bytes, session.options);
    errdefer candidate.deinit();
    const invalid = if (binding.part == .outline) error.InvalidDrawingOutlineColorResult else error.InvalidDrawingFillColorResult;
    if (candidate.sections.len != session.sections.len) return invalid;
    const written = try publish.rebindSaved(a, &candidate, query);
    const after = &candidate.sections[binding.section].tree;
    if (!std.mem.eql(u8, after.source, changed) or (try read(a, after, written.node, binding.part)).color != request.color_rgb)
        return invalid;
    return candidate;
}
