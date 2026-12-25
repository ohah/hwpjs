//! Command-local table ownership across source materialization; no external IDs.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const Kind = enum { root, paragraph, table, row, cell, list, control, page_area, note, shape, shape_text };
const shapes = [_][]const u8{ "rect", "ellipse", "arc", "polygon", "curve", "container" };
/// Cache removal needs a physical source owner, not a matching descendant name.
/// Deliberately excludes opaque wrappers and compatibility branches. This does
/// not broaden table relocation or infer ownership from external paragraph IDs.
pub fn admitCacheParagraph(t: *const Tree, paragraph: usize) !void {
    if (paragraph >= t.elements.len or !fields.childIs(t, paragraph, "p")) return error.UnsupportedSourceLineCache;
    var node = paragraph;
    var depth: usize = 0;
    while (t.elements[node].parent) |p| {
        depth += 1;
        if (depth > 64) return error.UnsupportedSourceLineCache;
        const root = t.elements[p].parent == null and t.elements[p].is(@import("document_xml.zig").section_uri, "sec");
        const admitted = if (fields.childIs(t, node, "p"))
            root or fields.childIs(t, p, "subList")
        else if (fields.childIs(t, node, "subList"))
            fields.childIs(t, p, "tc") or fields.childIs(t, p, "caption")
        else if (fields.childIs(t, node, "caption"))
            fields.childIs(t, p, "tbl")
        else if (fields.childIs(t, node, "tc"))
            fields.childIs(t, p, "tr")
        else if (fields.childIs(t, node, "tr"))
            fields.childIs(t, p, "tbl")
        else if (fields.childIs(t, node, "tbl"))
            fields.childIs(t, p, "run")
        else if (fields.childIs(t, node, "run"))
            fields.childIs(t, p, "p")
        else
            false;
        if (!admitted) return error.UnsupportedSourceLineCache;
        if (root) return;
        node = p;
    }
    return error.UnsupportedSourceLineCache;
}
/// The paragraph belongs to body text or, through any depth of tables, to a cell.
pub fn holdsText(t: *const Tree, paragraph: usize) bool {
    admitCacheParagraph(t, paragraph) catch return false;
    return true;
}
/// Text that takes links, click fields and inline objects: also that of notes, headers,
/// footers, text boxes and captions.
pub fn holdsField(t: *const Tree, paragraph: usize) bool {
    if (holdsText(t, paragraph)) return true;
    const list = t.elements[paragraph].parent orelse return false;
    const owner = t.elements[list].parent orelse return false;
    if (!fields.childIs(t, list, "subList")) return false;
    for ([_][]const u8{ "footNote", "endNote", "header", "footer", "drawText", "caption" }) |name| if (fields.childIs(t, owner, name)) return true;
    return false;
}
fn kind(t: *const Tree, node: usize) !Kind {
    if (node >= t.elements.len) return error.SourceBindingMismatch;
    if (t.elements[node].parent == null) return .root;
    inline for (.{
        .{ "p", Kind.paragraph },      .{ "tbl", Kind.table },        .{ "tr", Kind.row },
        .{ "tc", Kind.cell },          .{ "subList", Kind.list },     .{ "ctrl", Kind.control },
        .{ "header", Kind.page_area }, .{ "footer", Kind.page_area }, .{ "drawText", Kind.shape_text },
        .{ "footNote", Kind.note },    .{ "endNote", Kind.note },
    }) |entry| {
        if (fields.childIs(t, node, entry[0])) return entry[1];
    }
    for (shapes) |name| if (fields.childIs(t, node, name)) return .shape;
    return error.UnsupportedSourceTableOwnerPath;
}
fn parent(t: *const Tree, node: usize) !?usize {
    var p = t.elements[node].parent;
    if (p) |run| if (fields.childIs(t, run, "run")) {
        p = t.elements[run].parent;
        if (p == null or !fields.childIs(t, p.?, "p")) return error.UnsupportedSourceTableOwnerPath;
    };
    if (p) |i| _ = try kind(t, i);
    return p;
}
fn rank(t: *const Tree, node: usize, owner: ?usize, k: Kind) !usize {
    var count: usize = 0;
    for (t.elements[0..node], 0..) |_, i| {
        const candidate = kind(t, i) catch continue;
        if (candidate == k) {
            const candidate_owner = parent(t, i) catch continue;
            if (candidate_owner == owner) count += 1;
        }
    }
    return count;
}
/// Both nodes have the same place in their section. Pending paragraph edits move
/// and split the paragraphs around a table. The table is then known by its number
/// among all tables, and rows, cells and lists by their place in it.
pub fn verify(before: *const Tree, before_node: usize, after: *const Tree, after_node: usize) !void {
    return walk(before, before_node, after, after_node, .paragraphs) catch |err| switch (err) {
        error.SourceBindingMismatch => walk(before, before_node, after, after_node, .tables),
        else => err,
    };
}
const Numbering = enum { paragraphs, tables };
const Place = struct { ordinal: usize, count: usize };
fn tablePlace(t: *const Tree, node: usize) Place {
    var place: Place = .{ .ordinal = 0, .count = 0 };
    for (t.elements, 0..) |_, i| if (fields.childIs(t, i, "tbl")) {
        if (i < node) place.ordinal += 1;
        place.count += 1;
    };
    return place;
}
fn walk(before: *const Tree, before_node: usize, after: *const Tree, after_node: usize, numbering: Numbering) !void {
    var b: ?usize = before_node;
    var c: ?usize = after_node;
    var depth: usize = 0;
    while (b != null and c != null) {
        depth += 1;
        if (depth > 64) return error.LimitExceeded;
        const bk = try kind(before, b.?);
        const ck = try kind(after, c.?);
        if (bk != ck or !std.mem.eql(u8, before.elements[b.?].name.uri, after.elements[c.?].name.uri)) return error.SourceBindingMismatch;
        const bp = try parent(before, b.?);
        const cp = try parent(after, c.?);
        if (numbering == .tables and bk == .table) {
            if (!std.meta.eql(tablePlace(before, b.?), tablePlace(after, c.?))) return error.SourceBindingMismatch;
        } else if (numbering == .tables and bk == .paragraph and b.? != before_node) {
            // Paragraphs above a table may have moved.
        } else if (try rank(before, b.?, bp, bk) != try rank(after, c.?, cp, ck)) return error.SourceBindingMismatch;
        b = bp;
        c = cp;
    }
    if (b != null or c != null) return error.SourceBindingMismatch;
}
