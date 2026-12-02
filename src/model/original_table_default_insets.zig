//! Shared sparse table defaults. Adapters prove physical ownership and enumerate cells.
const std = @import("std");
const insets = @import("original_cell_insets.zig");

/// Left, right, top, bottom. An omitted axis retains its current declaration.
pub const Margins = [4]u32;
pub const Patch = [4]?u32;

pub fn merge(before: Margins, patch: Patch) !Margins {
    if (std.mem.max(u32, &before) > std.math.maxInt(i16)) return error.UnsupportedCellInsets;
    var values = before;
    var present = false;
    for (patch, &values) |maybe_value, *out| {
        const value = maybe_value orelse continue;
        if (value > std.math.maxInt(i16)) return error.UnsupportedCellInsets;
        present = true;
        out.* = value;
    }
    if (!present) return error.EmptyTableDefaultInsetsPatch;
    return values;
}

/// The caller supplies the current frame. Custom and dormant cell declarations
/// remain in the cell; only an inheriting cell changes its effective values.
pub fn validateCell(source: insets.Source, frame: insets.Frame, replacement: Margins) !void {
    _ = try insets.effective(source, frame);
    var after = source;
    for (replacement, &after.table) |value, *out| out.* = value;
    _ = try insets.effective(after, frame);
}

test "table default insets sparse writes preserve explicit zero and reject empty or out-of-domain values" {
    const before = Margins{ 144, 288, 432, 576 };
    try std.testing.expectEqualDeep(Margins{ 0, 288, 600, 576 }, try merge(before, .{ 0, null, 600, null }));
    try std.testing.expectEqualDeep(before, try merge(before, .{ 144, null, null, null }));
    try std.testing.expectError(error.EmptyTableDefaultInsetsPatch, merge(before, @splat(null)));
    try std.testing.expectError(error.UnsupportedCellInsets, merge(before, .{ 32768, null, null, null }));
    try std.testing.expectError(error.UnsupportedCellInsets, merge(.{ 32768, 0, 0, 0 }, .{ 0, null, null, null }));
}

test "table default insets guard inherited current frames and keep custom effective dimensions" {
    var source: insets.Source = .{ .use_cell = false, .cell = .{ -1, 20, 30, 40 }, .table = .{ 100, 100, 100, 100 } };
    const frame: insets.Frame = .{ .width = 1000, .height = 700 };
    try validateCell(source, frame, .{ 500, 100, 100, 100 });
    try std.testing.expectError(error.InvalidCellInsetsInnerBox, validateCell(source, frame, .{ 500, 500, 100, 100 }));
    try std.testing.expectError(error.InvalidCellInsetsInnerBox, validateCell(source, frame, .{ 100, 100, 600, 100 }));
    source.use_cell = true;
    source.cell[0] = 10;
    try validateCell(source, frame, .{ 500, 500, 600, 100 });
    try std.testing.expectEqualDeep([4]u32{ 10, 20, 30, 40 }, try insets.effective(source, frame));
    source.cell[0] = null;
    try std.testing.expectError(error.UnknownCellInsets, validateCell(source, frame, .{ 100, 100, 100, 100 }));
}
