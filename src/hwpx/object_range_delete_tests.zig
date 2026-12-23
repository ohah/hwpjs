//! Replacing a range that holds notes, objects and fields, on a small package.
const std = @import("std");
const editor = @import("editor_session.zig");
const fixture = @import("test_package_fixture.zig");
const subject = @import("object_range_delete.zig");
const Range = subject.Range;
const uri = @import("document_xml.zig").paragraph_uri;

const opening = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'>";
const ending = "</s:sec>";
fn note(comptime number: []const u8, comptime text: []const u8) []const u8 {
    return "<p:ctrl><p:footNote number='" ++ number ++ "' instId='1" ++ number ++ "'><p:subList><p:p id='2" ++ number ++ "'><p:run charPrIDRef='0'><p:ctrl><p:autoNum num='" ++ number ++ "' numType='FOOTNOTE'><p:autoNumFormat type='DIGIT' suffixChar=')'/></p:autoNum></p:ctrl><p:t>" ++ text ++ "</p:t></p:run></p:p></p:subList></p:footNote></p:ctrl>";
}
const notes = opening ++ "<p:p id='1'><p:run charPrIDRef='0'><p:t>가</p:t>" ++ note("1", "첫") ++ "<p:t>나</p:t></p:run><p:linesegarray/></p:p>" ++
    "<p:p id='3'><p:run charPrIDRef='0'><p:t>다</p:t>" ++ note("2", "둘") ++ "<p:t>라</p:t></p:run></p:p>" ++ ending;

fn package(a: std.mem.Allocator, section: []const u8) ![]u8 {
    return fixture.storedZip(a, &.{
        .{ .name = "mimetype", .data = @import("package.zig").mime },
        .{ .name = "META-INF/container.xml", .data = fixture.package_container },
        .{ .name = "Contents/content.hpf", .data = "<o:package xmlns:o='http://www.idpf.org/2007/opf/'><o:manifest><o:item id='h' href='Contents/header.xml' media-type='application/xml'/><o:item id='s' href='Contents/section0.xml' media-type='application/xml'/></o:manifest><o:spine><o:itemref idref='h'/><o:itemref idref='s'/></o:spine></o:package>" },
        .{ .name = "Contents/header.xml", .data = "<h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head' secCnt='1'/>" },
        .{ .name = "Contents/section0.xml", .data = section },
    });
}
fn expectTexts(session: *const editor.Session, texts: []const []const u8) !void {
    try std.testing.expectEqual(texts.len, session.sections[0].last_paragraph);
    for (texts, 1..) |expected, paragraph| {
        const text = try session.anchorText(0, paragraph);
        defer session.allocator.free(text);
        try std.testing.expectEqualStrings(expected, text);
    }
}
fn expectResult(a: std.mem.Allocator, section: []const u8, ranges: []const Range, text: []const u8, texts: []const []const u8) !void {
    const bytes = try package(a, section);
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    var candidate = try subject.prepare(a, &session, bytes, ranges, text, &.{}, 1_000_000);
    defer candidate.deinit();
    try expectTexts(&candidate, texts);
    const saved = try session.save();
    defer a.free(saved);
    try std.testing.expectEqualSlices(u8, bytes, saved);
}
fn expectRefusal(expected: anyerror, section: []const u8, ranges: []const Range) !void {
    const a = std.testing.allocator;
    const bytes = try package(a, section);
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    try std.testing.expectError(expected, subject.prepare(a, &session, bytes, ranges, "", &.{}, 1_000_000));
}

test "object range deletion removes a note, joins the paragraphs and closes the numbers" {
    const a = std.testing.allocator;
    const bytes = try package(a, notes);
    defer a.free(bytes);
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(allocator: std.mem.Allocator, input: []const u8) !void {
            var session = try editor.open(allocator, input, .{});
            defer session.deinit();
            const ranges = [_]Range{ .{ .section = 0, .paragraph = 1, .start = 1, .end = 3 }, .{ .section = 0, .paragraph = 3, .start = 0, .end = 1 } };
            var candidate = try subject.prepare(allocator, &session, input, &ranges, "새😀", &.{}, 1_000_000);
            defer candidate.deinit();
            try expectTexts(&candidate, &.{ "가새😀\u{fffc}라", "\u{fffc}둘" });
            const tree = &candidate.sections[0].tree;
            var numbers: usize = 0;
            for (tree.elements, 0..) |element, node| {
                if (element.is(uri, "linesegarray")) return error.StoredLinesStayed;
                const name: []const u8 = if (element.is(uri, "footNote")) "number" else if (element.is(uri, "autoNum")) "num" else continue;
                const value = (try tree.attributeValue(allocator, node, "", name)).?;
                const text = try value.toUtf8(allocator, 16);
                defer allocator.free(text);
                try std.testing.expectEqualStrings("1", text);
                numbers += 1;
            }
            try std.testing.expectEqual(@as(usize, 2), numbers);
        }
    }.run, .{bytes});
}

test "object range deletion keeps the number of a note in front of the new text" {
    try expectResult(std.testing.allocator, notes, &.{.{ .section = 0, .paragraph = 2, .start = 0, .end = 2 }}, "말", &.{ "가\u{fffc}나", "\u{fffc}말", "다\u{fffc}라", "\u{fffc}둘" });
    const a = std.testing.allocator;
    const bytes = try package(a, notes);
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    try std.testing.expectEqual(@as(u32, 1), try subject.caret(a, &session, &.{.{ .section = 0, .paragraph = 2, .start = 0, .end = 2 }}));
    try std.testing.expectEqual(@as(u32, 1), try subject.caret(a, &session, &.{.{ .section = 0, .paragraph = 1, .start = 1, .end = 3 }}));
    try std.testing.expect(try subject.holdsObject(a, &session, .{ .section = 0, .paragraph = 1, .start = 1, .end = 2 }));
    try std.testing.expect(!try subject.holdsObject(a, &session, .{ .section = 0, .paragraph = 1, .start = 2, .end = 3 }));
}

test "object range deletion takes a whole field and refuses one end of it" {
    const field = opening ++ "<p:p id='1'><p:run charPrIDRef='0'><p:t>앞</p:t><p:ctrl><p:fieldBegin id='7' type='CLICK_HERE' name='' editable='1' dirty='0'/></p:ctrl><p:t>안쪽</p:t><p:ctrl><p:fieldEnd beginIDRef='7'/></p:ctrl><p:t>뒤</p:t></p:run></p:p><p:p id='2'><p:run charPrIDRef='0'><p:t>끝</p:t></p:run></p:p>" ++ ending;
    try expectResult(std.testing.allocator, field, &.{.{ .section = 0, .paragraph = 1, .start = 0, .end = 4 }}, "", &.{ "", "끝" });
    try expectResult(std.testing.allocator, field, &.{ .{ .section = 0, .paragraph = 1, .start = 1, .end = 4 }, .{ .section = 0, .paragraph = 2, .start = 0, .end = 0 } }, "가", &.{"앞가끝"});
    try expectRefusal(error.RangeCrossesField, field, &.{.{ .section = 0, .paragraph = 1, .start = 0, .end = 2 }});
    try expectRefusal(error.RangeCrossesField, field, &.{ .{ .section = 0, .paragraph = 1, .start = 2, .end = 4 }, .{ .section = 0, .paragraph = 2, .start = 0, .end = 0 } });
}

test "object range deletion refuses paragraphs that it cannot join" {
    const section = opening ++ "<p:p id='1'><p:run charPrIDRef='0'><p:t>가</p:t></p:run></p:p><p:p id='2'><p:run charPrIDRef='0'><p:secPr/><p:t>나</p:t></p:run></p:p>" ++ ending;
    try expectRefusal(error.UnsupportedSectionAnchorRelocation, section, &.{ .{ .section = 0, .paragraph = 1, .start = 0, .end = 1 }, .{ .section = 0, .paragraph = 2, .start = 0, .end = 1 } });
    // The text of a note is not part of the paragraph that holds it.
    try expectRefusal(error.ParagraphOwnerMismatch, notes, &.{ .{ .section = 0, .paragraph = 1, .start = 0, .end = 3 }, .{ .section = 0, .paragraph = 2, .start = 0, .end = 1 } });
    try expectRefusal(error.InvalidTextPosition, notes, &.{ .{ .section = 0, .paragraph = 1, .start = 0, .end = 1 }, .{ .section = 0, .paragraph = 3, .start = 0, .end = 1 } });
}

test "object range deletion puts new lines after a header that stays" {
    const a = std.testing.allocator;
    const section = opening ++ "<p:p id='1'><p:run charPrIDRef='0'><p:t>가</p:t>" ++ comptime note("1", "첫") ++ "<p:ctrl><p:pageHiding hideHeader='1' hideFooter='0' hideMasterPage='0' hideBorder='0' hideFill='0' hidePageNum='0'/></p:ctrl><p:t>나</p:t></p:run></p:p>" ++ ending;
    const bytes = try package(a, section);
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    const following = [_]@import("editor_history.zig").Command{.{ .kind = .split_anchored, .paragraph = 1, .start = 2, .deleted = 0, .inserted = "" }};
    var candidate = try subject.prepare(a, &session, bytes, &.{.{ .section = 0, .paragraph = 1, .start = 1, .end = 2 }}, "하둘", &following, 1_000_000);
    defer candidate.deinit();
    try expectTexts(&candidate, &.{ "가하", "둘나" });
    const tree = &candidate.sections[0].tree;
    const hiding = for (tree.elements, 0..) |element, node| {
        if (element.is(uri, "pageHiding")) break node;
    } else return error.SettingLost;
    const owner = (try @import("paragraph_site_owner.zig").optionalAncestor(tree, hiding)).?;
    const first = for (tree.elements, 0..) |element, node| {
        if (element.is(uri, "p")) break node;
    } else unreachable;
    try std.testing.expectEqual(first, owner);
}
