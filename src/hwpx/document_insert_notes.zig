//! Notes count on through the text after others came in between.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const resources = @import("document_insert_resources.zig");
const Edit = resources.Edit;
const names = @import("document_xml.zig");
const hp = names.paragraph_uri;

const kinds = [_]struct { element: []const u8, number: []const u8, begin: []const u8 }{
    .{ .element = "footNote", .number = "FOOTNOTE", .begin = "footnote" },
    .{ .element = "endNote", .number = "ENDNOTE", .begin = "endnote" },
};

/// The first number of each kind, or null where a note breaks the row: a document that starts
/// anew on each page or section keeps the numbers that it has.
pub const Rows = [kinds.len]?u32;

pub fn read(a: std.mem.Allocator, header: *const Tree, sections: []const Tree) !Rows {
    var rows: Rows = undefined;
    for (kinds, &rows) |kind, *row| {
        var first: u32 = 1;
        var child = header.elements[0].first_child;
        while (child) |node| : (child = header.elements[node].next_sibling) {
            if (header.elements[node].is(names.head_uri, "beginNum")) first = resources.number(try resources.attribute(a, header, node, kind.begin) orelse "1") orelse 1;
        }
        var expected = first;
        row.* = first;
        for (sections) |*tree| for (tree.elements, 0..) |element, node| {
            if (!element.is(hp, kind.element)) continue;
            const own = try numberOf(a, tree, node, kind.number);
            if (own == null or resources.number(own.?) != expected) row.* = null;
            expected +|= 1;
        };
    }
    return rows;
}

fn numberOf(a: std.mem.Allocator, tree: *const Tree, note: usize, kind: []const u8) !?[]const u8 {
    const end = tree.elements[note].end;
    for (tree.elements[note..], note..) |element, node| {
        if (element.start_tag.start >= end) return null;
        if (!element.is(hp, "autoNum")) continue;
        if (std.mem.eql(u8, try resources.attribute(a, tree, node, "numType") orelse "", kind)) return resources.attribute(a, tree, node, "num");
    }
    return null;
}

/// Edits for the numbers of one section. `next` goes on into the one behind it.
pub fn renumber(a: std.mem.Allocator, tree: *const Tree, next: *Rows, edits: *std.ArrayList(Edit)) !void {
    for (kinds, next) |kind, *row| {
        const number = if (row.*) |*value| value else continue;
        for (tree.elements, 0..) |element, node| {
            if (!element.is(hp, kind.element)) continue;
            for ([_]?[]const u8{ try resources.attribute(a, tree, node, "number"), try numberOf(a, tree, node, kind.number) }) |found| {
                const raw = found orelse continue;
                if (resources.number(raw) == number.*) continue;
                var edit = resources.span(tree, raw);
                edit.text = try std.fmt.allocPrint(a, "{d}", .{number.*});
                try edits.append(a, edit);
            }
            number.* +|= 1;
        }
    }
}
