//! One object of an HWPX document at a caret of this one, with its shapes, pictures and charts. The
//! document it comes from can be this one, as it was when the object was copied.
const std = @import("std");
const editor = @import("editor_session.zig");
const package = @import("package.zig");
const document = @import("document_insert.zig");
const resources = @import("document_insert_resources.zig");
const body = @import("document_insert_body.zig");
const lists = @import("text_list_owner.zig");
const ranges = @import("object_range_delete.zig");
const trees = @import("xml_part_tree.zig");
const Tree = trees.Tree;
const hp = @import("document_xml.zig").paragraph_uri;

pub const max_source_bytes: usize = 64 * 1024 * 1024;
/// A paragraph counted through the whole document, from one, and the place of the object in its text.
pub const Selector = struct { section: usize, paragraph: usize, unit: u32 };

const kinds = [_][]const u8{ "tbl", "pic", "rect", "ellipse", "line", "arc", "polygon", "curve", "connectLine", "container", "equation", "chart", "ole", "textart" };

pub fn prepare(allocator: std.mem.Allocator, destination: []const u8, donor: []const u8, selector: Selector, caret: document.Caret, options: editor.Options) ![]u8 {
    if (donor.len == 0 or donor.len > max_source_bytes) return error.LimitExceeded;
    const limit = options.max_xml_bytes;
    var arena: std.heap.ArenaAllocator = .init(allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const own_package = try package.inspectDocument(a, destination, .{});
    const their_package = try package.inspectDocument(a, donor, .{});
    for ([_]*const package.Document{ &own_package, &their_package }) |value| {
        if ((try value.inspectProtection(a, .{})).encrypted_paths.len != 0) return error.EncryptedDocument;
    }
    const theirs = try their_package.readXmlTrees(a, .{ .header = .{ .max_xml_bytes = limit }, .section = .{ .max_xml_bytes = limit }, .max_total_owned_xml_bytes = limit });
    const from = try editor.open(a, donor, options);
    if (selector.section >= from.sections.len or selector.section >= theirs.sections.len) return error.InvalidSectionIndex;
    const other = &theirs.sections[selector.section];
    const object = try objectAt(a, &from, other, selector);

    const session = try editor.open(a, destination, options);
    if (caret.section >= session.sections.len) return error.InvalidSectionIndex;
    const header = if (session.original_header) |*value| value else return error.UnsupportedInsertHeader;
    const section = &session.sections[caret.section];
    const tree = &section.tree;
    const host = (try ranges.hostOf(a, &session, caret.section, caret.paragraph)).node;
    if (!lists.inKnownLists(tree, host)) return error.UnsupportedInsertCaretOwner;
    const nested = tree.elements[tree.elements[host].parent.?].parent != null;

    var merge = try resources.Merge.init(a, header, &theirs.header, &own_package, &their_package, limit);
    merge.other_colors = try @import("document_provenance.zig").colorsDiffer(a, destination, donor, limit);
    var identities: body.Identities = .{};
    for (session.sections) |*own| try identities.read(a, &own.tree);
    var fragment: std.ArrayList(u8) = .empty;
    try body.single(&merge, other, &identities, .{ .nested = nested, .notes = !nested or document.inCells(tree, host), .settings = "" }, object, &fragment);

    // The names of the elements that come in have to mean the same here.
    const declarations = try resources.missingNamespaces(a, tree, other);
    var declared = tree.*;
    if (declarations.len != 0) {
        var edits = [_]resources.Edit{resources.atOpening(tree, declarations)};
        const text = try resources.compose(a, tree.source, 0, tree.source.len, &edits, limit);
        declared = try trees.parse(a, text, .section, caret.section, tree.item_index, .{ .max_xml_bytes = limit });
    }
    const witness = try ranges.characters(&session, caret.section, caret.paragraph);
    var text = try @import("inline_object_insert.zig").writeBound(a, &declared, .{ .element = host, .paragraph_base = section.first_paragraph - 1 }, .{
        .section = caret.section,
        .paragraph = caret.paragraph,
        .anchor_insertion = true,
        .unit = caret.unit,
        .expected_text = witness,
    }, fragment.items, limit);
    var written = try trees.parse(a, text, .section, caret.section, tree.item_index, .{ .max_xml_bytes = limit });
    if (nested) {
        text = try lists.retireLines(a, &written, host, limit);
        written = try trees.parse(a, text, .section, caret.section, tree.item_index, .{ .max_xml_bytes = limit });
    }
    return document.assemble(allocator, a, &session, header, &own_package, &merge, caret.section, written, options);
}

fn objectAt(a: std.mem.Allocator, session: *const editor.Session, tree: *const Tree, selector: Selector) !usize {
    const host = try ranges.hostOf(a, session, selector.section, selector.paragraph);
    if (tree.source.len != session.sections[selector.section].tree.source.len) return error.SourceBindingMismatch;
    const marker = for (host.segments) |segment| {
        if (segment.kind == .anchor and segment.start_unit == selector.unit) break segment.index;
    } else return error.MissingPasteObject;
    // A chart can stand in a choice between two ways to draw it.
    var node = marker;
    while (tree.elements[node].parent) |parent| : (node = parent) {
        if (tree.elements[parent].is(hp, "run")) break;
    } else return error.MissingPasteObject;
    const named = if (tree.elements[marker].is(hp, "switch")) chartIn(tree, marker) orelse return error.UnsupportedPasteObject else marker;
    for (kinds) |kind| if (tree.elements[named].is(hp, kind)) return node;
    return error.UnsupportedPasteObject;
}

fn chartIn(tree: *const Tree, choice: usize) ?usize {
    for (tree.elements, 0..) |element, index| {
        if (!element.is(hp, "chart")) continue;
        var at = element.parent;
        while (at) |parent| : (at = tree.elements[parent].parent) if (parent == choice) return index;
    }
    return null;
}
