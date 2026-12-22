//! Unsaved cell styles must survive a table edit in the same section, and a
//! merged cell keeps the outer edges of the cells it replaces.
const std = @import("std");
const t = std.testing;
const a = t.allocator;
const editor = @import("editor_session.zig");
const histories = @import("editor_history.zig");
const fields = @import("table_xml_fields.zig");
const p = @import("../model/border_fill_patch.zig");
const cells = @import("source_table_cell_styles.zig");

const Action = enum { insert_row, insert_column, delete_row, delete_column, merge, split };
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
    fn expectSaved(self: *Open, expected: []const u8) !void {
        const actual = try self.session.save();
        defer a.free(actual);
        try t.expectEqualSlices(u8, expected, actual);
    }
    fn node(self: Open, row: u32, column: u32) !u32 {
        const tree = &self.session.sections[0].tree;
        return @intCast(try cells.find(a, tree, try self.table(), row, column) orelse return error.TestUnexpectedResult);
    }
    fn table(self: Open) !usize {
        const tree = &self.session.sections[0].tree;
        for (tree.elements, 0..) |_, i| if (fields.childIs(tree, i, "tbl")) return i;
        return error.TestUnexpectedResult;
    }
    fn paint(self: *Open, row: u32, column: u32, patch: p.Patch) !void {
        const tree = &self.session.sections[0].tree;
        const cell = try self.node(row, column);
        var missing: usize = 0;
        var duplicate: usize = 0;
        const list = fields.uniqueChild(tree, cell, "subList", &missing, &duplicate).?;
        try self.apply(.{ .kind = .cell_styles, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .cell_styles = &.{
            .{ .section = 0, .table_node = @intCast(try self.table()), .list_node = @intCast(list), .patch = patch },
        } });
    }
    fn edit(self: *Open, action: Action, rectangle: [4]u32) !void {
        var command: histories.Command = .{ .kind = .source_table_grid, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .source_grid_node = try self.table(), .source_grid_expected_rows = 2, .source_grid_expected_columns = 3 };
        switch (action) {
            .insert_row => command.source_grid_action = .{ .insert_row = 1 },
            .insert_column => command.source_grid_action = .{ .insert_column = 1 },
            .delete_row => command.source_grid_action = .{ .delete_row = 1 },
            .delete_column => command.source_grid_action = .{ .delete_column = 2 },
            .merge => {
                command.kind = .source_table_cell_merge;
                command.source_merge_rectangle = .{ .top = rectangle[0], .left = rectangle[1], .bottom = rectangle[2], .right = rectangle[3] };
            },
            .split => {
                command.kind = .source_table_cell_split;
                command.source_split_options = .{ .rectangle = .{ .top = 0, .left = 1, .bottom = 1, .right = 2 }, .selected_cells = 1, .rows = 1, .columns = 2, .mode = .each, .equalize_rows = false };
            },
        }
        try self.apply(command);
    }
};

/// The public table has two rows, three columns and one border resource.
fn fixture() ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/hwpx-table-merge.hwpx", a, .limited(2 * 1024 * 1024));
}
const fill: p.Patch = .{ .background = .{ .solid = .{ .color = 0x336699 } } };
fn line(style: p.Style, width: u16, color: u32) p.Edge {
    return .{ .style = style, .width_hundredth_mm = width, .color = color };
}
const box: p.Patch = .{ .border = .{ .edges = @splat(line(.SOLID, 12, 0)) } };

/// What a reader of the saved file sees for one cell.
fn observe(bytes: []const u8, row: u32, column: u32) !p.Value {
    var o = try Open.init(bytes);
    defer o.deinit();
    const id = (try fields.optionalUnsigned(a, &o.session.sections[0].tree, try o.node(row, column), "borderFillIDRef", 4096)).?;
    var document = try @import("package.zig").inspectDocument(a, bytes, .{});
    defer document.deinit(a);
    var header = try document.readHeaderTree(a, .{});
    defer header.deinit(a);
    return @import("border_fill_xml_patch.zig").observe(a, &header, try @import("border_fill_resource_patch.zig").sourceNode(a, &header, id), try @import("table_cell_background_session.zig").profile(o.session));
}

test "HWPX cell style carried through every table edit equals save and reopen" {
    const input = try fixture();
    defer a.free(input);
    for (std.enums.values(Action)) |action| {
        errdefer std.debug.print("{t}\n", .{action});
        var live = try Open.init(input);
        defer live.deinit();
        try live.paint(0, 1, fill);
        try live.paint(1, 2, .{ .border = .{ .edges = .{ null, line(.DASH, 50, 0xff0000), null, null } } });
        const styled = try live.session.save();
        defer a.free(styled);
        try live.edit(action, .{ 0, 0, 1, 2 });
        const result = try live.session.save();
        defer a.free(result);

        var reopened = try Open.init(styled);
        defer reopened.deinit();
        try reopened.edit(action, .{ 0, 0, 1, 2 });
        const expected = try reopened.session.save();
        defer a.free(expected);
        const row: u32, const column: u32 = switch (action) {
            .insert_row => .{ 2, 2 },
            .insert_column, .split => .{ 1, 3 },
            .merge => .{ 1, 2 },
            // The edited cell itself is gone.
            .delete_row, .delete_column => .{ 0, 1 },
        };
        try t.expectEqualDeep(try observe(expected, row, column), try observe(result, row, column));
        // A copied or divided cell keeps the fill of its source.
        switch (action) {
            .insert_row, .split, .delete_row, .delete_column => try t.expectEqual(0x336699, (try observe(result, 0, 1)).background.?.solid.color),
            else => {},
        }
        if (action == .split) try t.expectEqual(0x336699, (try observe(result, 0, 2)).background.?.solid.color);
        // A new row copies the row above it, and a new column the column on its left.
        try t.expectEqual(@as(usize, switch (action) {
            .insert_row, .split => 3,
            .insert_column => 2,
            .merge, .delete_row, .delete_column => 1,
        }), live.session.cell_backgrounds.items.len);

        try t.expect(try live.history.undo(live.session));
        try live.expectSaved(styled);
        for (0..2) |_| try t.expect(try live.history.undo(live.session));
        try live.expectSaved(input);
        for (0..3) |_| try t.expect(try live.history.redo(live.session));
        try live.expectSaved(result);
    }
}

test "HWPX merged cell keeps the outer right and bottom edges" {
    const input = try fixture();
    defer a.free(input);
    const right = line(.DASH, 50, 0xff0000);
    const bottom = line(.DOUBLE_SLIM, 100, 0x0000ff);
    var o = try Open.init(input);
    defer o.deinit();
    try o.paint(0, 0, p.merge(box, fill));
    try o.paint(0, 2, .{ .border = .{ .edges = .{ null, right, null, null } } });
    try o.paint(1, 0, .{ .border = .{ .edges = .{ null, null, null, bottom } } });
    // The opposite corner does not decide either edge.
    try o.paint(1, 2, box);
    const styled = try o.session.save();
    defer a.free(styled);
    try o.edit(.merge, .{ 0, 0, 2, 3 });
    const merged = try o.session.save();
    defer a.free(merged);
    const actual = try observe(merged, 0, 0);
    var want = (try observe(styled, 0, 0));
    want.edges[1] = .{ .style = .DASH, .width_hundredth_mm = 50, .color = 0xff0000 };
    want.edges[3] = .{ .style = .DOUBLE_SLIM, .width_hundredth_mm = 100, .color = 0x0000ff };
    try t.expectEqualDeep(want, actual);
    try t.expectEqual(0x336699, actual.background.?.solid.color);
    try t.expect(try o.history.undo(o.session));
    try o.expectSaved(styled);
    try t.expect(try o.history.redo(o.session));
    try o.expectSaved(merged);

    // The same edit works from resources that are already in the file.
    var reopened = try Open.init(styled);
    defer reopened.deinit();
    try reopened.edit(.merge, .{ 0, 0, 2, 3 });
    const again = try reopened.session.save();
    defer a.free(again);
    try t.expectEqualDeep(actual, try observe(again, 0, 0));
    // A matching outline adds nothing.
    var plain = try Open.init(input);
    defer plain.deinit();
    try plain.edit(.merge, .{ 0, 0, 2, 3 });
    try t.expectEqual(0, plain.session.cell_backgrounds.items.len);
}

test "HWPX styled merge is atomic on allocation failure" {
    const input = try fixture();
    defer a.free(input);
    var total: usize = 0;
    for (0..24) |sample| {
        var fault = std.testing.FailingAllocator.init(a, .{});
        const alloc = fault.allocator();
        var session = try editor.open(alloc, input, .{});
        defer session.deinit();
        const tree = &session.sections[0].tree;
        const table = for (tree.elements, 0..) |_, i| {
            if (fields.childIs(tree, i, "tbl")) break i;
        } else return error.TestUnexpectedResult;
        var missing: usize = 0;
        var duplicate: usize = 0;
        const last = (try cells.find(a, tree, table, 0, 2)).?;
        const list = fields.uniqueChild(tree, last, "subList", &missing, &duplicate).?;
        _ = try @import("hxcell_style_batch.zig").apply(&session, &.{.{ .section = 0, .table_node = @intCast(table), .list_node = @intCast(list), .patch = box }});
        const before = try session.save();
        defer alloc.free(before);
        const start = fault.alloc_index;
        if (sample != 0) fault.fail_index = start + (total * (sample - 1)) / 23;
        const result = @import("source_table_grid_session.zig").merge(&session, .{ .section = 0, .node = table, .expected_rows = 2, .expected_columns = 3, .rectangle = .{ .top = 0, .left = 0, .bottom = 1, .right = 3 } });
        fault.fail_index = std.math.maxInt(usize);
        if (sample == 0) {
            try t.expect(try result);
            total = fault.alloc_index - start;
            try t.expectEqual(1, session.cell_backgrounds.items.len);
            continue;
        }
        try t.expectError(error.OutOfMemory, result);
        const after = try session.save();
        defer alloc.free(after);
        try t.expectEqualSlices(u8, before, after);
    }
}
