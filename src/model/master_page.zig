//! What stands behind the text of the pages of a section: lines that make it, or new words for one
//! that is there.
const std = @import("std");

pub const Pages = enum { both, even, odd };
pub const Alignment = enum { left, center, right };
pub const Position = enum { top, center, bottom };
/// Words of a paragraph that is there, by its order.
pub const Text = struct { index: u32, text: []const u8 };
/// Stands for the number of the page in a line.
pub const page_number = "\u{fffc}";

/// One of the three ways is given.
pub const Values = struct {
    pages: Pages,
    remove: bool = false,
    /// In place of everything that is there.
    lines: ?[]const []const u8 = null,
    alignment: Alignment = .left,
    position: Position = .top,
    texts: ?[]const Text = null,
};

pub const Observed = struct {
    pages: Pages,
    /// Null for one that holds more than lines of text.
    lines: ?[]const []const u8,
    alignment: Alignment,
    position: Position,
    texts: []const Text,
};

const max_lines = 200;
const max_bytes = 16 * 1024;

fn words(text: []const u8) !void {
    if (text.len > max_bytes) return error.LimitExceeded;
    if (!std.unicode.utf8ValidateSlice(text)) return error.InvalidControlInsertRequest;
    for (text) |byte| if (byte < ' ') return error.InvalidControlInsertRequest;
}

pub fn validate(value: Values) !void {
    const ways = @as(u8, @intFromBool(value.remove)) + @intFromBool(value.lines != null) + @intFromBool(value.texts != null);
    if (ways != 1) return error.InvalidControlInsertRequest;
    if (value.lines) |lines| {
        if (lines.len == 0) return error.InvalidControlInsertRequest;
        if (lines.len > max_lines) return error.LimitExceeded;
        for (lines) |line| try words(line);
    }
    if (value.texts) |texts| {
        if (texts.len == 0) return error.InvalidControlInsertRequest;
        if (texts.len > max_lines) return error.LimitExceeded;
        for (texts, 0..) |text, order| {
            try words(text.text);
            if (std.mem.indexOf(u8, text.text, page_number) != null) return error.InvalidControlInsertRequest;
            for (texts[0..order]) |before| if (before.index == text.index) return error.InvalidControlInsertRequest;
        }
    }
}

test "master page takes one way at a time" {
    try validate(.{ .pages = .odd, .remove = true });
    try validate(.{ .pages = .both, .lines = &.{ "words", page_number } });
    try std.testing.expectError(error.InvalidControlInsertRequest, validate(.{ .pages = .both }));
    try std.testing.expectError(error.InvalidControlInsertRequest, validate(.{ .pages = .both, .remove = true, .lines = &.{"words"} }));
    try std.testing.expectError(error.InvalidControlInsertRequest, validate(.{ .pages = .both, .texts = &.{ .{ .index = 1, .text = "a" }, .{ .index = 1, .text = "b" } } }));
}
