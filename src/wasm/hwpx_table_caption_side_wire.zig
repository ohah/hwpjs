const std = @import("std");
const caption = @import("../hwpx/table_caption_side.zig");
const keys = @import("chart_object_delete_wire.zig");
const invalid = error.InvalidTableCaptionSideRequest;
pub const Apply = struct { lease: u64, expected: caption.Side, side: caption.Side };

fn side(value: std.json.Value) !caption.Side {
    if (value != .string) return invalid;
    if (std.mem.eql(u8, value.string, "top")) return .top;
    if (std.mem.eql(u8, value.string, "bottom")) return .bottom;
    return invalid;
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
    if (bytes.len == 0 or bytes.len > 256) return invalid;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{ .duplicate_field_behavior = .@"error" });
    defer parsed.deinit();
    if (parsed.value != .object or parsed.value.object.count() != 2) return invalid;
    const version = parsed.value.object.get("schemaVersion") orelse return invalid;
    const key = parsed.value.object.get("lease") orelse return invalid;
    if (version != .integer or version.integer != 1 or key != .string) return invalid;
    return keys.parseTextKey(key.string) catch invalid;
}

pub fn capture(a: std.mem.Allocator, key: u64, binding: caption.Binding) ![]u8 {
    if (binding.revision == std.math.maxInt(u32)) return error.HistoryRevisionExhausted;
    var buffer: [20]u8 = undefined;
    const token = try std.fmt.bufPrint(&buffer, "{d}", .{key});
    return @import("../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = 1,
        .lease = token,
        .section = binding.section,
        .tableNode = binding.table_node,
        .captionNode = binding.caption_node,
        .historyRevision = binding.revision,
        .side = @tagName(binding.side),
    }, 256);
}
