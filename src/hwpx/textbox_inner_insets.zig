//! Source-owned inner margins of a floating or grouped HWPX textbox.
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
    grouped: ?GroupIdentity = null,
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
    return textSource(a, tree, text, frame.width, frame.height);
}

fn textSource(a: std.mem.Allocator, tree: *const Tree, text: @import("drawing_text_values.zig").Values, width: u32, height: u32) !Source {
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
    if (!sizeFits(values, width, height)) return error.InvalidTextboxInnerInsets;
    try cache.validateSubtree(a, tree, .{ .root_node = list });
    return .{ .text_list = list, .margin = margin, .margins = values };
}

const GroupIdentity = struct { instance: u32, paragraph: usize, unit: usize };
const GroupSource = struct { identity: GroupIdentity, width: u32, height: u32, text: Source };

fn groupNode(a: std.mem.Allocator, tree: *const Tree, instance: u32) !usize {
    var selected: ?usize = null;
    for (tree.elements, 0..) |element, node| {
        if (!element.is(xml.paragraph_uri, "rect")) continue;
        if ((try fields.optionalUnsigned(a, tree, node, "instid", 4096)) != instance) continue;
        if (selected != null) return error.AmbiguousTextboxInnerInsetsOwner;
        selected = node;
    }
    return selected orelse stale;
}

fn groupSource(a: std.mem.Allocator, session: *const editor.Session, section: u32, node: usize) !GroupSource {
    const tree = &session.sections[section].tree;
    const host = try @import("rectangle_display_host.zig").read(a, session, section, node);
    const snapshot = try @import("drawing_text_snapshot.zig").readWithHost(a, tree, node, host);
    if (!snapshot.plain_unlinked_group_text) return unsupported;
    const group = snapshot.group_context orelse return unsupported;
    if (group.root_anchor != host.anchor_node) return unsupported;
    var ancestor: ?usize = node;
    while (ancestor) |index| : (ancestor = tree.elements[index].parent) {
        if ((try owners.protection(a, tree, index)).locked) return error.TextboxInnerInsetsReadOnly;
    }
    const exterior = try @import("field_source_outside_positions.zig").prepareAction(
        session,
        section,
        host.paragraph,
        @intCast(host.anchor_unit),
        @intCast(host.anchor_unit + 1),
        .splice,
    );
    if (exterior) |positions| session.allocator.free(positions);
    const instance = (try fields.optionalUnsigned(a, tree, node, "instid", 4096)) orelse return unsupported;
    if (try groupNode(a, tree, instance) != node) return stale;

    const p = snapshot.rendering_corners orelse return unsupported;
    const width = p[2][0] - p[0][0];
    const height = p[2][1] - p[0][1];
    if (!std.meta.eql(p[1], [2]f64{ p[2][0], p[0][1] }) or
        !std.meta.eql(p[3], [2]f64{ p[0][0], p[2][1] }) or
        !std.math.isFinite(width) or !std.math.isFinite(height) or
        width < 1 or height < 1 or width > std.math.maxInt(u32) or height > std.math.maxInt(u32))
        return unsupported;
    // Inset values address the axis-aligned rendered text box in HWPUNIT.
    const w: u32 = @intFromFloat(@floor(width));
    const h: u32 = @intFromFloat(@floor(height));
    return .{
        .identity = .{ .instance = instance, .paragraph = host.paragraph, .unit = host.anchor_unit },
        .width = w,
        .height = h,
        .text = try textSource(a, tree, snapshot.text, w, h),
    };
}

const scope_placeholder: geometry.Binding = .{ .session = "inner-insets-owner", .serial = "0" };
pub fn observe(a: std.mem.Allocator, session: *const editor.Session, scope: u64, revision: u32, section: u32, node: u32) !Binding {
    for (session.sections) |candidate| {
        if (candidate.created_tables.entries.items.len != 0) return error.UnsupportedInsertPendingTable;
    }
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    const tree = &session.sections[section].tree;
    if (try @import("grouped_shape_context.zig").read(tree, node)) |_| {
        const grouped = try groupSource(a, session, section, node);
        var digest: [32]u8 = undefined;
        std.crypto.hash.sha2.Sha256.hash(tree.source, &digest, .{});
        return .{
            .section = section,
            .node = node,
            .scope = scope,
            .revision = revision,
            .serial = session.mutation_serial,
            .source_sha256 = digest,
            .width = grouped.width,
            .height = grouped.height,
            .margins = grouped.text.margins,
            .grouped = grouped.identity,
        };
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

// The saved section already contains pending text edits. Compare the exact
// frame and list start tag while letting the independently checked plain body
// reflect the session's current text.
fn sameFrameSource(before: *const Tree, node: usize, left: Source, after: *const Tree, rebound: usize, right: Source) bool {
    const first = before.elements[left.text_list];
    const second = after.elements[right.text_list];
    return std.mem.eql(
        u8,
        before.source[before.elements[node].start_tag.start..first.start_tag.end],
        after.source[after.elements[rebound].start_tag.start..second.start_tag.end],
    ) and std.mem.eql(
        u8,
        before.source[first.end..before.elements[node].end],
        after.source[second.end..after.elements[rebound].end],
    );
}

pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, request: Request) !editor.Session {
    const b = request.binding;
    if (b.grouped) |group| {
        var current = try editor.open(a, before, session.options);
        defer current.deinit();
        const tree = &current.sections[b.section].tree;
        const rebound = try groupNode(a, tree, group.instance);
        const original = try groupSource(a, &current, b.section, rebound);
        const live_tree = &session.sections[b.section].tree;
        const live = try groupSource(a, session, b.section, b.node);
        if (!std.meta.eql(original.identity, group) or original.width != b.width or original.height != b.height or
            !sameFrameSource(live_tree, b.node, live.text, tree, rebound, original.text) or
            !std.meta.eql(original.text.margins, request.expected)) return stale;
        var candidate = try publish(a, session, &current, before, b.section, original.text, request.margins);
        errdefer candidate.deinit();
        const written = try groupNode(a, &candidate.sections[b.section].tree, group.instance);
        const changed = try groupSource(a, &candidate, b.section, written);
        if (!std.meta.eql(changed.identity, group) or changed.width != b.width or changed.height != b.height or
            !std.meta.eql(changed.text.margins, request.margins)) return error.InvalidTextboxInnerInsetsResult;
        return candidate;
    }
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
    var candidate = try publish(a, session, &current, before, b.section, original, request.margins);
    errdefer candidate.deinit();
    const written = try @import("object_geometry_write.zig").rebindSaved(a, &candidate, query);
    const changed = try source(a, &candidate.sections[b.section].tree, written.node, query.expected);
    if (!std.meta.eql(changed.margins, request.margins)) return error.InvalidTextboxInnerInsetsResult;
    return candidate;
}

fn publish(a: std.mem.Allocator, session: *const editor.Session, current: *const editor.Session, before: []const u8, section: u32, original: Source, margins: Margins) !editor.Session {
    const tree = &current.sections[section].tree;
    var doc = try package.inspectDocument(a, before, .{});
    defer doc.deinit(a);
    const security = @import("file_transform_security.zig");
    try security.validate(a, &doc, session.options.max_xml_bytes);
    if (current.original_header) |*header| try security.validateTree(header);
    for (current.sections) |part| try security.validateTree(&part.tree);
    const entry = try publication.sectionEntry(&doc, tree, error.AmbiguousTextboxInnerInsetsOwner);
    const xml_bytes = try edit(a, tree, original, margins, session.options.max_xml_bytes);
    defer a.free(xml_bytes);
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{
        .entry_index = entry,
        .bytes = xml_bytes,
    }}, .{ .max_output_bytes = session.options.max_output_bytes });
    defer a.free(bytes);
    var candidate = try editor.open(a, bytes, session.options);
    errdefer candidate.deinit();
    if (candidate.sections.len != session.sections.len or
        !std.mem.eql(u8, candidate.sections[section].tree.source, xml_bytes))
        return error.InvalidTextboxInnerInsetsResult;
    return candidate;
}
