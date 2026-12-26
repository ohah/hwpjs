//! A tab definition with one stop, for paragraphs that set a number at the end of their line.
pub const Align = enum(u8) { left, right, center, decimal };
/// The dash of saved files is a row of dots.
pub const Leader = enum(u8) { none, solid, dash = 3 };
pub const Values = struct {
    /// From the left edge of the text, 7200 per inch.
    position: u32,
    @"align": Align = .right,
    leader: Leader = .none,
    /// The paragraph at the place and those behind it that take the definition.
    paragraphs: u32 = 1,
    /// Takes their numbers and side margins away, so the stop is as far as it says.
    plain: bool = false,
};
pub fn validate(value: Values) !void {
    if (value.position == 0 or value.position > 0x3fffffff or value.paragraphs == 0 or value.paragraphs > 65535) return error.InvalidControlInsertRequest;
}
