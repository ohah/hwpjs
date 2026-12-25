//! Drops the stored lines of paragraphs that changed. A reader that finds them would
//! set the new text on the old lines and keep the old height of a cell or a box.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const writer = @import("xml_source_writer.zig");

fn cacheOf(tree: *const Tree, paragraph: usize) ?usize {
    var next = tree.elements[paragraph].first_child;
    while (next) |node| : (next = tree.elements[node].next_sibling) if (fields.childIs(tree, node, "linesegarray")) return node;
    return null;
}

/// `xml` is `source` with everything pending written. A paragraph that reads the same
/// keeps its lines. What stands in a paragraph belongs to it, so a longer cell also
/// takes the line of its table along. In a list the paragraphs behind a changed one
/// move with it. The caller owns the result.
pub fn write(a: std.mem.Allocator, source: *const Tree, xml: []const u8, limit: usize) ![]u8 {
    if (xml.len > limit) return error.LimitExceeded;
    var kept: std.StringHashMapUnmanaged(void) = .empty;
    defer kept.deinit(a);
    for (source.elements, 0..) |_, index| if (fields.childIs(source, index, "p") and cacheOf(source, index) != null)
        try kept.put(a, source.sourceOf(index), {});
    if (kept.count() == 0) return a.dupe(u8, xml);
    var current = try @import("section_tree.zig").parse(a, xml, source.section_ordinal orelse return error.InvalidPartOrdinal, source.item_index, .{});
    defer current.deinit(a);
    var moved: std.AutoHashMapUnmanaged(usize, void) = .empty;
    defer moved.deinit(a);
    var changes: std.ArrayList(writer.Change) = .empty;
    defer changes.deinit(a);
    for (current.elements, 0..) |element, index| {
        if (!fields.childIs(&current, index, "p")) continue;
        const list = element.parent orelse continue;
        const cache = cacheOf(&current, index);
        const same = cache != null and kept.contains(current.sourceOf(index));
        // The pages of the body are set again by the reader.
        if (!same and current.elements[list].parent != null) try moved.put(a, list, {});
        const node = cache orelse continue;
        if (same and !moved.contains(list)) continue;
        const lines = current.elements[node];
        try changes.append(a, .{ .start = lines.start_tag.start, .end = lines.end, .text = "", .serialized_xml = "" });
    }
    // The lines of a host stand behind those of the paragraphs inside it.
    std.mem.sort(writer.Change, changes.items, {}, struct {
        fn before(_: void, one: writer.Change, other: writer.Change) bool {
            return one.start < other.start;
        }
    }.before);
    return writer.write(a, xml, changes.items, limit);
}

test "HWPX saves no stored lines for a changed paragraph, what follows it in a list and its hosts" {
    const a = std.testing.allocator;
    const head = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'>";
    const line = "<p:linesegarray><p:lineseg/></p:linesegarray>";
    const Text = struct {
        fn row(comptime text: []const u8, comptime cache: []const u8) []const u8 {
            return "<p:p><p:run><p:t>" ++ text ++ "</p:t></p:run>" ++ cache ++ "</p:p>";
        }
        fn of(comptime body: []const u8, comptime cell: []const u8, comptime caches: [5][]const u8) []const u8 {
            return head ++ row(body, caches[0]) ++ "<p:p><p:run><p:tbl><p:tr><p:tc><p:subList>" ++ row("first", caches[1]) ++
                row(cell, caches[2]) ++ row("last", caches[3]) ++ "</p:subList></p:tc></p:tr></p:tbl></p:run>" ++ caches[4] ++ "</p:p>" ++
                row("end", line) ++ "</s:sec>";
        }
    };
    const all: [5][]const u8 = @splat(line);
    var tree = try @import("section_tree.zig").parse(a, comptime Text.of("body", "cell", all), 0, 0, .{});
    defer tree.deinit(a);
    const same = try write(a, &tree, tree.source, 1 << 20);
    defer a.free(same);
    try std.testing.expectEqualStrings(tree.source, same);
    const body = try write(a, &tree, comptime Text.of("longer", "cell", all), 1 << 20);
    defer a.free(body);
    try std.testing.expectEqualStrings(comptime Text.of("longer", "cell", .{ "", line, line, line, line }), body);
    const cell = try write(a, &tree, comptime Text.of("body", "longer", all), 1 << 20);
    defer a.free(cell);
    try std.testing.expectEqualStrings(comptime Text.of("body", "longer", .{ line, line, "", "", "" }), cell);
}
