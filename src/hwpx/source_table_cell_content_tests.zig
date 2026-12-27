const std = @import("std");
const grid = @import("source_table_grid.zig");
const a = std.testing.allocator;
const before = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph' xmlns:c='http://www.hancom.co.kr/hwpml/2011/core'><p:p><p:run>";
const after = "</p:run></p:p></s:sec>";
const picture = "<p:pic id='77' zOrder='6' numberingType='PICTURE' textWrap='SQUARE' textFlow='BOTH_SIDES'><c:img binaryItemIDRef='image3'/><p:sz width='8649' height='45540' widthRelTo='ABSOLUTE' heightRelTo='ABSOLUTE' protect='0'/><p:pos treatAsChar='0' horzOffset='6411'/><p:shapeComment>원본&amp;그림<![CDATA[<설명>]]></p:shapeComment></p:pic>";
fn fixture(allocator: std.mem.Allocator, object: []const u8, missing_id: bool) ![]u8 {
    var bytes: std.ArrayList(u8) = .empty;
    errdefer bytes.deinit(allocator);
    try bytes.appendSlice(allocator, before ++ "<p:tbl rowCnt='2' colCnt='3'><p:sz width='47' height='62' widthRelTo='ABSOLUTE' heightRelTo='ABSOLUTE'/>");
    for (0..2) |row| {
        try bytes.appendSlice(allocator, "<p:tr>");
        for (0..3) |column| {
            const widths = [_]u32{ 9, 18, 20 };
            const heights = [_]u32{ 2, 3, 3, 2, 1, 2 };
            // Duplicate/missing source metadata is preserved; it is not a fresh ID.
            try bytes.print(allocator, "<p:tc><p:subList id=''><p:p{s}><p:run charPrIDRef='4'><p:t>cell{d}</p:t>{s}</p:run></p:p></p:subList><p:cellAddr rowAddr='{d}' colAddr='{d}'/><p:cellSpan rowSpan='1' colSpan='1'/><p:cellSz width='{d}' height='{d}'/></p:tc>", .{ if (missing_id) "" else " id='0'", row * 3 + column, if (row == 0 and column == 1) object else "", row, column, widths[column], heights[row * 3 + column] });
        }
        try bytes.appendSlice(allocator, "</p:tr>");
    }
    try bytes.appendSlice(allocator, "</p:tbl>" ++ after);
    return bytes.toOwnedSlice(allocator);
}
fn request(source: []const u8, command: grid.Command, ids: []const u32) !grid.Request {
    var tree = try @import("section_tree.zig").parse(a, source, 0, 0, .{});
    defer tree.deinit(a);
    for (tree.elements, 0..) |_, i| if (@import("table_xml_fields.zig").childIs(&tree, i, "tbl")) return .{ .target = .{ .element = i }, .expected_rows = 2, .expected_columns = 3, .command = command, .fresh_paragraph_ids = ids };
    return error.TestMissingTable;
}

test "source column retained picture preserves complete subtree comment and duplicate or missing metadata" {
    for ([_]bool{ false, true }) |missing| {
        const source = try fixture(a, picture, missing);
        defer a.free(source);
        const copy = try a.dupe(u8, source);
        defer a.free(copy);
        const commands = [_]grid.Command{ .{ .insert_column = 1 }, .{ .delete_column = 0 } };
        for (commands) |command| {
            const output = try grid.prepare(a, source, try request(source, command, if (command == .insert_column) &.{ 100, 101 } else &.{}));
            defer a.free(output);
            const at = std.mem.indexOf(u8, output, picture) orelse return error.TestPictureChanged;
            try std.testing.expect(std.mem.indexOf(u8, output[at + picture.len ..], picture) == null);
            try std.testing.expect(std.mem.indexOf(u8, output, "height='62'") != null);
            try std.testing.expectEqualSlices(u8, copy, source);
        }
    }
}

test "source column picture stays in its own cell and unknown objects refuse" {
    const source = try fixture(a, picture, false);
    defer a.free(source);
    // The cell with the picture is the template of a new cell.
    const inserted = try grid.prepare(a, source, try request(source, .{ .insert_column = 2 }, &.{ 100, 101 }));
    defer a.free(inserted);
    try std.testing.expectEqual(1, std.mem.count(u8, inserted, "<p:pic"));
    for ([_][]const u8{ "100", "101" }) |id| {
        const blank = try std.fmt.allocPrint(a, "<p:subList id=''><p:p id='{s}'><p:run charPrIDRef='4'><p:t/></p:run></p:p></p:subList>", .{id});
        defer a.free(blank);
        try std.testing.expectEqual(1, std.mem.count(u8, inserted, blank));
    }
    const deleted = try grid.prepare(a, source, try request(source, .{ .delete_column = 1 }, &.{}));
    defer a.free(deleted);
    try std.testing.expectEqual(0, std.mem.count(u8, deleted, "<p:pic"));
    try std.testing.expectEqual(4, std.mem.count(u8, deleted, "<p:tc>"));
    for ([_][]const u8{
        "<p:shapeComment>not a picture owner</p:shapeComment>",
        "<p:unknown>semantic text</p:unknown>",
        "<p:unknownObj/>",
        "<p:ctrl><p:unknown/></p:ctrl>",
        "<p:switch><p:case/></p:switch>",
    }) |body| {
        const input = try fixture(a, body, false);
        defer a.free(input);
        try std.testing.expectError(error.UnsupportedSourceTableStructure, grid.prepare(a, input, try request(input, .{ .insert_column = 1 }, &.{ 100, 101 })));
    }
}

test "source grid keeps a field with its cell and refuses a formula" {
    const link = "<p:ctrl><p:fieldBegin id='7' type='HYPERLINK' name=''/></p:ctrl><p:t>link</p:t><p:ctrl><p:fieldEnd beginIDRef='7'/></p:ctrl>";
    const source = try fixture(a, link, false);
    defer a.free(source);
    for ([_]grid.Command{ .{ .insert_row = 0 }, .{ .insert_column = 2 }, .{ .delete_row = 1 }, .{ .delete_row = 0 } }, [_]usize{ 1, 1, 1, 0 }) |command, kept| {
        const ids: []const u32 = switch (command) {
            .insert_row => &.{ 100, 101, 102 },
            .insert_column => &.{ 100, 101 },
            else => &.{},
        };
        const output = try grid.prepare(a, source, try request(source, command, ids));
        defer a.free(output);
        try std.testing.expectEqual(kept, std.mem.count(u8, output, link));
        try std.testing.expectEqual(kept, std.mem.count(u8, output, "fieldBegin"));
    }
    for ([_][2][]const u8{
        .{ "type='HYPERLINK'", "type='FORMULA'" },
        .{ "type='HYPERLINK'", "type='UNKNOWN'" },
        .{ "beginIDRef='7'", "beginIDRef='8'" },
    }) |change| {
        const input = try std.mem.replaceOwned(u8, a, source, change[0], change[1]);
        defer a.free(input);
        try std.testing.expectError(error.ProtectedFieldRange, grid.prepare(a, input, try request(input, .{ .insert_row = 0 }, &.{ 100, 101, 102 })));
    }
    // A formula outside the table does not depend on its cells.
    const outside = try std.mem.replaceOwned(u8, a, source, before, before ++ "<p:ctrl><p:fieldBegin id='9' type='FORMULA'/></p:ctrl><p:ctrl><p:fieldEnd beginIDRef='9'/></p:ctrl>");
    defer a.free(outside);
    a.free(try grid.prepare(a, outside, try request(outside, .{ .insert_row = 0 }, &.{ 100, 101, 102 })));
}

test "source grid updates the caption width and drops only the line caches of the body flow" {
    const line = "<p:linesegarray><p:lineseg textpos='0' vertpos='0' vertsize='100' textheight='100' baseline='80' spacing='0' horzpos='0' horzsize='500' flags='0'/></p:linesegarray>";
    const box = "<p:rect><p:drawText><p:subList id=''><p:p id='8'><p:run charPrIDRef='4'><p:t>box</p:t></p:run>" ++ line ++ "</p:p></p:subList></p:drawText></p:rect>";
    const plain = try fixture(a, box, false);
    defer a.free(plain);
    const caption = "<p:caption side='TOP' fullSz='1' width='8504' gap='850' lastWidth='57'><p:subList id=''><p:p id='9'><p:run charPrIDRef='4'><p:t>caption</p:t></p:run>" ++ line ++ "</p:p></p:subList></p:caption>";
    const captioned = try std.mem.replaceOwned(u8, a, plain, "heightRelTo='ABSOLUTE'/><p:tr>", "heightRelTo='ABSOLUTE'/><p:outMargin left='4' right='6' top='0' bottom='0'/>" ++ caption ++ "<p:tr>");
    defer a.free(captioned);
    const source = try std.mem.replaceOwned(u8, a, captioned, "cell0</p:t></p:run>", "cell0</p:t></p:run>" ++ line);
    defer a.free(source);
    try std.testing.expectEqual(3, std.mem.count(u8, source, "<p:linesegarray>"));
    const output = try grid.prepare(a, source, try request(source, .{ .insert_column = 1 }, &.{ 100, 101 }));
    defer a.free(output);
    // The new column is as wide as the first one.
    try std.testing.expectEqual(1, std.mem.count(u8, output, "<p:sz width='56' height='62'"));
    try std.testing.expectEqual(1, std.mem.count(u8, output, "lastWidth='66'"));
    try std.testing.expectEqual(1, std.mem.count(u8, output, "<p:linesegarray>"));
    try std.testing.expectEqual(1, std.mem.count(u8, output, box));
    const side = try std.mem.replaceOwned(u8, a, source, "side='TOP'", "side='LEFT'");
    defer a.free(side);
    const beside = try grid.prepare(a, side, try request(side, .{ .insert_column = 1 }, &.{ 100, 101 }));
    defer a.free(beside);
    try std.testing.expectEqual(1, std.mem.count(u8, beside, "lastWidth='57'"));
}

test "source grid keeps the inline object when merging cells and splitting a cell narrower than the object" {
    const object = "<p:equation><p:sz width='12' height='5' widthRelTo='ABSOLUTE' heightRelTo='ABSOLUTE'/><p:pos treatAsChar='1'/><p:script>1 over 2</p:script></p:equation>";
    const source = try fixture(a, object, false);
    defer a.free(source);
    const target = (try request(source, .{ .insert_row = 0 }, &.{})).target;
    const merged = try grid.prepareMerge(a, source, .{ .target = target, .expected_rows = 2, .expected_columns = 3, .rectangle = .{ .top = 0, .left = 0, .bottom = 2, .right = 2 } });
    defer a.free(merged);
    try std.testing.expectEqual(1, std.mem.count(u8, merged, object));
    // The largest selected cell of each row and column: 9 + 18 and 3 + 2.
    try std.testing.expectEqual(1, std.mem.count(u8, merged, "<p:cellSpan rowSpan='2' colSpan='2'/><p:cellSz width='27' height='5'/>"));
    try std.testing.expectEqual(3, std.mem.count(u8, merged, "<p:tc>"));
    const split = @import("source_table_cell_split.zig");
    for ([_]u32{ 2, 1 }, [_]u32{ 1, 2 }) |rows, columns| {
        const result = split.prepare(a, source, .{
            .target = target,
            .expected_rows = 2,
            .expected_columns = 3,
            .fresh_paragraph_ids = &.{100},
            .options = .{ .rectangle = .{ .top = 0, .left = 1, .bottom = 1, .right = 2 }, .selected_cells = 1, .rows = rows, .columns = columns, .mode = .each, .equalize_rows = true },
        });
        const output = try result;
        defer a.free(output);
        try std.testing.expectEqual(1, std.mem.count(u8, output, object));
        try std.testing.expectEqual(1, std.mem.count(u8, output, "<p:p id='100'><p:run charPrIDRef='4'><p:t/></p:run></p:p>"));
        const dimensions = if (columns == 2) "rowCnt='2' colCnt='4'" else "rowCnt='3' colCnt='3'";
        try std.testing.expectEqual(1, std.mem.count(u8, output, dimensions));
        // Both 9-unit pieces stay narrower than the 12-unit equation.
        if (columns == 2) try std.testing.expectEqual(2, std.mem.count(u8, output, "<p:cellSz width='9' height='3'/>"));
    }
}

test "source column retained picture detached failures preserve original subtree" {
    const input = try fixture(a, picture, false);
    defer a.free(input);
    const r = try request(input, .{ .insert_column = 1 }, &.{ 100, 101 });
    try @import("../testing/allocation_failures.zig").check(struct {
        fn attempt(allocator: std.mem.Allocator, source: []const u8, req: grid.Request) !void {
            const result = try grid.prepare(allocator, source, req);
            defer allocator.free(result);
            try std.testing.expect(std.mem.indexOf(u8, result, picture) != null);
        }
    }.attempt, .{ input, r });
}
