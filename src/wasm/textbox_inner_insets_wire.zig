const std = @import("std");
const Margins = @import("../hwpx/textbox_inner_insets.zig").Margins;
const invalid = error.InvalidTextboxInnerInsetsRequest;

pub const Values = struct { key: u64, expected: Margins, margins: Margins };

pub fn parse(a: std.mem.Allocator, bytes: []const u8) !Values {
    if (bytes.len > 2048) return invalid;
    const json = try std.json.parseFromSlice(std.json.Value, a, bytes, .{});
    defer json.deinit();
    const root = json.value;
    if (root != .object or root.object.count() != 4) return invalid;
    if (try integer(root.object.get("schemaVersion") orelse return invalid) != 1) return invalid;
    const key = root.object.get("leaseKey") orelse return invalid;
    if (key != .string) return invalid;
    const id = try @import("../model/formatting_binding.zig").decimal(key.string);
    if (id == 0) return invalid;
    return .{
        .key = id,
        .expected = try margin(root.object.get("expected") orelse return invalid),
        .margins = try margin(root.object.get("margins") orelse return invalid),
    };
}

fn integer(value: std.json.Value) !u32 {
    if (value != .integer) return invalid;
    return std.math.cast(u32, value.integer) orelse invalid;
}

fn margin(value: std.json.Value) !Margins {
    if (value != .object or value.object.count() != 4) return invalid;
    return .{
        .left = try integer(value.object.get("left") orelse return invalid),
        .right = try integer(value.object.get("right") orelse return invalid),
        .top = try integer(value.object.get("top") orelse return invalid),
        .bottom = try integer(value.object.get("bottom") orelse return invalid),
    };
}
