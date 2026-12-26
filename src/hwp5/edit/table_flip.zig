//! A table whose rows or columns change ends, or whose rows become columns.
const std = @import("std");
const model = @import("../../model/section_rewrite.zig");
const rewrite = @import("section_rewrite.zig");
const divides = @import("table_divide.zig");
const Tag = rewrite.Tag;
const Common = rewrite.Common;

pub fn flip(s: *rewrite.Sheet, control: usize, action: model.Action) !void {
    const table = try divides.read(s, control);
    const common = try s.own(control);
    const plan = try model.flipTable(s.a, action, .{ table.rows, table.columns }, try rewrite.get(u32, common, Common.width), table.heights);
    const next = try s.a.alloc(divides.Cell, table.cells.len);
    const counts = try s.a.alloc(u8, plan.rows * 2);
    @memset(counts, 0);
    for (next, table.cells) |*cell, old| {
        const at = plan.place(.{ .row = old.row, .column = old.column, .row_span = old.row_span, .column_span = old.column_span, .width = old.width, .height = old.height });
        cell.* = .{ .node = old.node, .row = @intCast(at.row), .column = @intCast(at.column), .row_span = @intCast(at.row_span), .column_span = @intCast(at.column_span), .width = at.width, .height = at.height };
        rewrite.put(u16, counts, cell.row * 2, try rewrite.get(u16, counts, cell.row * 2) + 1);
    }
    std.sort.block(divides.Cell, next, {}, struct {
        fn less(_: void, left: divides.Cell, right: divides.Cell) bool {
            return if (left.row == right.row) left.column < right.column else left.row < right.row;
        }
    }.less);
    var out: std.ArrayList(u8) = .empty;
    for (next) |cell| try divides.appendCell(s, &out, cell);
    const properties = try divides.properties(s, table, counts);
    rewrite.put(u16, properties, 6, @intCast(plan.columns));
    try s.set(table.node, properties);
    if (plan.height) |height| rewrite.put(u32, common, Common.height, height);
    const first = s.start(table.cells[0].node);
    try s.insert(first, out.items);
    try s.cut(first, s.end(control));
}
