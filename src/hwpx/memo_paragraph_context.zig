//! A memo is a list of paragraphs inside the mark that begins its field. This tells which memo a
//! paragraph belongs to and which paragraph of the text the memo is attached to.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const uri = @import("document_xml.zig").paragraph_uri;

pub const Context = struct {
    field_node: usize,
    list_node: usize,
    anchor_node: usize,
    /// The text that the memo is about.
    text: ?@import("memo_text_ranges.zig").Range = null,
};

fn parentOf(tree: *const Tree, node: usize) !?usize {
    const parent = tree.elements[node].parent orelse return null;
    if (parent >= node) return error.InvalidPartTree;
    return parent;
}

pub fn read(a: std.mem.Allocator, tree: *const Tree, paragraph: usize) !?Context {
    if (paragraph >= tree.elements.len) return error.InvalidPartTree;
    if (!tree.elements[paragraph].is(uri, "p")) return null;
    const list = (try parentOf(tree, paragraph)) orelse return null;
    if (!tree.elements[list].is(uri, "subList")) return null;
    const field = (try parentOf(tree, list)) orelse return null;
    if (!tree.elements[field].is(uri, "fieldBegin")) return null;
    const kind = (try tree.attributeValue(a, field, "", "type")) orelse return null;
    if (!kind.text.equals("MEMO", false)) return null;
    var anchor = field;
    while (!tree.elements[anchor].is(uri, "p")) anchor = (try parentOf(tree, anchor)) orelse return null;
    return .{ .field_node = field, .list_node = list, .anchor_node = anchor };
}

test "a memo paragraph names its field, its list and the paragraph it is attached to" {
    const a = std.testing.allocator;
    const paragraph = "<p:p><p:run><p:ctrl><p:fieldBegin type='{s}'><p:subList><p:p/><p:p><p:run><p:tbl><p:subList><p:p/></p:subList></p:tbl></p:run></p:p></p:subList></p:fieldBegin></p:ctrl></p:run></p:p>";
    inline for (.{ "MEMO", "CLICK_HERE" }, .{ true, false }) |kind, memo| {
        var tree = try @import("section_tree.zig").parse(a, "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'><p:p/>" ++ std.fmt.comptimePrint(paragraph, .{kind}) ++ "</s:sec>", 0, 0, .{});
        defer tree.deinit(a);
        const expected: ?Context = if (memo) .{ .field_node = 5, .list_node = 6, .anchor_node = 2 } else null;
        try std.testing.expectEqual(@as(?Context, null), try read(a, &tree, 1));
        try std.testing.expectEqual(@as(?Context, null), try read(a, &tree, 2));
        try std.testing.expectEqual(expected, try read(a, &tree, 7));
        try std.testing.expectEqual(expected, try read(a, &tree, 8));
        // A paragraph of a table in the memo belongs to the table.
        try std.testing.expectEqual(@as(?Context, null), try read(a, &tree, 12));
        try std.testing.expectError(error.InvalidPartTree, read(a, &tree, tree.elements.len));
    }
}
