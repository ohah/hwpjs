//! Interpret only explicitly requested paragraph boundaries. Literal input
//! retains its line endings as text for existing API callers.
const std = @import("std");

pub const ParagraphLines = struct {
    remaining: ?[]const u8,
    split: bool,

    pub fn init(body: []const u8, split: bool) ParagraphLines {
        return .{ .remaining = body, .split = split };
    }

    pub fn count(body: []const u8, split: bool) usize {
        return if (split) std.mem.count(u8, body, "\n") + 1 else 1;
    }

    pub fn next(self: *ParagraphLines) ?[]const u8 {
        const bytes = self.remaining orelse return null;
        if (self.split) if (std.mem.indexOfScalar(u8, bytes, '\n')) |end| {
            self.remaining = bytes[end + 1 ..];
            const line = bytes[0..end];
            return if (std.mem.endsWith(u8, line, "\r")) line[0 .. line.len - 1] else line;
        };
        self.remaining = null;
        return bytes;
    }
};
