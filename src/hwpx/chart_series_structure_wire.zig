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
        .{ .add = try parseAdd(owned.arena.allocator(), add) }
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

    const text = try std.unicode.Utf8View.init(name.string);
    var iterator = text.iterator();
    while (iterator.nextCodepoint()) |cp| {
        if (!@import("../xml/characters.zig").valid(cp)) return error.InvalidChartCreateText;
    }

    const ordered = try a.alloc([]const u8, values.array.items.len);
    for (values.array.items, ordered) |value, *out| {
        if (value != .string) return error.InvalidChartSeriesStructureWire;
        if (value.string.len > 128) return error.InvalidChartNumericValue;
        try @import("chart_point_write.zig").validateNumeric(value.string);
        out.* = value.string;
    }
    // Native must still validate the count and number domain against the
    // captured plot, and resolve a removal by stable idx in that same capture.
    return .{ .name = name.string, .values = ordered };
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
