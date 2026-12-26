//! What the numbers in front of paragraphs look like, for the seven levels of a definition, and
//! where they begin again.
const std = @import("std");

/// The names of both formats, by the numbers that HWP5 keeps in four bits.
pub const Format = enum(u4) { digit, circled_digit, roman_capital, roman_small, latin_capital, latin_small, circled_latin_capital, circled_latin_small, hangul_syllable, circled_hangul_syllable, hangul_jamo, circled_hangul_jamo, hangul_phonetic, ideograph, circled_ideograph, decagon_circle };
pub const levels = 7;
/// `^1` in the text of the first level is its number, `^2` that of the second.
pub const Level = struct { format: Format, text: []const u8, start: u32 = 1 };
pub const Values = struct {
    levels: []const Level = &.{},
    /// The paragraph at the place and those behind it that take a number of the first level.
    paragraphs: u32 = 1,
    /// The definition that changes, for every paragraph that has it. Without it one is added.
    id: ?u32 = null,
    /// The number that the paragraph at the place takes instead. Those behind it count on.
    restart: ?u32 = null,
    /// The file, in base 64, of a picture that stands before the paragraphs in place of a number.
    /// With `id` the bullet of that number shows it from now on.
    picture: ?[]const u8 = null,
    /// The paragraphs take an empty box to tick in place of a number.
    check: bool = false,
    /// The boxes of the paragraphs, which have one, are ticked or empty.
    ticked: ?bool = null,
    /// The new definition counts the outline of the section instead of paragraphs.
    outline: bool = false,
};
const max_text_bytes = 128;
const max_start = std.math.maxInt(u16);

pub fn validate(value: Values) !void {
    if (value.check or value.ticked != null) return if ((value.check and value.ticked != null) or value.levels.len != 0 or value.id != null or value.restart != null or value.picture != null or value.outline or value.paragraphs == 0) error.InvalidControlInsertRequest;
    if (value.outline and (value.id != null or value.restart != null or value.picture != null)) return error.InvalidControlInsertRequest;
    if (value.restart) |first| return if (first == 0 or first > max_start or value.levels.len != 0 or value.id != null or value.picture != null) error.InvalidControlInsertRequest;
    if (value.picture) |file| return if (file.len == 0 or value.levels.len != 0 or value.paragraphs == 0) error.InvalidControlInsertRequest;
    if (value.levels.len != levels or value.paragraphs == 0) return error.InvalidControlInsertRequest;
    for (value.levels, 1..) |level, number| {
        if (level.text.len > max_text_bytes) return error.LimitExceeded;
        if (level.start == 0 or level.start > max_start) return error.InvalidControlInsertRequest;
        if (!std.unicode.utf8ValidateSlice(level.text) or !shows(level.text, @intCast(number))) return error.InvalidControlInsertRequest;
        for (level.text) |byte| if (byte < ' ') return error.InvalidControlInsertRequest;
    }
}

/// Text with a number has that of its own level. `^n` is the numbers of all levels down to it.
fn shows(text: []const u8, level: u8) bool {
    if (std.mem.indexOfScalar(u8, text, '^') == null) return true;
    for ([_]u8{ '0' + level, 'n', 'N' }) |sign| if (std.mem.indexOf(u8, text, &.{ '^', sign }) != null) return true;
    return false;
}
