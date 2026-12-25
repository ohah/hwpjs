//! Zone bounds after the grid lines of a table move. A zone keeps the cells it
//! covered. Rows and columns are numbered by their grid lines.
const std = @import("std");
const Command = @import("table_grid_edit_plan.zig").Command;

/// Old grid line number to new grid line number for both axes.
pub const Lines = struct { rows: []const u32, columns: []const u32 };
/// Inclusive cell coordinates.
pub const Bounds = struct { start_row: u32, start_column: u32, end_row: u32, end_column: u32 };

pub const Move = struct {
    starts: Lines,
    ends: Lines,

    pub fn fits(self: Move, zone: Bounds) bool {
        return zone.start_row <= zone.end_row and zone.start_column <= zone.end_column and
            @as(usize, zone.end_row) + 1 < self.ends.rows.len and @as(usize, zone.end_column) + 1 < self.ends.columns.len;
    }

    /// Deleting its only row or column removes the zone.
    pub fn apply(self: Move, zone: Bounds) ?Bounds {
        const top = self.starts.rows[zone.start_row];
        const left = self.starts.columns[zone.start_column];
        const bottom = self.ends.rows[@as(usize, zone.end_row) + 1];
        const right = self.ends.columns[@as(usize, zone.end_column) + 1];
        if (bottom <= top or right <= left) return null;
        return .{ .start_row = top, .start_column = left, .end_row = bottom - 1, .end_column = right - 1 };
    }
};

/// A track added at the end of a zone stays outside. One added at its start
/// moves the whole zone.
pub fn command(a: std.mem.Allocator, row_count: u32, column_count: u32, requested: Command) !Move {
    const value = requested.plain();
    const rows = try a.alloc(u32, @as(usize, row_count) + 1);
    errdefer a.free(rows);
    const columns = try a.alloc(u32, @as(usize, column_count) + 1);
    errdefer a.free(columns);
    for (rows, 0..) |*line, i| line.* = switch (value) {
        .insert_row => |at| @intCast(if (i >= at) i + 1 else i),
        .delete_row => |at| @intCast(if (i > at) i - 1 else i),
        else => @intCast(i),
    };
    for (columns, 0..) |*line, i| line.* = switch (value) {
        .insert_column => |at| @intCast(if (i >= at) i + 1 else i),
        .delete_column => |at| @intCast(if (i > at) i - 1 else i),
        else => @intCast(i),
    };
    return .{
        .starts = .{ .rows = rows, .columns = columns },
        .ends = .{
            .rows = if (value == .insert_row) try shifted(a, rows, value.insert_row) else rows,
            .columns = if (value == .insert_column) try shifted(a, columns, value.insert_column) else columns,
        },
    };
}

fn shifted(a: std.mem.Allocator, lines: []const u32, at: u32) ![]const u32 {
    const ends = try a.dupe(u32, lines);
    ends[at] = at;
    return ends;
}

test "table zone keeps its cells when rows and columns move" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const zone: Bounds = .{ .start_row = 1, .start_column = 0, .end_row = 2, .end_column = 0 };
    const cases = [_]struct { Command, ?Bounds }{
        .{ .{ .insert_row = 1 }, .{ .start_row = 2, .start_column = 0, .end_row = 3, .end_column = 0 } },
        .{ .{ .insert_row = 2 }, .{ .start_row = 1, .start_column = 0, .end_row = 3, .end_column = 0 } },
        .{ .{ .insert_row = 3 }, zone },
        .{ .{ .delete_row = 0 }, .{ .start_row = 0, .start_column = 0, .end_row = 1, .end_column = 0 } },
        .{ .{ .delete_row = 1 }, .{ .start_row = 1, .start_column = 0, .end_row = 1, .end_column = 0 } },
        .{ .{ .insert_column = 1 }, zone },
        .{ .{ .delete_column = 0 }, null },
        .{ .{ .delete_column = 1 }, zone },
    };
    for (cases) |case| {
        const move = try command(a, 4, 2, case[0]);
        try std.testing.expect(move.fits(zone));
        try std.testing.expectEqualDeep(case[1], move.apply(zone));
    }
}
