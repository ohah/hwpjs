//! Replacing a range that holds notes, on a file whose notes are numbered 1 and 2.
const std = @import("std");
const edit = @import("style_preservation.zig");
const History = @import("editor_history.zig").History;
const Range = @import("object_range_delete.zig").Range;

fn input(a: std.mem.Allocator) ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp", a, .limited(4_000_000));
}
fn expectText(session: *edit.Session, a: std.mem.Allocator, paragraph: usize, expected: []const u8) !void {
    const units = try std.unicode.utf8ToUtf16LeAlloc(a, expected);
    defer a.free(units);
    const text = try session.copyText(a, 0, paragraph);
    defer a.free(text);
    // The settings at the start of a paragraph are not part of the comparison.
    try std.testing.expect(std.mem.endsWith(u8, text, std.mem.sliceAsBytes(units)));
}

test "object range deletion removes a note, renumbers the next one and comes back" {
    const a = std.testing.allocator;
    const bytes = try input(a);
    defer a.free(bytes);
    try std.testing.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator, source: []const u8) !void {
            const session = try edit.Session.open(allocator, source);
            defer session.close();
            var history = try History.init(allocator, session, 4, 4_000_000);
            defer history.deinit();
            const count = try session.paragraphCount(0);
            const ranges = [_]Range{.{ .section = 0, .paragraph = 0, .start = 18, .end = 28 }};
            const at = try session.objectRangeCaret(allocator, &ranges);
            try std.testing.expectEqual(@as(u32, 18), at);
            try std.testing.expect(try history.applyBatch(session, &.{.{ .replace_object_ranges = .{ .ranges = &ranges, .utf8 = "새", .at = at } }}));
            try std.testing.expectEqual(count - 1, try session.paragraphCount(0));
            try expectText(session, allocator, 1, " 각주 두 번째입니다.\r");
            const saved = try session.save(allocator, .{ .allow_stale_layout = true });
            defer allocator.free(saved.bytes);
            const reopened = try edit.Session.open(allocator, saved.bytes);
            defer reopened.close();
            try expectText(reopened, allocator, 1, " 각주 두 번째입니다.\r");
            try std.testing.expect(try history.undo(session));
            const restored = try session.save(allocator, .{});
            defer allocator.free(restored.bytes);
            try std.testing.expectEqualSlices(u8, source, restored.bytes);
        }
    }.run, .{bytes});
}

test "object range deletion joins paragraphs and refuses a cut control" {
    const a = std.testing.allocator;
    const bytes = try input(a);
    defer a.free(bytes);
    const session = try edit.Session.open(a, bytes);
    defer session.close();
    var history = try History.init(a, session, 4, 4_000_000);
    defer history.deinit();
    const count = try session.paragraphCount(0);
    const length = try session.editableTextLength(a, 0, 0);
    const cut = [_]Range{.{ .section = 0, .paragraph = 0, .start = 18, .end = 24 }};
    try std.testing.expectError(error.SplitControlToken, history.applyBatch(session, &.{.{ .replace_object_ranges = .{ .ranges = &cut, .utf8 = "", .at = 18 } }}));
    const wrong = [_]Range{.{ .section = 0, .paragraph = 0, .start = 18, .end = 28 }};
    try std.testing.expectError(error.InvalidTextPosition, history.applyBatch(session, &.{.{ .replace_object_ranges = .{ .ranges = &wrong, .utf8 = "", .at = 19 } }}));
    // The four notes of both paragraphs go, and the second paragraph joins the first.
    const next = 3;
    const end = try session.editableTextLength(a, 0, next);
    const ranges = [_]Range{ .{ .section = 0, .paragraph = 0, .start = 18, .end = length }, .{ .section = 0, .paragraph = next, .start = 0, .end = end } };
    const at = try session.objectRangeCaret(a, &ranges);
    try std.testing.expect(try history.applyBatch(session, &.{.{ .replace_object_ranges = .{ .ranges = &ranges, .utf8 = "끝", .at = at } }}));
    try std.testing.expectEqual(count - 5, try session.paragraphCount(0));
    try expectText(session, a, 0, "각주끝\r");
    try std.testing.expect(try history.undo(session));
    const restored = try session.save(a, .{});
    defer a.free(restored.bytes);
    try std.testing.expectEqualSlices(u8, bytes, restored.bytes);
}
