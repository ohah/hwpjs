//! What the numbers in front of paragraphs look like, for the seven levels of a definition.
const std = @import("std");
const Format = @FieldType(@import("control_insertion.zig").PageNumber, "format");

pub const levels = 7;
/// `^1` in the text of the first level is its number, `^2` that of the second.
pub const Level = struct { format: Format, text: []const u8 };
pub const Values = struct {
    levels: []const Level,
    /// The paragraph at the place and those behind it that take a number of the first level.
    paragraphs: u32 = 1,
};

pub fn validate(value: Values) !void {
    if (value.levels.len != levels or value.paragraphs == 0) return error.InvalidControlInsertRequest;
    for (value.levels, 1..) |level, number| {
        if (level.text.len > 32) return error.LimitExceeded;
        const own = [2]u8{ '^', '0' + @as(u8, @intCast(number)) };
        if (!std.unicode.utf8ValidateSlice(level.text) or std.mem.indexOf(u8, level.text, &own) == null) return error.InvalidControlInsertRequest;
        for (level.text) |byte| if (byte < ' ') return error.InvalidControlInsertRequest;
    }
}
