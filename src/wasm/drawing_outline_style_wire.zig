//! Shared drawing outline style intent and lease envelope.
const std = @import("std");
const keys = @import("chart_object_delete_wire.zig");
const invalid = error.InvalidDrawingOutlineStyleRequest;
const max_request_bytes = 256;
pub const Style = @import("../model/drawing_outline_style.zig").Style;
pub const Apply = struct { lease: u64, expected_style: Style, style: Style };

fn parseStyle(value: std.json.Value) !Style {
    if (value != .string) return invalid;
    return std.meta.stringToEnum(Style, value.string) orelse invalid;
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
        .expected_style = try parseStyle(object.get("expectedStyle") orelse return invalid),
        .style = try parseStyle(object.get("style") orelse return invalid),
    };
}

pub fn parseRelease(a: std.mem.Allocator, bytes: []const u8) !u64 {
    const parsed = try parse(a, bytes);
    defer parsed.deinit();
    return lease(parsed.value.object, 2);
}

pub fn capture(a: std.mem.Allocator, key: u64, section: u32, drawing_node: u32, revision: u32, style: Style) ![]u8 {
    if (revision == std.math.maxInt(u32)) return error.HistoryRevisionExhausted;
    if (key == 0) return invalid;
    var buffer: [20]u8 = undefined;
    const token = try std.fmt.bufPrint(&buffer, "{d}", .{key});
    return @import("../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = 1,
        .lease = token,
        .section = section,
        .drawingNode = drawing_node,
        .historyRevision = revision,
        .style = @tagName(style),
    }, max_request_bytes);
}
