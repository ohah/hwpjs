//! Text that takes the place of what fields show, such as the number in a cross reference.
const std = @import("std");

/// `start` and `end` are those of `reference_source.Reference`. All fields stand in one section.
pub const Value = struct { paragraph: u32, start: u32, end: u32, text: []const u8 };
const max_fields = 4096;
const max_text_bytes = 4096;

pub fn validate(values: []const Value) !void {
    if (values.len == 0) return error.InvalidControlInsertRequest;
    if (values.len > max_fields) return error.LimitExceeded;
    for (values) |value| {
        if (value.end < value.start or value.text.len == 0) return error.InvalidControlInsertRequest;
        if (value.text.len > max_text_bytes) return error.LimitExceeded;
        if (!std.unicode.utf8ValidateSlice(value.text)) return error.InvalidControlInsertRequest;
        for (value.text) |byte| if (byte < ' ') return error.InvalidControlInsertRequest;
    }
}
