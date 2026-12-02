//! Remove a standalone original body rectangle or plain text box.
const std = @import("std");
const editor = @import("editor_session.zig");
const package = @import("package.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const xml = @import("document_xml.zig");
const protection = @import("object_geometry_owner.zig");
const security = @import("file_transform_security.zig");
const fields = @import("table_xml_fields.zig");
const publication = @import("original_object_delete_package.zig");
const unsupported = error.UnsupportedDrawingDeleteOwner;
const ambiguous = error.AmbiguousDrawingDeleteOwner;
const stale = error.StaleDrawingDeleteCapture;

pub const Binding = struct {
    scope: u64,
    section: u32,
    drawing_node: u32,
    revision: u32,
    serial: u64,
    source_sha256: [32]u8,
    package_sha256: [32]u8,
};

const Owner = struct { paragraph: usize, id: []const u8 };
const Saved = struct { node: usize, paragraph: usize, entry: usize };

fn digest(bytes: []const u8) [32]u8 {
    var hash: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &hash, .{});
    return hash;
}

fn namedIn(element: @import("xml_part_tree.zig").Element, uri: []const u8, names: []const []const u8) bool {
    for (names) |name| if (element.is(uri, name)) return true;
    return false;
}

fn validateText(a: std.mem.Allocator, tree: *const Tree, text: usize) !void {
    const gaps = @import("element_whitespace_gaps.zig");
    if (!gaps.empty(tree, text)) return unsupported;
    var list: ?usize = null;
    var margin = false;
    var next = tree.elements[text].first_child;
    while (next) |node| : (next = tree.elements[node].next_sibling) {
        const element = tree.elements[node];
        if (element.is(xml.paragraph_uri, "textMargin") and !margin and element.first_child == null) {
            margin = true;
        } else if (element.is(xml.paragraph_uri, "subList") and list == null) {
            list = node;
        } else return unsupported;
    }
    const owner = list orelse return unsupported;
    if (!gaps.empty(tree, owner)) return unsupported;
    if (try tree.attributeValue(a, owner, "", "id")) |raw| {
        const id = try raw.toUtf8(a, 4096);
        defer a.free(id);
        if (id.len != 0) return unsupported;
    }
    for ([_][]const u8{ "linkListIDRef", "linkListNextIDRef", "hasTextRef", "hasNumRef" }) |key| {
        if (((try fields.optionalUnsigned(a, tree, owner, key, 4096)) orelse 0) != 0) return unsupported;
    }
    var paragraphs = tree.elements[owner].first_child;
    while (paragraphs) |paragraph| : (paragraphs = tree.elements[paragraph].next_sibling) {
        if (!namedIn(tree.elements[paragraph], xml.paragraph_uri, &.{"p"}) or !gaps.empty(tree, paragraph)) return unsupported;
        var children = tree.elements[paragraph].first_child;
        while (children) |child| : (children = tree.elements[child].next_sibling) {
            if (namedIn(tree.elements[child], xml.paragraph_uri, &.{"linesegarray"})) {
                if (!gaps.empty(tree, child)) return unsupported;
                var segments = tree.elements[child].first_child;
                while (segments) |segment| : (segments = tree.elements[segment].next_sibling) {
                    if (!tree.elements[segment].is(xml.paragraph_uri, "lineseg") or tree.elements[segment].first_child != null or !gaps.empty(tree, segment)) return unsupported;
                }
                continue;
            }
            if (!namedIn(tree.elements[child], xml.paragraph_uri, &.{"run"}) or !gaps.empty(tree, child)) return unsupported;
            var runs = tree.elements[child].first_child;
            while (runs) |run_child| : (runs = tree.elements[run_child].next_sibling) {
                if (!namedIn(tree.elements[run_child], xml.paragraph_uri, &.{"t"}) or tree.elements[run_child].first_child != null) return unsupported;
            }
        }
    }
    const end = tree.elements[text].end;
    for (tree.elements[text..], text..) |element, node| {
        if (element.start_tag.start >= end) break;
        for ([_][]const u8{ "lock", "protect" }) |key| {
            if (try tree.attributeValue(a, node, "", key)) |raw| {
                if (try fields.boolean(a, raw, 4096)) return error.ProtectedDrawingDeleteOwner;
            }
        }
    }
}

fn validateOwner(a: std.mem.Allocator, tree: *const Tree, node: usize) !Owner {
    if (@import("run_anchor.zig").kind(tree, node) != .rectangle) return unsupported;
    const run = tree.elements[node].parent.?;
    const paragraph = tree.elements[run].parent.?;
    const section = tree.elements[paragraph].parent orelse return unsupported;
    if (!tree.elements[section].is(xml.section_uri, "sec") or tree.elements[section].parent != null) return unsupported;
    if (((try fields.optionalUnsigned(a, tree, node, "groupLevel", 4096)) orelse 0) != 0) return unsupported;
    const flags = try protection.protection(a, tree, node);
    if (flags.locked or flags.size) return error.ProtectedDrawingDeleteOwner;
    for ([_]usize{ run, paragraph, section }) |ancestor| {
        if ((try protection.protection(a, tree, ancestor)).locked) return error.ProtectedDrawingDeleteOwner;
    }
    var text: ?usize = null;
    var next = tree.elements[node].first_child;
    while (next) |child| : (next = tree.elements[child].next_sibling) {
        if (namedIn(tree.elements[child], xml.paragraph_uri, &.{"drawText"})) {
            if (text != null) return unsupported;
            text = child;
            try validateText(a, tree, child);
            continue;
        }
        const element = tree.elements[child];
        const fill = element.is(xml.core_uri, "fillBrush");
        const rendering = element.is(xml.paragraph_uri, "renderingInfo");
        if (!fill and !rendering and !namedIn(element, xml.core_uri, &.{ "pt0", "pt1", "pt2", "pt3" }) and !namedIn(element, xml.paragraph_uri, &.{ "offset", "orgSz", "curSz", "flip", "rotationInfo", "lineShape", "shadow", "sz", "pos", "outMargin" })) return unsupported;
        if (!@import("element_whitespace_gaps.zig").empty(tree, child)) return unsupported;
        for (tree.elements[child + 1 ..], child + 1..) |descendant, index| {
            if (descendant.start_tag.start >= element.end) break;
            const color = descendant.is(xml.core_uri, "color");
            if (color and fill and tree.elements[descendant.parent.?].is(xml.core_uri, "gradation")) {
                if (descendant.first_child != null) return unsupported;
                continue;
            }
            if (!@import("element_whitespace_gaps.zig").empty(tree, index) or descendant.parent != child) return unsupported;
            if (rendering and (descendant.is(xml.core_uri, "transMatrix") or descendant.is(xml.core_uri, "scaMatrix") or descendant.is(xml.core_uri, "rotMatrix")) and descendant.first_child == null) continue;
            if (fill and (descendant.is(xml.core_uri, "gradation") or (descendant.is(xml.core_uri, "winBrush") and descendant.first_child == null))) continue;
            return unsupported;
        }
    }
    const raw = try tree.attributeValue(a, node, "", "id") orelse return unsupported;
    const id = try raw.toUtf8(a, 4096);
    errdefer a.free(id);
    if (id.len == 0) return unsupported;
    if ((try findIdentity(a, tree, id)) != node) return ambiguous;
    try @import("source_grid_line_cache.zig").validate(a, tree, paragraph);
    return .{ .paragraph = paragraph, .id = id };
}

fn validateLive(a: std.mem.Allocator, session: *const editor.Session, section: u32, node: u32) !Owner {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    for (session.sections) |part| {
        if (part.created_tables.entries.items.len != 0) return error.UnsupportedInsertPendingTable;
    }
    var document = try package.inspectDocument(a, session.source, .{});
    defer document.deinit(a);
    try security.validate(a, &document, session.options.max_xml_bytes);
    if (session.original_header) |*header| try security.validateTree(header);
    for (session.sections) |part| try security.validateTree(&part.tree);
    const tree = &session.sections[section].tree;
    const owner = try validateOwner(a, tree, node);
    errdefer a.free(owner.id);
    const anchor = try @import("rectangle_display_host.zig").read(a, session, section, node);
    if (anchor.anchor_node != node) return unsupported;
    const unit = std.math.cast(u32, anchor.anchor_unit) orelse return error.LimitExceeded;
    const positions = try @import("field_source_outside_positions.zig").prepareAction(session, section, anchor.paragraph, unit, try std.math.add(u32, unit, 1), .splice);
    if (positions) |segments| session.allocator.free(segments);
    return owner;
}

fn findIdentity(a: std.mem.Allocator, tree: *const Tree, id: []const u8) !?usize {
    var node: ?usize = null;
    for (tree.elements, 0..) |element, i| {
        if (!element.is(xml.paragraph_uri, "rect")) continue;
        const raw = try tree.attributeValue(a, i, "", "id") orelse continue;
        const text = try raw.toUtf8(a, 4096);
        defer a.free(text);
        if (!std.mem.eql(u8, text, id)) continue;
        if (node != null) return ambiguous;
        node = i;
    }
    return node;
}

fn savedOwner(a: std.mem.Allocator, document: *const package.Document, source: *const Tree, original: usize, id: []const u8, saved: *const Tree) !Saved {
    const entry = try publication.sectionEntry(document, saved, ambiguous);
    const chosen = (try findIdentity(a, saved, id)) orelse return stale;
    if (!std.mem.eql(u8, source.sourceOf(original), saved.sourceOf(chosen))) return stale;
    const facts = try validateOwner(a, saved, chosen);
    defer a.free(facts.id);
    return .{ .node = chosen, .paragraph = facts.paragraph, .entry = entry };
}

pub fn observe(a: std.mem.Allocator, session: *const editor.Session, scope: u64, revision: u32, section: u32, node: u32) !Binding {
    const owner = try validateLive(a, session, section, node);
    defer a.free(owner.id);
    const before = try session.save();
    defer session.allocator.free(before);
    var document = try package.inspectDocument(a, before, .{});
    defer document.deinit(a);
    var saved = try document.readSectionTree(a, section, .{});
    defer saved.deinit(a);
    const source = &session.sections[section].tree;
    _ = try savedOwner(a, &document, source, node, owner.id, &saved);
    return .{
        .scope = scope,
        .section = section,
        .drawing_node = node,
        .revision = revision,
        .serial = session.mutation_serial,
        .source_sha256 = digest(source.source),
        .package_sha256 = digest(before),
    };
}

pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, binding: Binding) !editor.Session {
    if (session.mutation_serial != binding.serial or !std.mem.eql(u8, &digest(before), &binding.package_sha256)) return stale;
    const owner = try validateLive(a, session, binding.section, binding.drawing_node);
    defer a.free(owner.id);
    const source = &session.sections[binding.section].tree;
    if (!std.mem.eql(u8, &digest(source.source), &binding.source_sha256)) return stale;
    var document = try package.inspectDocument(a, before, .{});
    defer document.deinit(a);
    var saved = try document.readSectionTree(a, binding.section, .{});
    defer saved.deinit(a);
    const target = try savedOwner(a, &document, source, binding.drawing_node, owner.id, &saved);
    return publication.remove(a, session, before, binding.section, target.entry, &saved, target.paragraph, target.node, error.InvalidDrawingDeleteResult);
}
