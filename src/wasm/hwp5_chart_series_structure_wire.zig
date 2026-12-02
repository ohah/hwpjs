const std = @import("std");
const native = @import("../hwp5/chart/series_structure.zig");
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
    if (value != .integer) return error.InvalidChartSeriesStructureWire;
    return std.math.cast(u32, value.integer) orelse error.InvalidChartSeriesStructureWire;
}

pub fn decode(a: std.mem.Allocator, bytes: []const u8, commit: bool) !Request {
    if (bytes.len == 0 or bytes.len > 4 * 1024 * 1024) return error.LimitExceeded;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{ .allocate = .alloc_always, .duplicate_field_behavior = .@"error" });
    errdefer parsed.deinit();
    if (parsed.value != .object) return error.InvalidChartSeriesStructureWire;
    const root = parsed.value.object;
    if (root.count() != @as(usize, if (commit) 4 else 3)) return error.InvalidChartSeriesStructureWire;
    const version = root.get("schemaVersion") orelse return error.InvalidChartSeriesStructureWire;
    const key_text = root.get("leaseKey") orelse return error.InvalidChartSeriesStructureWire;
    const body = root.get("change") orelse return error.InvalidChartSeriesStructureWire;
    if (version != .integer or version.integer != 1 or key_text != .string or body != .object)
        return error.InvalidChartSeriesStructureWire;
    const key = key_wire.parseTextKey(key_text.string) catch return error.InvalidChartSeriesStructureWire;
    const digest: ?[32]u8 = if (commit) blk: {
        const raw = root.get("candidateXmlSha256") orelse return error.InvalidChartSeriesStructureWire;
        if (raw != .array or raw.array.items.len != 32) return error.InvalidChartSeriesStructureWire;
        var hash: [32]u8 = undefined;
        for (raw.array.items, &hash) |value, *slot|
            slot.* = std.math.cast(u8, try nonnegative(value)) orelse return error.InvalidChartSeriesStructureWire;
        break :blk hash;
    } else null;
    const object = body.object;
    const kind = object.get("kind") orelse return error.InvalidChartSeriesStructureWire;
    if (kind != .string) return error.InvalidChartSeriesStructureWire;
    const change: native.Change = if (std.mem.eql(u8, kind.string, "append")) blk: {
        if (object.count() != 3) return error.InvalidChartSeriesStructureWire;
        const name = object.get("name") orelse return error.InvalidChartSeriesStructureWire;
        const values = object.get("values") orelse return error.InvalidChartSeriesStructureWire;
        if (name != .string or values != .array or values.array.items.len > 4096)
            return error.InvalidChartSeriesStructureWire;
        const owned = try parsed.arena.allocator().alloc([]const u8, values.array.items.len);
        for (values.array.items, owned) |value, *slot| {
            if (value != .string) return error.InvalidChartSeriesStructureWire;
            slot.* = value.string;
        }
        break :blk .{ .append = .{ .name = name.string, .values = owned } };
    } else if (std.mem.eql(u8, kind.string, "remove")) blk: {
        if (object.count() != 4) return error.InvalidChartSeriesStructureWire;
        break :blk .{ .remove = .{
            .seriesNode = try nonnegative(object.get("seriesNode") orelse return error.InvalidChartSeriesStructureWire),
            .index = try nonnegative(object.get("index") orelse return error.InvalidChartSeriesStructureWire),
            .order = try nonnegative(object.get("order") orelse return error.InvalidChartSeriesStructureWire),
        } };
    } else return error.InvalidChartSeriesStructureWire;
    return .{ .parsed = parsed, .key = key, .change = change, .digest = digest };
}

pub fn discover(a: std.mem.Allocator, inventory: *const native.Inventory) ![]u8 {
    const json = @import("../json/bounded_stringify.zig");
    const limit = 8 * 1024 * 1024;
    if (inventory.single_profile) |profile| {
        const plot = inventory.plots[0];
        return json.encode(a, .{
            .schemaVersion = @as(u32, 1),
            .categories = inventory.categories,
            .plots = .{.{
                .plotNode = plot.plotNode,
                .kind = plot.kind,
                .canAdd = plot.canAdd,
                .series = plot.series,
                .profile = profile,
            }},
        }, limit);
    }
    return json.encode(a, .{
        .schemaVersion = @as(u32, 1),
        .categories = inventory.categories,
        .plots = inventory.plots,
    }, limit);
}

pub fn capture(a: std.mem.Allocator, key: u64, binding: native.Binding) ![]u8 {
    var buf: [20]u8 = undefined;
    return std.json.Stringify.valueAlloc(a, .{
        .schemaVersion = @as(u32, 1),
        .leaseKey = try std.fmt.bufPrint(&buf, "{d}", .{key}),
        .pixelWidth = binding.pixel_width,
        .pixelHeight = binding.pixel_height,
    }, .{});
}
