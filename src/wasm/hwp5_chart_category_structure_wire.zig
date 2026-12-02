const std = @import("std");
const native = @import("../hwp5/chart/category_structure.zig");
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
    if (value != .integer) return error.InvalidChartCategoryStructureWire;
    return std.math.cast(u32, value.integer) orelse error.InvalidChartCategoryStructureWire;
}

pub fn decode(a: std.mem.Allocator, bytes: []const u8, commit: bool) !Request {
    if (bytes.len == 0 or bytes.len > 4 * 1024 * 1024) return error.LimitExceeded;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{ .allocate = .alloc_always, .duplicate_field_behavior = .@"error" });
    errdefer parsed.deinit();
    if (parsed.value != .object) return error.InvalidChartCategoryStructureWire;
    const root = parsed.value.object;
    if (root.count() != @as(usize, if (commit) 4 else 3)) return error.InvalidChartCategoryStructureWire;
    const version = root.get("schemaVersion") orelse return error.InvalidChartCategoryStructureWire;
    const key_text = root.get("leaseKey") orelse return error.InvalidChartCategoryStructureWire;
    const body = root.get("change") orelse return error.InvalidChartCategoryStructureWire;
    if (version != .integer or version.integer != 1 or key_text != .string or body != .object)
        return error.InvalidChartCategoryStructureWire;
    const key = key_wire.parseTextKey(key_text.string) catch return error.InvalidChartCategoryStructureWire;
    const digest: ?[32]u8 = if (commit) blk: {
        const raw = root.get("candidateXmlSha256") orelse return error.InvalidChartCategoryStructureWire;
        if (raw != .array or raw.array.items.len != 32) return error.InvalidChartCategoryStructureWire;
        var hash: [32]u8 = undefined;
        for (raw.array.items, &hash) |value, *slot|
            slot.* = std.math.cast(u8, try nonnegative(value)) orelse return error.InvalidChartCategoryStructureWire;
        break :blk hash;
    } else null;
    const object = body.object;
    const kind = object.get("kind") orelse return error.InvalidChartCategoryStructureWire;
    if (kind != .string) return error.InvalidChartCategoryStructureWire;
    const change: native.Change = if (std.mem.eql(u8, kind.string, "append_category")) blk: {
        if (object.count() != 3) return error.InvalidChartCategoryStructureWire;
        const label = object.get("label") orelse return error.InvalidChartCategoryStructureWire;
        const values = object.get("values") orelse return error.InvalidChartCategoryStructureWire;
        if (label != .string or values != .array or values.array.items.len > @import("../hwpx/chart_create_data.zig").max_series)
            return error.InvalidChartCategoryStructureWire;
        const cells = try parsed.arena.allocator().alloc(native.Value, values.array.items.len);
        for (values.array.items, cells) |item, *cell| {
            if (item != .object or item.object.count() != 2) return error.InvalidChartCategoryStructureWire;
            const node = item.object.get("seriesNode") orelse return error.InvalidChartCategoryStructureWire;
            const value = item.object.get("value") orelse return error.InvalidChartCategoryStructureWire;
            if (value != .string) return error.InvalidChartCategoryStructureWire;
            cell.* = .{ .seriesNode = try nonnegative(node), .value = value.string };
        }
        break :blk .{ .append_category = .{ .label = label.string, .values = cells } };
    } else if (std.mem.eql(u8, kind.string, "remove_category")) blk: {
        if (object.count() != 3) return error.InvalidChartCategoryStructureWire;
        const index = object.get("categoryIndex") orelse return error.InvalidChartCategoryStructureWire;
        const expected = object.get("expectedLabel") orelse return error.InvalidChartCategoryStructureWire;
        if (expected != .string) return error.InvalidChartCategoryStructureWire;
        break :blk .{ .remove_category = .{ .categoryIndex = try nonnegative(index), .expectedLabel = expected.string } };
    } else return error.InvalidChartCategoryStructureWire;
    return .{ .parsed = parsed, .key = key, .change = change, .digest = digest };
}

pub fn capture(a: std.mem.Allocator, key: u64, observed: *const native.Capture) ![]u8 {
    var buffer: [20]u8 = undefined;
    return @import("../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = @as(u32, 1),
        .leaseKey = try std.fmt.bufPrint(&buffer, "{d}", .{key}),
        .profile = observed.profile,
        .categories = observed.categories,
        .series = observed.series,
        .minCategories = observed.min_categories,
        .maxCategories = observed.max_categories,
        .pixelWidth = observed.binding.pixel_width,
        .pixelHeight = observed.binding.pixel_height,
    }, 8 * 1024 * 1024);
}
