//! Drops the stored lines of a text box whose text changed. A reader that finds them
//! would set the new text on the old lines and keep the old height of the box.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const writer = @import("xml_source_writer.zig");

pub fn hasText(tree: *const Tree) bool {
    for (tree.elements, 0..) |_, index| if (fields.childIs(tree, index, "drawText")) return true;
    return false;
}

fn next(tree: *const Tree, from: usize) ?usize {
    for (tree.elements[from..], from..) |_, index| if (fields.childIs(tree, index, "drawText")) return index;
    return null;
}

/// The paragraph whose line holds this box, for a box that stands like a character.
fn inlineHost(a: std.mem.Allocator, tree: *const Tree, text: usize) !?usize {
    const shape = tree.elements[text].parent orelse return null;
    var child = tree.elements[shape].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling) {
        if (!fields.childIs(tree, node, "pos")) continue;
        const raw = try tree.attributeValue(a, node, "", "treatAsChar") orelse return null;
        if (!(fields.boolean(a, raw, 4096) catch return null)) return null;
        const run = tree.elements[shape].parent orelse return null;
        const host = tree.elements[run].parent orelse return null;
        return if (fields.childIs(tree, run, "run") and fields.childIs(tree, host, "p")) host else null;
    }
    return null;
}

/// `xml` is `source` with the pending text written. The caller owns the result.
pub fn write(a: std.mem.Allocator, source: *const Tree, xml: []const u8, limit: usize) ![]u8 {
    if (xml.len > limit) return error.LimitExceeded;
    var current = try @import("section_tree.zig").parse(a, xml, source.section_ordinal orelse return error.InvalidPartOrdinal, source.item_index, .{});
    defer current.deinit(a);
    var changed: std.ArrayList(struct { start: usize, end: usize, host: ?usize }) = .empty;
    defer changed.deinit(a);
    var before = next(source, 0);
    var after = next(&current, 0);
    while (after) |node| : ({
        before = next(source, before.? + 1);
        after = next(&current, node + 1);
    }) {
        // A box that came or went leaves no pairs to compare.
        const old = before orelse return a.dupe(u8, xml);
        if (std.mem.eql(u8, source.sourceOf(old), current.sourceOf(node))) continue;
        const element = current.elements[node];
        try changed.append(a, .{ .start = element.start_tag.start, .end = element.end, .host = try inlineHost(a, &current, node) });
    }
    if (before != null) return a.dupe(u8, xml);
    var changes: std.ArrayList(writer.Change) = .empty;
    defer changes.deinit(a);
    if (changed.items.len != 0) for (current.elements, 0..) |element, index| {
        if (!fields.childIs(&current, index, "linesegarray")) continue;
        for (changed.items) |box| {
            const inside = element.start_tag.start >= box.start and element.end <= box.end;
            if (!inside and (box.host == null or element.parent != box.host)) continue;
            try changes.append(a, .{ .start = element.start_tag.start, .end = element.end, .text = "", .serialized_xml = "" });
            break;
        }
    };
    return writer.write(a, xml, changes.items, limit);
}

test "HWPX text box drops its stored lines only when its text changes" {
    const a = std.testing.allocator;
    const head = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'>";
    const line = "<p:linesegarray><p:lineseg/></p:linesegarray>";
    const Text = struct {
        fn of(comptime first: []const u8, comptime second: []const u8, comptime cache: []const u8, comptime host: []const u8) []const u8 {
            const open = "<p:p><p:run><p:rect><p:pos treatAsChar='1'/><p:drawText><p:subList><p:p><p:run><p:t>";
            const close = "</p:p></p:subList></p:drawText></p:rect></p:run>";
            return head ++ open ++ first ++ "</p:t></p:run>" ++ cache ++ close ++ host ++ "</p:p>" ++
                open ++ second ++ "</p:t></p:run>" ++ line ++ close ++ line ++ "</p:p></s:sec>";
        }
    };
    var tree = try @import("section_tree.zig").parse(a, comptime Text.of("one", "two", line, line), 0, 0, .{});
    defer tree.deinit(a);
    try std.testing.expect(hasText(&tree));
    const same = try write(a, &tree, tree.source, 1 << 20);
    defer a.free(same);
    try std.testing.expectEqualStrings(tree.source, same);
    const edited = try write(a, &tree, comptime Text.of("longer", "two", line, line), 1 << 20);
    defer a.free(edited);
    try std.testing.expectEqualStrings(comptime Text.of("longer", "two", "", ""), edited);
}
