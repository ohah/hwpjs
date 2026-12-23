//! Stored automatic numbers after a deletion. A number follows its predecessor
//! until the file starts again, so per-page and per-section numbering need no
//! layout: a stored number that does not continue the row ends the change.
const std = @import("std");

pub const Chain = struct {
    previous: ?u32 = null,
    removed: u32 = 0,

    /// Visit the stored numbers in document order. Null keeps the stored number.
    pub fn next(self: *Chain, stored: u32, gone: bool) ?u32 {
        if (self.previous) |previous| if (stored != previous +| 1) {
            self.removed = 0;
        };
        self.previous = stored;
        if (gone) {
            self.removed += 1;
            return null;
        }
        return if (self.removed == 0) null else stored -| self.removed;
    }
    /// The file sets a new first number here.
    pub fn restart(self: *Chain) void {
        self.* = .{};
    }
};

test "numbers close the gap and stop where the file starts again" {
    var chain: Chain = .{};
    const stored = [_]u32{ 1, 2, 3, 4, 5, 1, 2 };
    const gone = [_]bool{ false, true, false, true, false, false, false };
    const expected = [_]?u32{ null, null, 2, null, 3, null, null };
    for (stored, gone, expected) |number, removed, value| try std.testing.expectEqual(value, chain.next(number, removed));
    chain = .{};
    try std.testing.expectEqual(null, chain.next(1, true));
    chain.restart();
    try std.testing.expectEqual(null, chain.next(2, false));
}
