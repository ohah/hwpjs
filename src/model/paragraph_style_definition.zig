//! Makes a style of the shape that a paragraph has, or gives that shape to a style of the document.
const std = @import("std");

pub const Values = struct {
    /// The style that takes the shape. Without one a new style is made.
    id: ?u32 = null,
    /// The name of a new style. No other style of the document has it.
    name: []const u8 = "",
};
const max_name_bytes = 256;

pub fn validate(value: Values) !void {
    if ((value.id == null) != (std.mem.trim(u8, value.name, " ").len != 0)) return error.InvalidControlInsertRequest;
    if (value.name.len > max_name_bytes) return error.LimitExceeded;
    if (!std.unicode.utf8ValidateSlice(value.name)) return error.InvalidControlInsertRequest;
    for (value.name) |byte| if (byte < ' ') return error.InvalidControlInsertRequest;
}
