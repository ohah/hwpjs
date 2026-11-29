//! Synthetic measurements through real factory/History/Session/CFB writers.
//! These tests require a separately approved Native slot. No OS font claim.
const std = @import("std");
const a = std.testing.allocator;
const edit = @import("style_preservation.zig");
const History = @import("editor_history.zig").History;
const layout = @import("strict_plain_layout.zig");
fn input() ![]u8 {
    return @import("../../new_document/root.zig").hwp5(a);
}
fn text() edit.Command {
    return .{ .splice_text = .{ .section = 0, .paragraph = 0, .start_unit = 16, .end_unit = 16, .utf8 = "한글 A" } };
}
fn measurements(s: *const layout.Snapshot) ![]layout.Line {
    var lines: std.ArrayList(layout.Line) = .empty;
    errdefer lines.deinit(a);
    var y: i32 = 0;
    var page_start = true;
    for (s.wire.paragraphs, 0..) |p, pi| {
        if (p.page_break_before) {
            y = 0;
            page_start = true;
        }
        var raw_at: usize = if (p.raw[0] == 2) 16 else 0;
        var start: u32 = 0;
        while (true) {
            var end = raw_at;
            while (end < p.raw.len - 1 and p.raw[end] != 10) : (end += 1) {}
            const advance: i32 = @intCast(@divTrunc(@as(i64, p.size) * p.spacing_percent + 50, 100));
            if (y + @max(p.size, advance) > s.wire.height) {
                y = 0;
                page_start = true;
            }
            try lines.append(a, .{ .paragraph = @intCast(pi), .segment = .{ .start = start, .y = y, .height = p.size, .text_height = p.size, .baseline = @divTrunc(p.size * 3, 4), .spacing = advance - p.size, .x = 0, .width = s.wire.width, .flags = (1 << 17) | (1 << 18) | (if (page_start) @as(u32, 3) else 0) | (if (end == raw_at) @as(u32, 1 << 16) else 0) } });
            y += advance;
            page_start = false;
            if (end == p.raw.len - 1) break;
            raw_at = end + 1;
            start = @intCast(raw_at);
        }
    }
    return lines.toOwnedSlice(a);
}
fn checkCache(bytes: []const u8, expected: usize) !void {
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const body = try source.decodeSection(a, 0);
    defer a.free(body);
    var it = @import("../record.zig").Iterator.init(body, .{});
    var caches: usize = 0;
    while (try it.next()) |r| if (r.tag == 69) {
        caches += 1;
        try std.testing.expect(r.payload.len >= 36);
    };
    try std.testing.expectEqual(expected, caches);
}
test "strict save integration synthetic measured body strict save reopen retains history revision" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    _ = try h.apply(s, text());
    try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
    var snapshot = try h.prepareStrictLayout(s, a);
    defer snapshot.deinit();
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    const revision = h.revision();
    const saved = try h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines });
    defer a.free(saved.bytes);
    try std.testing.expect(!saved.layout_requires_reflow);
    try std.testing.expectEqual(revision, h.revision());
    try checkCache(saved.bytes, 1);
    const reopened = try edit.Session.open(a, saved.bytes);
    defer reopened.close();
    const read = try reopened.copyText(a, 0, 0);
    defer a.free(read);
    // copyText owns raw UTF-16LE, including section anchors and final CR.
    const expected_units = [_]u16{
        2,      0x6364, 0x7365, 0,      0,      0, 0, 2,
        2,      0x6c64, 0x636f, 0,      0,      0, 0, 2,
        0xd55c, 0xae00, 0x0020, 0x0041, 0x000d,
    };
    try std.testing.expectEqual(expected_units.len * @as(usize, 2), read.len);
    for (expected_units, 0..) |unit, index| {
        try std.testing.expectEqual(unit, std.mem.readInt(u16, read[index * 2 ..][0..2], .little));
    }
    const unchanged = try reopened.save(a, .{});
    defer a.free(unchanged.bytes);
    try std.testing.expectEqualSlices(u8, saved.bytes, unchanged.bytes);
}
test "strict save integration late invalid measurement preserves live model history and guard" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    _ = try h.apply(s, text());
    var snapshot = try h.prepareStrictLayout(s, a);
    defer snapshot.deinit();
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    lines[lines.len - 1].segment.baseline = -1;
    const before = try s.createCheckpoint(64 * 1024 * 1024);
    defer before.deinit();
    const revision = h.revision();
    try std.testing.expectError(error.InvalidStrictLayout, h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines }));
    try std.testing.expect(try s.matchesCheckpoint(before));
    try std.testing.expectEqual(revision, h.revision());
    try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
}
test "strict save integration edit undo redo invalidates measurement even same current bytes" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    _ = try h.apply(s, text());
    var snapshot = try h.prepareStrictLayout(s, a);
    defer snapshot.deinit();
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    try std.testing.expect(try h.undo(s));
    try std.testing.expect(try h.redo(s));
    try std.testing.expectError(error.LayoutSourceChanged, h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines }));
}
test "strict save integration structural split requires all current paragraph coverage" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    _ = try h.apply(s, text());
    _ = try h.apply(s, .{ .split_paragraph = .{ .section = 0, .paragraph = 0, .at_unit = 18 } });
    var snapshot = try h.prepareStrictLayout(s, a);
    defer snapshot.deinit();
    try std.testing.expectEqual(@as(usize, 2), snapshot.wire.paragraphs.len);
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    try std.testing.expectError(error.IncompleteStrictLayout, h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines[0..1] }));
    const saved = try h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines });
    defer a.free(saved.bytes);
    try checkCache(saved.bytes, 2);
}
test "strict save integration explicit stale conflict and maximum output preserve source" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    _ = try h.apply(s, text());
    var snapshot = try h.prepareStrictLayout(s, a);
    defer snapshot.deinit();
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    const request: layout.Request = .{ .snapshot = &snapshot, .lines = lines };
    try std.testing.expectError(error.InvalidSavePolicy, s.save(a, .{ .strict_layout = request, .allow_stale_layout = true }));
    try std.testing.expectError(error.LimitExceeded, s.save(a, .{ .strict_layout = request, .max_output_bytes = 1 }));
    try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
}
test "strict save integration closed owner lease cannot authorize reused session address" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    s.enableHistoryDelta();
    var snapshot = try s.prepareStrictLayout(a);
    defer snapshot.deinit();
    s.close();
    try std.testing.expect(snapshot.lease.closed);
    const other = try edit.Session.open(a, bytes);
    defer other.close();
    other.enableHistoryDelta();
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    try std.testing.expectError(error.LayoutSourceChanged, other.save(a, .{ .strict_layout = .{ .snapshot = &snapshot, .lines = lines } }));
}
test "strict save integration resource edit invalidates snapshot and remains strict by default" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    _ = try h.apply(s, text());
    var snapshot = try h.prepareStrictLayout(s, a);
    defer snapshot.deinit();
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    _ = try h.apply(s, .{ .set_paragraph_alignment = .{ .section = 0, .paragraph = 0, .alignment = 2 } });
    try std.testing.expectError(error.LayoutSourceChanged, h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines }));
    try std.testing.expectError(error.UnsupportedStrictParagraphStyle, h.prepareStrictLayout(s, a));
}
test "strict save integration allocation failure never partially publishes or changes history" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    _ = try h.apply(s, text());
    var snapshot = try h.prepareStrictLayout(s, a);
    defer snapshot.deinit();
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    const before = try s.createCheckpoint(64 * 1024 * 1024);
    defer before.deinit();
    const revision = h.revision();
    // Bounded first-allocation failure, not a full OOM sweep.
    var failing = std.testing.FailingAllocator.init(a, .{ .fail_index = 0 });
    try std.testing.expectError(error.OutOfMemory, s.save(failing.allocator(), .{ .strict_layout = .{ .snapshot = &snapshot, .lines = lines } }));
    try std.testing.expect(try s.matchesCheckpoint(before));
    try std.testing.expectEqual(revision, h.revision());
}

test "strict save admission raw LF insertion rejects before source dirty or history revision" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    try std.testing.expectError(error.UnsupportedTextControl, h.apply(s, .{ .splice_text = .{ .section = 0, .paragraph = 0, .start_unit = 16, .end_unit = 16, .utf8 = "한글 A\n" } }));
    try std.testing.expectEqual(@as(u32, 0), h.revision());
    try std.testing.expectEqual(@as(usize, 1), h.revisionCount());
    try std.testing.expect(!h.stats().poisoned);
    const unchanged = try s.save(a, .{});
    defer a.free(unchanged.bytes);
    try std.testing.expectEqualSlices(u8, bytes, unchanged.bytes);
    try std.testing.expect(!unchanged.layout_requires_reflow);
}

test "strict save admission raw controls retain dirty guard checkpoint redo and measurement invalidation" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    _ = try h.apply(s, text());
    _ = try h.apply(s, .{ .splice_text = .{ .section = 0, .paragraph = 0, .start_unit = 16, .end_unit = 16, .utf8 = "B" } });
    try std.testing.expect(try h.undo(s));
    const revision = h.revision();
    const revisions = h.revisionCount();
    var snapshot = try h.prepareStrictLayout(s, a);
    defer snapshot.deinit();
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    const before = try s.createCheckpoint(64 * 1024 * 1024);
    defer before.deinit();
    for ([_][]const u8{ "\n", "\t", "\r", "\x00", "\x02" }) |control| {
        try std.testing.expectError(error.UnsupportedTextControl, h.apply(s, .{ .splice_text = .{ .section = 0, .paragraph = 0, .start_unit = 16, .end_unit = 16, .utf8 = control } }));
        try std.testing.expect(try s.matchesCheckpoint(before));
        try std.testing.expectEqual(revision, h.revision());
        try std.testing.expectEqual(revisions, h.revisionCount());
        try std.testing.expect(!h.stats().poisoned);
        try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
    }
    // Failed input leaves model/History intact but conservatively expires layout.
    try std.testing.expectError(error.LayoutSourceChanged, h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines }));
    try std.testing.expect(try h.redo(s));
    try std.testing.expect(try h.undo(s));
    try std.testing.expect(try s.matchesCheckpoint(before));
}

fn visibleFonts(h: *History, s: *edit.Session, start: u32, end: u32) !void {
    const fonts = @import("../../model/character_fonts.zig");
    var commands: [fonts.languages.len]edit.Command = undefined;
    for (fonts.languages, 0..) |language, index| commands[index] = .{ .set_character_font_name = .{
        .section = 0,
        .paragraph = 0,
        .start_unit = start,
        .end_unit = end,
        .language = language,
        .name = "AppleGothic",
    } };
    try std.testing.expect(try h.applyBatch(s, &commands));
}

test "strict save integration visible font preserves three wire runs and reparse measurement owner" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    _ = try h.apply(s, text());
    const raw = try s.copyText(a, 0, 0);
    defer a.free(raw);
    try visibleFonts(&h, s, 16, 20);
    const after_font = try s.copyText(a, 0, 0);
    defer a.free(after_font);
    try std.testing.expectEqualSlices(u8, raw, after_font);
    const before_runs = try s.characterRanges(a, 0, 0);
    defer a.free(before_runs);
    try std.testing.expectEqual(@as(usize, 3), before_runs.len);
    for ([_]u32{ 0, 16, 20 }, [_]u32{ 16, 20, 21 }, before_runs) |start, end, run| {
        try std.testing.expectEqual(start, run.start_unit);
        try std.testing.expectEqual(end, run.end_unit);
    }
    try std.testing.expectEqual(before_runs[0].char_shape_id, before_runs[2].char_shape_id);
    try std.testing.expect(before_runs[1].char_shape_id != before_runs[0].char_shape_id);
    var snapshot = try h.prepareStrictLayout(s, a);
    defer snapshot.deinit();
    try std.testing.expectEqualStrings("AppleGothic", snapshot.wire.paragraphs[0].font);
    try std.testing.expectEqual(@as(i32, 1100), snapshot.wire.paragraphs[0].size);
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    const revision = h.revision();
    const saved = try h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines });
    defer a.free(saved.bytes);
    try std.testing.expect(!saved.layout_requires_reflow);
    try std.testing.expectEqual(revision, h.revision());
    try checkCache(saved.bytes, 1);
    const reopened = try edit.Session.open(a, saved.bytes);
    defer reopened.close();
    reopened.enableHistoryDelta();
    var reopened_history = try History.initV2(a, reopened, .{});
    defer reopened_history.deinit();
    const reopened_raw = try reopened.copyText(a, 0, 0);
    defer a.free(reopened_raw);
    try std.testing.expectEqualSlices(u8, raw, reopened_raw);
    const reopened_runs = try reopened.characterRanges(a, 0, 0);
    defer a.free(reopened_runs);
    try std.testing.expectEqual(before_runs.len, reopened_runs.len);
    for (before_runs, reopened_runs) |before, after| {
        try std.testing.expectEqual(before.start_unit, after.start_unit);
        try std.testing.expectEqual(before.end_unit, after.end_unit);
        try std.testing.expectEqual(before.char_shape_id, after.char_shape_id);
    }
    // Read the output itself through the same source-owned style resolver.
    var reparsed = try reopened_history.prepareStrictLayout(reopened, a);
    defer reparsed.deinit();
    try std.testing.expectEqualStrings(snapshot.wire.paragraphs[0].font, reparsed.wire.paragraphs[0].font);
    try std.testing.expectEqual(snapshot.wire.paragraphs[0].size, reparsed.wire.paragraphs[0].size);
    try std.testing.expectEqual(snapshot.wire.paragraphs[0].bold, reparsed.wire.paragraphs[0].bold);
    try std.testing.expectEqual(snapshot.wire.paragraphs[0].italic, reparsed.wire.paragraphs[0].italic);
    const unchanged = try reopened.save(a, .{});
    defer a.free(unchanged.bytes);
    try std.testing.expectEqualSlices(u8, saved.bytes, unchanged.bytes);
}

test "strict save integration true mixed visible styles still reject without live or history change" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    _ = try h.apply(s, text());
    try visibleFonts(&h, s, 16, 18);
    const raw = try s.copyText(a, 0, 0);
    defer a.free(raw);
    const revision = h.revision();
    try std.testing.expectError(error.UnsupportedStrictMixedVisibleStyle, h.prepareStrictLayout(s, a));
    const after = try s.copyText(a, 0, 0);
    defer a.free(after);
    try std.testing.expectEqualSlices(u8, raw, after);
    try std.testing.expectEqual(revision, h.revision());
    try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
}

test "strict save integration retained hidden metric mismatch remains guarded" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    _ = try h.apply(s, text());
    try visibleFonts(&h, s, 16, 20);
    _ = try h.apply(s, .{ .set_character_properties = .{
        .section = 0,
        .paragraph = 0,
        .start_unit = 16,
        .end_unit = 20,
        .properties = .{ .size = 1200 },
    } });
    try std.testing.expectError(error.UnsupportedStrictHiddenStyle, h.prepareStrictLayout(s, a));
    try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
}

test "strict save integration line codec preserves inline picture atomic span and visibility" {
    const codec = @import("../body/line_segment_writer.zig");
    const version: @import("../version.zig").Version = .{ .raw = 0x05000300 };
    const anchor = @import("../body/object_anchor_write.zig").extended(11, @import("../body/control_rules.zig").drawing_id);
    const raw = anchor ++ [_]u8{ 13, 0 };
    const line: codec.Segment = .{ .start = 0, .y = 0, .height = 3600, .text_height = 1000, .baseline = 750, .spacing = 600, .x = 0, .width = 10000, .flags = codec.line_ends | 3 };
    try std.testing.expectError(error.UnsupportedLayoutControl, codec.encode(a, &raw, version, &.{line}, 1000));
    try std.testing.expectError(error.UnsupportedLayoutControl, codec.encodeWithInlinePictures(a, &raw, version, &.{line}, &.{ 0, 0 }, 1000));
    var empty = line;
    empty.flags |= 1 << 16;
    try std.testing.expectError(error.WrongLayoutEmptyFlag, codec.encodeWithInlinePictures(a, &raw, version, &.{empty}, &.{0}, 1000));
    var split = line;
    split.start = 1;
    try std.testing.expectError(error.InvalidLayoutTextCoverage, codec.encodeWithInlinePictures(a, &raw, version, &.{ line, split }, &.{0}, 1000));
    const encoded = try codec.encodeWithInlinePictures(a, &raw, version, &.{line}, &.{0}, 1000);
    defer a.free(encoded);
    try std.testing.expectEqual(@as(usize, 36), encoded.len);
}

test "strict save integration HWP 5.1 preserves the original version and paragraph header" {
    const original = try input();
    defer a.free(original);
    var source = try @import("../text_source.zig").Source.open(a, original);
    defer source.deinit();
    const header = try a.dupe(u8, try source.file.readStream(a, "/FileHeader"));
    defer a.free(header);
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    const writer = @import("../record_writer.zig");
    var updated: std.ArrayList(u8) = .empty;
    defer updated.deinit(a);
    var it = @import("../record.zig").Iterator.init(raw, .{});
    while (try it.next()) |r| {
        if (r.tag == 66) {
            const initial_header = r.payload[0..22].*;
            try writer.append(a, &updated, 66, r.level, &(initial_header ++ [_]u8{ 0, 0 }), 65536);
        } else try updated.appendSlice(a, r.raw);
    }
    for ([_]u32{ 0x05010001, 0x05010100 }) |version| {
        std.mem.writeInt(u32, header[32..36], version, .little);
        const revised = try @import("../../cfb/stream_replace.zig").rebuildExact(a, &source.file, "/FileHeader", header, .{});
        defer a.free(revised);
        var with_version = try @import("../text_source.zig").Source.open(a, revised);
        defer with_version.deinit();
        const fixture = try @import("../../cfb/stream_replace.zig").rebuildExact(a, &with_version.file, "/BodyText/Section0", updated.items, .{});
        defer a.free(fixture);
        const s = try edit.Session.open(a, fixture);
        defer s.close();
        s.enableHistoryDelta();
        var h = try History.initV2(a, s, .{});
        defer h.deinit();
        try std.testing.expect(try h.apply(s, text()));
        var snap = try h.prepareStrictLayout(s, a);
        defer snap.deinit();
        try std.testing.expectEqual(version, snap.wire.version);
        const lines = try measurements(&snap);
        defer a.free(lines);
        const saved = try h.saveStrictLayout(s, a, .{ .snapshot = &snap, .lines = lines });
        defer a.free(saved.bytes);
        try std.testing.expect(!saved.layout_requires_reflow);
        var reopened = try @import("../text_source.zig").Source.open(a, saved.bytes);
        defer reopened.deinit();
        try std.testing.expectEqual(version, reopened.header.version().raw);
        const section = try reopened.decodeSection(a, 0);
        defer a.free(section);
        var output = @import("../record.zig").Iterator.init(section, .{});
        const p = (try output.next()).?;
        try std.testing.expectEqual(@as(usize, 24), p.payload.len);
        try std.testing.expectEqualSlices(u8, &.{ 0, 0 }, p.payload[22..]);
        try checkCache(saved.bytes, 1);

        const content = try s.copyText(a, 0, 0);
        defer a.free(content);
        const paragraph = try s.paragraph(0, 0);
        try std.testing.expect(try h.apply(s, .{ .insert_image = .{
            .target = .{ .section = 0, .binding = try s.historyTicket(), .anchor = .{ .host = .{ .original_node = paragraph.source_node.? }, .unit = 16 } },
            .expected_text_utf16le = content,
            .box = .{ .width = 7200, .height = 3600 },
            .image = @embedFile("../chart/test_fixtures/create-transport-bars-64.png"),
        } }));
        var with_picture = try h.prepareStrictLayout(s, a);
        defer with_picture.deinit();
        const geometry = with_picture.wire.paragraphs[0].inline_pictures;
        try std.testing.expectEqual(@as(usize, 1), geometry.len);
        try std.testing.expectEqual(@as(u32, 3600), geometry[0].height);
        lines[0].segment.height = 3600;
        lines[0].segment.spacing = @divTrunc(@divTrunc(with_picture.wire.paragraphs[0].size, 4) * (with_picture.wire.paragraphs[0].spacing_percent - 100) + 50, 100) * 4;
        const final = try h.saveStrictLayout(s, a, .{ .snapshot = &with_picture, .lines = lines });
        defer a.free(final.bytes);
        try std.testing.expect(!final.layout_requires_reflow);
        const reopened_picture = try edit.Session.open(a, final.bytes);
        defer reopened_picture.close();
        reopened_picture.enableHistoryDelta();
        var picture_snapshot = try reopened_picture.prepareStrictLayout(a);
        defer picture_snapshot.deinit();
        try std.testing.expectEqual(version, picture_snapshot.wire.version);
        try std.testing.expectEqualSlices(@import("strict_inline_picture.zig").Geometry, geometry, picture_snapshot.wire.paragraphs[0].inline_pictures);
    }
}

test "strict save integration omitted empty TEXT is measured and remains absent after save" {
    const original = try input();
    defer a.free(original);
    var source = try @import("../text_source.zig").Source.open(a, original);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var body: std.ArrayList(u8) = .empty;
    defer body.deinit(a);
    try body.appendSlice(a, raw);
    var header: [22]u8 = @splat(0);
    std.mem.writeInt(u32, header[0..4], 1, .little);
    std.mem.writeInt(u16, header[12..14], 1, .little);
    std.mem.writeInt(u32, header[18..22], 1, .little);
    const framing = @import("../record_writer.zig");
    try framing.append(a, &body, 66, 0, &header, 65536);
    try framing.append(a, &body, 68, 1, &@as([8]u8, @splat(0)), 65536);
    const fixture = try @import("../../cfb/stream_replace.zig").rebuildExact(a, &source.file, "/BodyText/Section0", body.items, .{});
    defer a.free(fixture);
    const s = try edit.Session.open(a, fixture);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    try std.testing.expect((try s.displayTextPresence(0, 1)).observed_empty);
    var snapshot = try h.prepareStrictLayout(s, a);
    defer snapshot.deinit();
    try std.testing.expectEqualSlices(u16, &.{13}, snapshot.wire.paragraphs[1].raw);
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    const saved = try h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines });
    defer a.free(saved.bytes);
    try std.testing.expect(!saved.layout_requires_reflow);
    try checkCache(saved.bytes, 2);
    const reopened = try edit.Session.open(a, saved.bytes);
    defer reopened.close();
    const presence = try reopened.displayTextPresence(0, 1);
    try std.testing.expect(presence.observed_empty);
    try std.testing.expectEqual(@as(usize, 0), presence.token_count);
    var saved_source = try @import("../text_source.zig").Source.open(a, saved.bytes);
    defer saved_source.deinit();
    const saved_body = try saved_source.decodeSection(a, 0);
    defer a.free(saved_body);
    var saved_records = @import("../record.zig").Iterator.init(saved_body, .{});
    var paragraphs: usize = 0;
    var second_tags: std.ArrayList(u10) = .empty;
    defer second_tags.deinit(a);
    while (try saved_records.next()) |r| {
        if (r.tag == 66 and r.level == 0) paragraphs += 1;
        if (paragraphs == 2) try second_tags.append(a, r.tag);
    }
    try std.testing.expectEqualSlices(u10, &.{ 66, 68, 69 }, second_tags.items);
}

test "strict save integration automatic page starts roundtrip and forged reset is refused" {
    const original = try input();
    defer a.free(original);
    var source = try @import("../text_source.zig").Source.open(a, original);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var body: std.ArrayList(u8) = .empty;
    defer body.deinit(a);
    try body.appendSlice(a, raw);
    const framing = @import("../record_writer.zig");
    for (1..100) |index| {
        var header: [22]u8 = @splat(0);
        header[0] = 1;
        header[12] = 1;
        std.mem.writeInt(u32, header[18..22], @intCast(index), .little);
        try framing.append(a, &body, 66, 0, &header, 65536);
        try framing.append(a, &body, 68, 1, &@as([8]u8, @splat(0)), 65536);
    }
    const fixture = try @import("../../cfb/stream_replace.zig").rebuildExact(a, &source.file, "/BodyText/Section0", body.items, .{});
    defer a.free(fixture);
    const s = try edit.Session.open(a, fixture);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    var snap = try h.prepareStrictLayout(s, a);
    defer snap.deinit();
    const lines = try measurements(&snap);
    defer a.free(lines);
    try std.testing.expectEqual(@as(usize, 100), lines.len);
    const advance = lines[0].segment.height + lines[0].segment.spacing;
    const first_break = @as(usize, @intCast(@divTrunc(snap.wire.height, advance)));
    try std.testing.expect(first_break > 1 and first_break < lines.len);
    try std.testing.expectEqual(@as(i32, 0), lines[first_break].segment.y);
    try std.testing.expectEqual(@as(u32, 3), lines[first_break].segment.flags & 3);
    const genuine = lines[first_break].segment;
    lines[first_break].segment.flags &= ~@as(u32, 3);
    try std.testing.expectError(error.InvalidStrictLayout, h.saveStrictLayout(s, a, .{ .snapshot = &snap, .lines = lines }));
    lines[first_break].segment = genuine;
    const saved = try h.saveStrictLayout(s, a, .{ .snapshot = &snap, .lines = lines });
    defer a.free(saved.bytes);
    try std.testing.expect(!saved.layout_requires_reflow);
    var reopened = try @import("../text_source.zig").Source.open(a, saved.bytes);
    defer reopened.deinit();
    const saved_raw = try reopened.decodeSection(a, 0);
    defer a.free(saved_raw);
    var records = @import("../record.zig").Iterator.init(saved_raw, .{});
    var seen: usize = 0;
    while (try records.next()) |r| {
        if (r.tag != 69) continue;
        var reader: @import("../../binary/reader.zig").Reader = .{ .bytes = r.payload };
        const segment = try @import("../body/line_segments.zig").Segment.read(&reader);
        try std.testing.expectEqual(lines[seen].segment, segment);
        seen += 1;
    }
    try std.testing.expectEqual(lines.len, seen);
}

test "strict save integration soft line starts consume each source unit once" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    try std.testing.expect(try h.apply(s, text()));
    var snap = try h.prepareStrictLayout(s, a);
    defer snap.deinit();
    const original = try measurements(&snap);
    defer a.free(original);
    var lines = [_]layout.Line{ original[0], original[0] };
    lines[1].segment.start = 18;
    lines[1].segment.y = lines[0].segment.height + lines[0].segment.spacing;
    lines[1].segment.flags &= ~@as(u32, 3);
    const saved = try h.saveStrictLayout(s, a, .{ .snapshot = &snap, .lines = &lines });
    defer a.free(saved.bytes);
    try std.testing.expect(!saved.layout_requires_reflow);
    try checkCache(saved.bytes, 1);
    var reopened = try @import("../text_source.zig").Source.open(a, saved.bytes);
    defer reopened.deinit();
    const raw = try reopened.decodeSection(a, 0);
    defer a.free(raw);
    var records = @import("../record.zig").Iterator.init(raw, .{});
    while (try records.next()) |r| {
        if (r.tag != 69) continue;
        try std.testing.expectEqual(@as(usize, 72), r.payload.len);
        try std.testing.expectEqual(@as(u32, 18), std.mem.readInt(u32, r.payload[36..40], .little));
    }
    for ([_]u32{ 8, 16, 20, 21 }) |bad| {
        lines[1].segment.start = bad;
        try std.testing.expectError(error.InvalidStrictLayout, h.saveStrictLayout(s, a, .{ .snapshot = &snap, .lines = &lines }));
    }
}

test "strict save integration preserves inserted page break and rejects an inserted column break" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    try std.testing.expect(try h.apply(s, text()));
    try std.testing.expect(try h.apply(s, .{ .split_paragraph = .{ .section = 0, .paragraph = 0, .at_unit = 18, .break_before = .column } }));
    try std.testing.expectError(error.UnsupportedStrictBody, h.prepareStrictLayout(s, a));
    _ = try h.undo(s);
    try std.testing.expect(try h.apply(s, .{ .split_paragraph = .{ .section = 0, .paragraph = 0, .at_unit = 18, .break_before = .page } }));
    var snapshot = try h.prepareStrictLayout(s, a);
    defer snapshot.deinit();
    try std.testing.expectEqual(@as(usize, 2), snapshot.wire.paragraphs.len);
    try std.testing.expect(!snapshot.wire.paragraphs[0].page_break_before);
    try std.testing.expect(snapshot.wire.paragraphs[1].page_break_before);
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    try std.testing.expectEqual(@as(i32, 0), lines[1].segment.y);
    const saved = try h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines });
    defer a.free(saved.bytes);
    try checkCache(saved.bytes, 2);
    const reopened = try edit.Session.open(a, saved.bytes);
    defer reopened.close();
    const flows = try reopened.paragraphFlow(a, 0);
    defer a.free(flows);
    try std.testing.expectEqual(@as(usize, 2), flows.len);
    try std.testing.expect(!flows[0].page_break);
    try std.testing.expect(flows[1].page_break);
}

test "strict save integration uses absolute paragraph spacing across save and reopen" {
    for ([_]struct { kind: u32, value: i32, advance: i32 }{
        .{ .kind = 1, .value = 4000, .advance = 2000 },
        .{ .kind = 1, .value = 2000, .advance = 1000 },
        .{ .kind = 2, .value = 1200, .advance = 1700 },
        .{ .kind = 3, .value = 4400, .advance = 2200 },
    }) |spec| {
        const bytes = try input();
        defer a.free(bytes);
        const s = try edit.Session.open(a, bytes);
        defer s.close();
        s.enableHistoryDelta();
        var h = try History.initV2(a, s, .{});
        defer h.deinit();
        try std.testing.expect(try h.apply(s, text()));
        try std.testing.expect(try h.apply(s, .{ .set_paragraph_spacing = .{ .section = 0, .paragraph = 0, .spacing = .{ .kind = spec.kind, .value = spec.value } } }));
        var snapshot = try h.prepareStrictLayout(s, a);
        defer snapshot.deinit();
        try std.testing.expectEqual(spec.kind, snapshot.wire.paragraphs[0].spacing_absolute.?.kind);
        try std.testing.expectEqual(spec.value, snapshot.wire.paragraphs[0].spacing_absolute.?.value);
        const lines = try measurements(&snapshot);
        defer a.free(lines);
        try std.testing.expectEqual(@as(i32, 1100), lines[0].segment.height);
        lines[0].segment.spacing = spec.advance - lines[0].segment.height + 1;
        try std.testing.expectError(error.InvalidStrictLayout, h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines }));
        lines[0].segment.spacing -= 1;
        const saved = try h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines });
        defer a.free(saved.bytes);
        const reopened = try edit.Session.open(a, saved.bytes);
        defer reopened.close();
        const reopened_shapes = try reopened.paragraphShapes(a);
        defer a.free(reopened_shapes);
        const id = try reopened.paragraphShapeId(0, 0);
        try std.testing.expectEqual(spec.kind, reopened_shapes[id].modern_spacing.?.attributes);
        try std.testing.expectEqual(spec.value, reopened_shapes[id].modern_spacing.?.value);
    }
}

test "strict save integration percent spacing follows the legacy pair when modern kind is zero" {
    const bytes = try input();
    defer a.free(bytes);
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const info = try source.decodeDocInfo(a, 4_000_000);
    defer a.free(info);
    var it = @import("../record.zig").Iterator.init(info, .{});
    var revised: bool = false;
    while (try it.next()) |record| {
        if (record.tag != 25) continue;
        const at = @intFromPtr(record.payload.ptr) - @intFromPtr(info.ptr);
        try std.testing.expect(record.payload.len >= 54);
        std.mem.writeInt(i32, info[at + 24 ..][0..4], 140, .little);
        std.mem.writeInt(i32, info[at + 50 ..][0..4], 220, .little);
        revised = true;
        break;
    }
    try std.testing.expect(revised);
    const alternate = try @import("../../cfb/stream_replace.zig").rebuildExact(a, &source.file, "/DocInfo", info, .{});
    defer a.free(alternate);
    const s = try edit.Session.open(a, alternate);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    try std.testing.expect(try h.apply(s, text()));
    var snapshot = try h.prepareStrictLayout(s, a);
    defer snapshot.deinit();
    try std.testing.expectEqual(@as(i32, 140), snapshot.wire.paragraphs[0].spacing_percent);
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    try std.testing.expectEqual(@as(i32, 440), lines[0].segment.spacing);
    const saved = try h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines });
    defer a.free(saved.bytes);
    const reopened = try edit.Session.open(a, saved.bytes);
    defer reopened.close();
    const shapes = try reopened.paragraphShapes(a);
    defer a.free(shapes);
    const id = try reopened.paragraphShapeId(0, 0);
    try std.testing.expectEqual(@as(i32, 140), shapes[id].legacy_spacing);
    try std.testing.expectEqual(@as(i32, 220), shapes[id].modern_spacing.?.value);
}

test "strict save integration compact percent retains signed spacing across reopen" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    try std.testing.expect(try h.apply(s, text()));
    try std.testing.expect(try h.apply(s, .{ .set_paragraph_spacing = .{ .section = 0, .paragraph = 0, .spacing = .{ .kind = 0, .value = 65 } } }));
    var snapshot = try h.prepareStrictLayout(s, a);
    defer snapshot.deinit();
    try std.testing.expectEqual(@as(i32, 65), snapshot.wire.paragraphs[0].spacing_percent);
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    try std.testing.expectEqual(@as(i32, -385), lines[0].segment.spacing);
    const saved = try h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines });
    defer a.free(saved.bytes);
    const reopened = try edit.Session.open(a, saved.bytes);
    defer reopened.close();
    const shapes = try reopened.paragraphShapes(a);
    defer a.free(shapes);
    try std.testing.expectEqual(@as(i32, 65), shapes[try reopened.paragraphShapeId(0, 0)].legacy_spacing);
}

test "strict save integration zero percent only marks the first line as page start" {
    const bytes = try input();
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    try std.testing.expect(try h.apply(s, text()));
    try std.testing.expect(try h.apply(s, .{ .set_paragraph_spacing = .{ .section = 0, .paragraph = 0, .spacing = .{ .kind = 0, .value = 0 } } }));
    try std.testing.expect(try h.apply(s, .{ .split_paragraph = .{ .section = 0, .paragraph = 0, .at_unit = 18 } }));
    var snapshot = try h.prepareStrictLayout(s, a);
    defer snapshot.deinit();
    const lines = try measurements(&snapshot);
    defer a.free(lines);
    try std.testing.expectEqual(@as(usize, 2), lines.len);
    try std.testing.expectEqual(@as(i32, 0), lines[1].segment.y);
    try std.testing.expectEqual(@as(u32, 3), lines[0].segment.flags & 3);
    try std.testing.expectEqual(@as(u32, 0), lines[1].segment.flags & 3);
    lines[1].segment.flags |= 3;
    try std.testing.expectError(error.InvalidStrictLayout, h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines }));
    lines[1].segment.flags &= ~@as(u32, 3);
    const saved = try h.saveStrictLayout(s, a, .{ .snapshot = &snapshot, .lines = lines });
    defer a.free(saved.bytes);
    try checkCache(saved.bytes, 2);
}
