//! 검증된 연속 문단 선택을 splice와 merge 묶음으로 구성합니다.
const std = @import("std");
const Format = @import("../model/document.zig").Format;
const Range = @import("character_range_batch.zig").Range;

pub fn Command(comptime format: Format) type {
    return if (format == .hwp5) @import("../hwp5/edit/style_preservation.zig").Command else @import("../hwpx/editor_history.zig").Command;
}

/// Commands that borrow `text`, the inserted characters without their line ends.
pub fn Plan(comptime format: Format) type {
    return struct {
        commands: []Command(format),
        text: []const u8,

        pub fn deinit(self: @This(), a: std.mem.Allocator) void {
            a.free(self.commands);
            a.free(self.text);
        }
    };
}

/// 길이는 현재 세션에서 얻은 UTF-16 길이여야 합니다.
/// All lines go into the first paragraph, which is then split from the last line
/// back. A note or a header there owns the next paragraph numbers, so the plan
/// never needs the number of a later line.
pub fn build(comptime format: Format, a: std.mem.Allocator, ranges: []const Range, lengths: []const u32, text: []const u8) !Plan(format) {
    if (ranges.len == 0 or ranges.len != lengths.len) return error.InvalidTextPosition;
    if (ranges.len > @import("character_range_batch.zig").max_ranges or text.len > 4 * 1024 * 1024) return error.LimitExceeded;
    for (ranges, 0..) |range, i| {
        if (range.end < range.start or range.end > lengths[i] or range.section != ranges[0].section) return error.InvalidTextPosition;
        if (i + 1 < ranges.len and range.end != lengths[i]) return error.InvalidTextPosition;
        if (i > 0 and (range.start != 0 or range.paragraph != std.math.add(u32, ranges[i - 1].paragraph, 1) catch return error.InvalidTextPosition)) return error.InvalidTextPosition;
    }
    const line_count = std.mem.count(u8, text, "\n") + 1;
    if (line_count > 4096) return error.LimitExceeded;
    const merged_end = ranges.len * 2 - 1;
    const commands = try a.alloc(Command(format), merged_end + line_count - 1);
    errdefer a.free(commands);
    var joined: std.ArrayList(u8) = .empty;
    errdefer joined.deinit(a);
    var lines = std.mem.splitScalar(u8, text, '\n');
    var at = ranges[0].start;
    var next = commands.len;
    while (lines.next()) |raw_line| {
        const line = lineText(raw_line, next > merged_end);
        try joined.appendSlice(a, line);
        at = std.math.add(u32, at, try lineUnits(format, a, line)) catch return error.InvalidTextPosition;
        if (next == merged_end) break;
        next -= 1;
        commands[next] = if (format == .hwp5)
            .{ .split_paragraph = .{ .section = ranges[0].section, .paragraph = ranges[0].paragraph, .at_unit = at } }
        else
            .{ .kind = .split, .section = ranges[0].section, .paragraph = ranges[0].paragraph, .start = at, .deleted = 0, .inserted = "" };
    }
    const inserted_text = try joined.toOwnedSlice(a);
    // 뒤에서부터 변경하면 이후 구조 병합 전의 문단 번호를 유지할 수 있습니다.
    for (0..ranges.len) |i| {
        const index = ranges.len - i - 1;
        const range = ranges[index];
        const inserted = if (index == 0) inserted_text else "";
        commands[i] = if (format == .hwp5)
            .{ .splice_text = .{ .section = range.section, .paragraph = range.paragraph, .start_unit = range.start, .end_unit = range.end, .utf8 = inserted } }
        else
            .{ .section = range.section, .paragraph = range.paragraph, .start = range.start, .deleted = range.end - range.start, .inserted = inserted };
    }
    for (commands[ranges.len..merged_end]) |*command| command.* = if (format == .hwp5)
        .{ .merge_paragraph = .{ .section = ranges[0].section, .paragraph = ranges[0].paragraph } }
    else
        .{ .kind = .merge, .section = ranges[0].section, .paragraph = ranges[0].paragraph, .start = 0, .deleted = 0, .inserted = "" };
    return .{ .commands = commands, .text = inserted_text };
}

fn lineText(bytes: []const u8, terminated: bool) []const u8 {
    return if (terminated and bytes.len > 0 and bytes[bytes.len - 1] == '\r') bytes[0 .. bytes.len - 1] else bytes;
}
/// HWP 5 writes a tab as an eight-unit control.
fn lineUnits(comptime format: Format, a: std.mem.Allocator, bytes: []const u8) !u32 {
    const units = try std.unicode.utf8ToUtf16LeAlloc(a, bytes);
    defer a.free(units);
    const tabs = if (format == .hwp5) std.mem.count(u8, bytes, "\t") * 7 else 0;
    return std.math.cast(u32, units.len + tabs) orelse error.LimitExceeded;
}

test "paragraph replacement splits a line after its tabs as each format stores them" {
    const a = std.testing.allocator;
    const ranges = [_]Range{.{ .section = 0, .paragraph = 1, .start = 2, .end = 3 }};
    const hwp = try build(.hwp5, a, &ranges, &.{3}, "가\t나\n\t\n끝");
    defer hwp.deinit(a);
    const hwpx = try build(.hwpx, a, &ranges, &.{3}, "가\t나\n\t\n끝");
    defer hwpx.deinit(a);
    try std.testing.expectEqualStrings("가\t나\t끝", hwp.commands[0].splice_text.utf8);
    try std.testing.expectEqual(@as(u32, 20), hwp.commands[1].split_paragraph.at_unit);
    try std.testing.expectEqual(@as(u32, 12), hwp.commands[2].split_paragraph.at_unit);
    try std.testing.expectEqual(@as(u32, 6), hwpx.commands[1].start);
    try std.testing.expectEqual(@as(u32, 5), hwpx.commands[2].start);
}

test "paragraph replacement multiline plans release every failed allocation" {
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(a: std.mem.Allocator) !void {
            const ranges = [_]Range{ .{ .section = 0, .paragraph = 5, .start = 1, .end = 4 }, .{ .section = 0, .paragraph = 6, .start = 0, .end = 4 }, .{ .section = 0, .paragraph = 7, .start = 0, .end = 2 } };
            const hwp = try build(.hwp5, a, &ranges, &.{ 4, 4, 4 }, "한😀\r\n\n둘\r");
            defer hwp.deinit(a);
            const hwpx = try build(.hwpx, a, &ranges, &.{ 4, 4, 4 }, "한😀\r\n\n둘\r");
            defer hwpx.deinit(a);
            try std.testing.expectEqual(@as(usize, 7), hwp.commands.len);
            try std.testing.expectEqual(@as(usize, 7), hwpx.commands.len);
            try std.testing.expectEqualStrings("한😀둘\r", hwp.commands[2].splice_text.utf8);
            try std.testing.expectEqualStrings("한😀둘\r", hwpx.commands[2].inserted);
            for ([_]usize{ 5, 6 }) |i| {
                try std.testing.expectEqual(@as(usize, 5), hwpx.commands[i].paragraph);
                try std.testing.expectEqual(@as(u32, 4), hwpx.commands[i].start);
            }
        }
    }.run, .{});
}

test "paragraph replacement plans accept exact line limit and reject late invalid UTF8" {
    const a = std.testing.allocator;
    const ranges = [_]Range{.{ .section = 0, .paragraph = 1, .start = 0, .end = 0 }};
    const separators: [4096]u8 = @splat('\n');
    const hwp = try build(.hwp5, a, &ranges, &.{0}, separators[0..4095]);
    defer hwp.deinit(a);
    const hwpx = try build(.hwpx, a, &ranges, &.{0}, separators[0..4095]);
    defer hwpx.deinit(a);
    try std.testing.expectEqual(@as(usize, 4096), hwp.commands.len);
    try std.testing.expectEqual(@as(usize, 4096), hwpx.commands.len);
    try std.testing.expectEqual(@as(usize, 1), hwp.commands[4095].split_paragraph.paragraph);
    try std.testing.expectEqual(@as(usize, 1), hwpx.commands[4095].paragraph);
    try std.testing.expectError(error.LimitExceeded, build(.hwp5, a, &ranges, &.{0}, &separators));
    try std.testing.expectError(error.LimitExceeded, build(.hwpx, a, &ranges, &.{0}, &separators));
    try std.testing.expectError(error.InvalidUtf8, build(.hwp5, a, &ranges, &.{0}, "한😀\n\n\xff"));
    try std.testing.expectError(error.InvalidUtf8, build(.hwpx, a, &ranges, &.{0}, "한😀\n\n\xff"));
}

test "paragraph replacement command plan preserves order and rejects gaps and wraparound" {
    const a = std.testing.allocator;
    const ranges = [_]Range{ .{ .section = 0, .paragraph = 5, .start = 1, .end = 4 }, .{ .section = 0, .paragraph = 6, .start = 0, .end = 2 } };
    const plan = try build(.hwp5, a, &ranges, &.{ 4, 4 }, "한😀");
    defer plan.deinit(a);
    const commands = plan.commands;
    try std.testing.expectEqual(@as(usize, 3), commands.len);
    try std.testing.expectEqual(@as(usize, 6), commands[0].splice_text.paragraph);
    try std.testing.expectEqualStrings("한😀", commands[1].splice_text.utf8);
    try std.testing.expectEqual(@as(usize, 5), commands[2].merge_paragraph.paragraph);
    var invalid = ranges;
    invalid[1].paragraph = 7;
    try std.testing.expectError(error.InvalidTextPosition, build(.hwpx, a, &invalid, &.{ 4, 4 }, ""));
    invalid[0].paragraph = std.math.maxInt(u32);
    invalid[1].paragraph = 0;
    try std.testing.expectError(error.InvalidTextPosition, build(.hwp5, a, &invalid, &.{ 4, 4 }, ""));
    try std.testing.expectError(error.InvalidTextPosition, build(.hwp5, a, &ranges, &.{ 5, 4 }, ""));
    try std.testing.expectError(error.InvalidTextPosition, build(.hwp5, a, &ranges, &.{4}, ""));
    try std.testing.expectError(error.InvalidTextPosition, build(.hwp5, a, &ranges, &.{ 4, 1 }, ""));
}

test "paragraph replacement command plan edits actual HWP5 paragraphs in one history transaction" {
    const a = std.testing.allocator;
    const edit = @import("../hwp5/edit/style_preservation.zig");
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/parashape.hwp", a, .limited(4_000_000));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    var history = try @import("../hwp5/edit/editor_history.zig").History.init(a, session, 8, 4_000_000);
    defer history.deinit();
    const ranges = [_]Range{ .{ .section = 0, .paragraph = 5, .start = 1, .end = 4 }, .{ .section = 0, .paragraph = 6, .start = 0, .end = 2 } };
    const first_before = try session.copyText(a, 0, 5);
    defer a.free(first_before);
    const second_before = try session.copyText(a, 0, 6);
    defer a.free(second_before);
    const plan = try build(.hwp5, a, &ranges, &.{ @intCast(first_before.len / 2 - 1), @intCast(second_before.len / 2 - 1) }, "한😀");
    defer plan.deinit(a);
    const commands = plan.commands;
    try std.testing.expect(try history.applyBatch(session, commands));
    const text = try session.copyText(a, 0, 5);
    defer a.free(text);
    const expected = try std.unicode.utf8ToUtf16LeAlloc(a, "문한😀 7\r");
    defer a.free(expected);
    try std.testing.expectEqualSlices(u8, std.mem.sliceAsBytes(expected), text);
    try std.testing.expect(try history.undo(session));
    try std.testing.expect(!try history.undo(session));
    const restored = try session.save(a, .{});
    defer a.free(restored.bytes);
    try std.testing.expectEqualSlices(u8, input, restored.bytes);
}

test "paragraph replacement command plan edits actual HWPX and rolls back a late merge refusal" {
    const a = std.testing.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/charshape.hwpx", a, .limited(4_000_000));
    defer a.free(input);
    var session = try @import("../hwpx/editor_session.zig").open(a, input, .{});
    defer session.deinit();
    var history = try @import("../hwpx/editor_history.zig").History.init(&session, 8, 4_000_000);
    defer history.deinit();
    const first = try session.anchorText(0, 2);
    defer a.free(first);
    const second = try session.anchorText(0, 3);
    defer a.free(second);
    const units = try std.unicode.utf8ToUtf16LeAlloc(a, first);
    defer a.free(units);
    const ranges = [_]Range{ .{ .section = 0, .paragraph = 2, .start = 0, .end = @intCast(units.len) }, .{ .section = 0, .paragraph = 3, .start = 0, .end = 0 } };
    const second_units = try std.unicode.utf8ToUtf16LeAlloc(a, second);
    defer a.free(second_units);
    const plan = try build(.hwpx, a, &ranges, &.{ @intCast(units.len), @intCast(second_units.len) }, "한😀");
    defer plan.deinit(a);
    const commands = plan.commands;
    try std.testing.expect(try history.applyBatch(&session, commands));
    const text = try session.anchorText(0, 2);
    defer a.free(text);
    const expected = try std.fmt.allocPrint(a, "한😀{s}", .{second});
    defer a.free(expected);
    try std.testing.expectEqualStrings(expected, text);
    const saved = try session.save();
    defer a.free(saved);
    try std.testing.expect(try history.undo(&session));
    try std.testing.expect(!try history.undo(&session));
    commands[2].paragraph = std.math.maxInt(u32);
    try std.testing.expectError(error.InvalidParagraphIndex, history.applyBatch(&session, commands));
    const restored = try session.save();
    defer a.free(restored);
    try std.testing.expectEqualSlices(u8, input, restored);
    try std.testing.expect(try history.redo(&session));
    const redone = try session.save();
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, saved, redone);
    try std.testing.expect(try history.undo(&session));
    const multiline = try build(.hwpx, a, &ranges, &.{ @intCast(units.len), @intCast(second_units.len) }, "한😀\r\n\n둘");
    defer multiline.deinit(a);
    try std.testing.expect(try history.applyBatch(&session, multiline.commands));
    const first_line = try session.anchorText(0, 2);
    defer a.free(first_line);
    const empty_line = try session.anchorText(0, 3);
    defer a.free(empty_line);
    const last_line = try session.anchorText(0, 4);
    defer a.free(last_line);
    const expected_last = try std.fmt.allocPrint(a, "둘{s}", .{second});
    defer a.free(expected_last);
    try std.testing.expectEqualStrings("한😀", first_line);
    try std.testing.expectEqualStrings("", empty_line);
    try std.testing.expectEqualStrings(expected_last, last_line);
    try std.testing.expect(try history.undo(&session));
    const original_again = try session.save();
    defer a.free(original_again);
    try std.testing.expectEqualSlices(u8, input, original_again);
}

test "paragraph replacement keeps the notes before a pasted line in their paragraph" {
    const a = std.testing.allocator;
    const edit = @import("../hwp5/edit/style_preservation.zig");
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp", a, .limited(4_000_000));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    const count = try session.paragraphCount(0);
    const length: u32 = try session.editableTextLength(a, 0, 0);
    const plan = try build(.hwp5, a, &.{.{ .section = 0, .paragraph = 0, .start = length, .end = length }}, &.{length}, "하나\n둘\n셋");
    defer plan.deinit(a);
    var history = try @import("../hwp5/edit/editor_history.zig").History.init(a, session, 4, 4_000_000);
    defer history.deinit();
    const note = try session.copyText(a, 0, 1);
    defer a.free(note);
    try std.testing.expect(try history.applyBatch(session, plan.commands));
    try std.testing.expectEqual(count + 2, try session.paragraphCount(0));
    // The two notes of the first paragraph follow it, and then the later lines.
    const kept = try session.copyText(a, 0, 1);
    defer a.free(kept);
    try std.testing.expectEqualSlices(u8, note, kept);
    for ([_][]const u8{ "둘\r", "셋\r" }, 3..) |line, paragraph| {
        const units = try std.unicode.utf8ToUtf16LeAlloc(a, line);
        defer a.free(units);
        const text = try session.copyText(a, 0, paragraph);
        defer a.free(text);
        try std.testing.expectEqualSlices(u8, std.mem.sliceAsBytes(units), text);
    }
}
