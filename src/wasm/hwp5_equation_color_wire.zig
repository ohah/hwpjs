//! Only RGB intent and an opaque one-shot lease cross the HWP5 boundary.
const std = @import("std");
const rgb = @import("../model/rgb_color.zig");
const Layout = @import("../hwp5/body/equation.zig").Layout;
pub const max_request_bytes = 256;
pub const Apply = struct { lease: u64, expected_color_rgb: u32, color_rgb: u32 };

fn unsigned(value: std.json.Value) !u32 {
    if (value != .integer or value.integer < 0 or value.integer > std.math.maxInt(u32)) return error.InvalidEquationColorWire;
    return @intCast(value.integer);
}

fn lease(object: std.json.ObjectMap, field_count: usize) !u64 {
    if (object.count() != field_count) return error.InvalidEquationColorWire;
    if (try unsigned(object.get("schemaVersion") orelse return error.InvalidEquationColorWire) != 1) return error.InvalidEquationColorWire;
    const value = object.get("lease") orelse return error.InvalidEquationColorWire;
    if (value != .string) return error.InvalidEquationColorLease;
    const id = @import("../model/formatting_binding.zig").decimal(value.string) catch return error.InvalidEquationColorLease;
    if (id == 0) return error.InvalidEquationColorLease;
    return id;
}

fn parse(a: std.mem.Allocator, bytes: []const u8) !std.json.Parsed(std.json.Value) {
    if (bytes.len == 0 or bytes.len > max_request_bytes) return error.LimitExceeded;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{ .duplicate_field_behavior = .@"error" });
    errdefer parsed.deinit();
    if (parsed.value != .object) return error.InvalidEquationColorWire;
    return parsed;
}

pub fn parseApply(a: std.mem.Allocator, bytes: []const u8) !Apply {
    const parsed = try parse(a, bytes);
    defer parsed.deinit();
    const object = parsed.value.object;
    const id = try lease(object, 4);
    const expected = try unsigned(object.get("expectedColorRgb") orelse return error.InvalidEquationColorWire);
    const color = try unsigned(object.get("colorRgb") orelse return error.InvalidEquationColorWire);
    try rgb.validate(expected);
    try rgb.validate(color);
    return .{ .lease = id, .expected_color_rgb = expected, .color_rgb = color };
}

pub fn parseRelease(a: std.mem.Allocator, bytes: []const u8) !u64 {
    const parsed = try parse(a, bytes);
    defer parsed.deinit();
    return lease(parsed.value.object, 2);
}

pub fn capture(a: std.mem.Allocator, id: u64, section: u32, node: u32, layout: Layout, revision: u32, color_rgb: u32) ![]u8 {
    if (revision == std.math.maxInt(u32)) return error.HistoryRevisionExhausted;
    var buffer: [20]u8 = undefined;
    const token = try std.fmt.bufPrint(&buffer, "{d}", .{id});
    return @import("../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = 1,
        .lease = token,
        .section = section,
        .equationNode = node,
        .layout = if (layout == .version_only) "version-only" else "with-font",
        .historyRevision = revision,
        .colorRgb = color_rgb,
    }, max_request_bytes);
}
