const std = @import("std");
const a = std.testing.allocator;
const Session = @import("style_preservation.zig").Session;
const History = @import("editor_history.zig").History;
const Source = @import("../text_source.zig").Source;
const Retarget = @import("hyperlink_retarget.zig");
const fixture = "apps/docs/docs/public/editor/fixtures/hyperlink.hwp";
const selector: Retarget.Selector = .{ .section = 0, .control_node = 12 };
const before_url = "http://naver.com";
const after_url = "https://example.org/a-longer-address?q=one&next=two";

fn address(session: *const Session, target: Retarget.Selector, expected: []const u8) !void {
    const actual = try session.webHyperlinkAddress(a, target);
    defer a.free(actual);
    try std.testing.expectEqualStrings(expected, actual);
}

fn readFixture() ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, fixture, a, .limited(1024 * 1024));
}

fn checkInsertedLabel(session: *const Session, expected: []const u8) !void {
    const text = try session.copyText(a, 0, 0);
    defer a.free(text);
    const range = try @import("../body/field_span.zig").find(text, @import("hyperlink_web.zig").id, 1);
    const label = try @import("plain_text.zig").inserted(a, expected);
    defer a.free(label);
    try std.testing.expectEqualSlices(u8, label, text[@as(usize, range.start_unit) * 2 .. @as(usize, range.end_unit) * 2]);
}

fn emit(name: []const u8, bytes: []const u8) !void {
    var sink = (try @import("../../testing/evidence_output.zig").Sink.fromEnviron(a, std.testing.io, std.testing.environ, "HWPJS_H5_WEB_LINK_EVIDENCE")) orelse return;
    defer sink.deinit();
    try sink.writeFile(name, bytes);
}

fn checkHistory(history: *History, session: *Session, before: []const u8, after: []const u8) !void {
    try std.testing.expect(try history.undo(session));
    const undone = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(undone.bytes);
    try std.testing.expectEqualSlices(u8, before, undone.bytes);
    try std.testing.expect(try history.redo(session));
    const redone = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try std.testing.expectEqualSlices(u8, after, redone.bytes);
}

fn checkRecords(before: []const u8, after: []const u8, action: enum { retarget, insert }) !void {
    var original = try Source.open(a, before);
    defer original.deinit();
    var saved = try Source.open(a, after);
    defer saved.deinit();
    for (original.file.entries, 0..) |entry, index| {
        if (entry.kind != 2) continue;
        const path = try original.file.rootRelativePath(index);
        if (std.mem.eql(u8, path, "/BodyText/Section0")) continue;
        try std.testing.expectEqualSlices(u8, entry.content, try saved.file.readStream(a, path));
    }
    const original_raw = try original.decodeSection(a, 0);
    defer a.free(original_raw);
    const saved_raw = try saved.decodeSection(a, 0);
    defer a.free(saved_raw);
    var old = @import("../record.zig").Iterator.init(original_raw, .{});
    var new = @import("../record.zig").Iterator.init(saved_raw, .{});
    var node: usize = 0;
    while (try old.next()) |record| : (node += 1) {
        if (action == .insert and node == 3) continue; // Selected paragraph's line cache.
        const current = (try new.next()) orelse return error.MissingRecord;
        try std.testing.expectEqual(record.tag, current.tag);
        try std.testing.expectEqual(record.level, current.level);
        if ((action == .retarget and node == 12) or (action == .insert and node <= 1)) {
            try std.testing.expect(!std.mem.eql(u8, record.raw, current.raw));
        } else try std.testing.expectEqualSlices(u8, record.raw, current.raw);
        if (action == .insert and node == 12) {
            const field = (try new.next()) orelse return error.MissingRecord;
            try std.testing.expectEqual(@as(u10, 71), field.tag);
        }
    }
    try std.testing.expect((try new.next()) == null);
}

test "HWP5 web hyperlink retarget actual file save reopen and history" {
    const bytes = try readFixture();
    defer a.free(bytes);
    const session = try Session.open(a, bytes);
    defer session.close();
    session.enableHistoryDelta();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    try address(session, selector, before_url);
    const request: Retarget.Request = .{ .selector = selector, .ticket = try session.historyTicket(), .before = before_url, .address = after_url };
    try std.testing.expect(try history.apply(session, .{ .retarget_web_hyperlink = request }));
    try std.testing.expectError(error.StaleMutationEpoch, history.apply(session, .{ .retarget_web_hyperlink = request }));
    var noop = request;
    noop.ticket = try session.historyTicket();
    noop.before = after_url;
    try std.testing.expect(!try history.apply(session, .{ .retarget_web_hyperlink = noop }));
    try std.testing.expectError(error.UnsupportedHyperlinkCommand, session.webHyperlinkAddress(a, .{ .section = 0, .control_node = 20 }));
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try checkRecords(bytes, saved.bytes, .retarget);
    try checkHistory(&history, session, bytes, saved.bytes);
    const reopened = try Session.open(a, saved.bytes);
    defer reopened.close();
    try address(reopened, selector, after_url);
    try emit("retarget.hwp", saved.bytes);
}

test "HWP5 web hyperlink insertion actual file save reopen and history" {
    const bytes = try readFixture();
    defer a.free(bytes);
    const session = try Session.open(a, bytes);
    defer session.close();
    session.enableHistoryDelta();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    const request: @import("hyperlink_insert.zig").Request = .{
        .section = 0,
        .ticket = try session.historyTicket(),
        .start = .{ .host = .{ .original_node = 0 }, .unit = 42 },
        .end_unit = 51,
        .label = "naver.com",
        .address = after_url,
    };
    var invalid = request;
    invalid.label = "other";
    try std.testing.expectError(error.SourceBindingMismatch, history.apply(session, .{ .insert_web_hyperlink = invalid }));
    try std.testing.expect(try history.apply(session, .{ .insert_web_hyperlink = request }));
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try checkRecords(bytes, saved.bytes, .insert);
    try checkHistory(&history, session, bytes, saved.bytes);
    const reopened = try Session.open(a, saved.bytes);
    defer reopened.close();
    try address(reopened, .{ .section = 0, .control_node = 12 }, after_url);
    try address(reopened, .{ .section = 0, .control_node = 11 }, before_url);
    try checkInsertedLabel(reopened, "naver.com");
    try emit("insert-selection.hwp", saved.bytes);
}

test "HWP5 web hyperlink caret insertion preserves Unicode label and history" {
    const bytes = try readFixture();
    defer a.free(bytes);
    const session = try Session.open(a, bytes);
    defer session.close();
    session.enableHistoryDelta();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    try std.testing.expect(try history.apply(session, .{ .insert_web_hyperlink = .{
        .section = 0,
        .ticket = try session.historyTicket(),
        .start = .{ .host = .{ .original_node = 0 }, .unit = 51 },
        .end_unit = 51,
        .label = " 새 링크😀",
        .address = after_url,
    } }));
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try checkRecords(bytes, saved.bytes, .insert);
    try checkHistory(&history, session, bytes, saved.bytes);
    const reopened = try Session.open(a, saved.bytes);
    defer reopened.close();
    try address(reopened, .{ .section = 0, .control_node = 12 }, after_url);
    try checkInsertedLabel(reopened, " 새 링크😀");
    try emit("insert-caret.hwp", saved.bytes);
}

test "HWP5 web hyperlink insertion follows the record layout of an older document" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/noori.hwp", a, .limited(8 * 1024 * 1024));
    defer a.free(bytes);
    var source = try Source.open(a, bytes);
    defer source.deinit();
    try std.testing.expectEqual(@as(u32, 0x05000300), source.header.version().raw);
    const session = try Session.open(a, bytes);
    defer session.close();
    session.enableHistoryDelta();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    const flow = try session.paragraphFlow(a, 0);
    defer a.free(flow);
    const at = for (flow) |row| {
        const text = try session.copyText(a, 0, row.paragraph);
        defer a.free(text);
        if (row.top_level and text.len > 4 and std.mem.readInt(u16, text[0..2], .little) >= 32) break row.paragraph;
    } else return error.MissingText;
    const reference = try session.currentSourceParagraphReference(0, at);
    try std.testing.expect(try history.apply(session, .{ .insert_web_hyperlink = .{
        .section = 0,
        .ticket = try session.historyTicket(),
        .start = .{ .host = reference.source.host, .unit = 0 },
        .end_unit = 0,
        .label = "링크",
        .address = after_url,
    } }));
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try checkHistory(&history, session, bytes, saved.bytes);
    const reopened = try Session.open(a, saved.bytes);
    defer reopened.close();
    const found = (try reopened.webHyperlinkAtSelection(a, try reopened.currentSourceParagraphReference(0, at), 1, 2)) orelse return error.MissingLink;
    defer a.free(found.address);
    try std.testing.expectEqualStrings(after_url, found.address);
}
