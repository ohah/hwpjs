//! Strict nullable presence change. Missing and null have different meanings.
const std = @import("std");
const presence = @import("../hwpx/chart_title_presence.zig");
pub const max_bytes = 12 * presence.max_title_bytes + 128;
const invalid = error.InvalidChartTitlePresenceRequest;

pub const Parsed = struct {
    json: std.json.Parsed(std.json.Value),
    expected: ?[]const u8,
    value: ?[]const u8,

    pub fn deinit(self: *Parsed) void {
        self.json.deinit();
    }
};

fn nullable(value: std.json.Value) !?[]const u8 {
    switch (value) {
        .null => return null,
        .string => |text| {
            if (text.len > presence.max_title_bytes) return error.LimitExceeded;
            return text;
        },
        else => return invalid,
    }
}

pub fn parse(a: std.mem.Allocator, bytes: []const u8) !Parsed {
    if (bytes.len == 0 or bytes.len > max_bytes) return error.LimitExceeded;
    const json = try std.json.parseFromSlice(std.json.Value, a, bytes, .{ .duplicate_field_behavior = .@"error" });
    errdefer json.deinit();
    if (json.value != .object or json.value.object.count() != 2) return invalid;
    return .{
        .json = json,
        .expected = try nullable(json.value.object.get("expected") orelse return invalid),
        .value = try nullable(json.value.object.get("value") orelse return invalid),
    };
}
