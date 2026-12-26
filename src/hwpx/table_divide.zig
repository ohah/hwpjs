//! One table becomes two at a row, or takes in the rows of the next one.
const std = @import("std");
const model = @import("../model/section_rewrite.zig");
const writer = @import("xml_source_writer.zig");
const grids = @import("source_table_grid.zig");
const fields = @import("table_xml_fields.zig");
const Work = @import("section_rewrite.zig").Work;
const uri = @import("document_xml.zig").paragraph_uri;
const max_cells = 4096;

pub const Table = struct { node: usize, rows: u32, columns: u32, grid: grids.Grid, heights: []u32 };
pub fn read(w: *const Work, node: usize) !Table {
    if (!fields.childIs(w.tree, node, "tbl")) return error.InvalidSourceTableTarget;
    const rows = try w.unsigned(node, "rowCnt");
    const columns = try w.unsigned(node, "colCnt");
    if (w.child(node, "cellzoneList")) |zones| if (w.tree.elements[zones].first_child != null) return error.UnsupportedTableZones;
    const grid = try grids.inspectGrid(w.a, w.tree, node, rows, columns, max_cells);
    const cells = try w.a.alloc(model.RowCell, grid.cells.len);
    for (cells, grid.cells) |*cell, value| cell.* = .{ .row = value.row, .span = value.row_span, .height = value.height };
    return .{ .node = node, .rows = rows, .columns = columns, .grid = grid, .heights = try model.rowHeights(w.a, rows, cells) };
}
fn number(w: *const Work, value: u32) ![]u8 {
    return w.print("{d}", .{value});
}
fn appendRow(w: *const Work, list: *std.ArrayList(writer.Change), cell: grids.Cell, row: u32) !void {
    try list.append(w.a, try w.tag(cell.addr, &.{"rowAddr"}, .{try number(w, row)}));
}

pub fn divide(w: *Work, node: usize, row: u32) !void {
    const table = try read(w, node);
    if (row == 0 or row >= table.rows) return error.InvalidTableDivision;
    for (table.grid.cells) |cell| if (cell.row < row and cell.row + cell.row_span > row) return error.MergedTableDivision;
    const host = try w.host(node);
    const top = try model.sum(table.heights[0..row]);
    const bottom = try model.sum(table.heights[row..]);
    // The second table begins as a copy without the rows that stay.
    var copy: std.ArrayList(writer.Change) = .empty;
    try copy.append(w.a, try w.tag(node, &.{ "id", "zOrder", "rowCnt" }, .{ try number(w, try w.id()), try number(w, w.order), try number(w, table.rows - row) }));
    try copy.append(w.a, try w.tag(table.grid.size, &.{"height"}, .{try number(w, bottom)}));
    try w.remove(&copy, node, &.{ "caption", "label", "metaTag" });
    if (try w.distance(node)) |distance| {
        // A paragraph of its own moves the second table down. A page does not.
        const y: i32 = if (try w.is(distance.pos, "vertRelTo", "PARA")) 0 else try std.math.add(i32, distance.y, std.math.cast(i32, top) orelse return error.LimitExceeded);
        try copy.append(w.a, try w.tag(distance.pos, &.{"vertOffset"}, .{try w.wrapped(y)}));
    }
    for (table.grid.rows[0..row]) |tr| try copy.append(w.a, w.whole(tr, ""));
    for (table.grid.cells) |cell| if (cell.row >= row) try appendRow(w, &copy, cell, cell.row - row);
    const second = try w.part(node, &copy);

    try w.add(try w.tag(node, &.{"rowCnt"}, .{try number(w, row)}));
    try w.add(try w.tag(table.grid.size, &.{"height"}, .{try number(w, top)}));
    for (table.grid.rows[row..]) |tr| try w.add(w.whole(tr, ""));
    const run = w.tree.elements[node].parent.?;
    try w.add(w.after(host, try w.print("<hp:p xmlns:hp=\"{s}\" id=\"{d}\" paraPrIDRef=\"{s}\" styleIDRef=\"{s}\" pageBreak=\"0\" columnBreak=\"0\" merged=\"0\"><hp:run charPrIDRef=\"{s}\">{s}<hp:t/></hp:run></hp:p>", .{
        uri, try w.id(), try w.text(host, "paraPrIDRef") orelse "0", try w.text(host, "styleIDRef") orelse "0", try w.text(run, "charPrIDRef") orelse "0", second,
    })));
    try w.flow(node);
}

/// The only content of a paragraph, or null when it is blank.
fn content(w: *const Work, paragraph: usize) !?usize {
    var found: ?usize = null;
    var next = w.tree.elements[paragraph].first_child;
    while (next) |run| : (next = w.tree.elements[run].next_sibling) {
        if (fields.childIs(w.tree, run, "linesegarray")) continue;
        if (!fields.childIs(w.tree, run, "run")) return error.MissingNextTable;
        var child = w.tree.elements[run].first_child;
        while (child) |at| : (child = w.tree.elements[at].next_sibling) {
            const element = w.tree.elements[at];
            if (fields.childIs(w.tree, at, "t") and element.first_child == null and (element.end_tag == null or element.end_tag.?.start == element.start_tag.end)) continue;
            if (found != null or !fields.childIs(w.tree, at, "tbl")) return error.MissingNextTable;
            found = at;
        }
    }
    return found;
}
pub fn join(w: *Work, node: usize) !void {
    const table = try read(w, node);
    const host = try w.host(node);
    var gone: std.ArrayList(usize) = .empty;
    var next = w.tree.elements[host].next_sibling;
    const other = while (next) |paragraph| : (next = w.tree.elements[paragraph].next_sibling) {
        if (!fields.childIs(w.tree, paragraph, "p")) return error.MissingNextTable;
        try gone.append(w.a, paragraph);
        if (try content(w, paragraph)) |found| break found;
    } else return error.MissingNextTable;
    const below = try read(w, other);
    if (below.columns != table.columns) return error.DifferentTableColumns;
    if (w.child(other, "caption") != null) return error.UnsupportedJoinedCaption;
    if (table.rows + below.rows > max_cells / table.columns) return error.LimitExceeded;
    try w.unlocked(other);
    // The rows below take the widths of the columns above.
    const widths = try columnWidths(w.a, table.grid.cells, table.columns);
    var rows: std.ArrayList(u8) = .empty;
    for (below.grid.rows, 0..) |tr, index| {
        var moved: std.ArrayList(writer.Change) = .empty;
        for (below.grid.cells) |cell| if (cell.row == index) {
            try appendRow(w, &moved, cell, cell.row + table.rows);
            if (model.sum(widths[cell.column..][0..cell.column_span])) |width| {
                if (std.mem.indexOfScalar(u32, widths[cell.column..][0..cell.column_span], 0) == null)
                    try moved.append(w.a, try w.tag(cell.size, &.{"width"}, .{try number(w, width)}));
            } else |err| return err;
        };
        try rows.appendSlice(w.a, try w.part(tr, &moved));
    }
    try w.add(try w.tag(node, &.{"rowCnt"}, .{try number(w, table.rows + below.rows)}));
    try w.add(try w.tag(table.grid.size, &.{"height"}, .{try number(w, try std.math.add(u32, try model.sum(table.heights), try model.sum(below.heights)))}));
    try w.add(w.after(table.grid.rows[table.rows - 1], rows.items));
    for (gone.items) |paragraph| try w.add(w.whole(paragraph, ""));
    try w.flow(node);
}
fn columnWidths(a: std.mem.Allocator, cells: []const grids.Cell, columns: u32) ![]u32 {
    const widths = try a.alloc(u32, columns);
    @memset(widths, 0);
    for (cells) |cell| if (cell.column_span == 1 and widths[cell.column] == 0) {
        widths[cell.column] = cell.width;
    };
    return widths;
}
