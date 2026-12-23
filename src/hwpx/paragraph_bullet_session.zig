const Session = @import("editor_session.zig").Session;
const Bullet = @import("../model/formatting_patch.zig").Bullet;

/// 글머리표는 문단 모양의 한 항목이다. 다른 문단 서식을 바꿀 수 있는 문단이면 똑같이 받는다.
pub fn apply(session: *Session, section: usize, paragraph: usize, value: Bullet) !bool {
    return @import("paragraph_alignment_session.zig").applyWithBullet(session, section, paragraph, null, .{}, null, .{}, .{}, value);
}

test "paragraph bullet history restores resources after checkpoint budget failure and preserves redo" {
    const std = @import("std");
    const a = std.testing.allocator;
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/lists-bullet.hwpx", a, .limited(4_000_000));
    defer a.free(bytes);
    var session = try @import("editor_session.zig").open(a, bytes, .{});
    defer session.deinit();
    const checkpoint = @import("editor_checkpoint.zig");
    const histories = @import("editor_history.zig");
    var history = try histories.History.init(&session, 8, 4_000_000);
    defer history.deinit();
    const initial_size = try checkpoint.size(&session, 4_000_000);
    history.max_checkpoint_bytes = initial_size;
    const command: histories.Command = .{ .kind = .paragraph_bullet, .section = 0, .paragraph = 5, .start = 0, .deleted = 0, .inserted = "", .paragraph_bullet = .{ .id = 7 } };
    try std.testing.expectError(error.LimitExceeded, history.apply(&session, command));
    try std.testing.expectEqual(@as(usize, 0), session.paragraph_resources.entries.items.len);
    const unchanged = try session.save();
    defer a.free(unchanged);
    try std.testing.expectEqualSlices(u8, bytes, unchanged);
    history.max_checkpoint_bytes = 4_000_000;
    try std.testing.expect(try history.apply(&session, command));
    const saved = try session.save();
    defer a.free(saved);
    try std.testing.expect(try history.undo(&session));
    history.max_checkpoint_bytes = initial_size;
    try std.testing.expectError(error.LimitExceeded, history.apply(&session, command));
    history.max_checkpoint_bytes = 4_000_000;
    try std.testing.expect(try history.redo(&session));
    const redone = try session.save();
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, saved, redone);
}
