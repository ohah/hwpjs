//! A table whose rows or columns change ends, or whose rows become columns.
const std = @import("std");
const model = @import("../model/section_rewrite.zig");
const writer = @import("xml_source_writer.zig");
const divides = @import("table_divide.zig");
const Work = @import("section_rewrite.zig").Work;
const uri = @import("document_xml.zig").paragraph_uri;

pub fn flip(w: *Work, node: usize, action: model.Action) !void {
    try w.unlocked(node);
    const table = try divides.read(w, node);
    const plan = try model.flipTable(w.a, action, .{ table.rows, table.columns }, try w.unsigned(table.grid.size, "width"), table.heights);
    const Entry = struct { at: model.Place, xml: []const u8 };
    const entries = try w.a.alloc(Entry, table.grid.cells.len);
    for (entries, table.grid.cells) |*entry, cell| {
        const at = plan.place(.{ .row = cell.row, .column = cell.column, .row_span = cell.row_span, .column_span = cell.column_span, .width = cell.width, .height = cell.height });
        var changes: std.ArrayList(writer.Change) = .empty;
        try changes.append(w.a, try w.tag(cell.addr, &.{ "colAddr", "rowAddr" }, .{ try w.print("{d}", .{at.column}), try w.print("{d}", .{at.row}) }));
        if (action == .table_transpose) {
            try changes.append(w.a, try w.tag(cell.span, &.{ "colSpan", "rowSpan" }, .{ try w.print("{d}", .{at.column_span}), try w.print("{d}", .{at.row_span}) }));
            try changes.append(w.a, try w.tag(cell.size, &.{ "width", "height" }, .{ try w.print("{d}", .{at.width}), try w.print("{d}", .{at.height}) }));
        }
        entry.* = .{ .at = at, .xml = try w.part(cell.node, &changes) };
    }
    std.sort.block(Entry, entries, {}, struct {
        fn less(_: void, left: Entry, right: Entry) bool {
            return if (left.at.row == right.at.row) left.at.column < right.at.column else left.at.row < right.at.row;
        }
    }.less);
    var rows: std.ArrayList(u8) = .empty;
    var next: usize = 0;
    for (0..plan.rows) |row| {
        try rows.appendSlice(w.a, "<hp:tr xmlns:hp=\"" ++ uri ++ "\">");
        while (next < entries.len and entries[next].at.row == row) : (next += 1) try rows.appendSlice(w.a, entries[next].xml);
        try rows.appendSlice(w.a, "</hp:tr>");
    }
    for (table.grid.rows, 0..) |tr, index| try w.add(w.whole(tr, if (index == 0) rows.items else ""));
    if (plan.height) |height| {
        try w.add(try w.tag(node, &.{ "rowCnt", "colCnt" }, .{ try w.print("{d}", .{plan.rows}), try w.print("{d}", .{plan.columns}) }));
        try w.add(try w.tag(table.grid.size, &.{"height"}, .{try w.print("{d}", .{height})}));
    }
    try w.flow(node);
}
