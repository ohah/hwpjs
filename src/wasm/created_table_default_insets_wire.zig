const std = @import("std");
const cell_wire = @import("original_cell_insets_wire.zig");
pub const decode = @import("original_table_default_insets_wire.zig").decode;
pub const Address = struct { section: u32, identity: u64 };

pub fn address(a: std.mem.Allocator, bytes: []const u8) !Address {
    if (bytes.len > cell_wire.max_request_bytes) return error.LimitExceeded;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{ .duplicate_field_behavior = .@"error" });
    defer parsed.deinit();
    const root = parsed.value;
    const invalid = error.InvalidCreatedTableDefaultInsetsAddress;
    if (root != .object or root.object.count() != 2) return invalid;
    const section = root.object.get("section") orelse return invalid;
    if (section != .integer) return invalid;
    return .{
        .section = std.math.cast(u32, section.integer) orelse return invalid,
        .identity = try cell_wire.decodeLease(root.object.get("identity") orelse return invalid),
    };
}

pub fn observation(a: std.mem.Allocator, format: []const u8, target: Address, before: anytype, serial: u64, revision: u32) ![]u8 {
    var identity_buf: [20]u8 = undefined;
    var serial_buf: [20]u8 = undefined;
    return std.json.Stringify.valueAlloc(a, .{
        .schemaVersion = @as(u32, 1),
        .format = format,
        .section = target.section,
        .identity = try std.fmt.bufPrint(&identity_buf, "{d}", .{target.identity}),
        .rows = before.rows,
        .columns = before.columns,
        .margins = before.margins,
        .lease = try std.fmt.bufPrint(&serial_buf, "{d}", .{serial}),
        .historyRevision = revision,
        .readOnly = false,
    }, .{});
}
