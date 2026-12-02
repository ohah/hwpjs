//! Wire carries a private retained table witness and a sparse four-axis edit.
const std = @import("std");
const model = @import("../model/original_table_default_insets.zig");
const cell_wire = @import("original_cell_insets_wire.zig");
const invalid = error.InvalidOriginalTableDefaultInsetsRequest;
pub const Request = struct { lease: u64, patch: model.Patch };

pub fn decode(a: std.mem.Allocator, bytes: []const u8) !Request {
    if (bytes.len > cell_wire.max_request_bytes) return error.LimitExceeded;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{ .duplicate_field_behavior = .@"error" });
    defer parsed.deinit();
    const root = parsed.value;
    if (root != .object or root.object.count() != 3) return invalid;
    const version = root.object.get("schemaVersion") orelse return invalid;
    if (version != .integer or version.integer != 1) return invalid;
    const lease = try cell_wire.decodeLease(root.object.get("lease") orelse return invalid);
    const raw = root.object.get("patch") orelse return invalid;
    if (raw != .array or raw.array.items.len != 4) return invalid;
    var patch: model.Patch = undefined;
    for (raw.array.items, &patch) |value, *out| out.* = switch (value) {
        .null => null,
        .integer => |n| std.math.cast(u32, n) orelse return invalid,
        else => return invalid,
    };
    _ = try model.merge(@splat(0), patch);
    return .{ .lease = lease, .patch = patch };
}

pub fn observation(a: std.mem.Allocator, format: []const u8, section: u32, paragraph: u32, table: u32, rows: u32, columns: u32, margins: model.Margins, lease: ?u64, revision: u32, read_only: bool) ![]u8 {
    if (rows == 0 or columns == 0 or std.mem.max(u32, &margins) > std.math.maxInt(i16)) return invalid;
    if (lease == 0 or (lease != null) == read_only) return error.InvalidOriginalCellLease;
    var serial: [20]u8 = undefined;
    const token = if (lease) |id| try std.fmt.bufPrint(&serial, "{d}", .{id}) else null;
    return std.json.Stringify.valueAlloc(a, .{
        .schemaVersion = @as(u32, 1),
        .format = format,
        .section = section,
        .paragraph = paragraph,
        .tableNode = table,
        .rows = rows,
        .columns = columns,
        .margins = margins,
        .lease = token,
        .historyRevision = revision,
        .readOnly = read_only,
    }, .{});
}

test "table default insets wire admits only exact sparse uint axes and a private lease" {
    const a = std.testing.allocator;
    const decoded = try decode(a,
        \\{"schemaVersion":1,"lease":"18446744073709551615","patch":[null,0,32767,null]}
    );
    try std.testing.expectEqual(std.math.maxInt(u64), decoded.lease);
    try std.testing.expectEqualDeep(model.Patch{ null, 0, 32767, null }, decoded.patch);
    for ([_][]const u8{
        \\{"schemaVersion":1,"lease":"3","patch":[0,0,0],"section":0}
        ,
        \\{"schemaVersion":1.0,"lease":"3","patch":[0,0,0,0]}
        ,
        \\{"schemaVersion":1,"lease":"3","patch":[0,-1,0,0]}
        ,
        \\{"schemaVersion":1,"lease":"3","patch":[0,0.0,0,0]}
        ,
    }) |bytes| try std.testing.expectError(invalid, decode(a, bytes));
    try std.testing.expectError(error.InvalidOriginalCellLease, decode(a,
        \\{"schemaVersion":1,"lease":"01","patch":[0,0,0,0]}
    ));
    try std.testing.expectError(error.EmptyTableDefaultInsetsPatch, decode(a,
        \\{"schemaVersion":1,"lease":"3","patch":[null,null,null,null]}
    ));
    try std.testing.expectError(error.UnsupportedCellInsets, decode(a,
        \\{"schemaVersion":1,"lease":"3","patch":[32768,null,null,null]}
    ));
}

test "table default insets wire publishes only a writable lease" {
    const a = std.testing.allocator;
    const margins = model.Margins{ 10, 20, 30, 40 };
    try std.testing.expectError(error.InvalidOriginalCellLease, observation(a, "hwp5", 0, 1, 2, 3, 4, margins, 7, 8, true));
    try std.testing.expectError(error.InvalidOriginalCellLease, observation(a, "hwpx", 0, 1, 2, 3, 4, margins, null, 8, false));
    const out = try observation(a, "hwpx", 0, 1, 2, 3, 4, margins, 7, 8, false);
    defer a.free(out);
    try std.testing.expectEqualStrings(
        \\{"schemaVersion":1,"format":"hwpx","section":0,"paragraph":1,"tableNode":2,"rows":3,"columns":4,"margins":[10,20,30,40],"lease":"7","historyRevision":8,"readOnly":false}
    , out);
}
