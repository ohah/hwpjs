//! Makes a style of the shape that a paragraph has, gives that shape to a style of the document, or
//! gives a style another name or takes it away.
const std = @import("std");

pub const Values = struct {
    /// The style that changes. Without one a new style is made.
    id: ?u32 = null,
    /// The name of a new style, or the next one of a style. No other style of the document has it.
    name: []const u8 = "",
    /// Paragraphs of a style that goes away take the first style of the document.
    action: enum { shape, name, remove } = .shape,
};
const max_name_bytes = 256;

pub fn validate(value: Values) !void {
    const named = std.mem.trim(u8, value.name, " ").len != 0;
    const complete = switch (value.action) {
        .shape => (value.id == null) == named,
        .name => value.id != null and named,
        .remove => value.id != null and value.name.len == 0,
    };
    if (!complete) return error.InvalidControlInsertRequest;
    if (value.name.len > max_name_bytes) return error.LimitExceeded;
    if (!std.unicode.utf8ValidateSlice(value.name)) return error.InvalidControlInsertRequest;
    for (value.name) |byte| if (byte < ' ') return error.InvalidControlInsertRequest;
}
