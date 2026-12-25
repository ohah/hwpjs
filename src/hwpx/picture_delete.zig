//! Remove an owned picture without rewriting its shared payload.
const std = @import("std");
const editor = @import("editor_session.zig");
const package = @import("package.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const xml = @import("document_xml.zig");
const protection = @import("object_geometry_owner.zig");
const security = @import("file_transform_security.zig");
const picture = @import("picture_replacement_current.zig");
const publication = @import("original_object_delete_package.zig");
const unsupported = error.UnsupportedPictureDeleteOwner;
const ambiguous = error.AmbiguousPictureDeleteOwner;
const stale = error.StalePictureDeleteCapture;

pub const Binding = struct {
    scope: u64,
    section: u32,
    picture_node: u32,
    revision: u32,
    serial: u64,
    source_sha256: [32]u8,
    package_sha256: [32]u8,
};

const owners = @import("inline_object_owner.zig");
const Owner = struct { paragraph: usize, anchor: usize, id: []const u8, cell: ?owners.Cell };
const Saved = struct { node: usize, paragraph: ?usize, host: ?usize, entry: usize };

fn digest(bytes: []const u8) [32]u8 {
    var hash: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &hash, .{});
    return hash;
}

fn validateOwner(a: std.mem.Allocator, document: *const package.Document, tree: *const Tree, node: usize) !Owner {
    if (node >= tree.elements.len or !tree.elements[node].is(xml.paragraph_uri, "pic")) return unsupported;
    const group = try @import("grouped_shape_context.zig").read(tree, node);
    const anchor = if (group) |parent| block: {
        if (parent.depth != 1 or parent.parent_container != parent.root_anchor) return unsupported;
        const flow = try @import("picture_flow_values.zig").readContainer(a, tree, parent.root_anchor);
        const frame = try @import("picture_geometry_values.zig").readContainer(a, tree, parent.root_anchor);
        if (flow.text_wrap != 3 or frame.treat_as_character != false or frame.width_relative != 4 or
            frame.height_relative != 2 or (frame.width orelse 0) == 0 or (frame.height orelse 0) == 0)
            return unsupported;
        // Keep an actual sibling inside the existing group frame.
        var child = tree.elements[parent.root_anchor].first_child;
        while (child) |index| : (child = tree.elements[index].next_sibling) {
            const element = tree.elements[index];
            if (element.is(xml.paragraph_uri, "rect") or element.is(xml.paragraph_uri, "container"))
                break :block parent.root_anchor;
        }
        return unsupported;
    } else block: {
        if (@import("run_anchor.zig").kind(tree, node) != .picture) return unsupported;
        break :block node;
    };
    const run = tree.elements[anchor].parent orelse return unsupported;
    const paragraph = tree.elements[run].parent.?;
    const parent = tree.elements[paragraph].parent orelse return unsupported;
    const cell: ?owners.Cell = if (tree.elements[parent].is(xml.section_uri, "sec") and tree.elements[parent].parent == null)
        null
    else if (group == null and owners.standsApart(tree, paragraph))
        null
    else cell: {
        if (group != null or !tree.elements[parent].is(xml.paragraph_uri, "subList")) return unsupported;
        const owner = try owners.changeCell(a, tree, paragraph);
        if (!owner.horizontal_break or owner.list != parent) return unsupported;
        break :cell owner;
    };

    const flags = try protection.protection(a, tree, node);
    if (flags.locked or flags.size) return error.ProtectedPictureDeleteOwner;
    const frame = try protection.protection(a, tree, anchor);
    if (frame.locked or frame.size) return error.ProtectedPictureDeleteOwner;
    for ([_]usize{ run, paragraph, parent }) |ancestor| {
        if ((try protection.protection(a, tree, ancestor)).locked) return error.ProtectedPictureDeleteOwner;
    }
    const end = tree.elements[node].end;
    for (tree.elements[node + 1 ..]) |element| {
        if (element.start_tag.start >= end) break;
        if (element.is(xml.paragraph_uri, "caption") or element.is(xml.paragraph_uri, "p") or
            element.is(xml.paragraph_uri, "switch") or element.is(xml.paragraph_uri, "container")) return unsupported;
    }
    const id = picture.identity(a, tree, node) catch |err| switch (err) {
        error.AmbiguousPictureReplacementIdentity => return ambiguous,
        error.MissingPictureReplacementIdentity => return unsupported,
        else => return err,
    };
    errdefer a.free(id);
    const link = try picture.link(a, tree, node);
    defer a.free(link);

    // Other owners may use the same image. Prove only that this one link
    // resolves to an unambiguous embedded entry, and leave that entry intact.
    var found: ?usize = null;
    for (document.manifest.items, 0..) |item, index| {
        if (!std.mem.eql(u8, item.id, link)) continue;
        if (found != null) return ambiguous;
        if (item.embedded == false or item.entry_index == null or !std.mem.startsWith(u8, item.media_type, "image/"))
            return unsupported;
        found = index;
    }
    const item = found orelse return unsupported;
    if (cell != null) {
        if (document.manifest.items[item].embedded != true) return unsupported;
        const identity = @import("image_insert_cell_peer.zig").verifyPicture(a, document, tree, node, item, link) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => return unsupported,
        };
        if (identity.object_id == identity.instance_id) return ambiguous;
        try @import("drawing_delete.zig").validateConnectorSubjects(a, tree, node, id);
    }
    if (group == null) try @import("source_grid_line_cache.zig").validateText(a, tree, paragraph);
    return .{ .paragraph = paragraph, .anchor = anchor, .id = id, .cell = cell };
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
    const owner = try validateOwner(a, &document, tree, node);
    errdefer a.free(owner.id);
    const anchor = try @import("picture_owner.zig").read(a, session, section, node);
    if (anchor.anchor_node != owner.anchor) return unsupported;
    const unit = std.math.cast(u32, anchor.anchor_unit) orelse return error.LimitExceeded;
    const positions = try @import("field_source_outside_positions.zig").prepareAction(session, section, anchor.paragraph, unit, try std.math.add(u32, unit, 1), .splice);
    if (positions) |segments| session.allocator.free(segments);
    return owner;
}

fn savedOwner(a: std.mem.Allocator, document: *const package.Document, source: *const Tree, original: usize, owner: Owner, saved: *const Tree) !Saved {
    const entry = try publication.sectionEntry(document, saved, ambiguous);
    var node: ?usize = null;
    for (saved.elements, 0..) |element, i| {
        if (!element.is(xml.paragraph_uri, "pic")) continue;
        const raw = try saved.attributeValue(a, i, "", "id") orelse continue;
        const text = try raw.toUtf8(a, 4096);
        defer a.free(text);
        if (!std.mem.eql(u8, text, owner.id)) continue;
        if (node != null) return ambiguous;
        node = i;
    }
    const chosen = node orelse return stale;
    if (!std.mem.eql(u8, source.sourceOf(original), saved.sourceOf(chosen))) return stale;
    const facts = try validateOwner(a, document, saved, chosen);
    defer a.free(facts.id);
    try owners.verifySavedCell(source, owner.paragraph, owner.cell, saved, facts.paragraph, facts.cell);
    // Removing only a member retains the host marker and fixed group frame.
    return .{ .node = chosen, .paragraph = if (facts.anchor == chosen) facts.paragraph else null, .host = if (facts.cell) |cell| cell.host else null, .entry = entry };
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
    _ = try savedOwner(a, &document, source, node, owner, &saved);
    return .{
        .scope = scope,
        .section = section,
        .picture_node = node,
        .revision = revision,
        .serial = session.mutation_serial,
        .source_sha256 = digest(source.source),
        .package_sha256 = digest(before),
    };
}

pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, binding: Binding) !editor.Session {
    if (session.mutation_serial != binding.serial or !std.mem.eql(u8, &digest(before), &binding.package_sha256)) return stale;
    const owner = try validateLive(a, session, binding.section, binding.picture_node);
    defer a.free(owner.id);
    const source = &session.sections[binding.section].tree;
    if (!std.mem.eql(u8, &digest(source.source), &binding.source_sha256)) return stale;
    var document = try package.inspectDocument(a, before, .{});
    defer document.deinit(a);
    var saved = try document.readSectionTree(a, binding.section, .{});
    defer saved.deinit(a);
    const target = try savedOwner(a, &document, source, binding.picture_node, owner, &saved);
    return publication.removeWithHost(a, session, before, binding.section, target.entry, &saved, target.paragraph, target.host, target.node, error.InvalidPictureDeleteResult);
}
