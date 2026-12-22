//! Objects go anywhere except into a field, and fields never lose one marker.
const std = @import("std");
const t = std.testing;
const a = t.allocator;
const spans = @import("field_spans.zig");
const insertion = @import("inline_object_insert.zig");
const deletion = @import("table_deletion.zig");
const trees = @import("xml_part_tree.zig");

const head = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'>";
const begin = "<p:ctrl><p:fieldBegin id='7' type='HYPERLINK'/></p:ctrl>";
const end = "<p:ctrl><p:fieldEnd beginIDRef='7'/></p:ctrl>";
const object = "<p:pic id='9'/>";

inline fn paragraph(comptime content: []const u8) []const u8 {
    return "<p:p><p:run>" ++ content ++ "</p:run></p:p>";
}

fn place(source: []const u8, number: usize, unit: u32, text: []const u8) ![]u8 {
    var tree = try trees.parse(a, source, .section, 0, 0, .{});
    defer tree.deinit(a);
    var node: ?usize = null;
    var count: usize = 0;
    for (tree.elements, 0..) |element, index| if (element.is(@import("document_xml.zig").paragraph_uri, "p")) {
        count += 1;
        if (count == number) node = index;
    };
    return insertion.write(a, &tree, node.?, .{ .section = 0, .paragraph = number, .unit = unit, .expected_text = text, .anchor_insertion = true }, object, 100_000);
}

fn expectPlaced(source: []const u8, number: usize, unit: u32, text: []const u8, expected: []const u8) !void {
    const actual = try place(source, number, unit, text);
    defer a.free(actual);
    try t.expectEqualStrings(expected, actual);
}

test "HX objects go beside a field and into other paragraphs of its section" {
    const linked = paragraph("<p:t>ab</p:t>" ++ begin ++ "<p:t>link</p:t>" ++ end ++ "<p:t>cd</p:t>");
    const plain = paragraph("<p:t>plain</p:t>");
    const source = head ++ linked ++ plain ++ "</s:sec>";
    const cut = "</p:t>" ++ object ++ "<p:t>";
    try expectPlaced(source, 2, 2, "plain", head ++ linked ++ paragraph("<p:t>pl" ++ cut ++ "ain</p:t>") ++ "</s:sec>");
    try expectPlaced(source, 1, 1, "ablinkcd", head ++ paragraph("<p:t>a" ++ cut ++ "b</p:t>" ++ begin ++ "<p:t>link</p:t>" ++ end ++ "<p:t>cd</p:t>") ++ plain ++ "</s:sec>");
    try expectPlaced(source, 1, 2, "ablinkcd", head ++ paragraph("<p:t>ab" ++ cut ++ "</p:t>" ++ begin ++ "<p:t>link</p:t>" ++ end ++ "<p:t>cd</p:t>") ++ plain ++ "</s:sec>");
    try expectPlaced(source, 1, 6, "ablinkcd", head ++ paragraph("<p:t>ab</p:t>" ++ begin ++ "<p:t>link</p:t>" ++ end ++ "<p:t>" ++ cut ++ "cd</p:t>") ++ plain ++ "</s:sec>");
    for ([_]u32{ 3, 4, 5 }) |unit| try t.expectError(error.ProtectedFieldRange, place(source, 1, unit, "ablinkcd"));
}

test "HX objects go before and after a field that fills its paragraph" {
    const field = begin ++ "<p:t>link</p:t>" ++ end;
    const source = head ++ paragraph(field) ++ "</s:sec>";
    try expectPlaced(source, 1, 0, "link", head ++ paragraph(object ++ field) ++ "</s:sec>");
    try expectPlaced(source, 1, 4, "link", head ++ paragraph(field ++ object) ++ "</s:sec>");
    try t.expectError(error.ProtectedFieldRange, place(source, 1, 2, "link"));
}

test "HX a field across paragraphs protects every paragraph it passes" {
    const source = head ++ paragraph("<p:t>a</p:t>" ++ begin ++ "<p:t>b</p:t>") ++ paragraph("<p:t>middle</p:t>") ++
        paragraph("<p:t>c</p:t>" ++ end ++ "<p:t>d</p:t>") ++ paragraph("<p:t>after</p:t>") ++ "</s:sec>";
    for ([_]u32{ 0, 3, 6 }) |unit| try t.expectError(error.ProtectedFieldRange, place(source, 2, unit, "middle"));
    try t.expectError(error.ProtectedFieldRange, place(source, 1, 2, "ab"));
    try t.expectError(error.ProtectedFieldRange, place(source, 3, 0, "cd"));
    for ([_]struct { usize, u32, []const u8 }{ .{ 1, 0, "ab" }, .{ 1, 1, "ab" }, .{ 3, 1, "cd" }, .{ 4, 5, "after" } }) |case| {
        a.free(try place(source, case[0], case[1], case[2]));
    }
}

test "HX an unfinished field protects the text it may cover" {
    const open = head ++ paragraph("<p:t>a</p:t>" ++ begin ++ "<p:t>b</p:t>") ++ paragraph("<p:t>later</p:t>") ++ "</s:sec>";
    a.free(try place(open, 1, 0, "ab"));
    try t.expectError(error.ProtectedFieldRange, place(open, 2, 1, "later"));
    const closed = head ++ paragraph("<p:t>before</p:t>") ++ paragraph(end ++ "<p:t>b</p:t>") ++ "</s:sec>";
    try t.expectError(error.ProtectedFieldRange, place(closed, 1, 1, "before"));
}

fn removed(source: []const u8) ![]u8 {
    var tree = try trees.parse(a, source, .section, 0, 0, .{});
    defer tree.deinit(a);
    const table = for (tree.elements, 0..) |element, index| {
        if (element.is(@import("document_xml.zig").paragraph_uri, "tbl")) break index;
    } else return error.MissingTable;
    var candidate = try deletion.prepare(a, &tree, table, 100_000);
    defer candidate.deinit(a);
    return a.dupe(u8, candidate.bytes);
}

test "HX a table goes with the fields it holds and never with half of one" {
    const cell_field = "<p:tbl id='1'><p:tr><p:tc><p:subList>" ++ paragraph(begin ++ "<p:t>칸</p:t>" ++ end) ++ "</p:subList></p:tc></p:tr></p:tbl>";
    const empty = "<p:tbl id='1'><p:tr><p:tc><p:subList>" ++ paragraph("<p:t></p:t>") ++ "</p:subList></p:tc></p:tr></p:tbl>";
    const linked = paragraph(begin ++ "<p:t>link</p:t>" ++ end);
    const cases = [_][2][]const u8{
        .{ head ++ paragraph(cell_field) ++ "</s:sec>", head ++ paragraph("") ++ "</s:sec>" },
        .{ head ++ linked ++ paragraph(empty) ++ "</s:sec>", head ++ linked ++ paragraph("") ++ "</s:sec>" },
        .{ head ++ paragraph(begin ++ "<p:t>link</p:t>" ++ end ++ empty) ++ "</s:sec>", head ++ linked ++ "</s:sec>" },
    };
    for (cases) |case| {
        const actual = try removed(case[0]);
        defer a.free(actual);
        try t.expectEqualStrings(case[1], actual);
    }
    try t.expectError(error.ProtectedFieldRange, removed(head ++ paragraph(begin ++ empty ++ end) ++ "</s:sec>"));
    try t.expectError(error.ProtectedFieldRange, removed(head ++ paragraph(cell_field ++ begin) ++ "</s:sec>"));
}

fn collectOnce(allocator: std.mem.Allocator, tree: *const trees.Tree) !void {
    var found = try spans.collect(allocator, tree, 100_000);
    defer found.deinit(allocator);
    try t.expectEqual(@as(usize, 1), found.items.len);
}

test "HX field spans release every failed allocation" {
    var tree = try trees.parse(a, head ++ paragraph(begin ++ "<p:t>link</p:t>" ++ end) ++ "</s:sec>", .section, 0, 0, .{});
    defer tree.deinit(a);
    try t.checkAllAllocationFailures(a, collectOnce, .{&tree});
}
