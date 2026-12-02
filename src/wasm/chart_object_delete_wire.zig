//! Shared one-shot chart deletion wire. The key never carries source addresses.
const std = @import("std");

pub fn encodeKey(a: std.mem.Allocator, key: u64) ![]u8 {
    var buf: [20]u8 = undefined;
    const text = try std.fmt.bufPrint(&buf, "{d}", .{key});
    return std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .leaseKey = text }, .{});
}

pub fn parseKey(a: std.mem.Allocator, bytes: []const u8) !u64 {
    if (bytes.len == 0 or bytes.len > 256) return error.InvalidChartDeleteRequest;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{ .duplicate_field_behavior = .@"error" });
    defer parsed.deinit();
    const root = parsed.value;
    if (root != .object or root.object.count() != 2) return error.InvalidChartDeleteRequest;
    const schema = root.object.get("schemaVersion") orelse return error.InvalidChartDeleteRequest;
    const key = root.object.get("leaseKey") orelse return error.InvalidChartDeleteRequest;
    if (schema != .integer or schema.integer != 1 or key != .string)
        return error.InvalidChartDeleteRequest;
    return parseTextKey(key.string);
}

pub fn parseTextKey(key: []const u8) !u64 {
    if (key.len == 0 or key.len > 20 or key[0] == '0') return error.InvalidChartDeleteRequest;
    for (key) |byte| if (!std.ascii.isDigit(byte)) return error.InvalidChartDeleteRequest;
    return std.fmt.parseInt(u64, key, 10) catch error.InvalidChartDeleteRequest;
}
