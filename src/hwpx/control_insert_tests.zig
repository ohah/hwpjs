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
    }) |value| for (0..2) |section| try lifecycle(t.allocator, value, section);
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
