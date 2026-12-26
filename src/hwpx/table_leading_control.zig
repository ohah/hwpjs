//! What stands before a table in its paragraph besides text.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const childIs = @import("table_xml_fields.zig").childIs;

/// Whether a header, a footer, a page number, a hidden page or an object beside the text comes first.
/// A table wider than the line then goes below it: 11 of 11 saved paragraphs. After the settings of
/// the section and its columns alone it stays, 27 of 27.
pub fn precedes(a: std.mem.Allocator, tree: *const Tree, table: usize) !bool {
    if (table >= tree.elements.len) return false;
    const run = tree.elements[table].parent orelse return false;
    const paragraph = tree.elements[run].parent orelse return false;
    if (!childIs(tree, run, "run") or !childIs(tree, paragraph, "p")) return false;
    var each = tree.elements[paragraph].first_child;
    while (each) |current| : (each = tree.elements[current].next_sibling) {
        if (!childIs(tree, current, "run")) continue;
        var item = tree.elements[current].first_child;
        while (item) |node| : (item = tree.elements[node].next_sibling) {
            if (node == table) return false;
            if (childIs(tree, node, "ctrl")) {
                if (hasChild(tree, node, &.{ "header", "footer", "pageNum", "pageHiding" }) != null) return true;
            } else if (hasChild(tree, node, &.{"pos"})) |position| {
                const raw = (try tree.attributeValue(a, position, "", "treatAsChar")) orelse continue;
                if (!try @import("table_xml_fields.zig").boolean(a, raw, 4096)) return true;
            }
        }
    }
    return false;
}

fn hasChild(tree: *const Tree, node: usize, names: []const []const u8) ?usize {
    var child = tree.elements[node].first_child;
    while (child) |index| : (child = tree.elements[index].next_sibling) {
        for (names) |name| if (childIs(tree, index, name)) return index;
    }
    return null;
}

test "HWPX table tells a control before it from section settings text and what follows" {
    const a = std.testing.allocator;
    const cases = [_]struct { []const u8, bool }{
        .{ "<p:run><p:secPr/><p:ctrl><p:colPr/></p:ctrl></p:run><p:run><p:tbl/><p:ctrl><p:pageNum/></p:ctrl></p:run>", false },
        .{ "<p:run><p:secPr/><p:ctrl><p:colPr/></p:ctrl><p:ctrl><p:pageNum/></p:ctrl></p:run><p:run><p:tbl/></p:run>", true },
        .{ "<p:run><p:ctrl><p:footer><p:subList><p:p/></p:subList></p:footer></p:ctrl><p:tbl/></p:run>", true },
        .{ "<p:run><p:rect><p:pos treatAsChar='0'/></p:rect><p:tbl/></p:run>", true },
        .{ "<p:run><p:rect><p:pos treatAsChar='1'/></p:rect><p:t>x</p:t><p:tbl/></p:run>", false },
    };
    for (cases) |case| {
        const source = try std.mem.concat(a, u8, &.{ "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'><p:p>", case[0], "</p:p></s:sec>" });
        defer a.free(source);
        var tree = try @import("section_tree.zig").parse(a, source, 0, 0, .{});
        defer tree.deinit(a);
        for (tree.elements, 0..) |element, index| {
            if (element.is(@import("document_xml.zig").paragraph_uri, "tbl")) try std.testing.expectEqual(case[1], try precedes(a, &tree, index));
        }
    }
}
