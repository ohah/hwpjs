//! Source-only span policy. Payloads and fresh identities stay with format owners.
//! Exact source interval equations must determine every track; no equal-size guessing.
const std = @import("std");
const regular = @import("table_grid_edit_plan.zig");
pub const Cell = struct { row: u32, column: u32, row_span: u32, column_span: u32, width: u32, height: u32 };
pub const Output = struct { source: usize, fresh: bool, cell: Cell };
pub const Plan = struct {
    rows: u32,
    columns: u32,
    width: u32,
    height: u32,
    cells: []Output,
    inserted_count: usize,
    pub fn deinit(self: Plan, a: std.mem.Allocator) void {
        a.free(self.cells);
    }
};
const empty = std.math.maxInt(usize);
fn prefix(a: std.mem.Allocator, tracks: []const u32) ![]u32 {
    const out = try a.alloc(u32, tracks.len + 1);
    errdefer a.free(out);
    out[0] = 0;
    for (tracks, 0..) |v, i| out[i + 1] = try std.math.add(u32, out[i], v);
    return out;
}
fn place(owners: []usize, rows: u32, cols: u32, c: Cell, id: usize) !void {
    if (c.row_span == 0 or c.column_span == 0 or c.row >= rows or c.column >= cols or c.row_span > rows - c.row or c.column_span > cols - c.column) return error.InvalidSourceSpanGrid;
    for (c.row..c.row + c.row_span) |r| for (c.column..c.column + c.column_span) |col| {
        const index = r * cols + col;
        if (owners[index] != empty) return error.InvalidSourceSpanGrid;
        owners[index] = id;
    };
}
fn resolveTracks(a: std.mem.Allocator, cells: []const Cell, count: u32, total: u32, row: bool) ![]u32 {
    const tracks = @import("source_table_tracks.zig");
    const constraints = try a.alloc(tracks.Constraint, cells.len);
    defer a.free(constraints);
    for (cells, constraints) |c, *constraint| {
        const start = if (row) c.row else c.column;
        constraint.* = .{ .start = start, .end = start + (if (row) c.row_span else c.column_span), .length = if (row) c.height else c.width };
    }
    return tracks.resolve(a, count, total, constraints);
}
fn nextTracks(a: std.mem.Allocator, old: []const u32, edit: regular.Plan, axis: bool) ![]u32 {
    const n = if (axis) (if (edit.row_edit) edit.rows else edit.columns) else @as(u32, @intCast(old.len));
    const out = try a.alloc(u32, n);
    for (out, 0..) |*v, i| {
        const changed = axis and edit.insertion and i == edit.index;
        const prior = if (!axis) i else if (changed) edit.index - @intFromBool(edit.index != 0) else if (edit.insertion) i - @intFromBool(i > edit.index) else i + @intFromBool(i >= edit.index);
        v.* = old[prior];
    }
    return out;
}
/// Cell sizes of the result. `tracks` reads them from the new grid lines.
/// `stored` keeps every source size and changes only cells that cross the edited
/// track, by the size of that track.
const Sizes = union(enum) {
    tracks: struct { x: []const u32, y: []const u32 },
    stored: u32,

    fn kept(self: Sizes, cell: *Cell, edit: regular.Plan, crosses: bool) !void {
        switch (self) {
            .tracks => |lines| {
                cell.width = lines.x[cell.column + cell.column_span] - lines.x[cell.column];
                cell.height = lines.y[cell.row + cell.row_span] - lines.y[cell.row];
            },
            .stored => |track| if (crosses) {
                const size = if (edit.row_edit) &cell.height else &cell.width;
                size.* = try resized(size.*, track, edit.insertion);
            },
        }
    }

    fn fresh(self: Sizes, source: Cell, cell: *Cell, edit: regular.Plan) !void {
        switch (self) {
            .tracks => try self.kept(cell, edit, false),
            .stored => |track| {
                cell.width = if (edit.row_edit) source.width else track;
                cell.height = if (edit.row_edit) track else source.height;
            },
        }
    }
};
fn resized(size: u32, track: u32, insertion: bool) !u32 {
    if (!insertion and size <= track) return error.UnsupportedSourceSpanGeometry;
    const next = if (insertion) try std.math.add(u32, size, track) else size - track;
    return if (next > 0x7fffffff) error.UnsupportedSourceSpanGeometry else next;
}
fn ownersOf(a: std.mem.Allocator, rows: u32, cols: u32, cells: []const Cell) ![]usize {
    if (cells.len == 0 or cells.len > @as(usize, rows) * cols) return error.InvalidSourceSpanGrid;
    const owners = try a.alloc(usize, @as(usize, rows) * cols);
    errdefer a.free(owners);
    @memset(owners, empty);
    for (cells, 0..) |c, i| {
        if (c.width == 0 or c.height == 0 or c.width > 0x7fffffff or c.height > 0x7fffffff) return error.UnsupportedSourceSpanGeometry;
        try place(owners, rows, cols, c, i);
    }
    for (owners) |v| if (v == empty) return error.InvalidSourceSpanGrid;
    return owners;
}

/// Size of one stored track: the largest cell that covers only this track. A row
/// or column that lies inside merged cells everywhere has no size of its own. It
/// takes an equal share of what the known tracks leave of such a cell.
fn trackSize(a: std.mem.Allocator, cells: []const Cell, count: u32, index: u32, rows: bool) !u32 {
    const known = try a.alloc(u32, count);
    defer a.free(known);
    @memset(known, 0);
    for (cells) |c| {
        const start, const span, const size = if (rows) .{ c.row, c.row_span, c.height } else .{ c.column, c.column_span, c.width };
        if (span == 1) known[start] = @max(known[start], size);
    }
    if (known[index] != 0) return known[index];
    var fewest: u32 = std.math.maxInt(u32);
    var track: u32 = 0;
    for (cells) |c| {
        const start, const span, const size = if (rows) .{ c.row, c.row_span, c.height } else .{ c.column, c.column_span, c.width };
        if (index < start or index - start >= span) continue;
        var rest: u64 = 0;
        var unknown: u32 = 0;
        for (known[start .. start + span]) |value| {
            rest += value;
            unknown += @intFromBool(value == 0);
        }
        if (unknown > fewest or size <= rest) continue;
        const share: u32 = @intCast((size - rest) / unknown);
        if (share == 0) continue;
        track = if (unknown < fewest) share else @max(track, share);
        fewest = unknown;
    }
    return if (track == 0) error.AmbiguousSourceTableTracks else track;
}

/// Hangul can store cell sizes that do not add up to one set of tracks or to the
/// table frame. This edit needs only the size of the edited track.
pub fn prepareStored(a: std.mem.Allocator, rows: u32, cols: u32, cells: []const Cell, width: u32, height: u32, command: regular.Command, limit: usize) !Plan {
    const edit = try regular.create(rows, cols, command, limit);
    const owners = try ownersOf(a, rows, cols, cells);
    defer a.free(owners);
    const index = if (edit.insertion) edit.index - @intFromBool(edit.index != 0) else edit.index;
    const track = try trackSize(a, cells, if (edit.row_edit) rows else cols, index, edit.row_edit);
    const next_width = if (edit.row_edit) width else try resized(width, track, edit.insertion);
    const next_height = if (edit.row_edit) try resized(height, track, edit.insertion) else height;
    const arranged = try arrange(a, cols, cells, owners, edit, .{ .stored = track });
    return .{ .rows = edit.rows, .columns = edit.columns, .width = next_width, .height = next_height, .cells = arranged.cells, .inserted_count = arranged.fresh };
}

pub fn prepare(a: std.mem.Allocator, rows: u32, cols: u32, cells: []const Cell, width: u32, height: u32, command: regular.Command, limit: usize) !Plan {
    const edit = try regular.create(rows, cols, command, limit);
    const owners = try ownersOf(a, rows, cols, cells);
    defer a.free(owners);
    const ws = try resolveTracks(a, cells, cols, width, false);
    defer a.free(ws);
    const hs = try resolveTracks(a, cells, rows, height, true);
    defer a.free(hs);
    const xp = try prefix(a, ws);
    defer a.free(xp);
    const yp = try prefix(a, hs);
    defer a.free(yp);
    if (xp[cols] != width or yp[rows] != height) return error.UnsupportedSourceSpanGeometry;
    for (cells) |c| if (c.width != xp[c.column + c.column_span] - xp[c.column] or c.height != yp[c.row + c.row_span] - yp[c.row]) return error.UnsupportedSourceSpanGeometry;
    const nw = try nextTracks(a, ws, edit, !edit.row_edit);
    defer a.free(nw);
    const nh = try nextTracks(a, hs, edit, edit.row_edit);
    defer a.free(nh);
    const nx = try prefix(a, nw);
    defer a.free(nx);
    const ny = try prefix(a, nh);
    defer a.free(ny);
    const arranged = try arrange(a, cols, cells, owners, edit, .{ .tracks = .{ .x = nx, .y = ny } });
    const ordered = arranged.cells;
    errdefer a.free(ordered);
    const output_cells = try a.alloc(Cell, ordered.len);
    defer a.free(output_cells);
    for (ordered, output_cells) |v, *cell| cell.* = v.cell;
    const proved_widths = try resolveTracks(a, output_cells, edit.columns, nx[edit.columns], false);
    defer a.free(proved_widths);
    const proved_heights = try resolveTracks(a, output_cells, edit.rows, ny[edit.rows], true);
    defer a.free(proved_heights);

    return .{ .rows = edit.rows, .columns = edit.columns, .width = nx[edit.columns], .height = ny[edit.rows], .cells = ordered, .inserted_count = arranged.fresh };
}

const Arranged = struct { cells: []Output, fresh: usize };
fn arrange(a: std.mem.Allocator, cols: u32, cells: []const Cell, owners: []const usize, edit: regular.Plan, sizes: Sizes) !Arranged {
    const mapped = try a.alloc(usize, @as(usize, edit.rows) * edit.columns);
    defer a.free(mapped);
    @memset(mapped, empty);
    var output: std.ArrayList(Output) = .empty;
    defer output.deinit(a);
    for (cells, 0..) |source, i| {
        var c = source;
        const start = if (edit.row_edit) c.row else c.column;
        const span = if (edit.row_edit) c.row_span else c.column_span;
        var ns = start;
        var np = span;
        if (edit.insertion) {
            if (start >= edit.index) ns += 1 else if (start + span > edit.index) np += 1;
        } else if (start <= edit.index and edit.index < start + span) {
            if (span == 1) continue;
            np -= 1;
        } else if (start > edit.index) ns -= 1;
        if (edit.row_edit) {
            c.row = ns;
            c.row_span = np;
        } else {
            c.column = ns;
            c.column_span = np;
        }
        try sizes.kept(&c, edit, np != span);
        try place(mapped, edit.rows, edit.columns, c, output.items.len);
        try output.append(a, .{ .source = i, .fresh = false, .cell = c });
    }
    var fresh: usize = 0;
    for (0..edit.rows) |r| for (0..edit.columns) |col| {
        if (mapped[r * edit.columns + col] != empty) continue;
        if (!edit.insertion or (if (edit.row_edit) r else col) != edit.index) return error.InvalidSourceSpanGrid;
        const adjacent = edit.index - @intFromBool(edit.index != 0);
        const old_index = if (edit.row_edit) adjacent * cols + col else r * cols + adjacent;
        const source = owners[old_index];
        var span: u32 = 1;
        while (true) {
            const rr = if (edit.row_edit) r else r + span;
            const cc = if (edit.row_edit) col + span else col;
            if (rr >= edit.rows or cc >= edit.columns or mapped[rr * edit.columns + cc] != empty) break;
            const old = if (edit.row_edit) adjacent * cols + cc else rr * cols + adjacent;
            if (owners[old] != source) break;
            span += 1;
        }
        var c: Cell = .{ .row = @intCast(r), .column = @intCast(col), .row_span = if (edit.row_edit) 1 else span, .column_span = if (edit.row_edit) span else 1, .width = 0, .height = 0 };
        try sizes.fresh(cells[source], &c, edit);
        try place(mapped, edit.rows, edit.columns, c, output.items.len);
        try output.append(a, .{ .source = source, .fresh = true, .cell = c });
        fresh += 1;
    };
    const ordered = try a.alloc(Output, output.items.len);
    errdefer a.free(ordered);
    var count: usize = 0;
    for (0..edit.rows) |r| for (0..edit.columns) |col| {
        const i = mapped[r * edit.columns + col];
        if (i == empty) return error.InvalidSourceSpanGrid;
        const v = output.items[i];
        if (v.cell.row != r or v.cell.column != col) continue;
        ordered[count] = v;
        count += 1;
    };
    if (count != ordered.len) return error.InvalidSourceSpanGrid;
    return .{ .cells = ordered, .fresh = fresh };
}

test "stored source sizes survive row and column edits of inconsistent tables" {
    const t = std.testing;
    const a = t.allocator;
    // Two rows and two columns. The first row stores two different heights and
    // the frame is taller than its rows.
    const cells = [_]Cell{
        .{ .row = 0, .column = 0, .row_span = 1, .column_span = 1, .width = 30, .height = 10 },
        .{ .row = 0, .column = 1, .row_span = 2, .column_span = 1, .width = 20, .height = 25 },
        .{ .row = 1, .column = 0, .row_span = 1, .column_span = 1, .width = 31, .height = 12 },
    };
    try t.expectError(error.ConflictingSourceTableTracks, prepare(a, 2, 2, &cells, 50, 40, .{ .insert_row = 1 }, 100));
    const row = try prepareStored(a, 2, 2, &cells, 50, 40, .{ .insert_row = 1 }, 100);
    defer row.deinit(a);
    try t.expectEqual(50, row.width);
    try t.expectEqual(50, row.height);
    try t.expectEqualDeep(&[_]Output{
        .{ .source = 0, .fresh = false, .cell = cells[0] },
        .{ .source = 1, .fresh = false, .cell = .{ .row = 0, .column = 1, .row_span = 3, .column_span = 1, .width = 20, .height = 35 } },
        .{ .source = 0, .fresh = true, .cell = .{ .row = 1, .column = 0, .row_span = 1, .column_span = 1, .width = 30, .height = 10 } },
        .{ .source = 2, .fresh = false, .cell = .{ .row = 2, .column = 0, .row_span = 1, .column_span = 1, .width = 31, .height = 12 } },
    }, row.cells);
    const removed = try prepareStored(a, 2, 2, &cells, 50, 40, .{ .delete_row = 1 }, 100);
    defer removed.deinit(a);
    try t.expectEqual(28, removed.height);
    try t.expectEqual(13, removed.cells[1].cell.height);
    const column = try prepareStored(a, 2, 2, &cells, 50, 40, .{ .insert_column = 2 }, 100);
    defer column.deinit(a);
    try t.expectEqual(70, column.width);
    try t.expectEqual(Cell{ .row = 0, .column = 2, .row_span = 2, .column_span = 1, .width = 20, .height = 25 }, column.cells[2].cell);
    // A cell that crosses the deleted row must stay larger than that row.
    var short = cells;
    short[1].height = 12;
    try t.expectError(error.UnsupportedSourceSpanGeometry, prepareStored(a, 2, 2, &short, 50, 40, .{ .delete_row = 1 }, 100));
}

test "a row or column inside merged cells takes an equal share of their size" {
    const t = std.testing;
    const a = t.allocator;
    // The first two rows are one cell. The last row has two columns.
    const cells = [_]Cell{
        .{ .row = 0, .column = 0, .row_span = 2, .column_span = 2, .width = 50, .height = 21 },
        .{ .row = 2, .column = 0, .row_span = 1, .column_span = 1, .width = 30, .height = 12 },
        .{ .row = 2, .column = 1, .row_span = 1, .column_span = 1, .width = 20, .height = 12 },
    };
    try t.expectError(error.AmbiguousSourceTableTracks, prepare(a, 3, 2, &cells, 50, 33, .{ .insert_row = 2 }, 100));
    // Below the merged cell, above it and through its middle.
    const below = try prepareStored(a, 3, 2, &cells, 50, 33, .{ .insert_row = 2 }, 100);
    defer below.deinit(a);
    try t.expectEqual(43, below.height);
    try t.expectEqualDeep(&[_]Output{
        .{ .source = 0, .fresh = false, .cell = cells[0] },
        .{ .source = 0, .fresh = true, .cell = .{ .row = 2, .column = 0, .row_span = 1, .column_span = 2, .width = 50, .height = 10 } },
        .{ .source = 1, .fresh = false, .cell = .{ .row = 3, .column = 0, .row_span = 1, .column_span = 1, .width = 30, .height = 12 } },
        .{ .source = 2, .fresh = false, .cell = .{ .row = 3, .column = 1, .row_span = 1, .column_span = 1, .width = 20, .height = 12 } },
    }, below.cells);
    const above = try prepareStored(a, 3, 2, &cells, 50, 33, .{ .insert_row = 0 }, 100);
    defer above.deinit(a);
    try t.expectEqual(Cell{ .row = 0, .column = 0, .row_span = 1, .column_span = 2, .width = 50, .height = 10 }, above.cells[0].cell);
    try t.expectEqual(Cell{ .row = 1, .column = 0, .row_span = 2, .column_span = 2, .width = 50, .height = 21 }, above.cells[1].cell);
    const middle = try prepareStored(a, 3, 2, &cells, 50, 33, .{ .insert_row = 1 }, 100);
    defer middle.deinit(a);
    try t.expectEqual(Cell{ .row = 0, .column = 0, .row_span = 3, .column_span = 2, .width = 50, .height = 31 }, middle.cells[0].cell);
    const deleted = try prepareStored(a, 3, 2, &cells, 50, 33, .{ .delete_row = 1 }, 100);
    defer deleted.deinit(a);
    try t.expectEqual(23, deleted.height);
    try t.expectEqual(Cell{ .row = 0, .column = 0, .row_span = 1, .column_span = 2, .width = 50, .height = 11 }, deleted.cells[0].cell);

    // Known tracks leave less to divide: row 1 is what rows 0 and 2 do not cover.
    const crossed = [_]Cell{
        .{ .row = 0, .column = 0, .row_span = 2, .column_span = 1, .width = 30, .height = 25 },
        .{ .row = 0, .column = 1, .row_span = 1, .column_span = 1, .width = 20, .height = 10 },
        .{ .row = 1, .column = 1, .row_span = 2, .column_span = 1, .width = 20, .height = 40 },
        .{ .row = 2, .column = 0, .row_span = 1, .column_span = 1, .width = 30, .height = 28 },
    };
    const inside = try prepareStored(a, 3, 2, &crossed, 50, 60, .{ .insert_row = 2 }, 100);
    defer inside.deinit(a);
    try t.expectEqual(75, inside.height);
    try t.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator, source: []const Cell) !void {
            const plan = try prepareStored(allocator, 3, 2, source, 50, 33, .{ .insert_row = 2 }, 100);
            plan.deinit(allocator);
        }
    }.run, .{&cells});

    // A merged cell smaller than the rows it covers has nothing to share.
    var tiny = cells;
    tiny[0].height = 1;
    try t.expectError(error.AmbiguousSourceTableTracks, prepareStored(a, 3, 2, &tiny, 50, 33, .{ .insert_row = 2 }, 100));
}
