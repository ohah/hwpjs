//! New gso/$ole subtree. Layout-specific OLE, root double-ID component profile.
const std = @import("std");
const rules = @import("../body/control_rules.zig");
pub const inline_flags: u32 = 1 | (1 << 2) | (2 << 3) | (3 << 8) | (4 << 15) | (2 << 18);
pub const Fragment = @import("../edit/equation_create_records.zig").Fragment;
pub fn create(a: std.mem.Allocator, req: @import("create_request.zig").Request, instance: u32, level: u10, ordinal: u16, limit: usize) !Fragment {
    try @import("create_request.zig").validate(req);
    return frame(a, req.box, req.box, instance, level, ordinal, limit, req.ole_layout);
}

// Shared with the inverse proof for detaching an inline chart from a cell.
// Reconstruct only the physical component, never its XML or raster.
pub fn forBox(a: std.mem.Allocator, box: @import("../edit/equation_create_request.zig").Box, instance: u32, level: u10, ordinal: u16, limit: usize) !Fragment {
    return forFrame(a, box, box, instance, level, ordinal, limit);
}

const Box = @import("../edit/equation_create_request.zig").Box;

// Cell charts retain their original OLE coordinate space. Derive each scale
// from those integers so repeated edits do not accumulate rounding error.
pub fn axisScale(current: u32, original: u32) f64 {
    return @as(f64, @floatFromInt(current)) / @as(f64, @floatFromInt(original));
}

pub fn forFrame(a: std.mem.Allocator, box: Box, original: Box, instance: u32, level: u10, ordinal: u16, limit: usize) !Fragment {
    return frame(a, box, original, instance, level, ordinal, limit, .spec24);
}

fn frame(a: std.mem.Allocator, box: Box, original: Box, instance: u32, level: u10, ordinal: u16, limit: usize, layout: @import("../body/ole.zig").Layout) !Fragment {
    if (original.width == 0 or original.height == 0 or original.width > std.math.maxInt(i32) or original.height > std.math.maxInt(i32)) return error.InvalidChartCreateBox;
    if (box.width == 0 or box.height == 0 or box.width > std.math.maxInt(i32) or box.height > std.math.maxInt(i32)) return error.InvalidChartCreateBox;
    if (instance == 0 or ordinal == 0) return error.InvalidChartCreateIdentity;
    if (level > std.math.maxInt(u10) - 3) return error.LimitExceeded;
    const common = try @import("../body/object_common_write.zig").write(a, rules.drawing_id, box.width, box.height, instance, .{
        .flags = inline_flags,
        .offset_y = 0,
        .offset_x = 0,
        .z_order = 0,
        .margins = @splat(0),
        .prevent_page_break = false,
        .description = "",
    }, limit);
    defer a.free(common);
    var component: [196]u8 = @splat(0);
    put(u32, &component, 0, rules.id("$ole"));
    put(u32, &component, 4, rules.id("$ole"));
    put(u16, &component, 18, @import("../body/shape_component.zig").authored_local_version);
    put(u32, &component, 20, original.width);
    put(u32, &component, 24, original.height);
    put(u32, &component, 28, box.width);
    put(u32, &component, 32, box.height);
    put(u16, &component, 50, 1);
    for ([_]usize{ 52, 100, 148 }) |at| {
        put(u64, &component, at, @bitCast(@as(f64, 1)));
        put(u64, &component, at + 32, @bitCast(@as(f64, 1)));
    }
    put(u64, &component, 100, @bitCast(axisScale(box.width, original.width)));
    put(u64, &component, 132, @bitCast(axisScale(box.height, original.height)));
    var ole: [26]u8 = @splat(0);
    const link = layout.binDataOffset();
    put(u16, &ole, 0, 1); // Content aspect. High word of observed26 remains zero.
    put(i32, &ole, link - 8, @intCast(original.width));
    put(i32, &ole, link - 4, @intCast(original.height));
    put(u16, &ole, link, ordinal);
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    const append = @import("../record_writer.zig").append;
    try append(a, &out, 71, level + 1, common, limit);
    try append(a, &out, 76, level + 2, &component, limit);
    try append(a, &out, 84, level + 3, ole[0 .. link + 14], limit);
    return .{ .allocator = a, .anchor = try @import("../body/object_anchor_write.zig").create(rules.drawing_id), .records = try out.toOwnedSlice(a) };
}
fn put(comptime T: type, b: []u8, o: usize, v: T) void {
    std.mem.writeInt(T, b[o..][0..@sizeOf(T)], v, .little);
}
