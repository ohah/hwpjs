//! Drawings, headers and footers created in authored HWPX packages.
const std = @import("std");
const editor = @import("editor_session.zig");
const histories = @import("editor_history.zig");
const api = @import("control_insert.zig");
const owner = @import("note_create_owner.zig");
const values = @import("../model/control_insertion.zig");
const t = std.testing;
const box: values.Box = .{ .width = 8504, .height = 5669, .x = 12000, .y = -40 };
const area: values.Area = .{ .width = 42520, .height = 4252, .pages = .even };
const memo: values.Memo = .{ .length = 1, .author = "검토자", .created = 1776170204841, .offset_minutes = 540 };

fn text(session: *const editor.Session, section: usize, paragraph: usize) ![]u8 {
    return @import("note_body_plain_text.zig").read(session.allocator, session, section, paragraph);
}

fn lifecycle(a: std.mem.Allocator, value: values.Values, section: usize) !void {
    const input = try @import("inline_object_placement_fixture.zig").create(a);
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    const host = session.sections[section].first_paragraph;
    // A memo is about some text.
    if (value.kind == .memo) try t.expect(try history.apply(&session, .{ .kind = .plain, .section = section, .paragraph = host, .start = 0, .deleted = 0, .inserted = "가나다" }));
    var observed = try owner.observe(&session, .{ .section = section, .paragraph = host }, 0, history.revision());
    defer observed.deinit(a);
    const before = try session.save();
    defer a.free(before);
    const none: api.Receipt = .{ .section = 999, .kind = .line, .object_id = 999, .paragraph_id = 999 };
    var receipt = none;
    const request: api.Request = .{ .lease = observed.lease, .target = observed.target(), .value = value, .receipt_out = &receipt };
    const command: histories.Command = .{ .kind = .control_insert, .section = section, .paragraph = request.target.paragraph, .start = 0, .deleted = 0, .inserted = "", .control_insert = &request };
    const count = history.revisionCount();
    const changed = history.apply(&session, command) catch |err| {
        // A failure publishes neither the document nor the receipt.
        try t.expectEqual(count, history.revisionCount());
        try t.expectEqual(none, receipt);
        return err;
    };
    try t.expect(changed);
    try t.expectEqual(section, receipt.section);
    const placed = try api.observe(&session, receipt);
    try t.expectEqual(value.kind.text(), placed.paragraph != null);
    if (placed.paragraph) |paragraph| {
        const empty = try text(&session, section, paragraph.index);
        defer a.free(empty);
        try t.expectEqualStrings("", empty);
        try t.expect(try history.apply(&session, .{ .kind = .plain, .section = section, .paragraph = paragraph.index, .start = 0, .deleted = 0, .inserted = "새 글😀" }));
        const written = try text(&session, section, paragraph.index);
        defer a.free(written);
        try t.expectEqualStrings("새 글😀", written);
        try t.expect(try history.undo(&session));
    }
    const saved = try session.save();
    defer a.free(saved);
    var fresh = try editor.open(a, saved, .{});
    defer fresh.deinit();
    _ = try api.observe(&fresh, receipt);
    try t.expect(try history.undo(&session));
    const undone = try session.save();
    defer a.free(undone);
    try t.expectEqualSlices(u8, before, undone);
    // The place was read before the edit and its undo.
    try t.expectError(error.StaleNoteCreateOwner, history.apply(&session, command));
}

test "HWPX new drawings headers and footers keep one history step and reopen" {
    for ([_]values.Values{
        .{ .kind = .rectangle, .box = box },
        .{ .kind = .ellipse, .box = box },
        .{ .kind = .line, .box = .{ .width = 8504, .height = 0 } },
        .{ .kind = .textbox, .box = .{ .width = 8504, .height = 5669, .in_line = true } },
        .{ .kind = .header, .area = area },
        .{ .kind = .footer, .area = area, .resources = .{ .paragraph = 0, .character = 0, .style = 0 } },
        .{ .kind = .memo, .memo = memo },
    }) |value| for (0..2) |section| try lifecycle(t.allocator, value, section);
}

test "HWPX memos stand around links and inside them but never cut one" {
    const a = t.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "legacy/rust/crates/hwp-core/tests/fixtures/hyperlink.hwpx", a, .limited(4_000_000));
    defer a.free(input);
    // 하이퍼링크 테스트 is the link, and naver.com stands behind it.
    for ([_]struct { unit: u32, length: u32, allowed: bool = true }{
        .{ .unit = 0, .length = 9 },
        .{ .unit = 0, .length = 14 },
        .{ .unit = 2, .length = 3 },
        .{ .unit = 0, .length = 5 },
        .{ .unit = 12, .length = 4 },
        .{ .unit = 5, .length = 6, .allowed = false },
    }) |case| {
        var session = try editor.open(a, input, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();
        const before = try text(&session, 0, 1);
        defer a.free(before);
        var observed = try owner.observe(&session, .{ .section = 0, .paragraph = 1 }, case.unit, history.revision());
        defer observed.deinit(a);
        var receipt: api.Receipt = undefined;
        const request: api.Request = .{ .lease = observed.lease, .target = observed.target(), .value = .{ .kind = .memo, .memo = .{ .length = case.length, .created = 1 } }, .receipt_out = &receipt };
        const command: histories.Command = .{ .kind = .control_insert, .paragraph = request.target.paragraph, .start = case.unit, .deleted = 0, .inserted = "", .control_insert = &request };
        if (!case.allowed) {
            try t.expectError(error.ProtectedFieldRange, history.apply(&session, command));
            continue;
        }
        errdefer std.debug.print("memo at {d}, {d}\n", .{ case.unit, case.length });
        try t.expect(try history.apply(&session, command));
        const after = try text(&session, 0, 1);
        defer a.free(after);
        try t.expectEqualStrings(before, after);
        // The text in both is still text, and one more memo there would hold or cut the first.
        const label = (try @import("field_label_range_target.zig").select(&session, 0, 1, case.unit + 1, case.unit + 1)).?;
        try t.expect(try history.apply(&session, .{ .kind = .field, .begin_element = label.begin_element, .paragraph = 1, .start = case.unit + 1, .deleted = 0, .inserted = "글" }));
        try t.expect(try history.undo(&session));
        var again = try owner.observe(&session, .{ .section = 0, .paragraph = 1 }, case.unit, history.revision());
        defer again.deinit(a);
        const second: api.Request = .{ .lease = again.lease, .target = again.target(), .value = request.value };
        try t.expectError(error.ProtectedFieldRange, history.apply(&session, .{ .kind = .control_insert, .paragraph = second.target.paragraph, .start = case.unit, .deleted = 0, .inserted = "", .control_insert = &second }));
    }
}

/// One edit at the paragraph of a memo, and the text that its paragraphs hold afterwards.
const Around = struct { object: bool = false, edits: []const histories.Command, text: []const []const u8 };

/// A paragraph keeps its memo, with what was just written there, while it changes.
fn aroundMemo(a: std.mem.Allocator, case: Around) !void {
    const input = try @import("inline_object_placement_fixture.zig").create(a);
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    const host = session.sections[0].first_paragraph;
    try t.expect(try history.apply(&session, .{ .kind = .plain, .paragraph = host, .start = 0, .deleted = 0, .inserted = "가나다라" }));
    const shape: values.Values = .{ .kind = .rectangle, .box = .{ .width = 900, .height = 900, .in_line = true } };
    const about: values.Values = .{ .kind = .memo, .memo = .{ .length = 2, .created = memo.created } };
    var receipt: api.Receipt = undefined;
    // The drawing comes before the text, so everything behind it moves by one.
    for ([_]values.Values{ shape, about }, [_]u32{ 0, 1 + @as(u32, @intFromBool(case.object)) }, [_]bool{ case.object, true }) |value, unit, wanted| {
        if (!wanted) continue;
        var observed = try owner.observe(&session, .{ .section = 0, .paragraph = host }, unit, history.revision());
        defer observed.deinit(a);
        const request: api.Request = .{ .lease = observed.lease, .target = observed.target(), .value = value, .receipt_out = &receipt };
        try t.expect(try history.apply(&session, .{ .kind = .control_insert, .paragraph = request.target.paragraph, .start = unit, .deleted = 0, .inserted = "", .control_insert = &request }));
    }
    try t.expect(try history.apply(&session, .{ .kind = .plain, .paragraph = (try api.observe(&session, receipt)).paragraph.?.index, .start = 0, .deleted = 0, .inserted = "메모" }));
    const before = try session.save();
    defer a.free(before);
    for (case.edits) |edit| {
        var wanted = edit;
        // Text inside a memo is the label of its field.
        if (edit.kind == .field) wanted.begin_element = (try @import("field_label_range_target.zig").select(&session, 0, edit.paragraph, edit.start, edit.start) orelse return error.MissingLabel).begin_element;
        // Text beside an object has a command of its own.
        if (case.object and edit.kind == .plain and edit.paragraph != host and !try session.canEdit(0, edit.paragraph)) {
            a.free(try session.anchorText(0, edit.paragraph));
            wanted.kind = .anchored;
        }
        try t.expect(try history.apply(&session, wanted));
    }
    const saved = try session.save();
    defer a.free(saved);
    var fresh = try editor.open(a, saved, .{});
    defer fresh.deinit();
    const placed = (try api.observe(&fresh, receipt)).paragraph.?.index;
    const kept = try text(&fresh, 0, placed);
    defer a.free(kept);
    try t.expectEqualStrings("메모", kept);
    var paragraph = host;
    for (case.text) |expected| {
        if (paragraph == placed) paragraph += 1;
        const value = try text(&fresh, 0, paragraph);
        defer a.free(value);
        try t.expectEqualStrings(expected, value);
        paragraph += 1;
    }
    for (case.edits) |_| try t.expect(try history.undo(&session));
    const undone = try session.save();
    defer a.free(undone);
    try t.expectEqualSlices(u8, before, undone);
}

test "HWPX paragraphs keep a memo while lines and shapes change" {
    const bold: histories.Command = .{ .kind = .character_properties, .paragraph = 1, .start = 0, .deleted = 2, .inserted = "", .character_properties = .{ .bold = true } };
    const italic: histories.Command = .{ .kind = .character_properties, .paragraph = 1, .start = 2, .deleted = 2, .inserted = "", .character_properties = .{ .italic = true } };
    const Split = struct {
        fn at(unit: u32) histories.Command {
            return .{ .kind = .split, .paragraph = 1, .start = unit, .deleted = 0, .inserted = "" };
        }
    };
    const below: histories.Command = .{ .kind = .plain, .paragraph = 2, .start = 0, .deleted = 0, .inserted = "끝" };
    const more: histories.Command = .{ .kind = .plain, .paragraph = 1, .start = 5, .deleted = 0, .inserted = "더" };
    const Inside = struct {
        fn at(paragraph: usize, unit: u32) histories.Command {
            return .{ .kind = .field, .paragraph = paragraph, .start = unit, .deleted = 0, .inserted = "속" };
        }
    };
    const join: histories.Command = .{ .kind = .merge, .paragraph = 1, .right_paragraph = 2, .start = 0, .deleted = 0, .inserted = "" };
    for ([_]Around{
        .{ .edits = &.{Split.at(0)}, .text = &.{ "", "가나다라" } },
        .{ .edits = &.{Split.at(1)}, .text = &.{ "가", "나다라" } },
        .{ .edits = &.{Split.at(2)}, .text = &.{ "가나", "다라" } },
        .{ .edits = &.{Split.at(3)}, .text = &.{ "가나다", "라" } },
        .{ .edits = &.{Split.at(4)}, .text = &.{ "가나다라", "" } },
        .{ .edits = &.{bold}, .text = &.{"가나다라"} },
        .{ .edits = &.{ bold, Split.at(4) }, .text = &.{ "가나다라", "" } },
        .{ .edits = &.{ Split.at(4), join }, .text = &.{"가나다라"} },
        .{ .edits = &.{ Split.at(3), join }, .text = &.{"가나다라"} },
        .{ .edits = &.{ Split.at(3), below, join }, .text = &.{"가나다끝라"} },
        .{ .edits = &.{ Split.at(4), below, join }, .text = &.{"가나다라끝"} },
        .{ .edits = &.{ Split.at(0), below, join }, .text = &.{"끝가나다라"} },
        .{ .object = true, .edits = &.{ Split.at(5), below, join }, .text = &.{"가나다라끝"} },
        .{ .object = true, .edits = &.{ Split.at(5), below, join, more }, .text = &.{"가나다라더끝"} },
        .{ .object = true, .edits = &.{ Split.at(5), more }, .text = &.{ "가나다라더", "" } },
        .{ .edits = &.{ Split.at(4), bold }, .text = &.{ "가나다라", "" } },
        .{ .edits = &.{ Split.at(4), bold, join, italic }, .text = &.{"가나다라"} },
        .{ .object = true, .edits = &.{Split.at(5)}, .text = &.{ "가나다라", "" } },
        .{ .object = true, .edits = &.{Split.at(4)}, .text = &.{ "가나다", "라" } },
        .{ .object = true, .edits = &.{ Split.at(5), below }, .text = &.{ "가나다라", "끝" } },
        .{ .edits = &.{ Split.at(4), below }, .text = &.{ "가나다라", "끝" } },
        .{ .object = true, .edits = &.{ Split.at(5), join }, .text = &.{"가나다라"} },
        .{ .object = true, .edits = &.{ Split.at(4), italic }, .text = &.{ "가나다", "라" } },
        .{ .object = true, .edits = &.{italic}, .text = &.{"가나다라"} },
        .{ .edits = &.{Inside.at(1, 2)}, .text = &.{"가나속다라"} },
        .{ .edits = &.{ Split.at(4), Inside.at(1, 2) }, .text = &.{ "가나속다라", "" } },
        .{ .edits = &.{ Split.at(0), Inside.at(2, 1) }, .text = &.{ "", "가속나다라" } },
        .{ .edits = &.{ Split.at(2), Inside.at(2, 0) }, .text = &.{ "가나", "속다라" } },
        .{ .edits = &.{ Split.at(2), Inside.at(1, 2) }, .text = &.{ "가나속", "다라" } },
        .{ .edits = &.{ Split.at(2), Inside.at(2, 0), join }, .text = &.{"가나속다라"} },
        .{ .edits = &.{ bold, Inside.at(1, 2) }, .text = &.{"가나속다라"} },
        .{ .edits = &.{ bold, Split.at(4), Inside.at(1, 2), italic }, .text = &.{ "가나속다라", "" } },
        .{ .object = true, .edits = &.{ Split.at(5), Inside.at(1, 3) }, .text = &.{ "가나속다라", "" } },
    }, 0..) |case, index| aroundMemo(t.allocator, case) catch |err| {
        std.debug.print("case {d}\n", .{index});
        return err;
    };
}

test "HWPX new text box allocation failures publish no document or receipt" {
    try @import("../testing/allocation_failures.zig").check(lifecycle, .{ values.Values{ .kind = .textbox, .box = box }, @as(usize, 0) });
}

test "HWPX new control fragments keep the shape of saved files" {
    const a = t.allocator;
    const xml = @import("control_insert_xml.zig");
    const id: xml.Identity = .{ .object = 7, .instance = 8, .paragraph = 9, .z_order = 3 };
    const Case = struct { value: values.Values, parts: []const []const u8 };
    for ([_]Case{
        // The first axis of an ellipse points up and the second to the right.
        .{ .value = .{ .kind = .ellipse, .box = .{ .width = 88, .height = 84 } }, .parts = &.{ "<hc:center x=\"44\" y=\"42\"/><hc:ax1 x=\"44\" y=\"0\"/><hc:ax2 x=\"88\" y=\"42\"/>", "<hp:orgSz width=\"88\" height=\"84\"/><hp:curSz width=\"0\" height=\"0\"/>", "vertRelTo=\"PAPER\"" } },
        // A level line is a 100 by 100 diagonal scaled flat.
        .{ .value = .{ .kind = .line, .box = .{ .width = 10264, .height = 0 } }, .parts = &.{ "<hp:orgSz width=\"100\" height=\"100\"/><hp:curSz width=\"10264\" height=\"0\"/>", "<hc:scaMatrix e1=\"102.64\" e2=\"0\" e3=\"0\" e4=\"0\" e5=\"0\" e6=\"0\"/>", "<hc:startPt x=\"0\" y=\"0\"/><hc:endPt x=\"100\" y=\"100\"/>", "<hp:sz width=\"10264\" widthRelTo=\"ABSOLUTE\" height=\"0\"" } },
        .{ .value = .{ .kind = .line, .box = .{ .width = 10, .height = 20, .rising = true } }, .parts = &.{"<hc:startPt x=\"0\" y=\"20\"/><hc:endPt x=\"10\" y=\"0\"/>"} },
        .{ .value = .{ .kind = .footer, .area = area, .resources = .{ .paragraph = 11, .character = 2, .style = 10 } }, .parts = &.{ "<hp:footer id=\"7\" applyPageType=\"EVEN\">", "vertAlign=\"BOTTOM\"", "textWidth=\"42520\" textHeight=\"4252\"", "<hp:p id=\"9\" paraPrIDRef=\"11\" styleIDRef=\"10\"", "<hp:run charPrIDRef=\"2\"><hp:t></hp:t></hp:run>" } },
    }) |case| {
        const bytes = try xml.create(a, case.value, id, 65536);
        defer a.free(bytes);
        for (case.parts) |part| t.expect(std.mem.indexOf(u8, bytes, part) != null) catch |err| {
            std.debug.print("missing {s}\nin {s}\n", .{ part, bytes });
            return err;
        };
        try t.expectError(error.LimitExceeded, xml.create(a, case.value, id, bytes.len - 1));
    }
    try t.expectError(error.MissingControlInsertStyle, xml.create(a, .{ .kind = .header, .area = area }, id, 65536));
}

test "HWPX new text takes the style Hancom Office gives it" {
    const a = t.allocator;
    const source = "<h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head'><h:styles>" ++
        "<h:style id='3' type='CHAR' name='머리말' paraPrIDRef='0' charPrIDRef='9'/>" ++
        "<h:style id='0' type='PARA' name='바탕글' engName='Normal' paraPrIDRef='1' charPrIDRef='2'/>" ++
        "<h:style id='10' type='PARA' name='Kopf' engName='Header' paraPrIDRef='11' charPrIDRef='12'/>" ++
        "</h:styles></h:head>";
    var tree = try @import("xml_part_tree.zig").parse(a, source, .header, null, 0, .{});
    defer tree.deinit(a);
    const read = @import("control_style_resources.zig").read;
    try t.expectEqual(values.Resources{ .paragraph = 11, .character = 12, .style = 10 }, try read(a, &tree, .footer));
    try t.expectEqual(values.Resources{ .paragraph = 1, .character = 2, .style = 0 }, try read(a, &tree, .textbox));
}

test "HWPX a line typed in front of a link joins it without entering the link" {
    const a = t.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "legacy/rust/crates/hwp-core/tests/fixtures/hyperlink.hwpx", a, .limited(4_000_000));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    try t.expect(try history.apply(&session, .{ .kind = .split, .paragraph = 1, .start = 0, .deleted = 0, .inserted = "" }));
    try t.expect(try history.apply(&session, .{ .kind = .plain, .paragraph = 1, .start = 0, .deleted = 0, .inserted = "앞" }));
    const parts = try session.save();
    defer a.free(parts);
    const join: histories.Command = .{ .kind = .merge, .paragraph = 1, .start = 0, .deleted = 0, .inserted = "" };
    try t.expect(try history.apply(&session, join));
    const joined = try text(&session, 0, 1);
    defer a.free(joined);
    try t.expect(std.mem.startsWith(u8, joined, "앞하이퍼링크"));
    const labels = try session.fieldLabels(0, 1);
    defer a.free(labels);
    try t.expectEqual(@as(usize, 1), labels.len);
    try t.expectEqual(@as(usize, 1), labels[0].start);
    try t.expect(try history.undo(&session));
    const again = try session.save();
    defer a.free(again);
    try t.expectEqualSlices(u8, parts, again);
    try t.expect(try history.redo(&session));
}
