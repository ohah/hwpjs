//! Source-owned inner margins of a direct floating HWPX textbox.
const std = @import("std");
const editor = @import("editor_session.zig");
const geometry = @import("../model/object_geometry.zig");
const owners = @import("object_geometry_owner.zig");
const package = @import("package.zig");
const publication = @import("original_object_delete_package.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const xml = @import("document_xml.zig");
const fields = @import("table_xml_fields.zig");
const writer = @import("xml_source_writer.zig");
const cache = @import("page_settings_layout_cache.zig");
const unsupported = error.UnsupportedTextboxInnerInsetsOwner;
const stale = error.StaleTextboxInnerInsets;

pub const Margins = struct { left: u32, right: u32, top: u32, bottom: u32 };
pub const Binding = struct {
    section: u32,
    node: u32,
    scope: u64,
    revision: u32,
    serial: u64,
    source_sha256: [32]u8,
    width: u32,
    height: u32,
    margins: Margins,
};
pub const Request = struct { binding: Binding, expected: Margins, margins: Margins };

const Source = struct { text_list: usize, margin: usize, margins: Margins };
fn sizeFits(margins: Margins, width: u32, height: u32) bool {
    return @as(u64, margins.left) + margins.right < width and @as(u64, margins.top) + margins.bottom < height;
}

fn source(a: std.mem.Allocator, tree: *const Tree, node: usize, frame: geometry.Frame) !Source {
    if (@import("run_anchor.zig").kind(tree, node) != .rectangle or frame.treatAsCharacter) return unsupported;
    const run = tree.elements[node].parent.?;
    const paragraph = tree.elements[run].parent.?;
    const section = tree.elements[paragraph].parent orelse return unsupported;
    if (!tree.elements[section].is(xml.section_uri, "sec") or tree.elements[section].parent != null or
        ((try fields.optionalUnsigned(a, tree, node, "groupLevel", 4096)) orelse 0) != 0)
        return unsupported;
    for ([_]usize{ run, paragraph, section }) |ancestor| {
        if ((try owners.protection(a, tree, ancestor)).locked) return error.TextboxInnerInsetsReadOnly;
    }
    const placement = try @import("rectangle_rendering_source.zig").read(a, tree, node);
    if (placement.transform_identity != true or placement.group_context != null or placement.flow.text_wrap != 3)
        return unsupported;
    const text = (try @import("drawing_text_values.zig").read(a, tree, node)) orelse return unsupported;
    const list = text.list_node orelse return unsupported;
    if (!text.margin_present or text.text_direction != 0 or text.line_wrap != 0 or tree.elements[list].first_child == null or
        (text.vertical_alignment orelse return unsupported) > 2)
        return unsupported;
    @import("drawing_delete.zig").validateUnlinkedDrawingText(a, tree, text.node) catch |err| switch (err) {
        error.UnsupportedDrawingDeleteOwner => return unsupported,
        error.ProtectedDrawingDeleteOwner => return error.TextboxInnerInsetsReadOnly,
        else => return err,
    };
    var missing: usize = 0;
    var duplicate: usize = 0;
    const margin = fields.uniqueChild(tree, text.node, "textMargin", &missing, &duplicate) orelse return unsupported;
    if (duplicate != 0 or !@import("element_whitespace_gaps.zig").empty(tree, margin)) return unsupported;
    const m = text.margins;
    const values: Margins = .{
        .left = std.math.cast(u32, m[0] orelse return unsupported) orelse return unsupported,
        .right = std.math.cast(u32, m[1] orelse return unsupported) orelse return unsupported,
        .top = std.math.cast(u32, m[2] orelse return unsupported) orelse return unsupported,
        .bottom = std.math.cast(u32, m[3] orelse return unsupported) orelse return unsupported,
    };
    if (!sizeFits(values, frame.width, frame.height)) return error.InvalidTextboxInnerInsets;
    try cache.validateSubtree(a, tree, .{ .root_node = list });
    return .{ .text_list = list, .margin = margin, .margins = values };
}

const scope_placeholder: geometry.Binding = .{ .session = "inner-insets-owner", .serial = "0" };
pub fn observe(a: std.mem.Allocator, session: *const editor.Session, scope: u64, revision: u32, section: u32, node: u32) !Binding {
    for (session.sections) |candidate| {
        if (candidate.created_tables.entries.items.len != 0) return error.UnsupportedInsertPendingTable;
    }
    var observed = try owners.observe(a, session, .{ .kind = .drawing, .section = section, .node = node }, revision, scope_placeholder);
    defer observed.deinit(a);
    if (!observed.editable.position or !observed.editable.size) return error.TextboxInnerInsetsReadOnly;
    const original = try source(a, &session.sections[section].tree, node, observed.frame);
    return .{
        .section = section,
        .node = node,
        .scope = scope,
        .revision = revision,
        .serial = session.mutation_serial,
        .source_sha256 = observed.owner.sourceSha256,
        .width = observed.frame.width,
        .height = observed.frame.height,
        .margins = original.margins,
    };
}

pub fn validate(a: std.mem.Allocator, session: *const editor.Session, request: Request) !bool {
    const binding = request.binding;
    if (binding.serial != session.mutation_serial or !std.meta.eql(binding.margins, request.expected)) return stale;
    const current = try observe(a, session, binding.scope, binding.revision, binding.section, binding.node);
    if (!std.meta.eql(current, binding)) return stale;
    if (!sizeFits(request.margins, binding.width, binding.height)) return error.InvalidTextboxInnerInsets;
    return !std.meta.eql(request.expected, request.margins);
}

fn equal(a: std.mem.Allocator, raw: @import("../xml/attribute_value.zig").Value, value: u32) !bool {
    return try fields.margin(a, raw, 4096) == value;
}
fn serialize(a: std.mem.Allocator, quote: u8, value: u32) ![]u8 {
    return std.fmt.allocPrint(a, "{c}{d}{c}", .{ quote, value, quote });
}
fn edit(a: std.mem.Allocator, tree: *const Tree, before: Source, values: Margins, limit: usize) ![]u8 {
    const tag = try @import("xml_bound_attributes_write.zig").write(a, tree, before.margin, &.{ "left", "right", "top", "bottom" }, u32, .{ values.left, values.right, values.top, values.bottom }, equal, serialize, limit);
    defer a.free(tag);
    var changes: std.ArrayList(writer.Change) = .empty;
    defer changes.deinit(a);
    try @import("source_grid_line_cache.zig").appendValidatedListRemovals(a, tree, before.text_list, &changes);
    const span = tree.elements[before.margin].start_tag;
    try changes.append(a, .{ .start = span.start, .end = span.end, .text = "", .serialized_xml = tag });
    std.mem.sort(writer.Change, changes.items, {}, struct {
        fn less(_: void, lhs: writer.Change, rhs: writer.Change) bool {
            return lhs.start < rhs.start;
        }
    }.less);
    return writer.write(a, tree.source, changes.items, limit);
}

pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, request: Request) !editor.Session {
    const b = request.binding;
    var live = try owners.observe(a, session, .{ .kind = .drawing, .section = b.section, .node = b.node }, b.revision, scope_placeholder);
    defer live.deinit(a);
    const query: geometry.Request = .{
        .selector = live.selector,
        .owner = live.owner,
        .expected = live.frame,
        .historyRevision = live.historyRevision,
        .binding = live.binding,
        .patch = .{},
    };
    var current = try editor.open(a, before, session.options);
    defer current.deinit();
    const rebound = try @import("object_geometry_write.zig").rebindSaved(a, &current, query);
    const tree = &current.sections[b.section].tree;
    const original = try source(a, tree, rebound.node, query.expected);
    if (!std.mem.eql(u8, session.sections[b.section].tree.sourceOf(b.node), tree.sourceOf(rebound.node)) or
        !std.meta.eql(original.margins, request.expected)) return stale;
    var doc = try package.inspectDocument(a, before, .{});
    defer doc.deinit(a);
    const security = @import("file_transform_security.zig");
    try security.validate(a, &doc, session.options.max_xml_bytes);
    if (current.original_header) |*header| try security.validateTree(header);
    for (current.sections) |part| try security.validateTree(&part.tree);
    const entry = try publication.sectionEntry(&doc, tree, error.AmbiguousTextboxInnerInsetsOwner);
    const xml_bytes = try edit(a, tree, original, request.margins, session.options.max_xml_bytes);
    defer a.free(xml_bytes);
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{
        .entry_index = entry,
        .bytes = xml_bytes,
    }}, .{ .max_output_bytes = session.options.max_output_bytes });
    defer a.free(bytes);
    var candidate = try editor.open(a, bytes, session.options);
    errdefer candidate.deinit();
    if (candidate.sections.len != session.sections.len or
        !std.mem.eql(u8, candidate.sections[b.section].tree.source, xml_bytes))
        return error.InvalidTextboxInnerInsetsResult;
    const written = try @import("object_geometry_write.zig").rebindSaved(a, &candidate, query);
    const changed = try source(a, &candidate.sections[b.section].tree, written.node, query.expected);
    if (!std.meta.eql(changed.margins, request.margins)) return error.InvalidTextboxInnerInsetsResult;
    return candidate;
}
