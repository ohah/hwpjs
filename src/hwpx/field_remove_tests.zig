//! Memos and links that go while the text they were about stays.
const std = @import("std");
const editor = @import("editor_session.zig");
const histories = @import("editor_history.zig");
const control = @import("control_insert.zig");
const remove = @import("field_remove.zig");
const model = @import("../model/field_removal.zig");
const uri = @import("document_xml.zig").paragraph_uri;
const t = std.testing;

const Open = struct {
    session: editor.Session,
    history: histories.History,

    fn init(self: *Open, a: std.mem.Allocator, input: []const u8) !void {
        self.session = try editor.open(a, input, .{});
        errdefer self.session.deinit();
        self.session.history_delta_managed = true;
        self.history = try histories.History.initV2(&self.session, .{});
    }
    fn deinit(self: *Open) void {
        self.history.deinit();
        self.session.deinit();
    }
    fn apply(self: *Open, command: histories.Command) !void {
        try t.expect(try self.history.apply(&self.session, command));
    }
    fn take(self: *Open, kind: model.Kind, paragraph: usize, unit: u32) !model.Place {
        var place: model.Place = undefined;
        const begin = try remove.find(&self.session, kind, 0, paragraph, unit, unit);
        try self.apply(.{ .kind = .field_remove, .begin_element = begin, .field_place = &place, .paragraph = paragraph, .start = 0, .deleted = 0, .inserted = "" });
        return place;
    }
    /// Every paragraph of the document as it opens again, and how many fields begin in it.
    fn expect(self: *Open, a: std.mem.Allocator, texts: []const []const u8, fields: usize) !void {
        const saved = try self.session.save();
        defer a.free(saved);
        var fresh = try editor.open(a, saved, .{});
        defer fresh.deinit();
        const rows = try @import("paragraph_text_snapshot.zig").read(a, &fresh, 0);
        defer @import("paragraph_text_snapshot.zig").free(a, rows);
        for (texts, rows[0..texts.len]) |text, row| try t.expectEqualStrings(text, row.text);
        var count: usize = 0;
        for (fresh.sections[0].tree.elements) |element| count += @intFromBool(element.is(uri, "fieldBegin"));
        try t.expectEqual(fields, count);
    }
};

fn memo(a: std.mem.Allocator, split: bool) !void {
    const input = try @import("inline_object_placement_fixture.zig").create(a);
    defer a.free(input);
    var open: Open = undefined;
    try open.init(a, input);
    defer open.deinit();
    const host = open.session.sections[0].first_paragraph;
    try open.apply(.{ .kind = .plain, .paragraph = host, .start = 0, .deleted = 0, .inserted = "가나다라" });
    var observed = try @import("note_create_owner.zig").observe(&open.session, .{ .section = 0, .paragraph = host }, 1, open.history.revision());
    defer observed.deinit(a);
    var receipt: control.Receipt = undefined;
    const request: control.Request = .{ .lease = observed.lease, .target = observed.target(), .value = .{ .kind = .memo, .memo = .{ .length = 2, .author = "김 & 이", .created = 1 } }, .receipt_out = &receipt };
    try open.apply(.{ .kind = .control_insert, .paragraph = request.target.paragraph, .start = 1, .deleted = 0, .inserted = "", .control_insert = &request });
    // The edits that are not in the source yet have to stay.
    const own = (try control.observe(&open.session, receipt)).paragraph.?.index;
    try open.apply(.{ .kind = .plain, .paragraph = own, .start = 0, .deleted = 0, .inserted = "메모" });
    if (split) try open.apply(.{ .kind = .split, .paragraph = host, .start = 2, .deleted = 0, .inserted = "" });
    const flows = try @import("paragraph_flow_snapshot.zig").read(a, &open.session, 0);
    defer @import("paragraph_flow_snapshot.zig").free(a, flows);
    const context = flows[(if (split) own + 1 else own) - host].memo_context.?;
    try t.expectEqualStrings("김 & 이", context.writer.?.name());
    try t.expectEqual(@as(?u64, 1), context.writer.?.created);
    const text = context.text.?;
    try t.expectEqual(@import("memo_text_ranges.zig").Range{
        .start = .{ .paragraph = host, .unit = 1 },
        .end = if (split) .{ .paragraph = host + 1, .unit = 1 } else .{ .paragraph = host, .unit = 3 },
    }, text);
    const before = try open.session.save();
    defer a.free(before);
    const place = try open.take(.memo, if (split) own + 1 else own, 0);
    try t.expectEqual(model.Place{ .section = 0, .paragraph = host, .unit = 1 }, place);
    if (split) try open.expect(a, &.{ "가나", "다라" }, 0) else try open.expect(a, &.{"가나다라"}, 0);
    try t.expect(try open.history.undo(&open.session));
    const undone = try open.session.save();
    defer a.free(undone);
    try t.expectEqualSlices(u8, before, undone);
}

fn header(a: std.mem.Allocator) !void {
    const input = try @import("inline_object_placement_fixture.zig").create(a);
    defer a.free(input);
    var open: Open = undefined;
    try open.init(a, input);
    defer open.deinit();
    const host = open.session.sections[0].first_paragraph;
    try open.apply(.{ .kind = .plain, .paragraph = host, .start = 0, .deleted = 0, .inserted = "가나다라" });
    var own: [2]usize = undefined;
    for ([_]@import("../model/control_insertion.zig").Kind{ .header, .footer }, &own) |kind, *paragraph| {
        var observed = try @import("note_create_owner.zig").observe(&open.session, .{ .section = 0, .paragraph = host }, 2, open.history.revision());
        defer observed.deinit(a);
        var receipt: control.Receipt = undefined;
        const request: control.Request = .{ .lease = observed.lease, .target = observed.target(), .value = .{ .kind = kind, .area = .{ .width = 42520, .height = 4252, .pages = .odd } }, .receipt_out = &receipt };
        try open.apply(.{ .kind = .control_insert, .paragraph = request.target.paragraph, .start = 2, .deleted = 0, .inserted = "", .control_insert = &request });
        paragraph.* = (try control.observe(&open.session, receipt)).paragraph.?.index;
    }
    // The footer was put in front of the header, at the same place of the text.
    if (own[0] == own[1]) own[0] += 1;
    try open.apply(.{ .kind = .plain, .paragraph = own[0], .start = 0, .deleted = 0, .inserted = "머리말" });
    try open.apply(.{ .kind = .plain, .paragraph = own[1], .start = 0, .deleted = 0, .inserted = "꼬리말" });
    const before = try open.session.save();
    defer a.free(before);
    if (remove.find(&open.session, .page_area, 0, host, 0, 0)) |_| return error.TestUnexpectedResult else |err| if (err != error.FieldNotFound) return err;
    try t.expectEqual(model.Place{ .section = 0, .paragraph = host, .unit = 2 }, try open.take(.page_area, own[0], 0));
    try open.expect(a, &.{ "가나다라", "꼬리말" }, 0);
    try t.expect(try open.history.undo(&open.session));
    const undone = try open.session.save();
    defer a.free(undone);
    try t.expectEqualSlices(u8, before, undone);
    try t.expectEqual(model.Place{ .section = 0, .paragraph = host, .unit = 2 }, try open.take(.page_area, own[1], 0));
    try open.expect(a, &.{ "가나다라", "머리말" }, 0);
}

test "HWPX removing a header or footer leaves the other one and the text" {
    try header(t.allocator);
}

test "HWPX removing a header leaves nothing behind when memory runs out" {
    try @import("../testing/allocation_failures.zig").check(header, .{});
}

test "HWPX removing a memo keeps the text it was about" {
    try memo(t.allocator, false);
    try memo(t.allocator, true);
}

test "HWPX removing a memo leaves nothing behind when memory runs out" {
    try @import("../testing/allocation_failures.zig").check(memo, .{false});
}

test "HWPX removing a link keeps its text and the other links" {
    const a = t.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "legacy/rust/crates/hwp-core/tests/fixtures/hyperlink.hwpx", a, .limited(4_000_000));
    defer a.free(input);
    var open: Open = undefined;
    try open.init(a, input);
    defer open.deinit();
    const tree = &open.session.sections[0].tree;
    var fields: usize = 0;
    for (tree.elements) |element| fields += @intFromBool(element.is(uri, "fieldBegin"));
    const rows = try @import("paragraph_text_snapshot.zig").read(a, &open.session, 0);
    defer @import("paragraph_text_snapshot.zig").free(a, rows);
    var texts: std.ArrayList([]const u8) = .empty;
    defer texts.deinit(a);
    for (rows) |row| try texts.append(a, row.text);
    try t.expectError(error.FieldNotFound, remove.find(&open.session, .memo, 0, 1, 0, 0));
    const labels = try open.session.fieldLabels(0, 1);
    defer a.free(labels);
    const place = try open.take(.hyperlink, 1, labels[0].start + 1);
    try t.expectEqual(model.Place{ .section = 0, .paragraph = 1, .unit = labels[0].start }, place);
    try open.expect(a, texts.items, fields - 1);
    try t.expect(try open.history.undo(&open.session));
    try open.expect(a, texts.items, fields);
}
