//! Managed deletion of one physically bound original body-table subtree.
const std = @import("std");
const editor = @import("editor_session.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const package = @import("package.zig");
const fields = @import("table_xml_fields.zig");
const security = @import("file_transform_security.zig");
const deletion = @import("table_deletion.zig");
const lists = @import("text_list_owner.zig");

pub const Binding = struct {
    section: usize,
    table_node: usize,
    revision: u32,
    serial: u64,
    source_sha256: [32]u8,
    package_sha256: [32]u8,
};

fn digest(bytes: []const u8) [32]u8 {
    var hash: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &hash, .{});
    return hash;
}

fn sectionEntry(document: *const package.Document, tree: *const Tree) !usize {
    const entry = document.manifest.items[tree.item_index].entry_index orelse return error.SourceBindingMismatch;
    var declarations: usize = 0;
    for (document.manifest.items) |item| {
        if (item.entry_index == entry) declarations += 1;
    }
    if (declarations != 1) return error.AmbiguousOriginalTableDeleteOwner;
    var structure = try document.inspectStructure(document.archive.allocator, .{});
    defer structure.deinit(document.archive.allocator);
    var positions: usize = 0;
    for (structure.sections) |section| {
        if (document.manifest.items[section.item_index].entry_index == entry) positions += 1;
    }
    if (positions != 1) return error.AmbiguousOriginalTableDeleteOwner;
    return entry;
}

pub fn findUnique(a: std.mem.Allocator, tree: *const Tree, id: u32) !usize {
    var found: ?usize = null;
    for (tree.elements, 0..) |_, i| {
        if (!fields.childIs(tree, i, "tbl") or try fields.optionalUnsigned(a, tree, i, "id", 4096) != id) continue;
        if (found != null) return error.AmbiguousOriginalTableDeleteOwner;
        found = i;
    }
    return found orelse error.MissingTableDeletionTarget;
}

pub fn tableId(a: std.mem.Allocator, tree: *const Tree, node: usize) !u32 {
    if (node >= tree.elements.len or !fields.childIs(tree, node, "tbl")) return error.InvalidTableDeletionTarget;
    const id = try fields.optionalUnsigned(a, tree, node, "id", 4096) orelse return error.UnsupportedTableDeletionIdentity;
    if (try findUnique(a, tree, id) != node) return error.SourceBindingMismatch;
    return id;
}

fn validateOwner(a: std.mem.Allocator, tree: *const Tree, node: usize) !void {
    const run = tree.elements[node].parent orelse return error.InvalidTableDeletionHost;
    const paragraph = tree.elements[run].parent orelse return error.InvalidTableDeletionHost;
    if (!fields.childIs(tree, run, "run") or !fields.childIs(tree, paragraph, "p") or
        !tree.elements[0].is(@import("document_xml.zig").section_uri, "sec") or !lists.inKnownLists(tree, paragraph))
        return error.InvalidTableDeletionHost;
    // The cells and shapes around a nested table can be locked as well.
    var ancestor = tree.elements[paragraph].parent;
    while (ancestor) |index| : (ancestor = tree.elements[index].parent) {
        if (fields.childIs(tree, index, "tc")) {
            if (try tree.attributeValue(a, index, "", "protect")) |raw| {
                if (try fields.boolean(a, raw, 4096)) return error.ProtectedOriginalTableDeleteOwner;
            }
        }
        if ((try @import("object_geometry_owner.zig").protection(a, tree, index)).locked) return error.ProtectedOriginalTableDeleteOwner;
    }
    const table_end = tree.elements[node].end;
    for (tree.elements[node..], node..) |element, descendant| {
        if (element.start_tag.start >= table_end) break;
        if (fields.childIs(tree, descendant, "tc")) {
            if (try tree.attributeValue(a, descendant, "", "protect")) |raw| {
                if (try fields.boolean(a, raw, 4096)) return error.ProtectedOriginalTableDeleteOwner;
            }
        }
        const flags = try @import("object_geometry_owner.zig").protection(a, tree, descendant);
        if (flags.locked or flags.size) return error.ProtectedOriginalTableDeleteOwner;
    }
    try @import("source_grid_line_cache.zig").validateText(a, tree, paragraph);
}

fn validateLive(a: std.mem.Allocator, session: *const editor.Session, section: usize, node: usize) !u32 {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    for (session.sections) |part| {
        if (part.created_tables.entries.items.len != 0) return error.UnsupportedInsertPendingTable;
        try security.validateTree(&part.tree);
    }
    if (session.original_header) |*header| try security.validateTree(header);
    const part = &session.sections[section];
    try part.validateSourceBasis();
    if (part.original_basis == null) return error.SourceBindingMismatch;
    const tree = &part.tree;
    const id = try tableId(a, tree, node);
    try validateOwner(a, tree, node);
    return id;
}

fn prepareSection(a: std.mem.Allocator, session: *const editor.Session, section: usize, source_node: usize, id: u32, saved: *const Tree) !deletion.Candidate {
    const source = &session.sections[section].tree;
    const target = try findUnique(a, saved, id);
    try @import("source_table_grid_owner_path.zig").verify(source, source_node, saved, target);
    try validateOwner(a, saved, target);
    var result = try deletion.prepare(a, saved, target, session.options.max_xml_bytes);
    errdefer result.deinit(a);
    if (lists.find(saved, result.host_paragraph) == null) return result;
    // The elements before the table keep their place, and so does its paragraph.
    var tree = try @import("section_tree.zig").parse(a, result.bytes, 0, 0, .{ .max_xml_bytes = session.options.max_xml_bytes });
    defer tree.deinit(a);
    const bytes = try lists.retireLines(a, &tree, result.host_paragraph, session.options.max_xml_bytes);
    a.free(result.bytes);
    result.bytes = bytes;
    return result;
}

pub fn observe(a: std.mem.Allocator, session: *const editor.Session, revision: u32, section: usize, table_node: usize) !Binding {
    const id = try validateLive(a, session, section, table_node);
    const before = try session.save();
    defer session.allocator.free(before);
    var document = try package.inspectDocument(a, before, .{});
    defer document.deinit(a);
    try security.validate(a, &document, session.options.max_xml_bytes);
    var saved = try document.readSectionTree(a, section, .{ .tree = .{ .max_xml_bytes = session.options.max_xml_bytes } });
    defer saved.deinit(a);
    _ = try sectionEntry(&document, &saved);
    var prepared = try prepareSection(a, session, section, table_node, id, &saved);
    defer prepared.deinit(a);
    return .{
        .section = section,
        .table_node = table_node,
        .revision = revision,
        .serial = session.mutation_serial,
        .source_sha256 = digest(session.sections[section].tree.source),
        .package_sha256 = digest(before),
    };
}

pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, binding: Binding) !editor.Session {
    if (binding.serial != session.mutation_serial or !std.mem.eql(u8, &digest(before), &binding.package_sha256))
        return error.StaleOriginalTableDeleteCapture;
    const id = try validateLive(a, session, binding.section, binding.table_node);
    const source = &session.sections[binding.section].tree;
    if (!std.mem.eql(u8, &digest(source.source), &binding.source_sha256))
        return error.StaleOriginalTableDeleteCapture;
    var document = try package.inspectDocument(a, before, .{});
    defer document.deinit(a);
    try security.validate(a, &document, session.options.max_xml_bytes);
    var saved = try document.readSectionTree(a, binding.section, .{ .tree = .{ .max_xml_bytes = session.options.max_xml_bytes } });
    defer saved.deinit(a);
    const entry = try sectionEntry(&document, &saved);
    var prepared = try prepareSection(a, session, binding.section, binding.table_node, id, &saved);
    defer prepared.deinit(a);
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{
        .entry_index = entry,
        .bytes = prepared.bytes,
    }}, .{ .max_output_bytes = session.options.max_output_bytes });
    defer a.free(bytes);
    var candidate = try editor.open(a, bytes, session.options);
    errdefer candidate.deinit();
    if (candidate.sections.len != session.sections.len or
        !std.mem.eql(u8, candidate.sections[binding.section].tree.source, prepared.bytes)) return error.InvalidOriginalTableDeleteResult;
    return candidate;
}
