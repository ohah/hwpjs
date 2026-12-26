//! One table becomes two at a row, or takes in the rows of the next one.
const std = @import("std");
const model = @import("../../model/section_rewrite.zig");
const rewrite = @import("section_rewrite.zig");
const Sheet = rewrite.Sheet;
const Tag = rewrite.Tag;
const Common = rewrite.Common;
const get = rewrite.get;
const put = rewrite.put;
const table_id = @import("../body/control_rules.zig").table_id;
/// The counts of cells follow the size, the spacing and the margins of the table.
const counts_at = 18;

pub const Cell = struct { node: usize, column: u16, row: u16, column_span: u16, row_span: u16, width: u32, height: u32 };
pub const Table = struct { control: usize, node: usize, rows: u16, columns: u16, cells: []Cell, heights: []u32, captioned: bool };

pub fn read(s: *const Sheet, control: usize) !Table {
    if (try get(u32, s.payload(control), 0) != table_id) return error.InvalidSourceTableTarget;
    const node = s.child(control, Tag.table) orelse return error.InvalidSourceTableTarget;
    const bytes = s.payload(node);
    const rows = try get(u16, bytes, 4);
    const columns = try get(u16, bytes, 6);
    const zones = counts_at + @as(usize, rows) * 2 + 2;
    if (bytes.len >= zones + 2 and try get(u16, bytes, zones) != 0) return error.UnsupportedTableZones;
    var cells: std.ArrayList(Cell) = .empty;
    var rows_of: std.ArrayList(model.RowCell) = .empty;
    var next = s.tree.nodes[node].subtree_end;
    var covered: usize = 0;
    var last: u16 = 0;
    while (next < s.tree.nodes[control].subtree_end) : (next = s.tree.nodes[next].subtree_end) {
        if (s.tag(next) != Tag.list) continue;
        const cell = s.payload(next);
        const value: Cell = .{ .node = next, .column = try get(u16, cell, 8), .row = try get(u16, cell, 10), .column_span = try get(u16, cell, 12), .row_span = try get(u16, cell, 14), .width = try get(u32, cell, 16), .height = try get(u32, cell, 20) };
        if (value.row < last or value.column_span == 0 or value.row_span == 0 or value.column + value.column_span > columns or value.row + value.row_span > rows) return error.InvalidSourceTableGrid;
        last = value.row;
        covered += @as(usize, value.column_span) * value.row_span;
        try cells.append(s.a, value);
        try rows_of.append(s.a, .{ .row = value.row, .span = value.row_span, .height = value.height });
    }
    if (rows == 0 or columns == 0 or covered != @as(usize, rows) * columns) return error.InvalidSourceTableGrid;
    const caption = s.child(control, Tag.list);
    return .{ .control = control, .node = node, .rows = rows, .columns = columns, .cells = cells.items, .heights = try model.rowHeights(s.a, rows, rows_of.items), .captioned = caption != null and caption.? < node };
}
pub fn properties(s: *const Sheet, table: Table, counts: []const u8) ![]u8 {
    const bytes = s.payload(table.node);
    const out = try std.mem.concat(s.a, u8, &.{ bytes[0..counts_at], counts, bytes[counts_at + @as(usize, table.rows) * 2 ..] });
    put(u16, out, 4, @intCast(counts.len / 2));
    return out;
}

pub fn divide(s: *Sheet, control: usize, row: u32) !void {
    const table = try read(s, control);
    if (row == 0 or row >= table.rows) return error.InvalidTableDivision;
    for (table.cells) |cell| if (cell.row < row and @as(u32, cell.row) + cell.row_span > row) return error.MergedTableDivision;
    const first = for (table.cells) |cell| {
        if (cell.row >= row) break cell.node;
    } else return error.InvalidSourceTableGrid;
    const host = try s.host(control);
    const top = try model.sum(table.heights[0..row]);
    const counts = s.payload(table.node)[counts_at..][0 .. @as(usize, table.rows) * 2];

    const second = try s.a.dupe(u8, s.payload(control));
    if (second.len < Common.size) return error.UnsupportedObjectStructure;
    const flags = try get(u32, second, Common.flags);
    put(u32, second, Common.height, try model.sum(table.heights[row..]));
    put(i32, second, Common.order, s.nextOrder());
    put(u32, second, Common.instance, try s.id());
    // A paragraph of its own moves the second table down. A page does not.
    if (flags & 1 == 0) put(i32, second, Common.down, if ((flags >> 3) & 3 == 2) 0 else try std.math.add(i32, try get(i32, second, Common.down), std.math.cast(i32, top) orelse return error.LimitExceeded));
    var out: std.ArrayList(u8) = .empty;
    const level = s.level(host);
    const last = try get(u32, s.payload(host), 0) & 0x80000000;
    const header = try s.a.dupe(u8, s.payload(host));
    @import("../body/paragraph_header.zig").Header.writeTextCounts(header, 9, 1, 0);
    put(u32, header, 4, 1 << 11);
    header[11] = 0;
    put(u32, header, 18, 0);
    try s.record(&out, Tag.paragraph, level, header);
    try s.record(&out, Tag.text, level + 1, &(@import("../body/object_anchor_write.zig").extended(11, table_id) ++ [2]u8{ 13, 0 }));
    const shapes = s.payload(s.child(host, Tag.shapes) orelse return error.UnsupportedObjectStructure);
    if (shapes.len < 8) return error.UnsupportedObjectStructure;
    try s.record(&out, Tag.shapes, level + 1, shapes[0..8]);
    try s.record(&out, Tag.control, level + 1, second);
    try s.record(&out, Tag.table, level + 2, try properties(s, table, counts[row * 2 ..]));
    for (table.cells) |cell| if (cell.row >= row) {
        var next = cell;
        next.row -= @intCast(row);
        try appendCell(s, &out, next);
    };

    if (last != 0) {
        const bytes = try s.own(host);
        put(u32, bytes, 0, try get(u32, bytes, 0) & 0x7fffffff);
    }
    try s.set(table.node, try properties(s, table, counts[0 .. row * 2]));
    put(u32, try s.own(control), Common.height, top);
    try s.cut(s.start(first), s.end(control));
    try s.insert(s.end(host), out.items);
    try s.listCount(host, 1);
}
/// A cell with its text, at the place and with the size of `cell`.
pub fn appendCell(s: *const Sheet, out: *std.ArrayList(u8), cell: Cell) !void {
    const bytes = try s.a.dupe(u8, s.payload(cell.node));
    for ([_]u16{ cell.column, cell.row, cell.column_span, cell.row_span }, 0..) |value, index| put(u16, bytes, 8 + index * 2, value);
    put(u32, bytes, 16, cell.width);
    put(u32, bytes, 20, cell.height);
    try s.record(out, Tag.list, s.level(cell.node), bytes);
    var next = s.tree.nodes[cell.node].subtree_end;
    const control = s.tree.nodes[cell.node].parent.?;
    while (next < s.tree.nodes[control].subtree_end and s.tag(next) != Tag.list) next = s.tree.nodes[next].subtree_end;
    try out.appendSlice(s.a, s.raw[s.start(cell.node) + s.tree.nodes[cell.node].record.framing.raw.len .. s.start(next)]);
}

pub fn join(s: *Sheet, control: usize) !void {
    const table = try read(s, control);
    const host = try s.host(control);
    const parent = s.tree.nodes[host].parent;
    var next = s.tree.nodes[host].subtree_end;
    var gone: i32 = 0;
    const other = while (next < s.tree.nodes.len and s.tree.nodes[next].parent == parent and s.tag(next) == Tag.paragraph) : (next = s.tree.nodes[next].subtree_end) {
        gone += 1;
        const units = try get(u32, s.payload(next), 0) & 0x7fffffff;
        const found = s.child(next, Tag.control);
        if (units <= 1 and found == null) continue;
        if (units != 9 or found == null or try get(u32, s.payload(found.?), 0) != table_id) return error.MissingNextTable;
        break found.?;
    } else return error.MissingNextTable;
    const below = try read(s, other);
    if (below.columns != table.columns) return error.DifferentTableColumns;
    if (below.captioned) return error.UnsupportedJoinedCaption;
    if (@as(u32, table.rows) + below.rows > std.math.maxInt(u16)) return error.LimitExceeded;
    // The rows below take the widths of the columns above.
    const widths = try s.a.alloc(u32, table.columns);
    @memset(widths, 0);
    for (table.cells) |cell| if (cell.column_span == 1 and widths[cell.column] == 0) {
        widths[cell.column] = cell.width;
    };
    var out: std.ArrayList(u8) = .empty;
    for (below.cells) |cell| {
        const columns = widths[cell.column..][0..cell.column_span];
        var moved = cell;
        moved.row += table.rows;
        if (std.mem.indexOfScalar(u32, columns, 0) == null) moved.width = try model.sum(columns);
        try appendCell(s, &out, moved);
    }
    const upper = s.payload(table.node)[counts_at..][0 .. @as(usize, table.rows) * 2];
    const lower = s.payload(below.node)[counts_at..][0 .. @as(usize, below.rows) * 2];
    try s.set(table.node, try properties(s, table, try std.mem.concat(s.a, u8, &.{ upper, lower })));
    put(u32, try s.own(control), Common.height, try std.math.add(u32, try model.sum(table.heights), try model.sum(below.heights)));
    const removed = try s.host(other);
    if (try get(u32, s.payload(removed), 0) & 0x80000000 != 0) {
        const bytes = try s.own(host);
        put(u32, bytes, 0, try get(u32, bytes, 0) | 0x80000000);
    }
    try s.insert(s.end(control), out.items);
    try s.cut(s.end(host), s.end(removed));
    try s.listCount(host, -gone);
}
