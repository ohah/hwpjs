//! Compatibility profile over the existing borrowed cell parser. The first
//! observed field equals the cell width in single and merged original cells, so
//! a writer that changes the width updates both. Trailing zero bytes are
//! preserved raw, not assigned invented semantics or used as layout metrics.
const std = @import("std");
const body = @import("../body/reader.zig");
const Version = @import("../version.zig").Version;
pub fn validate(cell: body.Cell, version: Version, layout: body.list_header.Layout) !void {
    if (cell.extra.len == 0) return;
    // These exact versions have independent original/official-producer receipts.
    // Unknown versions and fields remain refused.
    const length: usize = switch (version.raw) {
        0x05000107 => 4,
        0x05000300, 0x05010001, 0x05010100 => 13,
        else => return error.UnsupportedSourceCellExtension,
    };
    if (layout != .observed8 or cell.extra.len != length) return error.UnsupportedSourceCellExtension;
    const value = try body.CellExtension.parse(cell.extra);
    if (value.text_width != cell.width) return error.UnsupportedSourceCellExtension;
    if (length == 4) return;
    if (value.marker != 0) return error.UnsupportedSourceCellExtension;
    for (value.remaining) |byte| if (byte != 0) return error.UnsupportedSourceCellExtension;
}

/// Writes the width of an admitted cell. `cell` starts at the column number.
pub fn writeWidth(cell: []u8, width: u32) void {
    std.mem.writeInt(u32, cell[8..][0..4], width, .little);
    if (cell.len > 26) std.mem.writeInt(u32, cell[26..][0..4], width, .little);
}

test "source grid cell extension keeps its width field and refuses unproved variants" {
    var raw: [39]u8 = @splat(0);
    std.mem.writeInt(u16, raw[4..6], 1, .little);
    std.mem.writeInt(u16, raw[6..8], 1, .little);
    std.mem.writeInt(u32, raw[8..12], 5720, .little);
    std.mem.writeInt(u32, raw[26..30], 5720, .little);
    const a = std.testing;
    const c = try body.Cell.parse(&raw);
    for ([_]u32{ 0x05000300, 0x05010001, 0x05010100 }) |version| try validate(c, .{ .raw = version }, .observed8);
    try a.expectEqualSlices(u8, raw[26..], c.extra);
    for ([_]u32{ 0x05000107, 0x05000301 }) |version|
        try a.expectError(error.UnsupportedSourceCellExtension, validate(c, .{ .raw = version }, .observed8));
    const short = try body.Cell.parse(raw[0..30]);
    try validate(short, .{ .raw = 0x05000107 }, .observed8);
    try a.expectError(error.UnsupportedSourceCellExtension, validate(short, .{ .raw = 0x05000300 }, .observed8));
    for (0..13) |i| {
        raw[26 + i] ^= 1;
        try a.expectError(error.UnsupportedSourceCellExtension, validate(try body.Cell.parse(&raw), .{ .raw = 0x05000300 }, .observed8));
        raw[26 + i] ^= 1;
    }
    // A merged cell uses the same field for its complete width.
    std.mem.writeInt(u16, raw[4..6], 2, .little);
    writeWidth(&raw, 11440);
    const merged = try body.Cell.parse(&raw);
    try a.expectEqual(11440, merged.width);
    try validate(merged, .{ .raw = 0x05000300 }, .observed8);
    writeWidth(raw[0..26], 5720);
    try a.expectError(error.UnsupportedSourceCellExtension, validate(try body.Cell.parse(&raw), .{ .raw = 0x05000300 }, .observed8));
}

/// Existing Main errors remain stable; the helper owns the precise profile test.
pub fn known(cell: body.Cell, version: Version, layout: body.list_header.Layout) !bool {
    validate(cell, version, layout) catch |err| return switch (err) {
        error.UnsupportedSourceCellExtension => false,
        else => err,
    };
    return true;
}
