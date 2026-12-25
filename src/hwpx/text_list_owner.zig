//! The list that holds a paragraph: a table cell, a header, a footer, a note or the
//! text of a drawing. The object of the list stands in another paragraph.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const writer = @import("xml_source_writer.zig");

pub const Owner = struct {
    kind: enum { table, page_area, note, drawing },
    /// The child of a run that holds the list, and the paragraph of that run.
    object: usize,
    host: usize,
};

/// Null for a body paragraph and for every other list, such as that of a caption.
pub fn find(t: *const Tree, paragraph: usize) ?Owner {
    const list = t.elements[paragraph].parent orelse return null;
    if (!fields.childIs(t, list, "subList")) return null;
    const holder = t.elements[list].parent orelse return null;
    var object = t.elements[holder].parent orelse return null;
    if (fields.childIs(t, holder, "tc")) {
        if (!fields.childIs(t, object, "tr")) return null;
        object = t.elements[object].parent orelse return null;
        if (!fields.childIs(t, object, "tbl")) return null;
        return hosted(t, object, .table);
    }
    if (fields.childIs(t, holder, "header") or fields.childIs(t, holder, "footer"))
        return if (fields.childIs(t, object, "ctrl")) hosted(t, object, .page_area) else null;
    if (fields.childIs(t, holder, "footNote") or fields.childIs(t, holder, "endNote"))
        return if (fields.childIs(t, object, "ctrl")) hosted(t, object, .note) else null;
    if (!fields.childIs(t, holder, "drawText")) return null;
    while (t.elements[object].parent) |parent| : (object = parent) if (!fields.childIs(t, parent, "container")) break;
    return hosted(t, object, .drawing);
}

fn hosted(t: *const Tree, object: usize, kind: @FieldType(Owner, "kind")) ?Owner {
    const run = t.elements[object].parent orelse return null;
    const host = t.elements[run].parent orelse return null;
    if (!fields.childIs(t, run, "run") or !fields.childIs(t, host, "p")) return null;
    return .{ .kind = kind, .object = object, .host = host };
}

/// The paragraph of the body, or that of a list which `find` knows at every step.
pub fn inKnownLists(t: *const Tree, paragraph: usize) bool {
    var at = paragraph;
    for (0..64) |_| {
        const parent = t.elements[at].parent orelse return false;
        if (t.elements[parent].parent == null) return true;
        at = (find(t, at) orelse return false).host;
    }
    return false;
}

/// Drops the stored lines of everything that a changed table can move: all text of
/// the outermost object around it and the body line that this object stands in. The
/// line of a header or of a note mark keeps its height.
/// `node` is any element in the paragraph of the table. The caller frees the result.
pub fn retireLines(a: std.mem.Allocator, t: *const Tree, node: usize, limit: usize) ![]u8 {
    var at = node;
    while (!fields.childIs(t, at, "p")) at = t.elements[at].parent orelse return error.SourceBindingMismatch;
    var outermost: ?Owner = null;
    for (0..64) |_| {
        const owner = find(t, at) orelse break;
        outermost = owner;
        at = owner.host;
    }
    var changes: std.ArrayList(writer.Change) = .empty;
    defer changes.deinit(a);
    if (outermost) |owner| {
        const object = t.elements[owner.object];
        for (t.elements, 0..) |element, index| {
            if (!fields.childIs(t, index, "linesegarray")) continue;
            const inside = element.start_tag.start >= object.start_tag.start and element.end <= object.end;
            if (!inside and (owner.kind == .page_area or owner.kind == .note or element.parent != owner.host)) continue;
            try changes.append(a, .{ .start = element.start_tag.start, .end = element.end, .text = "", .serialized_xml = "" });
        }
    }
    return writer.write(a, t.source, changes.items, limit);
}
