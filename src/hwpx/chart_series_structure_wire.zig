//! Managed chart structure wire. Capture keys and edit bodies travel separately.
//! Native capture supplies the owner, profile, source hashes and existing data.
const std = @import("std");
const data = @import("chart_create_data.zig");

pub const schema_version: u32 = 1;
pub const max_body_bytes = data.max_input_bytes;
pub const max_token_bytes = 4096;

pub const Add = struct {
    name: []const u8,
    values: []const []const u8,
    x_values: ?[]const []const u8 = null,
    bubble_sizes: ?[]const []const u8 = null,
};

pub const Change = union(enum) {
    add: Add,
    remove: u32,
};

pub const Parsed = struct {
    owned: std.json.Parsed(std.json.Value),
    change: Change,

    pub fn deinit(self: *Parsed) void {
        self.owned.deinit();
        self.* = undefined;
    }
};

/// Borrowed transport bytes only. Successful framing does not validate a lease.
pub const CaptureToken = struct {
    bytes: []const u8,

    pub fn borrow(bytes: []const u8) !CaptureToken {
        if (bytes.len == 0) return error.MissingChartSeriesCapture;
        if (bytes.len > max_token_bytes) return error.LimitExceeded;
        return .{ .bytes = bytes };
    }
};

pub fn parse(a: std.mem.Allocator, bytes: []const u8) !Parsed {
    return parseMode(a, bytes, null);
}

pub fn parseXY(a: std.mem.Allocator, bytes: []const u8, bubble: bool) !Parsed {
    return parseMode(a, bytes, bubble);
}

fn parseMode(a: std.mem.Allocator, bytes: []const u8, bubble: ?bool) !Parsed {
    if (bytes.len == 0 or bytes.len > max_body_bytes) return error.LimitExceeded;
    const owned = try std.json.parseFromSlice(std.json.Value, a, bytes, .{
        .allocate = .alloc_always,
        .duplicate_field_behavior = .@"error",
    });
    errdefer owned.deinit();
    const root = owned.value;
    if (root != .object or root.object.count() != 2) return error.InvalidChartSeriesStructureWire;
    const version = root.object.get("schemaVersion") orelse return error.InvalidChartSeriesStructureWire;
    if (version != .integer or version.integer != schema_version) return error.UnsupportedChartSeriesStructureWire;

    const change: Change = if (root.object.get("add")) |add|
        .{ .add = if (bubble) |has_size| try parseXYAdd(owned.arena.allocator(), add, has_size) else try parseAdd(owned.arena.allocator(), add) }
    else if (root.object.get("remove")) |index|
        .{ .remove = try parseIndex(index) }
    else
        return error.InvalidChartSeriesStructureWire;
    return .{ .owned = owned, .change = change };
}

fn parseIndex(index: std.json.Value) !u32 {
    if (index != .integer) return error.InvalidChartSeriesStructureWire;
    return std.math.cast(u32, index.integer) orelse error.InvalidChartSeriesStructureWire;
}

fn parseAdd(a: std.mem.Allocator, add: std.json.Value) !Add {
    if (add != .object or add.object.count() != 2) return error.InvalidChartSeriesStructureWire;
    const name = add.object.get("name") orelse return error.InvalidChartSeriesStructureWire;
    const values = add.object.get("values") orelse return error.InvalidChartSeriesStructureWire;
    if (name != .string or values != .array) return error.InvalidChartSeriesStructureWire;
    if (name.string.len > data.max_text_bytes or values.array.items.len > data.max_categories)
        return error.LimitExceeded;
    if (values.array.items.len == 0) return error.InvalidChartCreateShape;

    try validateName(name.string);
    const ordered = try a.alloc([]const u8, values.array.items.len);
    for (values.array.items, ordered) |value, *out| {
        out.* = try numeric(value);
    }
    // Native must still validate the count and number domain against the
    // captured plot, and resolve a removal by stable idx in that same capture.
    return .{ .name = name.string, .values = ordered };
}

fn validateName(name: []const u8) !void {
    const text = try std.unicode.Utf8View.init(name);
    var iterator = text.iterator();
    while (iterator.nextCodepoint()) |cp| {
        if (!@import("../xml/characters.zig").valid(cp)) return error.InvalidChartCreateText;
    }
}

fn numeric(value: std.json.Value) ![]const u8 {
    if (value != .string) return error.InvalidChartSeriesStructureWire;
    if (value.string.len > 128) return error.InvalidChartNumericValue;
    try @import("chart_point_write.zig").validateNumeric(value.string);
    return value.string;
}

fn parseXYAdd(a: std.mem.Allocator, add: std.json.Value, bubble: bool) !Add {
    const invalid = error.InvalidChartSeriesStructureWire;
    if (add != .object or add.object.count() != 2) return invalid;
    const name = add.object.get("name") orelse return invalid;
    const points = add.object.get("points") orelse return invalid;
    if (name != .string or points != .array) return invalid;
    const n = points.array.items.len;
    if (name.string.len > data.max_text_bytes or n > data.max_categories) return error.LimitExceeded;
    if (n == 0) return error.InvalidChartCreateShape;
    try validateName(name.string);
    const x = try a.alloc([]const u8, n);
    const y = try a.alloc([]const u8, n);
    const sizes = if (bubble) try a.alloc([]const u8, n) else null;
    for (points.array.items, 0..) |row, i| {
        if (row != .object or row.object.count() != @as(usize, if (bubble) 3 else 2)) return invalid;
        x[i] = try numeric(row.object.get("x") orelse return invalid);
        y[i] = try numeric(row.object.get("y") orelse return invalid);
        if (sizes) |values| {
            values[i] = try numeric(row.object.get("size") orelse return invalid);
            if ((try @import("chart_create_decimal.zig").parse(values[i])).negative) return error.InvalidChartNumericValue;
        }
    }
    return .{ .name = name.string, .values = y, .x_values = x, .bubble_sizes = sizes };
}

const t = std.testing;
const sample =
    \\{"schemaVersion":1,"add":{"name":"계열😀","values":["1.50","-0","2e1","1.50"]}}
;

fn checkOwned(a: std.mem.Allocator) !void {
    const bytes = try a.dupe(u8, sample);
    defer a.free(bytes);
    var parsed = try parse(a, bytes);
    defer parsed.deinit();
    @memset(bytes, 'x');
    try t.expectEqualStrings("계열😀", parsed.change.add.name);
    for ([_][]const u8{ "1.50", "-0", "2e1", "1.50" }, parsed.change.add.values) |expected, actual|
        try t.expectEqualStrings(expected, actual);
}

test "chart series structure wire owns ordered raw values and a Unicode name" {
    try t.checkAllAllocationFailures(t.allocator, checkOwned, .{});
}

test "chart series structure wire accepts stable unsigned indices including zero" {
    var first = try parse(t.allocator, "{\"schemaVersion\":1,\"remove\":0}");
    defer first.deinit();
    var last = try parse(t.allocator, "{\"schemaVersion\":1,\"remove\":4294967295}");
    defer last.deinit();
    try t.expectEqual(@as(u32, 0), first.change.remove);
    try t.expectEqual(std.math.maxInt(u32), last.change.remove);
}

test "chart series structure wire rejects extra authority and coercions" {
    const cases = [_][]const u8{
        \\{"schemaVersion":1,"remove":0,"token":"capture"}
        ,
        \\{"schemaVersion":1,"remove":0,"add":{"name":"A","values":["1"]}}
        ,
        \\{"schemaVersion":1,"remove":0,"remove":1}
        ,
        \\{"schemaVersion":1,"remove":-1}
        ,
        \\{"schemaVersion":1,"remove":4294967296}
        ,
        \\{"schemaVersion":1,"remove":"1"}
        ,
        \\{"schemaVersion":1,"remove":1.0}
        ,
        \\{"schemaVersion":1,"remove":1e0}
        ,
        \\{"schemaVersion":1,"add":{"name":"A","values":[1]}}
        ,
        \\{"schemaVersion":1,"add":{"name":"A","values":["1"],"categories":["B"]}}
        ,
        \\{"schemaVersion":1,"add":{"name":"A","name":"B","values":["1"]}}
        ,
        \\{"schemaVersion":1.0,"remove":0}
        ,
        \\{"schemaVersion":2,"remove":0}
        ,
    };
    for (cases) |bytes| {
        if (parse(t.allocator, bytes)) |result| {
            var unexpected = result;
            unexpected.deinit();
            return error.TestExpectedError;
        } else |err| {
            if (err == error.OutOfMemory) return err;
        }
    }
}

test "chart series structure wire rejects invalid numeric and text values" {
    try t.expectError(error.InvalidChartNumericValue, parse(t.allocator,
        \\{"schemaVersion":1,"add":{"name":"A","values":["1e999"]}}
    ));
    try t.expectError(error.InvalidChartNumericValue, parse(t.allocator,
        \\{"schemaVersion":1,"add":{"name":"A","values":[" 1"]}}
    ));
    try t.expectError(error.InvalidChartCreateText, parse(t.allocator,
        \\{"schemaVersion":1,"add":{"name":"\u0000","values":["1"]}}
    ));
    try t.expectError(error.InvalidChartCreateShape, parse(t.allocator,
        \\{"schemaVersion":1,"add":{"name":"A","values":[]}}
    ));
}

test "chart series structure wire keeps capture bytes opaque and separately bounded" {
    try t.expectError(error.MissingChartSeriesCapture, CaptureToken.borrow(""));
    const oversized: [max_token_bytes + 1]u8 = @splat(0);
    try t.expectError(error.LimitExceeded, CaptureToken.borrow(&oversized));
    const bytes = &[_]u8{ 0xff, 0, 1 };
    try t.expectEqualSlices(u8, bytes, (try CaptureToken.borrow(bytes)).bytes);
}

test "chart series structure wire keeps XY append distinct and preserves signed zero" {
    const scatter = "{\"schemaVersion\":1,\"add\":{\"name\":\"S\",\"points\":[{\"x\":\"-0\",\"y\":\"2.50\"}]}}";
    const bubble = "{\"schemaVersion\":1,\"add\":{\"name\":\"S\",\"points\":[{\"x\":\"-0\",\"y\":\"2.50\",\"size\":\"-0\"}]}}";
    try t.expectError(error.InvalidChartSeriesStructureWire, parse(t.allocator, scatter));
    try t.expectError(error.InvalidChartSeriesStructureWire, parseXY(t.allocator, scatter, true));
    try t.expectError(error.InvalidChartSeriesStructureWire, parseXY(t.allocator, bubble, false));
    var parsed = try parseXY(t.allocator, bubble, true);
    defer parsed.deinit();
    try t.expectEqualStrings("-0", parsed.change.add.x_values.?[0]);
    try t.expectEqualStrings("2.50", parsed.change.add.values[0]);
    try t.expectEqualStrings("-0", parsed.change.add.bubble_sizes.?[0]);
    try t.expectError(error.InvalidChartNumericValue, parseXY(t.allocator, "{\"schemaVersion\":1,\"add\":{\"name\":\"S\",\"points\":[{\"x\":\"0\",\"y\":\"1\",\"size\":\"-1\"}]}}", true));
}

const category = @import("chart_category_structure.zig");
const category_invalid = error.InvalidChartCategoryStructureWire;

pub const ParsedCategory = struct {
    owned: std.json.Parsed(std.json.Value),
    change: category.Change,

    pub fn deinit(self: *ParsedCategory) void {
        self.owned.deinit();
        self.* = undefined;
    }
};

fn categoryField(value: std.json.Value, count: usize, name: []const u8) !std.json.Value {
    if (value != .object or value.object.count() != count) return category_invalid;
    return value.object.get(name) orelse category_invalid;
}

fn categoryLabel(value: std.json.Value) ![]const u8 {
    if (value != .string) return category_invalid;
    if (value.string.len > data.max_text_bytes) return error.LimitExceeded;
    try validateName(value.string);
    return value.string;
}

pub fn parseCategory(a: std.mem.Allocator, bytes: []const u8) !ParsedCategory {
    if (bytes.len == 0 or bytes.len > max_body_bytes) return error.LimitExceeded;
    const owned = try std.json.parseFromSlice(std.json.Value, a, bytes, .{
        .allocate = .alloc_always,
        .duplicate_field_behavior = .@"error",
    });
    errdefer owned.deinit();
    const root = owned.value;
    const version = try categoryField(root, 2, "schemaVersion");
    if (version != .integer or version.integer != schema_version) return error.UnsupportedChartCategoryStructureWire;
    const change: category.Change = if (root.object.get("add")) |add| blk: {
        const label = try categoryLabel(try categoryField(add, 2, "label"));
        const values = try categoryField(add, 2, "values");
        if (values != .array or values.array.items.len == 0 or values.array.items.len > 2 * data.max_series)
            return category_invalid;
        const parsed = try owned.arena.allocator().alloc(category.Value, values.array.items.len);
        for (values.array.items, parsed) |row, *value| {
            value.* = .{
                .idx = parseIndex(try categoryField(row, 2, "idx")) catch return category_invalid,
                .value = try numeric(try categoryField(row, 2, "value")),
            };
        }
        break :blk .{ .add = .{ .label = label, .values = parsed } };
    } else if (root.object.get("remove")) |remove| .{ .remove = .{
        .ordinal = parseIndex(try categoryField(remove, 2, "ordinal")) catch return category_invalid,
        .expected_label = try categoryLabel(try categoryField(remove, 2, "expectedLabel")),
    } } else return category_invalid;
    return .{ .owned = owned, .change = change };
}

const xy_structure = @import("chart_xy_point_structure.zig");

pub const ParsedXYPoint = struct {
    owned: std.json.Parsed(std.json.Value),
    change: xy_structure.Change,

    pub fn deinit(self: *ParsedXYPoint) void {
        self.owned.deinit();
        self.* = undefined;
    }
};

fn xyTuple(row: std.json.Value, bubble: bool) !xy_structure.Point {
    const invalid = error.InvalidChartXYPointWire;
    if (row != .object or row.object.count() != @as(usize, if (bubble) 3 else 2)) return invalid;
    const x = try numeric(row.object.get("x") orelse return invalid);
    const y = try numeric(row.object.get("y") orelse return invalid);
    const size = if (bubble) try numeric(row.object.get("size") orelse return invalid) else null;
    if (size) |value| if ((try @import("chart_create_decimal.zig").parse(value)).negative)
        return error.InvalidChartNumericValue;
    return .{ .x = x, .y = y, .size = size };
}

pub const max_xy_point_body_bytes = 4096;

pub fn parseXYPoint(a: std.mem.Allocator, bytes: []const u8, bubble: bool) !ParsedXYPoint {
    if (bytes.len == 0 or bytes.len > max_xy_point_body_bytes) return error.LimitExceeded;
    const owned = try std.json.parseFromSlice(std.json.Value, a, bytes, .{
        .allocate = .alloc_always,
        .duplicate_field_behavior = .@"error",
    });
    errdefer owned.deinit();
    const invalid = error.InvalidChartXYPointWire;
    const root = owned.value;
    if (root != .object or root.object.count() != 2) return invalid;
    const version = root.object.get("schemaVersion") orelse return invalid;
    if (version != .integer or version.integer != schema_version) return error.UnsupportedChartXYPointWire;
    const change: xy_structure.Change = if (root.object.get("add")) |add|
        .{ .add = try xyTuple(add, bubble) }
    else if (root.object.get("remove")) |remove| blk: {
        if (remove != .object or remove.object.count() != 2) return invalid;
        const ordinal = parseIndex(remove.object.get("ordinal") orelse return invalid) catch return invalid;
        const expected = try xyTuple(remove.object.get("expected") orelse return invalid, bubble);
        break :blk .{ .remove = .{ .ordinal = ordinal, .expected = expected } };
    } else return invalid;
    return .{ .owned = owned, .change = change };
}

const right_axis = @import("chart_right_axis_bounds.zig");
pub const max_right_axis_body_bytes = 4096;

pub const RightAxisBody = struct {
    schemaVersion: u32,
    expected: right_axis.Bounds,
    value: right_axis.Bounds,
};

pub fn parseRightAxis(a: std.mem.Allocator, bytes: []const u8) !std.json.Parsed(RightAxisBody) {
    if (bytes.len == 0 or bytes.len > max_right_axis_body_bytes) return error.LimitExceeded;
    const parsed = try std.json.parseFromSlice(RightAxisBody, a, bytes, .{
        .allocate = .alloc_always,
        .duplicate_field_behavior = .@"error",
    });
    errdefer parsed.deinit();
    if (parsed.value.schemaVersion != schema_version) return error.UnsupportedChartRightAxisBoundsWire;
    try right_axis.validateRange(parsed.value.expected);
    try right_axis.validateRange(parsed.value.value);
    return parsed;
}

const chart_kind = @import("chart_kind_edit.zig");
pub const max_chart_kind_body_bytes = 4096;

pub fn parseChartKind(a: std.mem.Allocator, bytes: []const u8, dimension: chart_kind.Dimension) !chart_kind.Change {
    if (bytes.len == 0 or bytes.len > max_chart_kind_body_bytes) return error.LimitExceeded;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{
        .duplicate_field_behavior = .@"error",
    });
    defer parsed.deinit();
    const invalid = error.InvalidChartKindWire;
    const root = parsed.value;
    if (root != .object or root.object.count() != 3) return invalid;
    const version = root.object.get("schemaVersion") orelse return invalid;
    if (version != .integer or version.integer != schema_version) return error.UnsupportedChartKindWire;
    const expected = root.object.get("expected") orelse return invalid;
    const value = root.object.get("value") orelse return invalid;
    if (expected != .string or value != .string) return invalid;
    const expected_kind = std.meta.stringToEnum(chart_kind.Kind, expected.string) orelse return invalid;
    const value_kind = std.meta.stringToEnum(chart_kind.Kind, value.string) orelse return invalid;
    if (expected_kind.dimension() != dimension or value_kind.dimension() != dimension) return invalid;
    return .{ .expected = expected_kind, .value = value_kind };
}

const bar_direction = @import("chart_bar_direction_edit.zig");
pub const max_bar_direction_body_bytes = 4096;

pub fn parseChartBarDirection(a: std.mem.Allocator, bytes: []const u8) !bar_direction.Change {
    if (bytes.len == 0 or bytes.len > max_bar_direction_body_bytes) return error.LimitExceeded;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{
        .duplicate_field_behavior = .@"error",
    });
    defer parsed.deinit();
    const invalid = error.InvalidChartBarDirectionWire;
    const root = parsed.value;
    if (root != .object or root.object.count() != 3) return invalid;
    const version = root.object.get("schemaVersion") orelse return invalid;
    if (version != .integer or version.integer != schema_version) return error.UnsupportedChartBarDirectionWire;
    const expected = root.object.get("expected") orelse return invalid;
    const value = root.object.get("value") orelse return invalid;
    if (expected != .string or value != .string) return invalid;
    return .{
        .expected = std.meta.stringToEnum(bar_direction.Direction, expected.string) orelse return invalid,
        .value = std.meta.stringToEnum(bar_direction.Direction, value.string) orelse return invalid,
    };
}

const bar_grouping = @import("chart_bar_grouping_edit.zig");
pub const max_bar_grouping_body_bytes = 4096;

pub fn parseChartBarGrouping(a: std.mem.Allocator, bytes: []const u8) !bar_grouping.Change {
    if (bytes.len == 0 or bytes.len > max_bar_grouping_body_bytes) return error.LimitExceeded;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{
        .duplicate_field_behavior = .@"error",
    });
    defer parsed.deinit();
    const invalid = error.InvalidChartBarGroupingWire;
    const root = parsed.value;
    if (root != .object or root.object.count() != 3) return invalid;
    const version = root.object.get("schemaVersion") orelse return invalid;
    if (version != .integer or version.integer != schema_version) return error.UnsupportedChartBarGroupingWire;
    const expected = root.object.get("expected") orelse return invalid;
    const value = root.object.get("value") orelse return invalid;
    if (expected != .string or value != .string) return invalid;
    return .{
        .expected = std.meta.stringToEnum(bar_grouping.Grouping, expected.string) orelse return invalid,
        .value = std.meta.stringToEnum(bar_grouping.Grouping, value.string) orelse return invalid,
    };
}

const line_area_grouping = @import("chart_line_area_grouping_edit.zig");
pub const max_line_area_grouping_body_bytes = 4096;

pub fn parseChartLineAreaGrouping(a: std.mem.Allocator, bytes: []const u8) !line_area_grouping.Change {
    if (bytes.len == 0 or bytes.len > max_line_area_grouping_body_bytes) return error.LimitExceeded;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{
        .duplicate_field_behavior = .@"error",
    });
    defer parsed.deinit();
    const invalid = error.InvalidChartLineAreaGroupingWire;
    const root = parsed.value;
    if (root != .object or root.object.count() != 3) return invalid;
    const version = root.object.get("schemaVersion") orelse return invalid;
    if (version != .integer or version.integer != schema_version) return error.UnsupportedChartLineAreaGroupingWire;
    const expected = root.object.get("expected") orelse return invalid;
    const value = root.object.get("value") orelse return invalid;
    if (expected != .string or value != .string) return invalid;
    return .{
        .expected = std.meta.stringToEnum(line_area_grouping.Grouping, expected.string) orelse return invalid,
        .value = std.meta.stringToEnum(line_area_grouping.Grouping, value.string) orelse return invalid,
    };
}
