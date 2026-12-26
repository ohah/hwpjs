//! An edit saves the whole document once to check itself, and the display right behind it asks for the
//! same bytes. A single-threaded WASM instance hands them over instead of writing them again.
const std = @import("std");
const editor = @import("editor_session.zig");
const Held = struct { allocator: std.mem.Allocator, owner: usize, serial: u64, bytes: []u8 };

/// Only the owner of the one live session turns this on. It has to drop the bytes at every other
/// change of the session, at every failure and when it closes.
pub var enabled = false;
var held: ?Held = null;

pub fn drop() void {
    if (held) |value| value.allocator.free(value.bytes);
    held = null;
}

/// Takes the bytes. They are the save of the session as its running transaction leaves it.
pub fn offer(session: *const editor.Session, bytes: []u8) void {
    drop();
    if (!enabled or !session.history_delta_managed or !session.history_transaction_active or
        session.formatting_batch != null or @import("created_table_host_splice.zig").hasPending(session) or
        session.mutation_serial == std.math.maxInt(u64))
    {
        session.allocator.free(bytes);
        return;
    }
    held = .{ .allocator = session.allocator, .owner = @intFromPtr(session), .serial = session.mutation_serial + 1, .bytes = bytes };
}

/// The bytes of the edit just before, once. The caller owns them.
pub fn take(session: *const editor.Session) ?[]u8 {
    const value = held orelse return null;
    if (value.owner == @intFromPtr(session) and value.serial == session.mutation_serial and !session.history_transaction_active) {
        held = null;
        return value.bytes;
    }
    drop();
    return null;
}

test "the checked bytes of an edit serve the next display once" {
    const a = std.testing.allocator;
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/charshape.hwpx", a, .limited(4_000_000));
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    enabled = true;
    defer {
        drop();
        enabled = false;
    }
    const paragraph = session.sections[0].first_paragraph + 1;
    try std.testing.expect(try session.splitParagraph(0, paragraph, 1, 0));
    const served = held.?.bytes.ptr;
    const shown = try @import("editor_display_save.zig").save(&session);
    defer a.free(shown);
    try std.testing.expectEqual(served, shown.ptr);
    const again = try @import("editor_display_save.zig").save(&session);
    defer a.free(again);
    try std.testing.expect(again.ptr != shown.ptr);
    try std.testing.expectEqualSlices(u8, again, shown);
    // The next edit leaves the bytes behind.
    try std.testing.expect(try session.mergeParagraph(0, paragraph));
    try std.testing.expect(try session.splice(0, paragraph, 0, 0, "가"));
    const typed = try @import("editor_display_save.zig").save(&session);
    defer a.free(typed);
    const saved = try session.save();
    defer a.free(saved);
    try std.testing.expectEqualSlices(u8, saved, typed);
    try std.testing.expect(held == null);
}
