//! A table inserted as source must equal the file that saving a pending table
//! writes, and its cells must accept the ordinary table commands at once.
const std = @import("std");
const t = std.testing;
const a = t.allocator;
const editor = @import("editor_session.zig");
const histories = @import("editor_history.zig");
const initial = @import("created_table_initial_text.zig");
const insertion = @import("source_table_insert.zig");

const Open = struct {
    session: *editor.Session,
    history: histories.History,

    fn init(bytes: []const u8) !Open {
        const session = try a.create(editor.Session);
        errdefer a.destroy(session);
        session.* = try editor.open(a, bytes, .{});
        errdefer session.deinit();
        session.history_delta_managed = true;
        return .{ .session = session, .history = try histories.History.initV2(session, .{}) };
    }
    fn deinit(self: *Open) void {
        self.history.deinit();
        self.session.deinit();
        a.destroy(self.session);
    }
    fn apply(self: *Open, command: histories.Command) !void {
        try t.expect(try self.history.apply(self.session, command));
    }
    fn save(self: *Open) ![]u8 {
        return self.session.save();
    }
    fn expectSaved(self: *Open, expected: []const u8) !void {
        const actual = try self.save();
        defer a.free(actual);
        try t.expectEqualSlices(u8, expected, actual);
    }
    fn generated(self: *Open, request: *const initial.Request) !void {
        var table = try initial.create(self.session, request);
        defer table.deinit(a);
        try self.apply(.{ .kind = .created_table_stage, .section = request.section, .paragraph = request.paragraph, .start = request.unit, .deleted = 0, .inserted = "", .created_table = &table });
    }
    fn insert(self: *Open, request: *const initial.Request, placed: *insertion.Placed) !void {
        try self.apply(.{ .kind = .source_table_insert, .section = request.section, .paragraph = request.paragraph, .start = request.unit, .deleted = 0, .inserted = "", .source_table_insert = request, .source_table_placed = placed });
    }
};
const Pending = enum { nothing, text, split, new_table };
fn change(o: *Open, pending: Pending) !void {
    switch (pending) {
        .nothing => {},
        .text => try o.apply(.{ .kind = .plain, .paragraph = 2, .start = 0, .deleted = 0, .inserted = "앞 😀" }),
        .split => try o.apply(.{ .kind = .split, .paragraph = 2, .start = 0, .deleted = 0, .inserted = "" }),
        .new_table => try o.generated(&ask(true, 2)),
    }
}
fn ask(grid: bool, paragraph: u32) initial.Request {
    return .{ .version = 1, .section = 0, .paragraph = paragraph, .unit = 0, .rows = 2, .columns = 2, .width = 20000, .row_height = 1700, .resources = .{ .paragraph = 1, .character = 1, .style = 0, .border_fill = 1 }, .default_grid = grid };
}

test "HX source table insertion equals a saved pending table and accepts a cell merge" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "legacy/rust/crates/hwp-core/tests/fixtures/charshape.hwpx", a, .limited(4_000_000));
    defer a.free(input);
    for (std.enums.values(Pending)) |pending| for ([_]bool{ true, false }) |grid| {
        errdefer std.debug.print("{t} (grid: {})\n", .{ pending, grid });
        var live = try Open.init(input);
        defer live.deinit();
        try change(&live, pending);
        const before = try live.save();
        defer a.free(before);
        const wanted = ask(grid, 2);
        var placed: insertion.Placed = .{};
        // A pending table elsewhere keeps its identity.
        if (pending == .new_table) {
            try t.expectError(error.UnsupportedInsertPendingTable, live.insert(&wanted, &placed));
            try live.expectSaved(before);
            continue;
        }
        const saved = saved: {
            var other = try Open.init(input);
            defer other.deinit();
            try change(&other, pending);
            try other.generated(&wanted);
            break :saved try other.save();
        };
        defer a.free(saved);
        try live.insert(&wanted, &placed);
        try live.expectSaved(saved);
        try t.expectEqual(@as(usize, 0), live.session.sections[0].created_tables.entries.items.len);
        try t.expectEqual(@as(usize, 0), live.session.cell_backgrounds.items.len);

        var reopened = try Open.init(saved);
        defer reopened.deinit();
        for ([_]*Open{ &live, &reopened }) |o| {
            const bindings = try @import("table_display_bindings.zig").read(a, o.session, 0);
            defer a.free(bindings);
            try t.expectEqual(@as(usize, 4), bindings.len);
            for (bindings) |binding| try t.expectEqual(@as(usize, placed.table_node), binding.owner.table_node);
            try t.expectEqual(@as(usize, placed.paragraph), bindings[0].paragraph);
            try o.apply(.{ .kind = .plain, .paragraph = placed.paragraph, .start = 0, .deleted = 0, .inserted = "첫 셀" });
            try o.apply(.{ .kind = .source_table_cell_merge, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .source_grid_node = placed.table_node, .source_grid_expected_rows = 2, .source_grid_expected_columns = 2, .source_merge_rectangle = .{ .top = 0, .left = 0, .bottom = 2, .right = 1 } });
        }
        const merged = try reopened.save();
        defer a.free(merged);
        try live.expectSaved(merged);

        for (0..3) |_| try t.expect(try live.history.undo(live.session));
        try live.expectSaved(before);
        for (0..3) |_| try t.expect(try live.history.redo(live.session));
        try live.expectSaved(merged);
    };
}

test "HX source table insertion refuses bad requests without a change" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "legacy/rust/crates/hwp-core/tests/fixtures/charshape.hwpx", a, .limited(4_000_000));
    defer a.free(input);
    var o = try Open.init(input);
    defer o.deinit();
    var placed: insertion.Placed = .{};
    var wrong = ask(true, 2);
    wrong.unit = 9999;
    try t.expectError(error.InvalidTextPosition, o.insert(&wrong, &placed));
    wrong = ask(true, 2);
    wrong.resources.border_fill = 999;
    try t.expectError(error.InvalidBorderFillReference, o.insert(&wrong, &placed));
    try t.expectEqual(insertion.Placed{}, placed);
    try o.expectSaved(input);
    try t.expect(!try o.history.undo(o.session));
}
