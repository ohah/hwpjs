//! Zone bounds after a row, column or cell-split edit. A zone keeps the cells it
//! covered. Every other table field after the row counts is copied unchanged.
const std = @import("std");
const Table = @import("../body/reader.zig").Table;
const Bounds = @import("../body/table_zone.zig").Bounds;
const Command = @import("../../model/table_grid_edit_plan.zig").Command;
const unsupported = error.UnsupportedSourceTableGrid;

/// Old grid line number to new grid line number for both axes.
pub const Lines = struct { rows: []const u32, columns: []const u32 };

pub fn admits(table: Table) bool {
    const zones = table.zones orelse return true;
    for (0..zones.count()) |i| {
        const zone = zones.get(i).?.view(.observed_row_first);
        if (zone.start_row > zone.end_row or zone.start_column > zone.end_column or zone.end_row >= table.row_count or zone.end_column >= table.column_count) return false;
    }
    return true;
}

/// `tail` is the TABLE payload after its row counts.
pub fn appendCommand(a: std.mem.Allocator, out: *std.ArrayList(u8), table: Table, tail: []const u8, command: Command) !void {
    const rows = try a.alloc(u32, @as(usize, table.row_count) + 1);
    const columns = try a.alloc(u32, @as(usize, table.column_count) + 1);
    for (rows, 0..) |*line, i| line.* = switch (command) {
        .insert_row => |at| @intCast(if (i >= at) i + 1 else i),
        .delete_row => |at| @intCast(if (i > at) i - 1 else i),
        else => @intCast(i),
    };
    for (columns, 0..) |*line, i| line.* = switch (command) {
        .insert_column => |at| @intCast(if (i >= at) i + 1 else i),
        .delete_column => |at| @intCast(if (i > at) i - 1 else i),
        else => @intCast(i),
    };
    const inserted: Lines = .{
        .rows = if (command == .insert_row) try shifted(a, rows, command.insert_row) else rows,
        .columns = if (command == .insert_column) try shifted(a, columns, command.insert_column) else columns,
    };
    // A track added at the end of a zone stays outside. One added at its start
    // moves the whole zone.
    try append(a, out, table, tail, .{ .rows = rows, .columns = columns }, inserted);
}

fn shifted(a: std.mem.Allocator, lines: []const u32, at: u32) ![]const u32 {
    const ends = try a.dupe(u32, lines);
    ends[at] = at;
    return ends;
}

pub fn append(a: std.mem.Allocator, out: *std.ArrayList(u8), table: Table, tail: []const u8, starts: Lines, ends: Lines) !void {
    const zones = table.zones orelse return out.appendSlice(a, tail);
    if (tail.len != 4 + zones.count() * 10) return unsupported;
    try out.appendSlice(a, tail[0..2]);
    const count_at = out.items.len;
    try out.appendSlice(a, &.{ 0, 0 });
    var count: u16 = 0;
    for (0..zones.count()) |i| {
        const old = zones.get(i).?.view(.observed_row_first);
        const top = starts.rows[old.start_row];
        const left = starts.columns[old.start_column];
        const bottom = ends.rows[@as(usize, old.end_row) + 1];
        const right = ends.columns[@as(usize, old.end_column) + 1];
        // Deleting its only row or column removes the zone.
        if (bottom <= top or right <= left) continue;
        for ([_]u32{ top, left, bottom - 1, right - 1 }) |value| {
            var bytes: [2]u8 = undefined;
            std.mem.writeInt(u16, &bytes, std.math.cast(u16, value) orelse return error.LimitExceeded, .little);
            try out.appendSlice(a, &bytes);
        }
        try out.appendSlice(a, tail[4 + i * 10 + 8 ..][0..2]);
        count += 1;
    }
    std.mem.writeInt(u16, out.items[count_at..][0..2], count, .little);
}

test "source table zones follow their cells through row and column edits" {
    const t = std.testing;
    var arena = std.heap.ArenaAllocator.init(t.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    // Three rows, three columns and one zone over rows 1 to 2, columns 0 to 1.
    var raw: [18 + 6 + 14]u8 = @splat(0);
    std.mem.writeInt(u16, raw[4..6], 3, .little);
    std.mem.writeInt(u16, raw[6..8], 3, .little);
    for (0..3) |row| std.mem.writeInt(u16, raw[18 + row * 2 ..][0..2], 3, .little);
    for ([_]u16{ 9, 1, 1, 0, 2, 1, 7 }, 0..) |value, i| std.mem.writeInt(u16, raw[24 + i * 2 ..][0..2], value, .little);
    const table = try Table.parse(&raw, .{ .raw = 0x05000300 });
    try t.expect(admits(table));
    for ([_]struct { Command, ?[4]u16 }{
        .{ .{ .insert_row = 0 }, .{ 2, 0, 3, 1 } },
        .{ .{ .insert_row = 1 }, .{ 2, 0, 3, 1 } },
        .{ .{ .insert_row = 2 }, .{ 1, 0, 3, 1 } },
        .{ .{ .insert_row = 3 }, .{ 1, 0, 2, 1 } },
        .{ .{ .delete_row = 0 }, .{ 0, 0, 1, 1 } },
        .{ .{ .delete_row = 2 }, .{ 1, 0, 1, 1 } },
        .{ .{ .insert_column = 1 }, .{ 1, 0, 2, 2 } },
        .{ .{ .insert_column = 2 }, .{ 1, 0, 2, 1 } },
        .{ .{ .delete_column = 0 }, .{ 1, 0, 2, 0 } },
        .{ .{ .delete_column = 2 }, .{ 1, 0, 2, 1 } },
    }) |case| {
        var out: std.ArrayList(u8) = .empty;
        try appendCommand(a, &out, table, raw[24..], case[0]);
        try t.expectEqual(14, out.items.len);
        try t.expectEqual(9, std.mem.readInt(u16, out.items[0..2], .little));
        for (case[1].?, 0..) |value, i| try t.expectEqual(value, std.mem.readInt(u16, out.items[4 + i * 2 ..][0..2], .little));
        try t.expectEqual(7, std.mem.readInt(u16, out.items[12..14], .little));
    }
    // A zone on one row disappears with it.
    std.mem.writeInt(u16, raw[32..34], 1, .little);
    var out: std.ArrayList(u8) = .empty;
    try appendCommand(a, &out, try Table.parse(&raw, .{ .raw = 0x05000300 }), raw[24..], .{ .delete_row = 1 });
    try t.expectEqualSlices(u8, &.{ 9, 0, 0, 0 }, out.items);
    std.mem.writeInt(u16, raw[32..34], 3, .little);
    try t.expect(!admits(try Table.parse(&raw, .{ .raw = 0x05000300 })));
}
