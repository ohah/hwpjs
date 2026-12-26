//! A line between two cells moves in some rows of a table, and the other rows keep theirs.
const std = @import("std");
const model = @import("../model/section_rewrite.zig");
const fields = @import("table_xml_fields.zig");
const Work = @import("section_rewrite.zig").Work;

pub fn move(w: *Work, request: model.Request) !void {
    try w.unlocked(request.node);
    const table = try @import("table_divide.zig").read(w, request.node);
    const places = try w.a.alloc(model.Place, table.grid.cells.len);
    for (places, table.grid.cells) |*place, cell| place.* = .{ .row = cell.row, .column = cell.column, .row_span = cell.row_span, .column_span = cell.column_span, .width = cell.width, .height = cell.height };
    const rows = [2]u32{ @intCast(request.x), @min(table.rows, @as(u32, @intCast(request.y))) };
    const columns = try model.moveLine(w.a, places, table.columns, request.width, rows, request.value);
    for (places, table.grid.cells) |place, cell| {
        try w.add(try w.tag(cell.addr, &.{"colAddr"}, .{try w.print("{d}", .{place.column})}));
        try w.add(try w.tag(cell.span, &.{"colSpan"}, .{try w.print("{d}", .{place.column_span})}));
        if (place.width == cell.width) continue;
        try w.add(try w.tag(cell.size, &.{"width"}, .{try w.print("{d}", .{place.width})}));
        try retireLines(w, cell.node);
    }
    try w.add(try w.tag(request.node, &.{"colCnt"}, .{try w.print("{d}", .{columns})}));
    try w.flow(request.node);
}
/// The saved lines of a cell with another width no longer hold.
fn retireLines(w: *Work, cell: usize) !void {
    for (w.tree.elements, 0..) |element, index| {
        if (!fields.childIs(w.tree, index, "linesegarray")) continue;
        var next = element.parent;
        while (next) |at| : (next = w.tree.elements[at].parent) if (at == cell) {
            try w.add(w.whole(index, ""));
            break;
        };
    }
}
