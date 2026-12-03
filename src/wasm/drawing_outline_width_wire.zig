//! Shared width intent. Document sources provide the current upper bound.
const std = @import("std");
const keys = @import("chart_object_delete_wire.zig");
const invalid = error.InvalidDrawingOutlineWidthRequest;
const max_request_bytes = 256;
pub const Apply = struct { lease: u64, expected_width: u32, width: u32 };

fn width(value: std.json.Value) !u32 {
    if (value != .integer or value.integer <= 0) return invalid;
    return std.math.cast(u32, value.integer) orelse invalid;
}

fn parse(a: std.mem.Allocator, bytes: []const u8) !std.json.Parsed(std.json.Value) {
    if (bytes.len == 0 or bytes.len > max_request_bytes) return invalid;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{ .duplicate_field_behavior = .@"error" });
    errdefer parsed.deinit();
    if (parsed.value != .object) return invalid;
    return parsed;
}

fn lease(object: std.json.ObjectMap, expected_fields: usize) !u64 {
    if (object.count() != expected_fields) return invalid;
    const version = object.get("schemaVersion") orelse return invalid;
    const key = object.get("lease") orelse return invalid;
    if (version != .integer or version.integer != 1 or key != .string) return invalid;
    return keys.parseTextKey(key.string) catch invalid;
}

pub fn parseApply(a: std.mem.Allocator, bytes: []const u8) !Apply {
    const parsed = try parse(a, bytes);
    defer parsed.deinit();
    const object = parsed.value.object;
    return .{
        .lease = try lease(object, 4),
        .expected_width = try width(object.get("expectedWidth") orelse return invalid),
        .width = try width(object.get("width") orelse return invalid),
    };
}

pub fn parseRelease(a: std.mem.Allocator, bytes: []const u8) !u64 {
    const parsed = try parse(a, bytes);
    defer parsed.deinit();
    return lease(parsed.value.object, 2);
}

pub fn capture(a: std.mem.Allocator, key: u64, section: u32, drawing_node: u32, revision: u32, current_width: u32, max_width: u32) ![]u8 {
    if (revision == std.math.maxInt(u32)) return error.HistoryRevisionExhausted;
    if (key == 0 or current_width == 0 or current_width > max_width) return invalid;
    var buffer: [20]u8 = undefined;
    const token = try std.fmt.bufPrint(&buffer, "{d}", .{key});
    return @import("../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = 1,
        .lease = token,
        .section = section,
        .drawingNode = drawing_node,
        .historyRevision = revision,
        .width = current_width,
        .maxWidth = max_width,
    }, max_request_bytes);
}
