//! RGB-only edit for the visible outline of an original standalone drawing.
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
const stale = error.StaleDrawingOutlineColorLease;

pub const Binding = struct {
    section: u32,
    node: u32,
    scope: u64,
    revision: u32,
    serial: u64,
    source_sha256: [32]u8,
    color_rgb: u32,
};
pub const Request = struct { binding: Binding, expected_color_rgb: u32, color_rgb: u32 };
const Source = struct { start: usize, color: u32 };
const placeholder: geometry.Binding = .{ .session = "drawing-outline-color", .serial = "0" };

fn read(a: std.mem.Allocator, tree: *const Tree, node: usize) !Source {
    if (@import("run_anchor.zig").kind(tree, node) != .line) return unsupported;
    const stroke = try strokes.read(a, tree, node);
    if ((stroke.style orelse 0) == 0 or (stroke.width orelse 0) == 0) return unsupported;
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
    const attr = (try tree.attributeValue(a, line_shape, "", "color")) orelse return unsupported;
    const raw = attr.borrowedNormalizedUtf8() orelse return unsupported;
    const color = rgb.xml(raw) orelse return unsupported;
    if (stroke.color != color) return unsupported;
    const start = @intFromPtr(raw.ptr) - @intFromPtr(tree.source.ptr);
    const span = tree.elements[line_shape].start_tag;
    if (start <= span.start or start + raw.len >= span.end) return unsupported;
    return .{ .start = start, .color = color };
}

fn owner(a: std.mem.Allocator, session: *const editor.Session, section: u32, node: u32, revision: u32) !geometry.Observation {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    const part = &session.sections[section];
    try part.validateSourceBasis();
    if (part.original_basis == null) return unsupported;
    const tree = &part.tree;
    if (@import("run_anchor.zig").kind(tree, node) != .line) return unsupported;
    var observed = try owners.observe(a, session, .{ .kind = .drawing, .section = section, .node = node }, revision, placeholder);
    errdefer observed.deinit(a);
    if (!observed.editable.position or !observed.editable.size) return error.DrawingOutlineColorReadOnly;
    // This is the fixed-placement route for direct body lines.
    if (observed.editable.inlinePlacement != false or observed.owner.ownerNode != node) return unsupported;
    return observed;
}

pub fn observe(a: std.mem.Allocator, session: *const editor.Session, scope: u64, revision: u32, section: u32, node: u32) !Binding {
    for (session.sections) |part| {
        if (part.created_tables.entries.items.len != 0) return error.UnsupportedInsertPendingTable;
    }
    var observed = try owner(a, session, section, node, revision);
    defer observed.deinit(a);
    const source = try read(a, &session.sections[section].tree, node);
    return .{
        .section = section,
        .node = node,
        .scope = scope,
        .revision = revision,
        .serial = session.mutation_serial,
        .source_sha256 = observed.owner.sourceSha256,
        .color_rgb = source.color,
    };
}

pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, request: Request) !?editor.Session {
    try rgb.validate(request.expected_color_rgb);
    try rgb.validate(request.color_rgb);
    const binding = request.binding;
    if (session.mutation_serial != binding.serial or request.expected_color_rgb != binding.color_rgb) return stale;
    var observed = try owner(a, session, binding.section, binding.node, binding.revision);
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
    const previous = try read(a, tree, rebound.node);
    if (previous.color != request.expected_color_rgb) return stale;
    var doc = try package.inspectDocument(a, before, .{});
    defer doc.deinit(a);
    const security = @import("file_transform_security.zig");
    try security.validate(a, &doc, session.options.max_xml_bytes);
    if (current.original_header) |*header| try security.validateTree(header);
    for (current.sections) |part| try security.validateTree(&part.tree);
    const entry = try @import("original_object_delete_package.zig").sectionEntry(&doc, tree, error.AmbiguousDrawingOutlineColorOwner);
    if (previous.color == request.color_rgb) return null;

    // Only RGB changes. Outline geometry, style, width and all caches stay valid.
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
    if (candidate.sections.len != session.sections.len) return error.InvalidDrawingOutlineColorResult;
    const written = try publish.rebindSaved(a, &candidate, query);
    const after = &candidate.sections[binding.section].tree;
    if (!std.mem.eql(u8, after.source, changed) or (try read(a, after, written.node)).color != request.color_rgb)
        return error.InvalidDrawingOutlineColorResult;
    return candidate;
}
