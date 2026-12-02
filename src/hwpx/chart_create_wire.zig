//! Exact JSON kinds before typed parsing; optional does not mean nullable.
const std = @import("std");
const Value = std.json.Value;
pub fn profile(value: Value) !void {
    if (value != .object) return error.InvalidChartCreateRequest;
    const kind = value.object.get("kind") orelse return error.InvalidChartCreateRequest;
    if (kind != .string) return error.InvalidChartCreateRequest;
    var it = value.object.iterator();
    while (it.next()) |entry| {
        const key = entry.key_ptr.*;
        if (std.mem.eql(u8, key, "wireframe")) {
            if (entry.value_ptr.* != .bool) return error.InvalidChartCreateRequest;
        } else {
            var known = false;
            inline for (.{ "kind", "bar_direction", "grouping", "scatter_style", "radar_style", "of_pie_type", "stock_layout" }) |allowed| {
                if (std.mem.eql(u8, key, allowed)) known = true;
            }
            if (!known or entry.value_ptr.* != .string) return error.InvalidChartCreateRequest;
        }
    }
}
pub fn combination(value: Value) !void {
    if (value != .object or value.object.count() > 1) return error.InvalidChartCreateRequest;
    if (value.object.count() == 0) return;
    const axis = value.object.get("secondary_axis") orelse return error.InvalidChartCreateRequest;
    if (axis != .object or axis.object.count() != 2) return error.InvalidChartCreateRequest;
    for ([_][]const u8{ "minimum", "maximum" }) |key| {
        const bound = axis.object.get(key) orelse return error.InvalidChartCreateRequest;
        if (bound != .string) return error.InvalidChartCreateRequest;
    }
}
/// Exact combination data kinds before typed conversion in a format-specific wire.
pub fn combinationData(value: Value) !void {
    if (value != .object or value.object.count() != 3) return error.InvalidChartCreateRequest;
    try combination(value.object.get("combo") orelse return error.InvalidChartCreateRequest);
    const categories = value.object.get("categories") orelse return error.InvalidChartCreateRequest;
    if (categories != .array or categories.array.items.len > @import("chart_create_data.zig").max_categories) return error.InvalidChartCreateRequest;
    for (categories.array.items) |category| if (category != .string) return error.InvalidChartCreateRequest;
    const rows = value.object.get("series") orelse return error.InvalidChartCreateRequest;
    if (rows != .array or rows.array.items.len > @import("chart_create_data.zig").max_series) return error.InvalidChartCreateRequest;
    for (rows.array.items) |row| {
        try series(row, false, true);
        if (row.object.count() != 4) return error.InvalidChartCreateRequest;
    }
}
pub fn series(value: Value, extended: bool, combo: bool) !void {
    if (value != .object) return error.InvalidChartCreateRequest;
    var it = value.object.iterator();
    while (it.next()) |entry| {
        const key = entry.key_ptr.*;
        const item = entry.value_ptr.*;
        if (std.mem.eql(u8, key, "name")) {
            if (item != .string) return error.InvalidChartCreateRequest;
        } else if (std.mem.eql(u8, key, "values") or (extended and (std.mem.eql(u8, key, "x_values") or std.mem.eql(u8, key, "bubble_sizes")))) {
            if (item != .array or item.array.items.len > @import("chart_create_data.zig").max_categories) return error.InvalidChartCreateRequest;
            for (item.array.items) |point| if (point != .string) return error.InvalidChartCreateRequest;
        } else if ((extended and std.mem.eql(u8, key, "stock_role")) or
            (combo and (std.mem.eql(u8, key, "family") or std.mem.eql(u8, key, "value_axis"))))
        {
            if (item != .string) return error.InvalidChartCreateRequest;
        } else return error.InvalidChartCreateRequest;
    }
}
