//! A line between two cells moves in some rows of a table, and the other rows keep theirs.
const std = @import("std");
const model = @import("../../model/section_rewrite.zig");
const rewrite = @import("section_rewrite.zig");

pub fn move(s: *rewrite.Sheet, request: model.Request) !void {
    const table = try @import("table_divide.zig").read(s, request.node);
    const places = try s.a.alloc(model.Place, table.cells.len);
    for (places, table.cells) |*place, cell| place.* = .{ .row = cell.row, .column = cell.column, .row_span = cell.row_span, .column_span = cell.column_span, .width = cell.width, .height = cell.height };
    const rows = [2]u32{ @intCast(request.x), @min(table.rows, @as(u32, @intCast(request.y))) };
    const columns = try model.moveLine(s.a, places, table.columns, request.width, rows, request.value);
    for (places, table.cells) |place, cell| {
        const old = s.payload(cell.node);
        const bytes = if (place.width == cell.width)
            try s.a.dupe(u8, old)
        else
            try @import("table_cell_size_payload.zig").write(s.a, old, .observed8, .{ .width = place.width, .height = place.height }, 65536 + old.len);
        rewrite.put(u16, bytes, 8, @intCast(place.column));
        rewrite.put(u16, bytes, 12, @intCast(place.column_span));
        try s.set(cell.node, bytes);
    }
    rewrite.put(u16, try s.own(table.node), 6, std.math.cast(u16, columns) orelse return error.LimitExceeded);
}
