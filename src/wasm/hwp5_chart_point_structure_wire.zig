const std = @import("std");
const native = @import("../hwp5/chart/point_structure.zig");
const key_wire = @import("chart_object_delete_wire.zig");

pub const Request = struct {
    parsed: std.json.Parsed(std.json.Value),
    digest: ?[32]u8,
    key: u64,
    change: native.Change,
    pub fn deinit(self: Request) void {
        self.parsed.deinit();
    }
};

fn nonnegative(value: std.json.Value) !u32 {
    if (value != .integer) return error.InvalidChartPointStructureWire;
    return std.math.cast(u32, value.integer) orelse error.InvalidChartPointStructureWire;
}

pub fn decode(a: std.mem.Allocator, bytes: []const u8, commit: bool) !Request {
    if (bytes.len == 0 or bytes.len > 4 * 1024 * 1024) return error.LimitExceeded;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{ .allocate = .alloc_always, .duplicate_field_behavior = .@"error" });
    errdefer parsed.deinit();
    if (parsed.value != .object) return error.InvalidChartPointStructureWire;
    const root = parsed.value.object;
    if (root.count() != @as(usize, if (commit) 4 else 3)) return error.InvalidChartPointStructureWire;
    const version = root.get("schemaVersion") orelse return error.InvalidChartPointStructureWire;
    const key_text = root.get("leaseKey") orelse return error.InvalidChartPointStructureWire;
    const body = root.get("change") orelse return error.InvalidChartPointStructureWire;
    if (version != .integer or version.integer != 1 or key_text != .string or body != .object)
        return error.InvalidChartPointStructureWire;
    const key = key_wire.parseTextKey(key_text.string) catch return error.InvalidChartPointStructureWire;
    const digest: ?[32]u8 = if (commit) blk: {
        const raw = root.get("candidateXmlSha256") orelse return error.InvalidChartPointStructureWire;
        if (raw != .array or raw.array.items.len != 32) return error.InvalidChartPointStructureWire;
        var hash: [32]u8 = undefined;
        for (raw.array.items, &hash) |value, *slot|
            slot.* = std.math.cast(u8, try nonnegative(value)) orelse return error.InvalidChartPointStructureWire;
        break :blk hash;
    } else null;
    const object = body.object;
    const kind = object.get("kind") orelse return error.InvalidChartPointStructureWire;
    if (kind != .string) return error.InvalidChartPointStructureWire;
    const node = object.get("seriesNode") orelse return error.InvalidChartPointStructureWire;
    const series_node = try nonnegative(node);
    const change: native.Change = if (std.mem.eql(u8, kind.string, "append_point")) blk: {
        if (object.count() != 3) return error.InvalidChartPointStructureWire;
        const point = object.get("point") orelse return error.InvalidChartPointStructureWire;
        break :blk .{ .append_point = .{ .seriesNode = series_node, .point = try decodePoint(point) } };
    } else if (std.mem.eql(u8, kind.string, "remove_point")) blk: {
        if (object.count() != 4) return error.InvalidChartPointStructureWire;
        const index = object.get("pointIndex") orelse return error.InvalidChartPointStructureWire;
        const expected = object.get("expected") orelse return error.InvalidChartPointStructureWire;
        break :blk .{ .remove_point = .{ .seriesNode = series_node, .pointIndex = try nonnegative(index), .expected = try decodePoint(expected) } };
    } else return error.InvalidChartPointStructureWire;
    return .{ .parsed = parsed, .key = key, .change = change, .digest = digest };
}

fn decodePoint(value: std.json.Value) !native.Point {
    if (value != .object) return error.InvalidChartPointStructureWire;
    const object = value.object;
    const x = object.get("x") orelse return error.InvalidChartPointStructureWire;
    const y = object.get("y") orelse return error.InvalidChartPointStructureWire;
    if (x != .string or y != .string) return error.InvalidChartPointStructureWire;
    const size = object.get("size");
    if (object.count() != @as(usize, if (size == null) 2 else 3)) return error.InvalidChartPointStructureWire;
    if (size) |present| if (present != .string) return error.InvalidChartPointStructureWire;
    return .{ .x = x.string, .y = y.string, .size = if (size) |present| present.string else null };
}

pub fn capture(a: std.mem.Allocator, key: u64, observed: *const native.Capture) ![]u8 {
    var buffer: [20]u8 = undefined;
    return @import("../json/bounded_stringify.zig").encodeWithOptions(a, .{
        .schemaVersion = @as(u32, 1),
        .leaseKey = try std.fmt.bufPrint(&buffer, "{d}", .{key}),
        .profile = observed.profile,
        .series = observed.series,
        .pixelWidth = observed.binding.pixel_width,
        .pixelHeight = observed.binding.pixel_height,
    }, 8 * 1024 * 1024, .{ .emit_null_optional_fields = false });
}
