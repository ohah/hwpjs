//! Width-only edit of an original front line within a proved single body column.
const std = @import("std");
const editor = @import("editor_session.zig");
const geometry = @import("../model/object_geometry.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const drawing = @import("drawing_color.zig");
const package = @import("package.zig");
const writer = @import("xml_source_writer.zig");
const security = @import("file_transform_security.zig");
const unsupported = error.UnsupportedDrawingOutlineWidthOwner;
const stale = error.StaleDrawingOutlineWidthLease;
const outside = error.DrawingOutlineWidthDoesNotFit;

pub const Binding = struct {
    section: u32,
    node: u32,
    scope: u64,
    revision: u32,
    serial: u64,
    source_sha256: [32]u8,
    width: u32,
    max_width: u32,
};
pub const Request = struct { binding: Binding, expected_width: u32, width: u32 };
const Source = struct { span: @import("xml_part_tree.zig").Span, width: u32, max_width: u32 };

fn overlayPosition(a: std.mem.Allocator, tree: *const Tree, node: usize) !void {
    const position = try @import("picture_position_values.zig").readLine(a, tree, node);
    const flow = try @import("picture_flow_values.zig").readLine(a, tree, node);
    // Restrict to front, no-flow, overlap-enabled paper-relative lines.
    if (!std.meta.eql(position.flags, [4]?bool{ false, false, true, false }) or
        !std.meta.eql(position.relations, [4]?u32{ 0, 0, 0, 0 }) or flow.text_wrap != 3)
        return unsupported;
}

fn bodyBounds(a: std.mem.Allocator, tree: *const Tree, target: usize) ![4]f64 {
    if (tree.elements.len == 0 or !tree.elements[0].is(@import("document_xml.zig").section_uri, "sec")) return unsupported;
    var definition: ?usize = null;
    var column: ?usize = null;
    var p = tree.elements[0].first_child;
    while (p) |paragraph| : (p = tree.elements[paragraph].next_sibling) {
        if (!fields.childIs(tree, paragraph, "p")) return unsupported;
        var r = tree.elements[paragraph].first_child;
        while (r) |run| : (r = tree.elements[run].next_sibling) {
            if (fields.childIs(tree, run, "linesegarray")) continue;
            if (!fields.childIs(tree, run, "run")) return unsupported;
            var c = tree.elements[run].first_child;
            while (c) |child| : (c = tree.elements[child].next_sibling) {
                if (fields.childIs(tree, child, "t")) {
                    if (tree.elements[child].first_child != null) return unsupported;
                } else if (fields.childIs(tree, child, "line")) {
                    try overlayPosition(a, tree, child);
                } else if (fields.childIs(tree, child, "secPr")) {
                    if (definition != null or child >= target) return unsupported;
                    definition = child;
                } else if (fields.childIs(tree, child, "ctrl")) {
                    const col = tree.elements[child].first_child orelse return unsupported;
                    if (column != null or col >= target or !fields.childIs(tree, col, "colPr") or
                        tree.elements[col].next_sibling != null or tree.elements[col].first_child != null)
                        return unsupported;
                    column = col;
                } else return unsupported;
            }
        }
    }

    // The inventories index their section slice from zero. Only the view's
    // ordinal changes; the real source tree, owners and offsets stay intact.
    var section = tree.*;
    section.section_ordinal = 0;
    var pages = try @import("page_geometry.zig").inspect(a, &.{section}, .{ .max_pages = 2 });
    defer pages.deinit(a);
    if (pages.pages.len != 1 or definition == null) return unsupported;
    const page = pages.pages[0];
    if (tree.elements[page.element_index].parent != definition or
        page.orientation != .widely or page.gutter_type != .left_only or page.duplicate_margins != 0)
        return unsupported;
    var columns = try @import("column_definitions.zig").inspect(a, &.{section}, .{ .max_columns = 2 });
    defer columns.deinit();
    if (columns.columns.len != 1 or column == null) return unsupported;
    const col = columns.columns[0];
    if (col.element_index != column.? or col.attributes.col_count != 1 or col.attributes.same_sz != true or
        col.attributes.same_gap != 0 or col.direct_children != 0 or col.attributes.other_attributes != 0 or
        !std.mem.eql(u8, col.attributes.get(.type) orelse "", "NEWSPAPER") or
        !std.mem.eql(u8, col.attributes.get(.layout) orelse "", "LEFT")) return unsupported;

    const margin = page.margin orelse return unsupported;
    if (margin.gutter != 0) return unsupported;
    const left: u64 = margin.left orelse return unsupported;
    const right: u64 = margin.right orelse return unsupported;
    const top = @as(u64, margin.top orelse return unsupported) + (margin.header orelse return unsupported);
    const bottom = @as(u64, margin.bottom orelse return unsupported) + (margin.footer orelse return unsupported);
    const paper_width = page.width orelse return unsupported;
    const paper_height = page.height orelse return unsupported;
    if (left + right >= paper_width or top + bottom >= paper_height) return unsupported;
    return .{ @floatFromInt(left), @floatFromInt(paper_width - right), @floatFromInt(top), @floatFromInt(paper_height - bottom) };
}

fn read(a: std.mem.Allocator, tree: *const Tree, node: usize, frame: geometry.Frame) !Source {
    if (@import("run_anchor.zig").kind(tree, node) != .line) return unsupported;
    // Reuse exactly the color endpoint's visible stroke lexical profile.
    drawing.validateOutline(a, tree, node) catch |err| switch (err) {
        error.UnsupportedDrawingOutlineColorOwner => return unsupported,
        else => return err,
    };
    const raw_geom = try @import("picture_geometry_values.zig").readLine(a, tree, node);
    if (raw_geom.width_relative != 4 or raw_geom.height_relative != 2 or frame.treatAsCharacter)
        return unsupported;
    const body = try bodyBounds(a, tree, node);
    const endpoints = try @import("line_rendering_endpoints.zig").read(a, tree, node, 3);
    const dx: f64 = @floatFromInt(frame.horizontalOffset);
    const dy: f64 = @floatFromInt(frame.verticalOffset);
    const flow = try @import("picture_flow_values.zig").readLine(a, tree, node);
    const margins = flow.outside_margins;
    var pad: [4]f64 = undefined;
    for (margins, &pad) |m, *value| {
        const v = m orelse return unsupported;
        if (v < 0) return unsupported;
        value.* = @floatFromInt(v);
    }
    const clearances = [4]f64{
        dx + @min(endpoints[0][0], endpoints[1][0]) - body[0] - pad[0],
        body[1] - dx - @max(endpoints[0][0], endpoints[1][0]) - pad[1],
        dy + @min(endpoints[0][1], endpoints[1][1]) - body[2] - pad[2],
        body[3] - dy - @max(endpoints[0][1], endpoints[1][1]) - pad[3],
    };
    const max = @floor(2 * @min(clearances[0], clearances[1], clearances[2], clearances[3]));
    if (!std.math.isFinite(max) or max < 1) return outside;
    const max_width: u32 = @intFromFloat(@min(max, @as(f64, @floatFromInt(std.math.maxInt(u32)))));

    var stroke = try @import("line_shape_values.zig").collect(a, tree, node, 4096);
    defer stroke.deinit();
    const shape = stroke.node orelse return unsupported;
    const raw = (try tree.attributeValue(a, shape, "", "width")) orelse return unsupported;
    const digits = raw.borrowedNormalizedUtf8() orelse return unsupported;
    if (digits.len == 0 or digits[0] == '0') return unsupported;
    for (digits) |digit| if (!std.ascii.isDigit(digit)) return unsupported;
    const width = std.fmt.parseInt(u32, digits, 10) catch return unsupported;
    if (width > max_width) return outside;
    const start = @intFromPtr(digits.ptr) - @intFromPtr(tree.source.ptr);
    const tag = tree.elements[shape].start_tag;
    if (start <= tag.start or start + digits.len >= tag.end) return unsupported;
    return .{ .span = .{ .start = start, .end = start + digits.len }, .width = width, .max_width = max_width };
}

pub fn observe(a: std.mem.Allocator, session: *const editor.Session, scope: u64, revision: u32, section: u32, node: u32) !Binding {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    if (@import("run_anchor.zig").kind(&session.sections[section].tree, node) != .line) return unsupported;
    for (session.sections) |part| {
        if (part.created_tables.entries.items.len != 0) return error.UnsupportedInsertPendingTable;
    }
    var owner = drawing.observeOwner(a, session, section, node, revision, .outline) catch |err| switch (err) {
        error.DrawingOutlineColorReadOnly => return error.DrawingOutlineWidthReadOnly,
        error.UnsupportedDrawingOutlineColorOwner => return unsupported,
        else => return err,
    };
    defer owner.deinit(a);
    const source = try read(a, &session.sections[section].tree, node, owner.frame);
    return .{
        .section = section,
        .node = node,
        .scope = scope,
        .revision = revision,
        .serial = session.mutation_serial,
        .source_sha256 = owner.owner.sourceSha256,
        .width = source.width,
        .max_width = source.max_width,
    };
}

pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, request: Request) !?editor.Session {
    const b = request.binding;
    if (b.serial != session.mutation_serial or b.width != request.expected_width) return stale;
    if (request.width == 0) return error.InvalidDrawingOutlineWidthRequest;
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
    const source = try read(a, tree, rebound.node, query.expected);
    if (source.width != b.width or source.max_width != b.max_width) return stale;
    if (request.width > source.max_width) return outside;
    var doc = try package.inspectDocument(a, before, .{});
    defer doc.deinit(a);
    try security.validate(a, &doc, session.options.max_xml_bytes);
    if (current.original_header) |*header| try security.validateTree(header);
    for (current.sections) |part| try security.validateTree(&part.tree);
    const entry = try @import("original_object_delete_package.zig").sectionEntry(&doc, tree, error.AmbiguousDrawingOutlineWidthOwner);
    if (source.width == request.width) return null;

    var buffer: [10]u8 = undefined;
    const value = try std.fmt.bufPrint(&buffer, "{d}", .{request.width});
    const changed = try writer.write(a, tree.source, &.{.{
        .start = source.span.start,
        .end = source.span.end,
        .text = "",
        .serialized_xml = value,
    }}, session.options.max_xml_bytes);
    defer a.free(changed);
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = entry, .bytes = changed }}, .{ .max_output_bytes = session.options.max_output_bytes });
    defer a.free(bytes);
    var candidate = try editor.open(a, bytes, session.options);
    errdefer candidate.deinit();
    if (candidate.sections.len != session.sections.len) return error.InvalidDrawingOutlineWidthResult;
    const selected = try publish.rebindSaved(a, &candidate, query);
    const after_tree = &candidate.sections[b.section].tree;
    const after = try read(a, after_tree, selected.node, query.expected);
    if (!std.mem.eql(u8, after_tree.source, changed) or after.width != request.width or after.max_width != source.max_width)
        return error.InvalidDrawingOutlineWidthResult;
    return candidate;
}
