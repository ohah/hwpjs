//! Unsaved typing must not change what a cell edit writes. Every case compares
//! the live result with the same edit after saving and opening the file again.
const std = @import("std");
const t = std.testing;
const a = t.allocator;
const edit = @import("hwp5/edit/style_preservation.zig");
const Session = edit.Session;
const History = @import("hwp5/edit/history_v2.zig").History;
const Source = @import("hwp5/text_source.zig").Source;
const png = @embedFile("testing/fixtures/image-source-crop/own-quadrants.png");

const Pending = enum { body_text, cell_text, new_cell_text, bold, body_and_cells };
const Action = enum { insert_picture, delete_picture, delete_table };

const Open = struct {
    session: *Session,
    history: *History,

    fn init(allocator: std.mem.Allocator, bytes: []const u8) !Open {
        const session = try Session.open(allocator, bytes);
        errdefer session.close();
        session.enableHistoryDelta();
        return .{ .session = session, .history = try History.create(allocator, session, .{}) };
    }
    fn deinit(self: Open) void {
        self.history.deinit();
        self.session.close();
    }
    fn apply(self: Open, command: edit.Command) !void {
        try t.expect(try self.history.applyBatch(self.session, &.{command}));
    }
    fn save(self: Open) ![]u8 {
        return (try self.session.save(a, .{ .allow_stale_layout = true })).bytes;
    }
    fn expectSaved(self: Open, expected: []const u8) !void {
        const actual = try self.save();
        defer a.free(actual);
        try t.expectEqualSlices(u8, expected, actual);
    }
};

fn typeText(o: Open, paragraph: usize, unit: u32, text: []const u8) !void {
    try o.apply(.{ .splice_text = .{ .section = 0, .paragraph = paragraph, .start_unit = unit, .end_unit = unit, .utf8 = text } });
}

/// Returns the number of history entries.
fn change(o: Open, pending: Pending) !usize {
    switch (pending) {
        // Section, column and table controls occupy 24 units.
        .body_text => try typeText(o, 0, 24, "본문 😀"),
        .cell_text => try typeText(o, 1, 0, "앞 "),
        // An empty paragraph has no text record, so later record numbers move.
        .new_cell_text => try typeText(o, 2, 0, "새 글자"),
        .bold => try o.apply(.{ .set_character_properties = .{ .section = 0, .paragraph = 1, .start_unit = 0, .end_unit = 2, .properties = .{ .bold = true } } }),
        .body_and_cells => {
            for ([_]Pending{ .new_cell_text, .body_text, .cell_text }) |part| _ = try change(o, part);
            return 3;
        },
    }
    return 1;
}

fn insertion(o: Open, paragraph: usize, text: []const u8) !edit.Command {
    const p = try o.session.paragraph(0, paragraph);
    return .{ .insert_image = .{
        .target = .{ .section = 0, .binding = try o.session.historyTicket(), .anchor = .{ .host = .{ .original_node = p.source_node.? }, .unit = 0 } },
        .expected_text_utf16le = text,
        .image = png,
        .box = .{ .width = 1200, .height = 900 },
    } };
}

fn prepare(o: Open, action: Action) !edit.Command {
    switch (action) {
        .insert_picture => return insertion(o, 5, "\r\x00"),
        .delete_picture => {
            const pictures = try o.session.pictureSources(a, 0, .base73);
            defer a.free(pictures);
            try t.expectEqual(1, pictures.len);
            return .{ .delete_picture = try o.session.hwp5PictureDeletionTarget(a, 0, pictures[0].picture_node) };
        },
        .delete_table => return .{ .delete_table = try o.session.observeTableDeletion(a, 0, 10) },
    }
}

/// The public table with one picture in its fourth cell. Other cells stay plain.
fn base() ![]u8 {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    const o = try Open.init(a, input);
    defer o.deinit();
    try o.apply(try insertion(o, 4, "\x58\xb4\xf8\xc9\x20\x00\x89\xd5\r\x00")); // 둘째 행
    return o.save();
}

test "live image H5 settled cell edits after unsaved typing equal save and reopen" {
    const input = try base();
    defer a.free(input);
    for (std.enums.values(Pending)) |pending| for (std.enums.values(Action)) |action| {
        const live = try Open.init(a, input);
        defer live.deinit();
        const steps = try change(live, pending);
        const typed = try live.save();
        defer a.free(typed);
        try live.apply(try prepare(live, action));
        const result = try live.save();
        defer a.free(result);

        const reopened = try Open.init(a, typed);
        defer reopened.deinit();
        try reopened.apply(try prepare(reopened, action));
        try reopened.expectSaved(result);

        try t.expect(try live.history.undo(live.session));
        try live.expectSaved(typed);
        for (0..steps) |_| try t.expect(try live.history.undo(live.session));
        try live.expectSaved(input);
        for (0..steps + 1) |_| try t.expect(try live.history.redo(live.session));
        try live.expectSaved(result);
        // The rebased section accepts ordinary typing and another settled edit.
        try typeText(live, 0, if (action == .delete_table) 16 else 24, "끝");
        if (action == .insert_picture) {
            try live.apply(try deleteFirst(live));
            const again = try live.save();
            defer a.free(again);
            const file = try Session.open(a, again);
            defer file.close();
            const pictures = try file.pictureSources(a, 0, .base73);
            defer a.free(pictures);
            try t.expectEqual(1, pictures.len);
        }
    };
}

fn deleteFirst(o: Open) !edit.Command {
    const pictures = try o.session.pictureSources(a, 0, .base73);
    defer a.free(pictures);
    try t.expectEqual(2, pictures.len);
    return .{ .delete_picture = try o.session.hwp5PictureDeletionTarget(a, 0, pictures[0].picture_node) };
}

test "live image H5 settled cell edits refuse stale and relabelled targets" {
    const input = try base();
    defer a.free(input);
    const o = try Open.init(a, input);
    defer o.deinit();
    _ = try change(o, .new_cell_text);
    const typed = try o.save();
    defer a.free(typed);
    const hosts = [_]?u32{ (try o.session.paragraph(0, 4)).source_node, (try o.session.paragraph(0, 5)).source_node };
    for ([_]Action{ .delete_picture, .delete_table }) |action| {
        // The target numbers belong to the settled section only.
        var direct = try prepare(o, action);
        switch (direct) {
            inline .delete_picture, .delete_table => |*request| {
                try t.expect(request.settled);
                request.settled = false;
            },
            else => unreachable,
        }
        if (o.history.applyBatch(o.session, &.{direct})) |_| return error.TestUnexpectedResult else |_| {}
        try o.expectSaved(typed);
        try t.expectEqual(hosts[0], (try o.session.paragraph(0, 4)).source_node);
        try t.expectEqual(hosts[1], (try o.session.paragraph(0, 5)).source_node);
    }
    var wrong = try insertion(o, 5, "x\x00\r\x00");
    try t.expectError(error.SourceBindingMismatch, o.history.applyBatch(o.session, &.{wrong}));
    wrong = try insertion(o, 5, "\r\x00");
    wrong.insert_image.box.width = 1_000_000;
    try t.expectError(error.InvalidPictureInsertionSize, o.history.applyBatch(o.session, &.{wrong}));
    try o.expectSaved(typed);
    try t.expectEqual(hosts[1], (try o.session.paragraph(0, 5)).source_node);
    const stale = [_]edit.Command{ try prepare(o, .insert_picture), try prepare(o, .delete_picture), try prepare(o, .delete_table) };
    _ = try change(o, .cell_text);
    const next = try o.save();
    defer a.free(next);
    for (stale) |late| try t.expectError(error.StaleMutationEpoch, o.history.applyBatch(o.session, &.{late}));
    try o.expectSaved(next);
}

test "live image H5 settled cell edits restore the typed section after every failed allocation" {
    const input = try base();
    defer a.free(input);
    for (std.enums.values(Action)) |action| {
        var failing = t.FailingAllocator.init(a, .{});
        const o = try Open.init(failing.allocator(), input);
        defer o.deinit();
        _ = try change(o, .new_cell_text);
        const typed = try o.save();
        defer a.free(typed);
        const host = (try o.session.paragraph(0, 5)).source_node;
        var failures: usize = 0;
        var next: usize = 0;
        while (true) : (next += if (next < 32) 1 else 61) {
            const request = try prepare(o, action);
            failing.has_induced_failure = false;
            failing.fail_index = failing.alloc_index + next;
            const result = o.history.applyBatch(o.session, &.{request});
            failing.fail_index = std.math.maxInt(usize);
            if (result) |changed| {
                try t.expect(changed and !failing.has_induced_failure);
                break;
            } else |err| {
                try t.expect(failing.has_induced_failure);
                try t.expectEqual(error.OutOfMemory, err);
                failures += 1;
                try o.expectSaved(typed);
                try t.expectEqual(host, (try o.session.paragraph(0, 5)).source_node);
            }
        }
        try t.expect(failures > 32);
        try t.expect(try o.history.undo(o.session));
        try o.expectSaved(typed);
    }
}
