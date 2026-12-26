//! The tab stops of paragraphs. They stand in a definition of the document.
const std = @import("std");

pub const Align = enum(u8) { left, right, center, decimal };
/// The dash of saved files is a row of dots.
pub const Leader = enum(u8) { none, solid, dash = 3 };
pub const Stop = struct {
    /// From the left edge of the text, 7200 per inch.
    position: u32,
    @"align": Align = .left,
    leader: Leader = .none,
};
pub const max_stops = 256;
pub const Values = struct {
    /// One stop, for paragraphs that set a number at the end of their line.
    position: ?u32 = null,
    @"align": Align = .right,
    leader: Leader = .none,
    /// All stops in their order, in place of the one above. An empty list takes them away.
    stops: ?[]const Stop = null,
    /// Stops of their own accord at the indent of the lines and at the right edge.
    auto_left: bool = false,
    auto_right: bool = false,
    /// The paragraph at the place and those behind it that take the definition.
    paragraphs: u32 = 1,
    /// Takes their numbers and side margins away, so the stop is as far as it says.
    plain: bool = false,

    pub fn list(self: *const Values, one: *[1]Stop) []const Stop {
        if (self.stops) |stops| return stops;
        one[0] = .{ .position = self.position orelse 0, .@"align" = self.@"align", .leader = self.leader };
        return one;
    }
};
pub fn validate(value: Values) !void {
    if (value.paragraphs == 0 or value.paragraphs > 65535) return error.InvalidControlInsertRequest;
    if ((value.position == null) == (value.stops == null)) return error.InvalidControlInsertRequest;
    var one: [1]Stop = undefined;
    const stops = value.list(&one);
    if (stops.len > max_stops) return error.InvalidControlInsertRequest;
    var before: u32 = 0;
    for (stops) |stop| {
        if (stop.position <= before or stop.position > 0x3fffffff) return error.InvalidControlInsertRequest;
        before = stop.position;
    }
}
test "stops stand in their order and take the place of the one" {
    try validate(.{ .position = 10 });
    try validate(.{ .stops = &.{} });
    try validate(.{ .stops = &.{ .{ .position = 10 }, .{ .position = 11, .@"align" = .decimal } } });
    try std.testing.expectError(error.InvalidControlInsertRequest, validate(.{}));
    try std.testing.expectError(error.InvalidControlInsertRequest, validate(.{ .position = 10, .stops = &.{} }));
    try std.testing.expectError(error.InvalidControlInsertRequest, validate(.{ .stops = &.{ .{ .position = 10 }, .{ .position = 10 } } }));
}
