//! Move one owned original table caption within its captured axis.
const std = @import("std");
const editor = @import("editor_session.zig");
const package = @import("package.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const writer = @import("xml_source_writer.zig");
const owners = @import("original_table_delete.zig");
const protection = @import("object_geometry_owner.zig").protection;
const security = @import("file_transform_security.zig");
const whitespace = @import("element_whitespace_gaps.zig");
const unsupported = error.UnsupportedTableCaptionSideOwner;
const stale = error.StaleTableCaptionSideLease;

pub const Axis = enum { vertical, lateral };
pub const Side = enum {
    top,
    bottom,
    left,
    right,

    fn axis(self: Side) Axis {
        return switch (self) {
            .top, .bottom => .vertical,
            .left, .right => .lateral,
        };
    }

    fn xml(self: Side) []const u8 {
        return switch (self) {
            .top => "TOP",
            .bottom => "BOTTOM",
            .left => "LEFT",
            .right => "RIGHT",
        };
    }
};
pub const Binding = struct {
    scope: u64,
    serial: u64,
    revision: u32,
    section: u32,
    table_node: u32,
    caption_node: u32,
    side: Side,
    axis: Axis = .vertical,
    package_sha256: [32]u8,
};
pub const Request = struct { binding: Binding, expected: Side, side: Side };

const Source = struct {
    id: u32,
    host: usize,
    caption: usize,
    list: usize,
    paragraphs: usize,
    side: Side,
    side_span: @import("xml_part_tree.zig").Span,
    cache: ?usize,
};

fn digest(bytes: []const u8) [32]u8 {
    var hash: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &hash, .{});
    return hash;
}

fn writable(a: std.mem.Allocator, tree: *const Tree, node: usize) !void {
    const flags = try protection(a, tree, node);
    if (flags.locked or flags.size) return error.ProtectedTableCaptionSideOwner;
}

fn read(a: std.mem.Allocator, tree: *const Tree, node: usize, axis: Axis) !Source {
    if (@import("run_anchor.zig").kind(tree, node) != .table) return unsupported;
    const run = tree.elements[node].parent orelse return unsupported;
    const host = tree.elements[run].parent orelse return unsupported;
    const root = tree.elements[host].parent orelse return unsupported;
    if (tree.elements[root].parent != null or !tree.elements[root].is(@import("document_xml.zig").section_uri, "sec"))
        return unsupported;
    for ([_]usize{ root, host, run, node }) |owner| try writable(a, tree, owner);

    const geometry = try @import("table_geometry_values.zig").read(a, tree, node);
    if (geometry.geometry.treat_as_character != false or geometry.geometry.width_relative != 4 or
        (geometry.geometry.width orelse 0) == 0 or geometry.text_wrap != 1 or geometry.flow_with_text != true)
        return unsupported;

    const caption = (try @import("table_caption_values.zig").read(a, tree, node)) orelse return unsupported;
    const list = caption.list_node orelse return unsupported;
    if (tree.elements[caption.caption_node].first_child != list or tree.elements[list].next_sibling != null or
        !whitespace.empty(tree, caption.caption_node) or !whitespace.empty(tree, list) or
        caption.full_size == null or (caption.last_width orelse 0) == 0 or
        (caption.width orelse 0) <= 0 or (caption.gap orelse -1) < 0 or (caption.gap orelse 0) > std.math.maxInt(i32) or
        caption.text_direction != 0 or (caption.line_wrap orelse 2) > 1 or
        (axis == .vertical and caption.vertical_alignment != 0))
        return unsupported;
    if (axis == .lateral) try @import("table_caption_lateral_fit.zig").validate(a, tree, node, geometry, caption);
    if (caption.full_size.?) {
        for (geometry.out_margin orelse return unsupported) |margin| {
            if ((margin orelse -1) < 0) return unsupported;
        }
    }
    @import("drawing_delete.zig").validatePlainList(a, tree, caption.caption_node, list, "TABLE") catch |err| switch (err) {
        error.UnsupportedDrawingDeleteOwner => return unsupported,
        error.ProtectedDrawingDeleteOwner => return error.ProtectedTableCaptionSideOwner,
        else => return err,
    };
    var paragraphs: usize = 0;
    var child = tree.elements[list].first_child;
    while (child) |paragraph| : (child = tree.elements[paragraph].next_sibling) {
        if (try @import("table_caption_bindings.zig").resolve(tree, paragraph)) |owner| {
            if (owner.table_node != node or owner.caption_node != caption.caption_node or owner.list_node != list)
                return unsupported;
        } else return unsupported;
        try writable(a, tree, paragraph);
        paragraphs += 1;
    }
    if (paragraphs == 0) return unsupported;
    const raw = (try tree.attributeValue(a, caption.caption_node, "", "side")) orelse return unsupported;
    const text = raw.borrowedNormalizedUtf8() orelse return unsupported;
    const side: Side = for ([_]Side{ .top, .bottom, .left, .right }) |candidate| {
        if (std.mem.eql(u8, text, candidate.xml())) break candidate;
    } else return unsupported;
    if (side.axis() != axis) return unsupported;
    const start = @intFromPtr(text.ptr) - @intFromPtr(tree.source.ptr);
    const tag = tree.elements[caption.caption_node].start_tag;
    if (start <= tag.start or start + text.len >= tag.end) return unsupported;
    try @import("source_grid_line_cache.zig").validate(a, tree, host);
    child = tree.elements[host].first_child;
    var cache: ?usize = null;
    while (child) |next| : (child = tree.elements[next].next_sibling) {
        if (fields.childIs(tree, next, "linesegarray")) cache = next;
    }
    return .{
        .id = try owners.tableId(a, tree, node),
        .host = host,
        .caption = caption.caption_node,
        .list = list,
        .paragraphs = paragraphs,
        .side = side,
        .side_span = .{ .start = start, .end = start + text.len },
        .cache = cache,
    };
}

fn validateCurrent(a: std.mem.Allocator, session: *const editor.Session, section: u32, node: usize, source: Source) !void {
    const part = &session.sections[section];
    var current = try @import("display_current_paragraphs.zig").read(a, part, session.options);
    defer current.deinit(a);
    const host = @import("table_display_host.zig");
    const ordinal = try host.currentOrdinalWithAnchor(current.paragraphs, part.first_paragraph, source.host, node);
    const paragraph = &current.paragraphs[ordinal - part.first_paragraph];
    const unit = std.math.cast(u32, try host.anchorUnit(a, &part.tree, paragraph, node)) orelse return error.LimitExceeded;
    const segments = try @import("field_source_outside_positions.zig").prepareAction(session, section, ordinal, unit, try std.math.add(u32, unit, 1), .splice);
    if (segments) |items| session.allocator.free(items);
    const bindings = try @import("table_caption_bindings.zig").fromParagraphs(a, part, current.paragraphs);
    defer a.free(bindings);
    var count: usize = 0;
    for (bindings) |binding| {
        if (binding.owner.table_node != node) continue;
        if (binding.owner.caption_node != source.caption or binding.owner.list_node != source.list) return stale;
        count += 1;
    }
    if (count != source.paragraphs) return stale;
}

fn live(a: std.mem.Allocator, session: *const editor.Session, section: u32, node: u32, axis: Axis) !Source {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    if (session.original_header) |*header| try security.validateTree(header);
    for (session.sections) |part| {
        if (part.created_tables.entries.items.len != 0) return error.UnsupportedInsertPendingTable;
        try security.validateTree(&part.tree);
    }
    const part = &session.sections[section];
    try part.validateSourceBasis();
    if (part.original_basis == null) return stale;
    const source = try read(a, &part.tree, node, axis);
    try validateCurrent(a, session, section, node, source);
    return source;
}

fn rebind(a: std.mem.Allocator, source: *const Tree, original: usize, saved: *const Tree, id: u32, axis: Axis) !Source {
    const node = try owners.findUnique(a, saved, id);
    try @import("source_table_grid_owner_path.zig").verify(source, original, saved, node);
    if (!std.mem.eql(u8, source.sourceOf(original), saved.sourceOf(node))) return stale;
    return read(a, saved, node, axis);
}

pub fn observe(a: std.mem.Allocator, session: *const editor.Session, scope: u64, revision: u32, section: u32, node: u32) !Binding {
    return observeAxis(a, session, scope, revision, section, node, .vertical);
}

pub fn observeAxis(a: std.mem.Allocator, session: *const editor.Session, scope: u64, revision: u32, section: u32, node: u32, axis: Axis) !Binding {
    const source = try live(a, session, section, node, axis);
    const bytes = try session.save();
    defer session.allocator.free(bytes);
    var document = try package.inspectDocument(a, bytes, .{});
    defer document.deinit(a);
    try security.validate(a, &document, session.options.max_xml_bytes);
    var saved = try document.readSectionTree(a, section, .{ .tree = .{ .max_xml_bytes = session.options.max_xml_bytes } });
    defer saved.deinit(a);
    _ = try @import("original_object_delete_package.zig").sectionEntry(&document, &saved, error.AmbiguousTableCaptionSideOwner);
    _ = try rebind(a, &session.sections[section].tree, node, &saved, source.id, axis);
    return .{
        .scope = scope,
        .serial = session.mutation_serial,
        .revision = revision,
        .section = section,
        .table_node = node,
        .caption_node = std.math.cast(u32, source.caption) orelse return error.LimitExceeded,
        .side = source.side,
        .axis = axis,
        .package_sha256 = digest(bytes),
    };
}

pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, request: Request) !?editor.Session {
    const binding = request.binding;
    if (request.side.axis() != binding.axis) return error.InvalidTableCaptionSideRequest;
    if (binding.serial != session.mutation_serial or binding.side != request.expected or
        !std.mem.eql(u8, &binding.package_sha256, &digest(before))) return stale;
    const source = try live(a, session, binding.section, binding.table_node, binding.axis);
    if (source.side != request.expected or source.caption != binding.caption_node) return stale;
    var document = try package.inspectDocument(a, before, .{});
    defer document.deinit(a);
    try security.validate(a, &document, session.options.max_xml_bytes);
    var saved = try document.readSectionTree(a, binding.section, .{ .tree = .{ .max_xml_bytes = session.options.max_xml_bytes } });
    defer saved.deinit(a);
    const entry = try @import("original_object_delete_package.zig").sectionEntry(&document, &saved, error.AmbiguousTableCaptionSideOwner);
    const target = try rebind(a, &session.sections[binding.section].tree, binding.table_node, &saved, source.id, binding.axis);
    if (target.side != request.expected) return stale;
    if (request.side == request.expected) return null;

    var changes: [2]writer.Change = undefined;
    var count: usize = 1;
    changes[0] = .{ .start = target.side_span.start, .end = target.side_span.end, .text = "", .serialized_xml = request.side.xml() };
    if (target.cache) |index| {
        const cache = saved.elements[index];
        changes[1] = .{ .start = cache.start_tag.start, .end = cache.end, .text = "", .serialized_xml = "" };
        if (changes[1].start < changes[0].start) std.mem.swap(writer.Change, &changes[0], &changes[1]);
        count = 2;
    }
    const xml = try writer.write(a, saved.source, changes[0..count], session.options.max_xml_bytes);
    defer a.free(xml);
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = entry, .bytes = xml }}, .{ .max_output_bytes = session.options.max_output_bytes });
    defer a.free(bytes);
    var candidate = try editor.open(a, bytes, session.options);
    errdefer candidate.deinit();
    if (candidate.sections.len != session.sections.len) return error.InvalidTableCaptionSideResult;
    const tree = &candidate.sections[binding.section].tree;
    if (!std.mem.eql(u8, tree.source, xml)) return error.InvalidTableCaptionSideResult;
    const node = try owners.findUnique(a, tree, source.id);
    const after = try read(a, tree, node, binding.axis);
    if (after.side != request.side or after.cache != null) return error.InvalidTableCaptionSideResult;
    try validateCurrent(a, &candidate, binding.section, node, after);
    return candidate;
}
