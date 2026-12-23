//! Scalar ABI admission; Native cell membership and COW stay in the format sessions.
const common = @import("../model/border_fill_patch.zig");
pub const Value = struct { edges: u8, style: common.Style, width: u16, color: u32 };

/// The order of CELL_BORDER_STYLES in js/cell-border-command.mjs.
const styles = [_]common.Style{ .NONE, .SOLID, .DOUBLE_SLIM, .DASH, .DOT, .DASH_DOT, .DASH_DOT_DOT, .LONG_DASH, .CIRCLE, .SLIM_THICK, .THICK_SLIM, .SLIM_THICK_SLIM };

pub fn parse(edges: u32, style: u32, width: u32, color: u32) !Value {
    if (edges == 0 or edges > 15) return error.InvalidCellBorderEdges;
    if (style >= styles.len) return error.UnsupportedCellBorderStyle;
    const line = styles[style];
    if (width > 65535) return error.UnsupportedBorderWidth;
    _ = try common.widthCode(@intCast(width));
    try @import("../model/rgb_color.zig").validate(color);
    return .{ .edges = @intCast(edges), .style = line, .width = @intCast(width), .color = color };
}

test "cell border ABI accepts only exact mask style width and RGB domains" {
    const t = @import("std").testing;
    for (common.widths) |width| {
        const value = try parse(15, 2, width, 0);
        try t.expectEqual(common.Style.DOUBLE_SLIM, value.style);
        try t.expectEqual(width, value.width);
        try t.expectEqual(@as(u32, 0), value.color);
    }
    try t.expectError(error.InvalidCellBorderEdges, parse(0, 1, 10, 0));
    try t.expectError(error.InvalidCellBorderEdges, parse(16, 1, 10, 0));
    // The code is not a kind of BORDER_FILL, where 8 is DOUBLE_SLIM.
    try t.expectEqual(common.Style.CIRCLE, (try parse(1, 8, 10, 0)).style);
    for (styles) |style| try common.requireDrawn(style);
    try t.expectError(error.UnsupportedCellBorderStyle, parse(1, styles.len, 10, 0));
    try t.expectError(error.UnsupportedBorderWidth, parse(1, 1, 11, 0));
    try t.expectError(error.UnsupportedBorderWidth, parse(1, 1, 0x1000a, 0));
    try t.expectError(error.InvalidCharacterColor, parse(1, 1, 10, 0x1000000));
}
