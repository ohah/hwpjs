//! The text of another HWPX document at a caret of this one. Its shapes, styles and files come
//! along, and the page stays that of this document. Both packages are read only.
const std = @import("std");
const editor = @import("editor_session.zig");
const package = @import("package.zig");
const resources = @import("document_insert_resources.zig");
const body = @import("document_insert_body.zig");
const notes = @import("document_insert_notes.zig");
const owners = @import("paragraph_site_owner.zig");
const lists = @import("text_list_owner.zig");
const trees = @import("xml_part_tree.zig");
const store = @import("../zip/store_writer.zig");
const replace = @import("../zip/replace_writer.zig");
const names = @import("document_xml.zig");
const Tree = trees.Tree;
const Edit = resources.Edit;
const hp = names.paragraph_uri;
const opf_uri = "http://www.idpf.org/2007/opf/";

pub const max_source_bytes: usize = 8 * 1024 * 1024;

/// The how-manieth paragraph of the whole document, from one, and a place in its text.
pub const Caret = struct { section: usize = 0, paragraph: usize, unit: u32 };
pub const Prepared = struct {
    bytes: []u8,
    /// The paragraph behind the text that came in.
    behind: usize,

    pub fn deinit(self: *Prepared, a: std.mem.Allocator) void {
        a.free(self.bytes);
        self.* = undefined;
    }
};

pub fn prepare(allocator: std.mem.Allocator, destination: []const u8, donor: []const u8, caret: Caret, options: editor.Options) !Prepared {
    if (donor.len == 0 or donor.len > max_source_bytes) return error.LimitExceeded;
    const limit = options.max_xml_bytes;
    var arena: std.heap.ArenaAllocator = .init(allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const own_package = try package.inspectDocument(a, destination, .{});
    const their_package = try package.inspectDocument(a, donor, .{});
    for ([_]*const package.Document{ &own_package, &their_package }) |document| {
        if ((try document.inspectProtection(a, .{})).encrypted_paths.len != 0) return error.EncryptedDocument;
    }
    const theirs = try their_package.readXmlTrees(a, .{ .header = .{ .max_xml_bytes = limit }, .section = .{ .max_xml_bytes = limit }, .max_total_owned_xml_bytes = limit });
    var session = try editor.open(a, destination, options);
    if (caret.section >= session.sections.len) return error.InvalidSectionIndex;
    const header = if (session.original_header) |*value| value else return error.UnsupportedInsertHeader;
    const first_paragraph = session.sections[caret.section].first_paragraph;
    const split = try placeOf(a, &session, caret);
    var changed: ?editor.Session = null;
    if (split) {
        _ = session.splitParagraph(caret.section, caret.paragraph, caret.unit, 0) catch |err| switch (err) {
            error.ProtectedInlineControl, error.UnsupportedInlineControl, error.UnsupportedParagraphControl, error.UnsupportedAnchoredStructure => try session.splitParagraphAnchored(caret.section, caret.paragraph, caret.unit, 0),
            else => return err,
        };
        changed = try editor.open(a, try session.save(), options);
    }
    const basis = if (changed) |*value| value else &session;
    const section = &basis.sections[caret.section];
    const tree = &section.tree;
    const host = try owners.resolve(tree, &section.sites, section.locations, caret.paragraph);
    // The text goes in front of this paragraph.
    const behind = if (caret.unit == 0) host else tree.elements[host].next_sibling orelse return error.InvalidInsertResult;

    var merge = try resources.Merge.init(a, header, &theirs.header, &own_package, &their_package, limit);
    merge.other_colors = try @import("document_provenance.zig").colorsDiffer(a, destination, donor, limit);
    var identities: body.Identities = .{};
    for (basis.sections) |*own| try identities.read(a, &own.tree);
    var edits: std.ArrayList(Edit) = .empty;
    const nested = tree.elements[tree.elements[host].parent.?].parent != null;
    const settings = if (nested or caret.unit != 0) "" else try leadingSettings(a, tree, behind, &edits);
    var imported: std.ArrayList(u8) = .empty;
    _ = try body.write(&merge, theirs.sections, &identities, .{ .nested = nested, .notes = !nested or inCells(tree, host), .settings = settings }, &imported);
    const at = tree.elements[behind].start_tag.start;
    try edits.append(a, .{ .start = at, .end = at, .text = imported.items });
    const declarations = blk: {
        var all: []const u8 = "";
        for (theirs.sections) |*other| {
            const missing = try resources.missingNamespaces(a, tree, other);
            // Sections of one document declare the same.
            if (all.len != 0 and !std.mem.eql(u8, all, missing)) return error.IncompatibleInsertNamespace;
            all = missing;
        }
        break :blk all;
    };
    if (declarations.len != 0) try edits.append(a, resources.atOpening(tree, declarations));
    var text = try resources.compose(a, tree.source, 0, tree.source.len, edits.items, limit);

    var written = try trees.parse(a, text, .section, caret.section, tree.item_index, .{ .max_xml_bytes = limit });
    if (nested) {
        const inserted = try written.startTagIndex(written.source[at + declarations.len ..][0..openingLength(written.source[at + declarations.len ..])]);
        text = try lists.retireLines(a, &written, inserted, limit);
        written = try trees.parse(a, text, .section, caret.section, tree.item_index, .{ .max_xml_bytes = limit });
    }
    const ordinal = first_paragraph + before(tree, behind) + count(&written) - count(tree);
    return .{ .bytes = try assemble(allocator, a, basis, header, &own_package, &merge, caret.section, written, options), .behind = ordinal };
}

/// The package with the new text of one section and all that came along. `a` is an arena.
pub fn assemble(allocator: std.mem.Allocator, a: std.mem.Allocator, basis: *const editor.Session, header: *const Tree, own_package: *const package.Document, merge: *resources.Merge, index_of_text: usize, written: Tree, options: editor.Options) ![]u8 {
    const limit = options.max_xml_bytes;
    const sections = try a.alloc(Tree, basis.sections.len);
    for (basis.sections, sections) |*own, *value| value.* = own.tree;
    const rows = try notes.read(a, header, sections);
    sections[index_of_text] = written;
    var parts: std.ArrayList(@import("package_image_add.zig").Part) = .empty;
    const entries = own_package.archive.entries;
    var next = rows;
    for (sections, basis.sections, 0..) |*value, *own, index| {
        var numbers: std.ArrayList(Edit) = .empty;
        try notes.renumber(a, value, &next, &numbers);
        if (numbers.items.len == 0 and index != index_of_text) continue;
        try parts.append(a, .{ .name = entries[own.entry_index].name, .bytes = try resources.compose(a, value.source, 0, value.source.len, numbers.items, limit) });
    }
    const new_header = try merge.header();
    if (new_header.ptr != header.source.ptr) {
        const entry = own_package.manifest.items[header.item_index].entry_index orelse return error.UnsupportedInsertHeader;
        try parts.append(a, .{ .name = entries[entry].name, .bytes = new_header });
    }
    if (merge.items.items.len != 0) try parts.append(a, .{ .name = own_package.container.path, .bytes = try manifest(a, own_package, merge.items.items, limit) });
    return publish(allocator, a, basis.source, parts.items, merge.parts.items, options);
}

/// Whether the paragraph has to be parted at the caret. At its end nothing is parted as long as
/// another one follows, and no empty line stays behind.
fn placeOf(a: std.mem.Allocator, session: *const editor.Session, caret: Caret) !bool {
    const section = &session.sections[caret.section];
    if (caret.paragraph < section.first_paragraph or caret.paragraph > section.last_paragraph) return error.InvalidParagraphIndex;
    const tree = &section.tree;
    const host = try owners.resolve(tree, &section.sites, section.locations, caret.paragraph);
    if (!lists.inKnownLists(tree, host)) return error.UnsupportedInsertCaretOwner;
    try @import("inline_object_owner.zig").validateText(a, tree, host);
    if (caret.unit == 0) return false;
    if (tree.elements[host].next_sibling == null) return true;
    const segments = @import("anchor_paragraph_edit.zig").styledSegments(a, tree, &section.sites, section.locations, caret.paragraph) catch return true;
    return segments.len == 0 or segments[segments.len - 1].end_unit != caret.unit;
}

/// The settings of the section in front of the text, as a run for the paragraph that now comes first.
fn leadingSettings(a: std.mem.Allocator, tree: *const Tree, paragraph: usize, edits: *std.ArrayList(Edit)) ![]const u8 {
    var out: std.ArrayList(u8) = .empty;
    var moved = false;
    var run = tree.elements[paragraph].first_child;
    walk: while (run) |r| : (run = tree.elements[r].next_sibling) {
        if (!tree.elements[r].is(hp, "run")) break;
        var child = tree.elements[r].first_child;
        while (child) |node| : (child = tree.elements[node].next_sibling) {
            const element = tree.elements[node];
            if (element.is(hp, "t") and element.first_child == null and (element.end_tag == null or element.end_tag.?.start == element.start_tag.end)) continue;
            const setting = element.is(hp, "secPr") or (element.is(hp, "ctrl") and element.first_child != null and
                tree.elements[element.first_child.?].next_sibling == null and body.isSetting(tree, element.first_child.?));
            if (!setting) break :walk;
            moved = moved or element.is(hp, "secPr");
            if (out.items.len == 0) try out.appendSlice(a, tree.source[tree.elements[r].start_tag.start..tree.elements[r].start_tag.end]);
            try out.appendSlice(a, tree.sourceOf(node));
            try edits.append(a, .{ .start = element.start_tag.start, .end = element.end, .text = "" });
        }
    }
    if (!moved) {
        // Columns and headers that begin here stay with this paragraph.
        edits.clearRetainingCapacity();
        return "";
    }
    const opening = out.items[1..];
    const name = opening[0 .. std.mem.indexOfAny(u8, opening, " \t\r\n/>") orelse return error.InvalidInsertResult];
    return std.fmt.allocPrint(a, "{s}</{s}>", .{ out.items, name });
}

pub fn inCells(tree: *const Tree, paragraph: usize) bool {
    var at = paragraph;
    while (lists.find(tree, at)) |owner| : (at = owner.host) if (owner.kind != .table) return false;
    return true;
}

fn openingLength(source: []const u8) usize {
    return (std.mem.indexOfScalar(u8, source, '>') orelse 0) + 1;
}
fn count(tree: *const Tree) usize {
    return before(tree, tree.elements.len);
}
fn before(tree: *const Tree, node: usize) usize {
    var total: usize = 0;
    for (tree.elements[0..node]) |element| total += @intFromBool(element.is(hp, "p"));
    return total;
}

const ManifestEnd = struct {
    source: []const u8,
    at: ?usize = null,
    fn tag(raw: *anyopaque, value: @import("../xml/root.zig").tags.Tag, scope: *const @import("../xml/root.zig").namespaces.State, depth: usize) anyerror!void {
        const self: *@This() = @ptrCast(@alignCast(raw));
        if (depth != 2 or value.kind != .end or !try @import("xml_attributes.zig").element(value, scope, opf_uri, "manifest")) return;
        if (self.at != null) return error.AmbiguousContentManifest;
        self.at = @intFromPtr(value.raw.ptr) - @intFromPtr(self.source.ptr);
    }
};
fn manifest(a: std.mem.Allocator, document: *const package.Document, items: []const u8, limit: usize) ![]u8 {
    const entry = document.archive.find(document.container.path) orelse return error.MissingContentManifest;
    const opf = try document.archive.decode(entry, limit);
    var end: ManifestEnd = .{ .source = opf };
    _ = try names.visitBytes(a, opf, limit, .{}, .{ .context = &end, .on_tag = ManifestEnd.tag });
    const at = end.at orelse return error.MissingContentManifest;
    var edits = [_]Edit{.{ .start = at, .end = at, .text = items }};
    return resources.compose(a, opf, 0, opf.len, &edits, limit);
}

const Part = @import("package_image_add.zig").Part;
fn publish(allocator: std.mem.Allocator, a: std.mem.Allocator, source: []const u8, parts: []const Part, added: []const Part, options: editor.Options) ![]u8 {
    const archive = try package.open(a, source, .{});
    if (added.len == 0) {
        const replacements = try a.alloc(replace.Replacement, parts.len);
        for (parts, replacements) |part, *replacement| replacement.* = .{ .entry_index = for (archive.entries, 0..) |entry, index| {
            if (std.mem.eql(u8, entry.name, part.name)) break index;
        } else return error.InvalidInsertResult, .bytes = part.bytes };
        return replace.write(allocator, source, replacements, .{ .max_output_bytes = options.max_output_bytes });
    }
    var sources: std.ArrayList(store.Source) = .empty;
    var total: usize = 0;
    for (archive.entries) |entry| {
        const bytes = for (parts) |part| {
            if (std.mem.eql(u8, part.name, entry.name)) break part.bytes;
        } else try archive.decode(entry, options.max_output_bytes -| total);
        total += bytes.len;
        try sources.append(a, .{ .name = entry.name, .bytes = bytes });
    }
    for (added) |part| try sources.append(a, .{ .name = part.name, .bytes = part.bytes });
    return store.write(allocator, sources.items, .{ .max_output_bytes = options.max_output_bytes });
}
