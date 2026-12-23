//! Style-only edit of an original visible standalone line.
const std = @import("std");
const editor = @import("editor_session.zig");
const geometry = @import("../model/object_geometry.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const drawing = @import("drawing_color.zig");
const package = @import("package.zig");
const writer = @import("xml_source_writer.zig");
const security = @import("file_transform_security.zig");
const unsupported = error.UnsupportedDrawingOutlineStyleOwner;
const stale = error.StaleDrawingOutlineStyleLease;
pub const Style = @import("../model/drawing_outline_style.zig").Style;

pub const Binding = struct {
    section: u32,
    node: u32,
    scope: u64,
    revision: u32,
    serial: u64,
    source_sha256: [32]u8,
    style: Style,
};
pub const Request = struct { binding: Binding, expected_style: Style, style: Style };
const Source = struct { span: @import("xml_part_tree.zig").Span, style: Style };

fn xmlStyle(style: Style) []const u8 {
    return @import("line_style_values.zig").exchanged(switch (style) {
        .solid => "SOLID",
        .dash => "DASH",
        .dot => "DOT",
        .@"dash-dot" => "DASH_DOT",
        .@"dash-dot-dot" => "DASH_DOT_DOT",
    });
}

fn read(a: std.mem.Allocator, tree: *const Tree, node: usize) !Source {
    if (@import("run_anchor.zig").kind(tree, node) != .line) return unsupported;
    drawing.validateOutline(a, tree, node) catch |err| switch (err) {
        error.UnsupportedDrawingOutlineColorOwner => return unsupported,
        else => return err,
    };
    var stroke = try @import("line_shape_values.zig").collect(a, tree, node, 4096);
    defer stroke.deinit();
    const shape = stroke.node orelse return unsupported;
    const attr = (try tree.attributeValue(a, shape, "", "style")) orelse return unsupported;
    const raw = attr.borrowedNormalizedUtf8() orelse return unsupported;
    const style: Style = for ([_]Style{ .solid, .dash, .dot, .@"dash-dot", .@"dash-dot-dot" }) |candidate| {
        if (std.mem.eql(u8, raw, xmlStyle(candidate))) break candidate;
    } else return unsupported;
    const start = @intFromPtr(raw.ptr) - @intFromPtr(tree.source.ptr);
    const tag = tree.elements[shape].start_tag;
    if (start <= tag.start or start + raw.len >= tag.end) return unsupported;
    return .{ .span = .{ .start = start, .end = start + raw.len }, .style = style };
}

pub fn observe(a: std.mem.Allocator, session: *const editor.Session, scope: u64, revision: u32, section: u32, node: u32) !Binding {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    if (@import("run_anchor.zig").kind(&session.sections[section].tree, node) != .line) return unsupported;
    for (session.sections) |part| {
        if (part.created_tables.entries.items.len != 0) return error.UnsupportedInsertPendingTable;
    }
    var owner = drawing.observeOwner(a, session, section, node, revision, .outline) catch |err| switch (err) {
        error.DrawingOutlineColorReadOnly => return error.DrawingOutlineStyleReadOnly,
        error.UnsupportedDrawingOutlineColorOwner => return unsupported,
        else => return err,
    };
    defer owner.deinit(a);
    const source = try read(a, &session.sections[section].tree, node);
    return .{
        .section = section,
        .node = node,
        .scope = scope,
        .revision = revision,
        .serial = session.mutation_serial,
        .source_sha256 = owner.owner.sourceSha256,
        .style = source.style,
    };
}

pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, request: Request) !?editor.Session {
    const b = request.binding;
    if (b.serial != session.mutation_serial or b.style != request.expected_style) return stale;
    var owner = try drawing.observeOwner(a, session, b.section, b.node, b.revision, .outline);
    defer owner.deinit(a);
    if (!std.mem.eql(u8, &b.source_sha256, &owner.owner.sourceSha256)) return stale;
    const query: geometry.Request = .{
        .selector = owner.selector,
        .owner = owner.owner,
        .expected = owner.frame,
        .historyRevision = owner.historyRevision,
        .binding = owner.binding,
        .patch = .{},
    };
    var current = try editor.open(a, before, session.options);
    defer current.deinit();
    const publish = @import("object_geometry_write.zig");
    const rebound = try publish.rebindSaved(a, &current, query);
    const tree = &current.sections[b.section].tree;
    if (!std.mem.eql(u8, session.sections[b.section].tree.sourceOf(b.node), tree.sourceOf(rebound.node))) return stale;
    const source = try read(a, tree, rebound.node);
    if (source.style != b.style) return stale;
    var doc = try package.inspectDocument(a, before, .{});
    defer doc.deinit(a);
    try security.validate(a, &doc, session.options.max_xml_bytes);
    if (current.original_header) |*header| try security.validateTree(header);
    for (current.sections) |part| try security.validateTree(&part.tree);
    const entry = try @import("original_object_delete_package.zig").sectionEntry(&doc, tree, error.AmbiguousDrawingOutlineStyleOwner);
    if (source.style == request.style) return null;

    const changed = try writer.write(a, tree.source, &.{.{
        .start = source.span.start,
        .end = source.span.end,
        .text = "",
        .serialized_xml = xmlStyle(request.style),
    }}, session.options.max_xml_bytes);
    defer a.free(changed);
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = entry, .bytes = changed }}, .{ .max_output_bytes = session.options.max_output_bytes });
    defer a.free(bytes);
    var candidate = try editor.open(a, bytes, session.options);
    errdefer candidate.deinit();
    if (candidate.sections.len != session.sections.len) return error.InvalidDrawingOutlineStyleResult;
    const selected = try publish.rebindSaved(a, &candidate, query);
    const after_tree = &candidate.sections[b.section].tree;
    const after = try read(a, after_tree, selected.node);
    if (!std.mem.eql(u8, after_tree.source, changed) or after.style != request.style)
        return error.InvalidDrawingOutlineStyleResult;
    return candidate;
}
