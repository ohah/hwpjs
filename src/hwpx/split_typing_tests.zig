//! Enter, type and Backspace in one paragraph, as somebody writing does it.
const std = @import("std");
const editor = @import("editor_session.zig");
const a = std.testing.allocator;

fn open(comptime body: []const u8) !editor.Session {
    const base = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/hyperlink.hwpx", a, .limited(4_000_000));
    defer a.free(base);
    var source = try editor.open(a, base, .{});
    defer source.deinit();
    const xml = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'>" ++ body ++ "</s:sec>";
    const input = try @import("../zip/replace_writer.zig").write(a, base, &.{.{ .entry_index = source.sections[0].entry_index, .bytes = xml }}, .{});
    defer a.free(input);
    return editor.open(a, input, .{});
}

/// The section as it is saved. It has to open again.
fn saved(session: *editor.Session) ![]u8 {
    const bytes = try session.save();
    defer a.free(bytes);
    var reopened = try editor.open(a, bytes, .{});
    defer reopened.deinit();
    return a.dupe(u8, reopened.sections[0].tree.source);
}

fn expectSaved(session: *editor.Session, expected: []const []const u8) !void {
    const xml = try saved(session);
    defer a.free(xml);
    var cursor: usize = 0;
    for (expected) |part| {
        const at = std.mem.indexOfPos(u8, xml, cursor, part) orelse {
            std.debug.print("missing {s} in {s}\n", .{ part, xml });
            return error.TestExpectedEqual;
        };
        cursor = at + part.len;
    }
}

const two_shapes = "<p:p id='1' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='1'><p:t>가나</p:t></p:run><p:run charPrIDRef='2'><p:t>다라마</p:t></p:run></p:p>";

test "text typed in front of a split part takes the shape of the text it precedes" {
    var session = try open(two_shapes);
    defer session.deinit();
    try std.testing.expect(try session.splitParagraph(0, 1, 3, 0));
    try std.testing.expect(try session.splice(0, 2, 0, 0, "X"));
    try expectSaved(&session, &.{ "<p:t>가나</p:t>", "charPrIDRef='2'><p:t>다</p:t>", "charPrIDRef='2'><p:t>X라마</p:t>" });
    try std.testing.expect(try session.mergeParagraph(0, 1));
    try expectSaved(&session, &.{ "charPrIDRef='1'><p:t>가나</p:t>", "charPrIDRef='2'><p:t>다X라마</p:t></p:run></p:p></s:sec>" });
    try std.testing.expect(session.sections[0].structure_values.?.paragraphs[0].pieces == null);
}

test "an empty new line keeps the shape at the caret and joins again in the typed order" {
    var session = try open(two_shapes);
    defer session.deinit();
    const before = try saved(&session);
    defer a.free(before);
    // Enter at the end and Backspace at once: nothing is left of it.
    try std.testing.expect(try session.splitParagraph(0, 1, 5, 0));
    try std.testing.expect(try session.mergeParagraph(0, 1));
    const after = try saved(&session);
    defer a.free(after);
    try std.testing.expectEqualStrings(before, after);
    // With text in the new line, the line keeps its order and its shape when it goes back.
    try std.testing.expect(try session.splitParagraph(0, 1, 5, 0));
    try std.testing.expect(try session.splice(0, 2, 0, 0, "새줄"));
    try std.testing.expect(try session.mergeParagraph(0, 1));
    const row = &session.sections[0].structure_values.?.paragraphs[0];
    try std.testing.expect(row.pieces == null);
    var text: std.ArrayList(u8) = .empty;
    defer text.deinit(a);
    for (row.sites.items) |site| try text.appendSlice(a, site.text);
    try std.testing.expectEqualStrings("가나다라마새줄", text.items);
    try expectSaved(&session, &.{ "charPrIDRef='1'><p:t>가나</p:t>", "charPrIDRef='2'><p:t>다라마새줄</p:t>" });
}

test "a new line in front of the text joins without losing either shape" {
    var session = try open(two_shapes);
    defer session.deinit();
    try std.testing.expect(try session.splitParagraph(0, 1, 0, 0));
    try std.testing.expect(try session.splice(0, 1, 0, 0, "앞"));
    try std.testing.expect(try session.mergeParagraph(0, 1));
    try expectSaved(&session, &.{ "charPrIDRef='1'><p:t>앞가나</p:t>", "charPrIDRef='2'><p:t>다라마</p:t>" });
}

test "a paragraph with a tab and a fixed-width space splits, takes text and joins" {
    var session = try open("<p:p id='1' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='1'><p:t>가<p:tab/>나</p:t></p:run><p:run charPrIDRef='2'><p:t>다<p:fwSpace/>라</p:t></p:run></p:p>");
    defer session.deinit();
    // 가 → 나 | 다 □ 라
    try std.testing.expect(try session.splitParagraph(0, 1, 3, 0));
    try std.testing.expect(try session.splice(0, 2, 0, 0, "X"));
    try std.testing.expect(try session.splice(0, 1, 3, 0, "Y"));
    try std.testing.expect(try session.splitParagraph(0, 2, 2, 0));
    try std.testing.expect(try session.splice(0, 3, 2, 0, "Z"));
    try expectSaved(&session, &.{ "가<p:tab/>나Y", "charPrIDRef='2'><p:t>X다", "<p:fwSpace/>라Z" });
    try std.testing.expect(try session.mergeParagraph(0, 2));
    try std.testing.expect(try session.mergeParagraph(0, 1));
    try expectSaved(&session, &.{ "charPrIDRef='1'><p:t>가<p:tab/>나Y</p:t>", "charPrIDRef='2'><p:t>X다<p:fwSpace/>라Z</p:t>" });
}

fn linked(comptime object: []const u8) []const u8 {
    return "<p:p id='1' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='1'>" ++ object ++ "<p:t>가</p:t><p:ctrl><p:fieldBegin id='7' type='HYPERLINK' name='' editable='0' dirty='0' zorder='1' fieldid='7'/></p:ctrl><p:t>나다</p:t>" ++
        "<p:ctrl><p:fieldEnd beginIDRef='7' fieldid='7'/></p:ctrl></p:run><p:run charPrIDRef='2'><p:t>라</p:t></p:run></p:p>";
}

test "a new line behind a link takes text and joins in the typed order" {
    for ([_]struct { unit: u32, left: []const u8, right: []const u8, joined: []const u8 }{
        .{ .unit = 3, .left = "fieldEnd", .right = "charPrIDRef='2'><p:t>X라</p:t>", .joined = "charPrIDRef='2'><p:t>X라</p:t>" },
        .{ .unit = 4, .left = "<p:t>라</p:t>", .right = "charPrIDRef='2'><p:t>X</p:t>", .joined = "charPrIDRef='2'><p:t>라X</p:t>" },
    }) |case| {
        var session = try open(linked(""));
        defer session.deinit();
        try std.testing.expect(try session.splitParagraph(0, 1, case.unit, 0));
        try std.testing.expect(try session.splice(0, 2, 0, 0, "X"));
        try expectSaved(&session, &.{ "<p:t>가</p:t>", "<p:t>나다</p:t>", case.left, "</p:p>", case.right });
        try std.testing.expect(try session.mergeParagraph(0, 1));
        try expectSaved(&session, &.{ "<p:t>가</p:t>", "fieldBegin", "<p:t>나다</p:t>", "fieldEnd", case.joined });
    }
}

test "a line with an object and a link splits behind both and joins" {
    var session = try open(linked("<p:line/>"));
    defer session.deinit();
    try std.testing.expect(try session.splitParagraph(0, 1, 5, 0));
    try std.testing.expect(try session.spliceAnchored(0, 2, 0, 0, "X"));
    try expectSaved(&session, &.{ "<p:line/>", "fieldBegin", "fieldEnd", "<p:t>라</p:t>", "</p:p>", "<p:t>X</p:t>" });
    try std.testing.expect(try session.mergeParagraph(0, 1));
    try expectSaved(&session, &.{ "<p:line/>", "<p:t>가</p:t>", "fieldBegin", "fieldEnd", "<p:t>라X</p:t>" });
}

const form = "<p:p id='1' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:ctrl><p:fieldBegin id='7' type='CLICK_HERE' name='본문' editable='1' dirty='0' zorder='1' fieldid='7'/></p:ctrl><p:t>첫 줄</p:t></p:run></p:p>" ++
    "<p:p id='2' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:t>가나다라</p:t></p:run></p:p>" ++
    "<p:p id='3' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:t>앞</p:t><p:line/><p:t>뒤</p:t></p:run></p:p>" ++
    "<p:p id='4' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:t>끝 줄</p:t><p:ctrl><p:fieldEnd beginIDRef='7' fieldid='7'/></p:ctrl></p:run></p:p>";

fn label(session: *editor.Session, paragraph: usize) ![2]u32 {
    const labels = try session.fieldLabels(0, paragraph);
    defer a.free(labels);
    try std.testing.expectEqual(@as(usize, 1), labels.len);
    return .{ labels[0].start, labels[0].end };
}

test "a paragraph inside a form field with an object splits without locking the field" {
    var session = try open(form);
    defer session.deinit();
    const before = try saved(&session);
    defer a.free(before);
    const begin = begin: {
        const labels = try session.fieldLabels(0, 2);
        defer a.free(labels);
        break :begin labels[0].begin_element;
    };
    const object = try label(&session, 3);
    try std.testing.expect(try session.splitParagraph(0, 2, 2, 0));
    // Both parts and every other paragraph of the field stay editable.
    try std.testing.expectEqual([2]u32{ 0, 2 }, try label(&session, 2));
    try std.testing.expectEqual([2]u32{ 0, 2 }, try label(&session, 3));
    try std.testing.expectEqual(object, try label(&session, 4));
    try std.testing.expect(try session.spliceFieldLabel(0, 3, begin, 0, 0, "X"));
    try std.testing.expect(try session.spliceFieldLabel(0, 2, begin, 2, 0, "Y"));
    try expectSaved(&session, &.{ "dirty='1'", "<p:t>가나Y</p:t>", "<p:t>X다라</p:t>", "<p:line/>", "fieldEnd" });
    // The new part splits and joins like any other.
    try std.testing.expect(try session.splitParagraph(0, 3, 3, 0));
    try std.testing.expectEqual([2]u32{ 0, 0 }, try label(&session, 4));
    try std.testing.expect(try session.mergeParagraph(0, 3));
    try std.testing.expect(try session.mergeParagraph(0, 2));
    try std.testing.expectEqual([2]u32{ 0, 6 }, try label(&session, 2));
    try std.testing.expectEqual(object, try label(&session, 3));
    try std.testing.expect(try session.spliceFieldLabel(0, 2, begin, 2, 2, ""));
    try expectSaved(&session, &.{ "<p:t>첫 줄</p:t>", "<p:t>가나다라</p:t>", "<p:t>앞</p:t><p:line/><p:t>뒤</p:t>", "<p:t>끝 줄</p:t>" });
}

test "a paragraph with an object inside a form field splits on either side of the object" {
    for ([_]u32{ 1, 2 }) |unit| {
        var session = try open(form);
        defer session.deinit();
        const before = try saved(&session);
        defer a.free(before);
        const other = try label(&session, 2);
        try std.testing.expect(try session.splitParagraphAnchored(0, 3, unit, 0));
        try std.testing.expectEqual([2]u32{ 0, unit }, try label(&session, 3));
        try std.testing.expectEqual([2]u32{ 0, 3 - unit }, try label(&session, 4));
        try std.testing.expectEqual(other, try label(&session, 2));
        // The text belongs to the field, so the ordinary object edit must not offer it.
        for (3..5) |paragraph| try std.testing.expectError(error.UnsupportedStructuralFieldEdit, session.anchorText(0, paragraph));
        const labels = try session.fieldLabels(0, 4);
        defer a.free(labels);
        try std.testing.expect(try session.spliceFieldLabel(0, 4, labels[0].begin_element, 0, 0, "X"));
        try expectSaved(&session, if (unit == 1) &.{ "<p:t>앞</p:t>", "X", "<p:line/>", "<p:t>뒤</p:t>" } else &.{ "<p:t>앞</p:t><p:line/>", "<p:t>X뒤</p:t>" });
        try std.testing.expect(try session.spliceFieldLabel(0, 4, labels[0].begin_element, 0, 1, ""));
        try std.testing.expect(try session.mergeParagraph(0, 3));
        try std.testing.expectEqual([2]u32{ 0, 3 }, try label(&session, 3));
        try std.testing.expectEqual(other, try label(&session, 2));
        try expectSaved(&session, &.{ "<p:t>앞</p:t><p:line/><p:t>뒤</p:t>", "<p:t>끝 줄</p:t>" });
    }
}

test "column settings in front of a cell or form text do not lock its parts" {
    const columns = "<p:run charPrIDRef='0'><p:ctrl><p:colPr id='' type='NEWSPAPER' layout='LEFT' colCount='1' sameSz='1' sameGap='0'/></p:ctrl></p:run>";
    // The object went to the new line, and the first line takes plain text.
    var plain = try open("<p:p id='1' paraPrIDRef='0' styleIDRef='0'>" ++ columns ++ "<p:run charPrIDRef='0'><p:t>가나</p:t><p:line/></p:run></p:p>");
    defer plain.deinit();
    try std.testing.expect(try plain.splitParagraphAnchored(0, 1, 1, 0));
    try std.testing.expect(try plain.splice(0, 1, 1, 0, "X"));
    try expectSaved(&plain, &.{ "colPr", "<p:t>가X</p:t>", "<p:t>나</p:t><p:line/>" });
    // The same row inside a field that also holds an object.
    var field = try open("<p:p id='1' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:ctrl><p:fieldBegin id='7' type='CLICK_HERE' name='본문' editable='1' dirty='0' zorder='1' fieldid='7'/></p:ctrl><p:line/><p:t>첫 줄</p:t></p:run></p:p>" ++
        "<p:p id='2' paraPrIDRef='0' styleIDRef='0'>" ++ columns ++ "<p:run charPrIDRef='0'><p:t>가나다</p:t></p:run></p:p>" ++
        "<p:p id='3' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:t>끝</p:t><p:ctrl><p:fieldEnd beginIDRef='7' fieldid='7'/></p:ctrl></p:run></p:p>");
    defer field.deinit();
    const labels = try field.fieldLabels(0, 2);
    defer a.free(labels);
    try std.testing.expect(try field.splitParagraph(0, 2, 1, 0));
    try std.testing.expect(try field.spliceFieldLabel(0, 3, labels[0].begin_element, 0, 0, "X"));
    try std.testing.expect(try field.spliceFieldLabel(0, 2, labels[0].begin_element, 0, 0, "Y"));
    try expectSaved(&field, &.{ "colPr", "<p:t>Y가</p:t>", "<p:t>X나다</p:t>" });
    try std.testing.expect(try field.splitParagraph(0, 3, 3, 0));
    try std.testing.expect(try field.spliceFieldLabel(0, 4, labels[0].begin_element, 0, 0, "Z"));
    try expectSaved(&field, &.{ "<p:t>X나다</p:t>", "<p:t>Z</p:t>", "<p:t>끝</p:t>" });
    // Joined again, the row is its source row with other text, and the field stays open.
    try std.testing.expect(try field.mergeParagraph(0, 3));
    try std.testing.expect(try field.mergeParagraph(0, 2));
    try std.testing.expectEqual([2]u32{ 0, 6 }, try label(&field, 2));
    try std.testing.expectEqual([2]u32{ 0, 4 }, try label(&field, 1));
    try expectSaved(&field, &.{ "colPr", "<p:t>Y가X나다Z</p:t>", "<p:t>끝</p:t>" });
}

test "a field inside another keeps its text to itself after a split" {
    var session = try open("<p:p id='1' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:ctrl><p:fieldBegin id='7' type='CLICK_HERE' name='본문' editable='1' dirty='0' zorder='1' fieldid='7'/></p:ctrl><p:ctrl><p:fieldBegin id='8' type='CLICK_HERE' name='공개' editable='1' dirty='0' zorder='2' fieldid='8'/></p:ctrl><p:t>가나다라</p:t><p:ctrl><p:fieldEnd beginIDRef='8' fieldid='8'/></p:ctrl><p:t>밖</p:t></p:run></p:p>" ++
        "<p:p id='2' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:line/><p:t>끝</p:t><p:ctrl><p:fieldEnd beginIDRef='7' fieldid='7'/></p:ctrl></p:run></p:p>");
    defer session.deinit();
    const target = @import("field_label_range_target.zig");
    const labels = try session.fieldLabels(0, 1);
    defer a.free(labels);
    try std.testing.expectEqual(@as(usize, 2), labels.len);
    const outer = labels[0].begin_element;
    const inner = labels[1].begin_element;
    try std.testing.expectEqual(inner, (try target.select(&session, 0, 1, 2, 2)).?.begin_element);
    try std.testing.expectEqual(outer, (try target.select(&session, 0, 1, 5, 5)).?.begin_element);
    try std.testing.expect(try session.splitParagraph(0, 1, 2, 0));
    // The same choice in both parts as before the split.
    try std.testing.expectEqual(inner, (try target.select(&session, 0, 1, 1, 1)).?.begin_element);
    try std.testing.expectEqual(inner, (try target.select(&session, 0, 2, 0, 0)).?.begin_element);
    try std.testing.expectEqual(outer, (try target.select(&session, 0, 2, 3, 3)).?.begin_element);
    try std.testing.expectError(error.ProtectedFieldRange, session.spliceFieldLabel(0, 2, outer, 1, 0, "NO"));
    try std.testing.expect(try session.spliceFieldLabel(0, 2, inner, 0, 0, "X"));
    try std.testing.expect(try session.spliceFieldLabel(0, 2, outer, 4, 0, "Y"));
    try expectSaved(&session, &.{ "<p:t>가나</p:t>", "<p:t>X다라</p:t>", "beginIDRef='8'", "<p:t>밖Y</p:t>", "<p:line/>", "beginIDRef='7'" });
}

const first_line = "<p:p id='1' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:line/><p:ctrl><p:fieldBegin id='7' type='CLICK_HERE' name='본문' editable='1' dirty='0' zorder='1' fieldid='7'/></p:ctrl></p:run><p:run charPrIDRef='1'><p:t>첫 줄이다</p:t></p:run></p:p>" ++
    "<p:p id='2' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:t>끝 줄</p:t><p:ctrl><p:fieldEnd beginIDRef='7' fieldid='7'/></p:ctrl></p:run></p:p>";

test "a form field that never ends keeps only the text behind it" {
    const start = "<p:ctrl><p:fieldBegin id='9' type='CLICK_HERE' name='끝없음' editable='1' dirty='0' fieldid='9'/></p:ctrl>";
    var session = try open("<p:p id='1' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:t>앞 줄</p:t></p:run></p:p>" ++
        "<p:p id='2' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:ctrl><p:fieldBegin id='3' type='CLICK_HERE' name='칸' editable='1' dirty='0' fieldid='3'/></p:ctrl><p:t>칸</p:t><p:ctrl><p:fieldEnd beginIDRef='3' fieldid='3'/></p:ctrl><p:t> 밖</p:t></p:run></p:p>" ++
        "<p:p id='4' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'>" ++ start ++ "<p:t>열린 글</p:t></p:run></p:p><p:p id='5' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:t>뒤 줄</p:t></p:run></p:p>");
    defer session.deinit();
    _ = try session.setCharacterProperties(0, 1, 0, 1, .{ .bold = true });
    _ = try session.splitParagraph(0, 1, 1, 0);
    _ = try session.splice(0, 2, 0, 0, "새 ");
    _ = try session.splitParagraph(0, 3, 3, 0);
    _ = try session.splice(0, 4, 0, 0, "또 ");
    try expectSaved(&session, &.{ "앞", "새  줄", "fieldBegin id='3'", "칸", "fieldEnd beginIDRef='3'", " 밖", "또 ", "fieldBegin id='9'", "열린 글", "뒤 줄" });
    // Nobody can tell where the open field should end.
    for ([_]usize{ 5, 6 }) |paragraph| try std.testing.expectError(error.ProtectedFieldRange, session.splice(0, paragraph, 0, 0, "X"));
    _ = try session.mergeParagraph(0, 3);
    _ = try session.mergeParagraph(0, 1);
    try expectSaved(&session, &.{ "앞", "새  줄", "칸", " 밖", "또 ", "열린 글", "뒤 줄" });
}

test "the first paragraph with column settings and a header splits anywhere and joins" {
    const head = "<p:p id='1' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:ctrl><p:colPr id='' type='NEWSPAPER' layout='LEFT' colCount='1' sameSz='1' sameGap='0'/></p:ctrl>" ++
        "<p:ctrl><p:header id='1' applyPageType='BOTH'><p:subList><p:p id='2' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:t>머리말</p:t></p:run></p:p></p:subList></p:header></p:ctrl>";
    var session = try open(head ++ "<p:t>첫 줄이다</p:t></p:run></p:p>");
    defer session.deinit();
    // The paragraph of the header stays behind the first part.
    for ([_]u32{ 5, 2, 0 }) |unit| {
        errdefer std.debug.print("at {d}\n", .{unit});
        _ = try session.splitParagraph(0, 1, unit, 0);
        _ = try session.splice(0, 3, 0, 0, "새");
        try expectSaved(&session, &.{ "colPr", "<p:header", "머리말", "</p:header>", "</p:p><p:p", "새" });
        _ = try session.splice(0, 3, 0, 1, "");
        _ = try session.mergeParagraphPair(0, 1, 3);
        try expectSaved(&session, &.{ "colPr", "<p:header", "머리말", "</p:header>", "첫 줄이다" });
    }
}

test "a form field that begins behind a table does not hold the cells of the table" {
    var session = try open("<p:p id='1' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'>" ++
        "<p:tbl id='9' rowCnt='1' colCnt='1' borderFillIDRef='1'><p:tr><p:tc borderFillIDRef='1'><p:subList><p:p id='2' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'>" ++
        "<p:ctrl><p:fieldBegin id='3' type='HYPERLINK' name='' editable='0' dirty='0' fieldid='3'/></p:ctrl><p:t>링크</p:t><p:ctrl><p:fieldEnd beginIDRef='3' fieldid='3'/></p:ctrl><p:t> 셀</p:t></p:run></p:p></p:subList>" ++
        "<p:cellAddr colAddr='0' rowAddr='0'/><p:cellSpan colSpan='1' rowSpan='1'/><p:cellSz width='9000' height='1000'/><p:cellMargin left='0' right='0' top='0' bottom='0'/></p:tc></p:tr></p:tbl>" ++
        "<p:ctrl><p:fieldBegin id='4' type='CLICK_HERE' name='' editable='1' dirty='0' fieldid='4'/></p:ctrl><p:t>본문</p:t></p:run></p:p>" ++
        "<p:p id='5' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:t>끝</p:t><p:ctrl><p:fieldEnd beginIDRef='4' fieldid='4'/></p:ctrl></p:run></p:p>");
    defer session.deinit();
    _ = try session.splitParagraph(0, 2, 4, 0);
    _ = try session.splice(0, 3, 0, 0, "새 줄");
    try expectSaved(&session, &.{ "링크", "fieldEnd beginIDRef='3'", " 셀", "새 줄", "</p:tbl>", "fieldBegin id='4'", "본문", "끝" });
    _ = try session.mergeParagraph(0, 2);
    try expectSaved(&session, &.{ "링크", " 셀", "새 줄", "</p:tbl>", "본문", "끝" });
}

test "the first line of a form splits behind its object and field start" {
    for ([_]u32{ 1, 3, 6 }) |unit| {
        var session = try open(first_line);
        defer session.deinit();
        const before = try saved(&session);
        defer a.free(before);
        try std.testing.expectEqual([2]u32{ 1, 6 }, try label(&session, 1));
        const labels = try session.fieldLabels(0, 1);
        defer a.free(labels);
        const begin = labels[0].begin_element;
        // In front of the field start there is nothing the new line could take.
        try std.testing.expectError(error.UnsupportedParagraphControl, session.splitParagraph(0, 1, 0, 0));
        try std.testing.expect(try session.splitParagraph(0, 1, unit, 0));
        try std.testing.expectEqual([2]u32{ 1, unit }, try label(&session, 1));
        try std.testing.expectEqual([2]u32{ 0, 6 - unit }, try label(&session, 2));
        try std.testing.expectEqual([2]u32{ 0, 3 }, try label(&session, 3));
        try std.testing.expect(try session.spliceFieldLabel(0, 2, begin, 0, 0, "X"));
        try std.testing.expect(try session.spliceFieldLabel(0, 1, begin, unit, 0, "Y"));
        // The new line splits and joins like any other.
        try std.testing.expect(try session.splitParagraph(0, 2, 1, 0));
        try std.testing.expect(try session.spliceFieldLabel(0, 3, begin, 0, 0, "Z"));
        const xml = try saved(&session);
        defer a.free(xml);
        for ([_][]const u8{ "<p:line/>", "fieldBegin", "fieldEnd", "dirty='1'" }) |once| try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, once));
        try expectSaved(&session, &.{ "<p:line/>", "fieldBegin", "Y</p:t></p:run></p:p>", "charPrIDRef='1'><p:t>X</p:t>", "charPrIDRef='1'><p:t>Z", "<p:t>끝 줄</p:t>" });
        try std.testing.expect(try session.mergeParagraph(0, 2));
        try std.testing.expect(try session.mergeParagraph(0, 1));
        try std.testing.expectEqual([2]u32{ 1, 9 }, try label(&session, 1));
        try std.testing.expect(try session.spliceFieldLabel(0, 1, begin, unit, 3, ""));
        const after = try saved(&session);
        defer a.free(after);
        const plain = try std.mem.replaceOwned(u8, a, after, "dirty='1'", "dirty='0'");
        defer a.free(plain);
        try std.testing.expectEqualStrings(before, plain);
    }
}

test "both parts of the first line of a form take a character shape" {
    var session = try open(first_line);
    defer session.deinit();
    try std.testing.expect(try session.splitParagraph(0, 1, 3, 0));
    try std.testing.expect(try session.setCharacterFormat(0, 2, 0, 1, 2));
    try expectSaved(&session, &.{ "<p:line/>", "fieldBegin", "<p:t>첫 </p:t>", "charPrIDRef='2'><p:t>줄</p:t>", "<p:t>이다</p:t>" });
    try std.testing.expectEqual([2]u32{ 1, 3 }, try label(&session, 1));
    try std.testing.expectEqual([2]u32{ 0, 3 }, try label(&session, 2));
    try std.testing.expect(try session.setCharacterFormat(0, 1, 1, 2, 2));
    try expectSaved(&session, &.{ "<p:line/>", "fieldBegin", "charPrIDRef='2'><p:t>첫</p:t>", "<p:t> </p:t>", "charPrIDRef='2'><p:t>줄</p:t>", "fieldEnd" });
    try std.testing.expectEqual([2]u32{ 1, 3 }, try label(&session, 1));
}

test "the first line of a form drops its line data when it splits" {
    const lines = "<p:linesegarray><p:lineseg textpos='0' vertpos='0' vertsize='1000' textheight='1000' baseline='850' spacing='600' horzpos='0' horzsize='1000' flags='0'/></p:linesegarray>";
    var session = try open(comptime first_line[0..std.mem.indexOf(u8, first_line, "</p:p>").?] ++ lines ++ first_line[std.mem.indexOf(u8, first_line, "</p:p>").?..]);
    defer session.deinit();
    const before = try saved(&session);
    defer a.free(before);
    try std.testing.expect(try session.splitParagraph(0, 1, 3, 0));
    const split = try saved(&session);
    defer a.free(split);
    try std.testing.expect(std.mem.indexOf(u8, split, "lineseg") == null);
    try std.testing.expect(try session.mergeParagraph(0, 1));
    const after = try saved(&session);
    defer a.free(after);
    try std.testing.expectEqualStrings(before, after);
}

test "joining the parts of a paragraph releases everything on every allocation failure" {
    var session = try open(two_shapes);
    defer session.deinit();
    try std.testing.expect(try session.splitParagraph(0, 1, 5, 0));
    try std.testing.expect(try session.splice(0, 2, 0, 0, "새줄"));
    const section = &session.sections[0];
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(allocator: std.mem.Allocator, tree: *const @import("xml_part_tree.zig").Tree, values: *const @import("paragraph_structure_values.zig").Values) !void {
            var merged = try @import("paragraph_structure_merge.zig").prepare(allocator, tree, values, 0, 1_000_000);
            defer merged.deinit(allocator);
            try std.testing.expectEqual(@as(usize, 1), merged.paragraphs.len);
            try std.testing.expect(merged.paragraphs[0].pieces == null);
        }
    }.run, .{ &section.tree, &section.structure_values.? });
}

test "a new line takes a tab and a line break and splits around them" {
    // Enter, Tab, text and Enter again, as somebody indents each line.
    for ([_]u32{ 0, 1, 2, 3, 4 }) |unit| for ([_]bool{ false, true }) |anchored| {
        var session = try open("<p:p id='1' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='1'><p:t>가나</p:t></p:run></p:p>");
        defer session.deinit();
        try std.testing.expect(try session.splitParagraph(0, 1, 2, 0));
        try std.testing.expect(try session.splice(0, 2, 0, 0, "\t다\n라"));
        // The editor asks for the anchored split wherever a paragraph can hold something inline.
        const split = @import("paragraph_split_session.zig");
        try std.testing.expect(try if (anchored) split.splitAnchored(&session, 0, 2, unit, 0) else split.split(&session, 0, 2, unit, 0));
        try std.testing.expect(try session.splice(0, 3, 0, 0, "\t새"));
        const xml = try saved(&session);
        defer a.free(xml);
        try std.testing.expectEqual(@as(usize, 3), std.mem.count(u8, xml, "<p:p "));
        try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, xml, "tab "));
        try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, "lineBreak"));
        try std.testing.expect(try session.mergeParagraph(0, 2));
        try std.testing.expect(try session.mergeParagraph(0, 1));
        const joined = try saved(&session);
        defer a.free(joined);
        try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, joined, "<p:p "));
        try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, joined, "tab "));
    };
}

test "a new line with another alignment joins the line of an object" {
    var session = try open("<p:p id='1' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='1'><p:t>가</p:t></p:run><p:run charPrIDRef='1'><p:rect/><p:t/></p:run></p:p>");
    defer session.deinit();
    const before = try saved(&session);
    defer a.free(before);
    const split = @import("paragraph_split_session.zig");
    try std.testing.expect(try split.splitAnchored(&session, 0, 1, 2, 0));
    session.sections[0].structure_values.?.paragraphs[1].paragraph_shape_id = 1;
    try std.testing.expect(try session.splice(0, 2, 0, 0, "나"));
    try std.testing.expect(try session.mergeParagraph(0, 1));
    try std.testing.expectEqual(@as(usize, 1), session.sections[0].structure_values.?.paragraphs.len);
    const joined = try saved(&session);
    defer a.free(joined);
    try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, joined, "paraPrIDRef="));
    try std.testing.expect(std.mem.indexOf(u8, joined, "paraPrIDRef='0'") != null);
    try std.testing.expect(std.mem.indexOf(u8, joined, "나") != null);
}
