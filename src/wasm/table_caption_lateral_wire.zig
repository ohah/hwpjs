const std = @import("std");
const keys = @import("chart_object_delete_wire.zig");
const invalid = error.InvalidTableCaptionLateralRequest;

pub const Side = enum { left, right };
pub const Apply = struct { lease: u64, expected: Side, side: Side };

fn side(value: std.json.Value) !Side {
    if (value != .string) return invalid;
    return std.meta.stringToEnum(Side, value.string) orelse invalid;
}

pub fn parseApply(a: std.mem.Allocator, bytes: []const u8) !Apply {
    if (bytes.len == 0 or bytes.len > 256) return invalid;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{ .duplicate_field_behavior = .@"error" });
    defer parsed.deinit();
    if (parsed.value != .object or parsed.value.object.count() != 4) return invalid;
    const object = parsed.value.object;
    const version = object.get("schemaVersion") orelse return invalid;
    const key = object.get("lease") orelse return invalid;
    if (version != .integer or version.integer != 1 or key != .string) return invalid;
    return .{
        .lease = keys.parseTextKey(key.string) catch return invalid,
        .expected = try side(object.get("expected") orelse return invalid),
        .side = try side(object.get("side") orelse return invalid),
    };
}

pub fn parseRelease(a: std.mem.Allocator, bytes: []const u8) !u64 {
    return @import("hwpx_table_caption_side_wire.zig").parseRelease(a, bytes) catch |err| switch (err) {
        error.InvalidTableCaptionSideRequest => invalid,
        else => err,
    };
}

pub fn capture(a: std.mem.Allocator, key: u64, section: u32, table_node: u32, caption_node: u32, revision: u32, value: Side) ![]u8 {
    if (revision == std.math.maxInt(u32)) return error.HistoryRevisionExhausted;
    var buffer: [20]u8 = undefined;
    const token = try std.fmt.bufPrint(&buffer, "{d}", .{key});
    return @import("../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = 1,
        .lease = token,
        .section = section,
        .tableNode = table_node,
        .captionNode = caption_node,
        .historyRevision = revision,
        .side = @tagName(value),
    }, 256);
}
