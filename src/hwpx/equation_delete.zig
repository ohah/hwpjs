//! Remove an original equation and the derived lines of its physical owners.
const std = @import("std");
const editor = @import("editor_session.zig");
const package = @import("package.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const xml = @import("document_xml.zig");
const protection = @import("object_geometry_owner.zig");
const security = @import("file_transform_security.zig");
const fields = @import("table_xml_fields.zig");
const drawing = @import("drawing_delete.zig");
const publication = @import("original_object_delete_package.zig");
const unsupported = error.UnsupportedEquationDeleteOwner;
const ambiguous = error.AmbiguousEquationDeleteOwner;
const stale = error.StaleEquationDeleteCapture;

pub const Binding = struct {
    scope: u64,
    section: u32,
    equation_node: u32,
    revision: u32,
    serial: u64,
    source_sha256: [32]u8,
    package_sha256: [32]u8,
};

const owners = @import("inline_object_owner.zig");
const Cell = owners.Cell;
const Owner = struct { paragraph: usize, id: []const u8, cell: ?Cell };
pub const Saved = struct { node: usize, paragraph: usize, entry: usize, host: ?usize };

fn digest(bytes: []const u8) [32]u8 {
    var hash: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &hash, .{});
    return hash;
}

fn readIdentity(a: std.mem.Allocator, tree: *const Tree, node: usize) ![]const u8 {
    const raw = try tree.attributeValue(a, node, "", "id") orelse return unsupported;
    const id = try raw.toUtf8(a, 4096);
    errdefer a.free(id);
    if (id.len == 0) return unsupported;
    for (id) |c| if (!std.ascii.isDigit(c)) return unsupported;
    const first = std.mem.trimStart(u8, id, "0");
    if (first.len == 0) return unsupported;
    // An unambiguous canonical source ID is required for save-time rebinding.
    if (first.len != id.len) return unsupported;
    return id;
}

fn findIdentity(a: std.mem.Allocator, tree: *const Tree, id: []const u8) !?usize {
    var match: ?usize = null;
    for (tree.elements, 0..) |element, i| {
        if (!element.is(xml.paragraph_uri, "equation")) continue;
        const raw = try tree.attributeValue(a, i, "", "id") orelse continue;
        const value = try raw.toUtf8(a, 4096);
        defer a.free(value);
        const semantic = std.mem.trimStart(u8, std.mem.trim(u8, value, " \t\r\n"), "+0");
        if (!std.mem.eql(u8, id, semantic)) continue;
        if (match != null) return ambiguous;
        match = i;
    }
    return match;
}

// A display site establishes the writer's inline profile. Editing also needs
// the physical grid, current permissions and a separately owned body cache.
fn cellOwner(a: std.mem.Allocator, tree: *const Tree, node: usize, paragraph: usize) !Cell {
    const source = try @import("equation_display_sites.zig").cellInlinePrintSource(a, tree, node, paragraph) orelse return unsupported;
    const cell = try owners.changeCell(a, tree, paragraph);
    if (!cell.horizontal_break or cell.table != source.table_node or cell.list != source.list_node) return unsupported;
    return cell;
}

fn validateOwner(a: std.mem.Allocator, tree: *const Tree, node: usize) !Owner {
    if (@import("run_anchor.zig").kind(tree, node) != .equation) return unsupported;
    const run = tree.elements[node].parent.?;
    const paragraph = tree.elements[run].parent.?;
    const parent = tree.elements[paragraph].parent orelse return unsupported;
    const cell = if (tree.elements[parent].is(xml.section_uri, "sec") and tree.elements[parent].parent == null)
        null
    else if (owners.standsApart(tree, paragraph))
        null
    else
        try cellOwner(a, tree, node, paragraph);
    const gaps = @import("element_whitespace_gaps.zig");
    if (!gaps.empty(tree, node) or ((try fields.optionalUnsigned(a, tree, node, "groupLevel", 4096)) orelse 0) != 0)
        return unsupported;
    const flags = try protection.protection(a, tree, node);
    if (flags.locked or flags.size) return error.ProtectedEquationDeleteOwner;
    for ([_]usize{ run, paragraph, parent }) |ancestor| {
        if ((try protection.protection(a, tree, ancestor)).locked) return error.ProtectedEquationDeleteOwner;
    }

    const declared = try tree.attributeValue(a, node, "", "numberingType") orelse return unsupported;
    const numbering = try declared.toUtf8(a, 4096);
    defer a.free(numbering);
    if (!std.mem.eql(u8, numbering, "EQUATION")) return unsupported;

    var child = tree.elements[node].first_child;
    var seen: [5]bool = @splat(false);
    while (child) |index| : (child = tree.elements[index].next_sibling) {
        const element = tree.elements[index];
        const names = [_][]const u8{ "sz", "pos", "outMargin", "script", "shapeComment" };
        const kind = for (names, 0..) |name, i| {
            if (element.is(xml.paragraph_uri, name)) break i;
        } else return unsupported;
        if (seen[kind] or element.first_child != null or (kind < 3 and !gaps.empty(tree, index))) return unsupported;
        seen[kind] = true;
        if (kind == 1) {
            const raw = try tree.attributeValue(a, index, "", "treatAsChar") orelse return unsupported;
            if (!try fields.boolean(a, raw, 4096)) return unsupported;
        }
    }
    if (!seen[1] or !seen[3]) return unsupported;

    const id = try readIdentity(a, tree, node);
    errdefer a.free(id);
    if ((try findIdentity(a, tree, id)) != node) return ambiguous;
    drawing.validateConnectorSubjects(a, tree, node, id) catch |err| switch (err) {
        error.ReferencedDrawingDeleteOwner => return error.ReferencedEquationDeleteOwner,
        else => return err,
    };
    try @import("source_grid_line_cache.zig").validateText(a, tree, paragraph);
    return .{ .paragraph = paragraph, .id = id, .cell = cell };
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
    drawing.validateNumberedDrawingReferences(a, session, &document) catch |err| switch (err) {
        error.ReferencedDrawingDeleteOwner => return error.ReferencedEquationDeleteOwner,
        else => return err,
    };
    const sites = try @import("equation_display_sites.zig").read(a, session, section);
    defer a.free(sites);
    const site = for (sites) |row| {
        if (row.source.node == node) break row;
    } else return unsupported;
    if (!site.source.active or site.source.issue != null or site.error_name != null) return unsupported;
    const paragraph = site.paragraph orelse return unsupported;
    const unit = std.math.cast(u32, site.anchor_unit orelse return unsupported) orelse return error.LimitExceeded;
    const positions = try @import("field_source_outside_positions.zig").prepareAction(session, section, paragraph, unit, try std.math.add(u32, unit, 1), .splice);
    if (positions) |segments| session.allocator.free(segments);
    return owner;
}

fn savedOwner(a: std.mem.Allocator, session: *const editor.Session, document: *const package.Document, section: usize, original: usize, owner: Owner, saved: *const Tree) !Saved {
    const entry = try publication.sectionEntry(document, saved, ambiguous);
    const chosen = (try findIdentity(a, saved, owner.id)) orelse return stale;
    const part = &session.sections[section];
    const source = &part.tree;
    if (!try part.equation_scripts.matchesSavedObject(a, source, original, saved.sourceOf(chosen), @import("equation_script_session.zig").options(session))) return stale;
    const facts = try validateOwner(a, saved, chosen);
    defer a.free(facts.id);
    try owners.verifySavedCell(source, owner.paragraph, owner.cell, saved, facts.paragraph, facts.cell);
    return .{ .node = chosen, .paragraph = facts.paragraph, .entry = entry, .host = if (facts.cell) |cell| cell.host else null };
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
    _ = try savedOwner(a, session, &document, section, node, owner, &saved);
    return .{
        .scope = scope,
        .section = section,
        .equation_node = node,
        .revision = revision,
        .serial = session.mutation_serial,
        .source_sha256 = digest(source.source),
        .package_sha256 = digest(before),
    };
}

pub fn bindSaved(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, binding: Binding, document: *const package.Document, saved: *const Tree) !Saved {
    if (session.mutation_serial != binding.serial or !std.mem.eql(u8, &digest(before), &binding.package_sha256)) return stale;
    const owner = try validateLive(a, session, binding.section, binding.equation_node);
    defer a.free(owner.id);
    const source = &session.sections[binding.section].tree;
    if (!std.mem.eql(u8, &digest(source.source), &binding.source_sha256)) return stale;
    return savedOwner(a, session, document, binding.section, binding.equation_node, owner, saved);
}

pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, binding: Binding) !editor.Session {
    var document = try package.inspectDocument(a, before, .{});
    defer document.deinit(a);
    var saved = try document.readSectionTree(a, binding.section, .{});
    defer saved.deinit(a);
    const target = try bindSaved(a, session, before, binding, &document, &saved);
    return publication.removeWithHost(a, session, before, binding.section, target.entry, &saved, target.paragraph, target.host, target.node, error.InvalidEquationDeleteResult);
}
