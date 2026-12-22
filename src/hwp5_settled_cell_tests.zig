//! Unsaved typing, tables and cell styles must not change what a cell or table
//! edit writes. Every case compares the live result with the same edit after
//! saving and opening the file again.
const std = @import("std");
const t = std.testing;
const a = t.allocator;
const edit = @import("hwp5/edit/style_preservation.zig");
const Session = edit.Session;
const History = @import("hwp5/edit/history_v2.zig").History;
const Source = @import("hwp5/text_source.zig").Source;
const png = @embedFile("testing/fixtures/image-source-crop/own-quadrants.png");

const Pending = enum { body_text, cell_text, new_cell_text, bold, body_and_cells, new_table, cell_style, everything };
const Action = enum {
    insert_picture,
    insert_equation,
    delete_picture,
    delete_table,
    insert_row,
    delete_column,
    merge_cells,

    /// These also run on the table before it holds a picture.
    fn grid(self: Action) bool {
        return switch (self) {
            .insert_row, .delete_column, .merge_cells => true,
            else => false,
        };
    }
};

const Open = struct {
    session: *Session,
    history: *History,

    fn init(allocator: std.mem.Allocator, bytes: []const u8) !Open {
        const session = try Session.open(allocator, bytes);
        errdefer session.close();
        session.enableHistoryDelta();
        return .{ .session = session, .history = try History.create(allocator, session, .{}) };
    }
    fn deinit(self: Open) void {
        self.history.deinit();
        self.session.close();
    }
    fn apply(self: Open, command: edit.Command) !void {
        try t.expect(try self.history.applyBatch(self.session, &.{command}));
    }
    fn save(self: Open) ![]u8 {
        return (try self.session.save(a, .{ .allow_stale_layout = true })).bytes;
    }
    fn expectSaved(self: Open, expected: []const u8) !void {
        const actual = try self.save();
        defer a.free(actual);
        try t.expectEqualSlices(u8, expected, actual);
    }
};

fn typeText(o: Open, paragraph: usize, unit: u32, text: []const u8) !void {
    try o.apply(.{ .splice_text = .{ .section = 0, .paragraph = paragraph, .start_unit = unit, .end_unit = unit, .utf8 = text } });
}

/// Returns the number of history entries.
fn change(o: Open, pending: Pending) !usize {
    switch (pending) {
        // Section, column and table controls occupy 24 units.
        .body_text => try typeText(o, 0, 24, "본문 😀"),
        .cell_text => try typeText(o, 1, 0, "앞 "),
        // An empty paragraph has no text record, so later record numbers move.
        .new_cell_text => try typeText(o, 2, 0, "새 글자"),
        .bold => try o.apply(.{ .set_character_properties = .{ .section = 0, .paragraph = 1, .start_unit = 0, .end_unit = 2, .properties = .{ .bold = true } } }),
        .body_and_cells => {
            for ([_]Pending{ .new_cell_text, .body_text, .cell_text }) |part| _ = try change(o, part);
            return 3;
        },
        .new_table => {
            // The empty paragraph after the old table owns the unsaved one.
            const host = try o.session.paragraphCount(0) - 1;
            try t.expectEqual(null, (try o.session.paragraph(0, host)).parent_node);
            try stageTable(o, host, 0, true);
        },
        .cell_style => {
            const table = try sourceTable(o);
            const bindings = try o.session.tableBindings(a, 0);
            defer a.free(bindings);
            for (bindings) |cell| if (cell.table_node == table.node and cell.row == 1 and cell.column == 2) {
                try o.apply(.{ .set_cell_background = .{ .section = 0, .table_node = @intCast(cell.table_node), .list_node = @intCast(cell.list_node), .color = 0x336699 } });
                return 1;
            };
            return error.TestUnexpectedResult;
        },
        .everything => {
            var steps: usize = 0;
            for ([_]Pending{ .new_cell_text, .new_table, .cell_style, .cell_text }) |part| steps += try change(o, part);
            return steps;
        },
    }
    return 1;
}

fn stageTable(o: Open, paragraph: usize, unit: u32, bordered: bool) !void {
    return insertTable(o, paragraph, unit, bordered, null);
}
const Placed = @import("hwp5/edit/created_table_stage.zig").Placed;
fn insertTable(o: Open, paragraph: usize, unit: u32, bordered: bool, placed: ?*Placed) !void {
    var ids = try o.session.planTableIdsWithAllocator(a, 4);
    defer ids.deinit(a);
    const plan = try @import("model/table_creation_plan.zig").create(2, 2, 20000, 5400, 4);
    var table = try @import("model/created_table.zig").create(a, ids.identity, ids.instance_id, plan, ids.paragraph_ids, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 0 }, 4);
    defer table.deinit(a);
    table.default_grid = bordered;
    try o.apply(.{ .stage_table = .{ .section = 0, .paragraph = paragraph, .unit = unit, .table = &table, .options = @import("new_document/hwp5_profile_test_options.zig").creationOptions(), .placed = placed } });
}

/// The table that was already in the file has three columns.
fn sourceTable(o: Open) !struct { node: u32, rows: u32, columns: u32 } {
    const bindings = try o.session.tableBindings(a, 0);
    defer a.free(bindings);
    for (bindings) |cell| if (cell.columns == 3) return .{ .node = @intCast(cell.table_node), .rows = cell.rows, .columns = cell.columns };
    return error.TestUnexpectedResult;
}

fn insertion(o: Open, paragraph: usize, text: []const u8) !edit.Command {
    const p = try o.session.paragraph(0, paragraph);
    return .{ .insert_image = .{
        .target = .{ .section = 0, .binding = try o.session.historyTicket(), .anchor = .{ .host = .{ .original_node = p.source_node.? }, .unit = 0 } },
        .expected_text_utf16le = text,
        .image = png,
        .box = .{ .width = 1200, .height = 900 },
    } };
}

fn prepare(o: Open, action: Action) !edit.Command {
    switch (action) {
        .insert_picture => return insertion(o, 5, "\r\x00"),
        .delete_picture => {
            const pictures = try o.session.pictureSources(a, 0, .base73);
            defer a.free(pictures);
            try t.expectEqual(1, pictures.len);
            return .{ .delete_picture = try o.session.hwp5PictureDeletionTarget(a, 0, pictures[0].picture_node) };
        },
        .delete_table => return .{ .delete_table = try o.session.observeTableDeletion(a, 0, (try sourceTable(o)).node) },
        .insert_equation => {
            const p = try o.session.paragraph(0, 5);
            return .{ .insert_equation = .{
                .target = .{ .section = 0, .binding = try o.session.historyTicket(), .anchor = .{ .host = .{ .original_node = p.source_node.? }, .unit = 0 } },
                .script = "x over y",
                .font_size = 1000,
                .box = .{ .width = 6000, .height = 2000 },
                .color_rgb = 0,
                .baseline = 85,
                .line_mode = false,
                .profile = .observed_eq60_hyhwpEQ_zero_word,
            } };
        },
        .insert_row, .delete_column, .merge_cells => {
            const table = try sourceTable(o);
            return .{ .edit_source_table_grid = .{
                .section = 0,
                .table_node = table.node,
                .expected_rows = table.rows,
                .expected_columns = table.columns,
                .layout = .observed8,
                .command = switch (action) {
                    .insert_row => .{ .insert_row = 1 },
                    .delete_column => .{ .delete_column = 0 },
                    else => null,
                },
                .merge = if (action == .merge_cells) .{ .row = 1, .last_row = 1, .first_column = 0, .last_column = 1 } else null,
            } };
        },
    }
}

/// The public table with border resource 1 and one cell without a text record,
/// followed by one empty body paragraph.
fn plain() ![]u8 {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    var source = try Source.open(a, input);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    const append = @import("hwp5/record_writer.zig").append;
    var records = @import("hwp5/record.zig").Iterator.init(raw, .{});
    var out: std.ArrayList(u8) = .empty;
    defer out.deinit(a);
    var tail: std.ArrayList(u8) = .empty;
    defer tail.deinit(a);
    var headers: usize = 0;
    while (try records.next()) |record| {
        const payload = try a.dupe(u8, record.payload);
        defer a.free(payload);
        if (record.tag == 66) {
            headers += 1;
            // Only the last paragraph of a list keeps the high count bit.
            if (headers == 1) payload[3] &= 0x7f;
        }
        // Leave the third paragraph as Hangul saves an empty one: one unit and
        // no text record. Typing there later moves every record number.
        if (headers == 3 and record.tag == 67) {
            try t.expectEqualSlices(u8, "\r\x00", payload);
            continue;
        }
        // A cell style is a changed copy of a real border resource.
        if (record.tag == 72) std.mem.writeInt(u16, payload[32..34], 1, .little);
        try append(a, &out, record.tag, record.level, payload, 1 << 20);
        // The third paragraph is an empty cell. Its two records become the new one.
        if (headers != 3 or (record.tag != 66 and record.tag != 68)) continue;
        if (record.tag == 66) std.mem.writeInt(u32, payload[0..4], 0x80000001, .little);
        try append(a, &tail, record.tag, if (record.tag == 66) 0 else 1, payload, 1 << 20);
    }
    try out.appendSlice(a, tail.items);
    const stored = if (source.header.has(.compressed)) try @import("compression/raw_deflate.zig").encodeStored(a, out.items, 1 << 20) else try a.dupe(u8, out.items);
    defer a.free(stored);
    const rebuild = @import("cfb/stream_replace.zig").rebuildExact;
    const text = try rebuild(a, &source.file, "/BodyText/Section0", stored, .{ .max_output_bytes = 2 * 1024 * 1024 });
    defer a.free(text);
    // A visible new table writes real border resources. Borrow that DocInfo.
    const donor = donor: {
        const o = try Open.init(a, input);
        defer o.deinit();
        try stageTable(o, 0, 24, true);
        break :donor try o.save();
    };
    defer a.free(donor);
    var bordered = try Source.open(a, donor);
    defer bordered.deinit();
    const info = bordered.file.entries[(try bordered.file.findExact("/DocInfo")).?].content;
    var target = try Source.open(a, text);
    defer target.deinit();
    return rebuild(a, &target.file, "/DocInfo", info, .{ .max_output_bytes = 2 * 1024 * 1024 });
}

/// The public table with one picture in its fourth cell. Other cells stay plain.
fn base() ![]u8 {
    const input = try plain();
    defer a.free(input);
    const o = try Open.init(a, input);
    defer o.deinit();
    try o.apply(try insertion(o, 4, "\x58\xb4\xf8\xc9\x20\x00\x89\xd5\r\x00")); // 둘째 행
    return o.save();
}

test "live image H5 settled cell edits after unsaved typing equal save and reopen" {
    const pictured = try base();
    defer a.free(pictured);
    const text = try plain();
    defer a.free(text);
    for ([_][]const u8{ pictured, text }) |input| for (std.enums.values(Pending)) |pending| for (std.enums.values(Action)) |action| {
        if (input.ptr == text.ptr and !action.grid()) continue;
        errdefer std.debug.print("{t} then {t} (picture: {})\n", .{ pending, action, input.ptr == pictured.ptr });
        const live = try Open.init(a, input);
        defer live.deinit();
        const steps = try change(live, pending);
        const typed = try live.save();
        defer a.free(typed);
        try live.apply(try prepare(live, action));
        const result = try live.save();
        defer a.free(result);

        const reopened = try Open.init(a, typed);
        defer reopened.deinit();
        try reopened.apply(try prepare(reopened, action));
        try reopened.expectSaved(result);

        try t.expect(try live.history.undo(live.session));
        try live.expectSaved(typed);
        for (0..steps) |_| try t.expect(try live.history.undo(live.session));
        try live.expectSaved(input);
        for (0..steps + 1) |_| try t.expect(try live.history.redo(live.session));
        try live.expectSaved(result);
        // The rebased section accepts ordinary typing and another settled edit.
        try typeText(live, 0, if (action == .delete_table) 16 else 24, "끝");
        if (action == .insert_picture) {
            try live.apply(try deleteFirst(live));
            const again = try live.save();
            defer a.free(again);
            const file = try Session.open(a, again);
            defer file.close();
            const pictures = try file.pictureSources(a, 0, .base73);
            defer a.free(pictures);
            try t.expectEqual(1, pictures.len);
        }
    };
}

test "live image H5 a new table joins the section source with the bytes a save writes for it" {
    const input = try base();
    defer a.free(input);
    for (std.enums.values(Pending)) |pending| for ([_]bool{ true, false }) |bordered| {
        errdefer std.debug.print("{t} (bordered: {})\n", .{ pending, bordered });
        const live = try Open.init(a, input);
        defer live.deinit();
        const steps = try change(live, pending);
        const before = try live.save();
        defer a.free(before);
        var placed: Placed = .{};
        // Tables that still have a pending identity keep it.
        if (pending == .new_table or pending == .everything) {
            try t.expectError(error.UnsupportedSourceTableGridPendingObjects, insertTable(live, 0, 24, bordered, &placed));
            try live.expectSaved(before);
            continue;
        }
        const saved = saved: {
            const generated = try Open.init(a, input);
            defer generated.deinit();
            _ = try change(generated, pending);
            try stageTable(generated, 0, 24, bordered);
            break :saved try generated.save();
        };
        defer a.free(saved);
        try insertTable(live, 0, 24, bordered, &placed);
        try live.expectSaved(saved);

        // The reply names the new table, and a cell merge accepts it.
        const reopened = try Open.init(a, saved);
        defer reopened.deinit();
        const merge: edit.Command = .{ .edit_source_table_grid = .{
            .section = 0,
            .table_node = placed.table_node,
            .expected_rows = 2,
            .expected_columns = 2,
            .layout = .observed8,
            .merge = .{ .row = 0, .last_row = 1, .first_column = 0, .last_column = 1 },
        } };
        for ([_]Open{ live, reopened }) |o| {
            const bindings = try o.session.tableBindings(a, 0);
            defer a.free(bindings);
            for (bindings) |cell| {
                if (cell.table_node != placed.table_node) continue;
                try t.expectEqual(2, cell.columns);
                if (cell.row == 0 and cell.column == 0) try t.expectEqual(placed.paragraph, cell.paragraph);
            }
            try typeText(o, placed.paragraph, 0, "첫 셀");
            try o.apply(merge);
        }
        const merged = try reopened.save();
        defer a.free(merged);
        try live.expectSaved(merged);

        for (0..3) |_| try t.expect(try live.history.undo(live.session));
        try live.expectSaved(before);
        for (0..steps) |_| try t.expect(try live.history.undo(live.session));
        try live.expectSaved(input);
        for (0..steps + 3) |_| try t.expect(try live.history.redo(live.session));
        try live.expectSaved(merged);
    };
}

/// A cell of the first row.
fn cellAt(o: Open, table_node: u32, column: u32) !@import("hwp5/edit/cell_layout_sources.zig").Source {
    const bindings = try o.session.tableBindings(a, 0);
    defer a.free(bindings);
    const list = for (bindings) |cell| {
        if (cell.table_node == table_node and cell.row == 0 and cell.column == column) break cell.list_node;
    } else return error.MissingCell;
    const rows = try o.session.cellLayoutSources(a, 0);
    defer a.free(rows);
    for (rows) |row| if (row.list_node == list) return row;
    return error.MissingCell;
}

test "live image H5 a cell without border fill takes lines and a background" {
    const input = try base();
    defer a.free(input);
    const live = try Open.init(a, input);
    defer live.deinit();
    var placed: Placed = .{};
    try insertTable(live, 0, 24, false, &placed);
    const before = try live.save();
    defer a.free(before);
    const reopened = try Open.init(a, before);
    defer reopened.deinit();
    const color: u32 = 0xffee88;
    var styled: ?[]u8 = null;
    defer if (styled) |bytes| a.free(bytes);
    for ([_]Open{ live, reopened }) |o| {
        const last = try cellAt(o, placed.table_node, 1);
        try t.expectEqual(0, last.border_fill_id);
        var patch: @import("model/border_fill_patch.zig").Patch = .{ .background = .{ .solid = .{ .color = color } } };
        patch.border.edges[1] = .{ .style = .SOLID, .width_hundredth_mm = 50, .color = 0xff0000 };
        try o.apply(.{ .set_cell_styles = &.{.{ .section = 0, .table_node = placed.table_node, .list_node = @intCast(last.list_node), .patch = patch }} });
        const bytes = try o.save();
        if (styled) |expected| {
            defer a.free(bytes);
            try t.expectEqualSlices(u8, expected, bytes);
        } else styled = bytes;
        // The merged cell keeps the right line of the cell it replaces.
        try o.apply(.{ .edit_source_table_grid = .{
            .section = 0,
            .table_node = placed.table_node,
            .expected_rows = 2,
            .expected_columns = 2,
            .layout = .observed8,
            .merge = .{ .row = 0, .last_row = 0, .first_column = 0, .last_column = 1 },
        } });
    }
    const merged = try reopened.save();
    defer a.free(merged);
    try live.expectSaved(merged);

    const final = try Open.init(a, merged);
    defer final.deinit();
    const first = try cellAt(final, placed.table_node, 0);
    var file = try Source.open(a, merged);
    defer file.deinit();
    const info = try file.decodeDocInfo(a, 8_000_000);
    defer a.free(info);
    var resources = try @import("hwp5/edit/cell_background_write.zig").resourceIndex(a, info, file.header.version(), 8_000_000);
    defer resources.deinit(a);
    const observed = try @import("hwp5/edit/border_fill_payload_patch.zig").observe((try resources.resource(first.border_fill_id)).payload);
    try t.expectEqual(.NONE, observed.edges[0].style.?);
    try t.expectEqual(.SOLID, observed.edges[1].style.?);
    try t.expectEqual(0xff0000, observed.edges[1].color.?);

    try t.expect(try live.history.undo(live.session));
    try live.expectSaved(styled.?);
    try t.expect(try live.history.undo(live.session));
    try live.expectSaved(before);
}

fn deleteFirst(o: Open) !edit.Command {
    const pictures = try o.session.pictureSources(a, 0, .base73);
    defer a.free(pictures);
    try t.expectEqual(2, pictures.len);
    return .{ .delete_picture = try o.session.hwp5PictureDeletionTarget(a, 0, pictures[0].picture_node) };
}

test "live image H5 table grid edits keep a cell picture or remove it with its cell" {
    const pictured = try base();
    defer a.free(pictured);
    for ([_]struct { Action, usize, usize }{ .{ .insert_row, 1, 10 }, .{ .delete_column, 0, 5 }, .{ .merge_cells, 1, 6 } }) |row| {
        const action, const pictures, const cells = row;
        errdefer std.debug.print("{t}\n", .{action});
        const o = try Open.init(a, pictured);
        defer o.deinit();
        const before = try pictureRecords(pictured);
        defer a.free(before);
        try t.expect(before.len != 0);
        try o.apply(try prepare(o, action));
        const saved = try o.save();
        defer a.free(saved);
        const after = try pictureRecords(saved);
        defer a.free(after);
        try t.expectEqualSlices(u8, if (pictures == 1) before else "", after);
        const reopened = try Open.init(a, saved);
        defer reopened.deinit();
        const rows = try reopened.session.pictureSources(a, 0, .base73);
        defer a.free(rows);
        try t.expectEqual(pictures, rows.len);
        const bindings = try reopened.session.tableBindings(a, 0);
        defer a.free(bindings);
        // The empty paragraph after the table is not a cell.
        try t.expectEqual(cells, bindings.len + 1);
        // A further edit accepts the written table.
        if (pictures == 1) try reopened.apply(.{ .delete_picture = try reopened.session.hwp5PictureDeletionTarget(a, 0, rows[0].picture_node) });
    }
}

const BorderFixture = struct { first: u32, end_of_row: u32, end_of_column: u32 };
/// A two by three table whose outer right and bottom edges differ from the rest.
fn outline(o: Open) !BorderFixture {
    const table = try sourceTable(o);
    var nodes: BorderFixture = undefined;
    const bindings = try o.session.tableBindings(a, 0);
    defer a.free(bindings);
    for (bindings) |cell| {
        if (cell.table_node != table.node) continue;
        const node: u32 = @intCast(cell.list_node);
        if (cell.row == 0 and cell.column == 0) nodes.first = node;
        if (cell.row == 0 and cell.column == 2) nodes.end_of_row = node;
        if (cell.row == 1 and cell.column == 0) nodes.end_of_column = node;
    }
    try o.apply(.{ .set_cell_borders = &.{
        .{ .section = 0, .table_node = table.node, .list_node = nodes.first, .edges = 15, .style = .SOLID, .width_hundredth_mm = 12, .color = 0 },
        .{ .section = 0, .table_node = table.node, .list_node = nodes.end_of_row, .edges = 2, .style = .DOUBLE_SLIM, .width_hundredth_mm = 50, .color = 0xff0000 },
        .{ .section = 0, .table_node = table.node, .list_node = nodes.end_of_column, .edges = 8, .style = .SOLID, .width_hundredth_mm = 100, .color = 0x0000ff },
    } });
    return nodes;
}
const Resources = struct {
    source: Source,
    info: []u8,
    index: @import("hwp5/edit/cell_background_write.zig").Index,
    cells: []@import("hwp5/edit/cell_layout_sources.zig").Source,

    fn read(bytes: []const u8) !Resources {
        var source = try Source.open(a, bytes);
        errdefer source.deinit();
        const info = try source.decodeDocInfo(a, 1 << 20);
        errdefer a.free(info);
        const section = try source.decodeSection(a, 0);
        defer a.free(section);
        var index = try @import("hwp5/edit/cell_background_write.zig").resourceIndex(a, info, source.header.version(), 1 << 20);
        errdefer index.deinit(a);
        return .{ .source = source, .info = info, .index = index, .cells = try @import("hwp5/edit/cell_layout_sources.zig").read(a, section, source.header.version()) };
    }
    fn deinit(self: *Resources) void {
        a.free(self.cells);
        self.index.deinit(a);
        a.free(self.info);
        self.source.deinit();
    }
    fn border(self: Resources, node: u32) ![]const u8 {
        for (self.cells) |cell| if (cell.list_node == node) return (try self.index.resource(cell.border_fill_id)).payload;
        return error.TestUnexpectedResult;
    }
};
fn merging(o: Open, row: u16, last_row: u16, last_column: u16) !edit.Command {
    var command = try prepare(o, .merge_cells);
    command.edit_source_table_grid.merge = .{ .row = row, .last_row = last_row, .first_column = 0, .last_column = last_column };
    return command;
}

test "live image H5 merged cell keeps the outer right and bottom edges" {
    const text = try plain();
    defer a.free(text);
    const o = try Open.init(a, text);
    defer o.deinit();
    const nodes = try outline(o);
    const styled = try o.save();
    defer a.free(styled);
    var before = try Resources.read(styled);
    defer before.deinit();
    const expected = try a.dupe(u8, try before.border(nodes.first));
    defer a.free(expected);
    @memcpy(expected[8..14], (try before.border(nodes.end_of_row))[8..14]);
    @memcpy(expected[20..26], (try before.border(nodes.end_of_column))[20..26]);
    try t.expect(!std.mem.eql(u8, expected, try before.border(nodes.first)));

    try o.apply(try merging(o, 0, 1, 2));
    const merged = try o.save();
    defer a.free(merged);
    var after = try Resources.read(merged);
    defer after.deinit();
    try t.expectEqual(1, after.cells.len);
    try t.expectEqualSlices(u8, expected, try after.border(@intCast(after.cells[0].list_node)));
    try t.expectEqual(before.index.resources.len + 1, after.index.resources.len);
    for (before.index.resources, after.index.resources[0..before.index.resources.len]) |old, new| try t.expectEqualSlices(u8, old.payload, new.payload);

    // The same edit on the saved file writes the same bytes.
    const reopened = try Open.init(a, styled);
    defer reopened.deinit();
    try reopened.apply(try merging(reopened, 0, 1, 2));
    try reopened.expectSaved(merged);
    try t.expect(try o.history.undo(o.session));
    try o.expectSaved(styled);
    try t.expect(try o.history.undo(o.session));
    try o.expectSaved(text);
    for (0..2) |_| try t.expect(try o.history.redo(o.session));
    try o.expectSaved(merged);
}

test "live image H5 merged cells add a border resource only when the document has none" {
    const text = try plain();
    defer a.free(text);
    const o = try Open.init(a, text);
    defer o.deinit();
    _ = try outline(o);
    const styled = try o.save();
    defer a.free(styled);
    var before = try Resources.read(styled);
    defer before.deinit();
    // The outline of the first two cells already matches the first cell.
    {
        const row = try Open.init(a, styled);
        defer row.deinit();
        try row.apply(try merging(row, 0, 0, 1));
        const saved = try row.save();
        defer a.free(saved);
        var after = try Resources.read(saved);
        defer after.deinit();
        try t.expectEqualSlices(u8, before.info, after.info);
    }
    // The last cell of the first row already has the outline of that whole row.
    {
        const row = try Open.init(a, styled);
        defer row.deinit();
        try row.apply(try merging(row, 0, 0, 2));
        const saved = try row.save();
        defer a.free(saved);
        var after = try Resources.read(saved);
        defer after.deinit();
        try t.expectEqualSlices(u8, before.info, after.info);
        try t.expectEqualSlices(u8, (try before.index.resource(before.cells[2].border_fill_id)).payload, (try after.border(@intCast(after.cells[0].list_node))));
    }
    // Merging, undoing and merging again must not collect resources.
    const table = try Open.init(a, styled);
    defer table.deinit();
    try table.apply(try merging(table, 0, 1, 2));
    const first = try table.save();
    defer a.free(first);
    try t.expect(try table.history.undo(table.session));
    try table.expectSaved(styled);
    try table.apply(try merging(table, 0, 1, 2));
    try table.expectSaved(first);
}

test "live image H5 merged cell copies border kinds the editor cannot create" {
    const text = try plain();
    defer a.free(text);
    const o = try Open.init(a, text);
    defer o.deinit();
    _ = try outline(o);
    const styled = try o.save();
    defer a.free(styled);
    var source = try Resources.read(styled);
    defer source.deinit();
    const section = try source.source.decodeSection(a, 0);
    defer a.free(section);
    const version = source.source.header.version();
    const command = (try merging(o, 0, 1, 2)).edit_source_table_grid;
    const resolve = @import("hwp5/edit/merged_cell_border.zig").resolve;
    // A dashed right edge has no name in the shared border model.
    const id = for (source.cells) |cell| {
        const payload = (try source.index.resource(cell.border_fill_id)).payload;
        if (payload[8] == 8) break cell.border_fill_id;
    } else return error.TestUnexpectedResult;
    const payload = (try source.index.resource(id)).payload;
    const at = @intFromPtr(payload.ptr) - @intFromPtr(source.info.ptr);
    source.info[at + 8] = 2;
    var result = (try resolve(a, source.info, section, version, command, 1 << 20)).?;
    defer result.deinit(a);
    var written = try @import("hwp5/edit/cell_background_write.zig").resourceIndex(a, result.docinfo.?, version, 1 << 20);
    defer written.deinit(a);
    const made = (try written.resource(result.id)).payload;
    try t.expectEqual(2, made[8]);
    try t.expectEqualSlices(u8, payload[8..14], made[8..14]);
    // The document now holds the same resource, so nothing is added.
    const again = (try resolve(a, result.docinfo.?, section, version, command, 1 << 20)).?;
    try t.expectEqual(result.id, again.id);
    try t.expectEqual(null, again.docinfo);
    try t.expectError(error.LimitExceeded, resolve(a, source.info, section, version, command, source.info.len));
    try t.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator, info: []const u8, raw: []const u8, v: @TypeOf(version), request: @TypeOf(command)) !void {
            var value = (try resolve(allocator, info, raw, v, request, 1 << 20)).?;
            value.deinit(allocator);
        }
    }.run, .{ source.info, section, version, command });
}

test "live image H5 empty cells without a text record accept a picture or an equation" {
    const pictured = try base();
    defer a.free(pictured);
    for ([_]Action{ .insert_picture, .insert_equation }) |action| for ([_]bool{ false, true }) |inserted_row| {
        errdefer std.debug.print("{t} in a new row: {}\n", .{ action, inserted_row });
        const o = try Open.init(a, pictured);
        defer o.deinit();
        if (inserted_row) try o.apply(try prepare(o, .insert_row));
        const before = try o.save();
        defer a.free(before);
        // Paragraph 2 is an old empty cell. After the new row it starts the
        // second row, whose cells have one implicit unit and no text record.
        const paragraph: usize = if (inserted_row) 4 else 2;
        const text = try o.session.copyText(a, 0, paragraph);
        defer a.free(text);
        try t.expectEqual(0, text.len);
        var command = if (action == .insert_picture) try insertion(o, paragraph, text) else try prepare(o, action);
        const host = (try o.session.paragraph(0, paragraph)).source_node.?;
        if (action == .insert_equation) command.insert_equation.target.anchor.host = .{ .original_node = host };
        try o.apply(command);
        const saved = try o.save();
        defer a.free(saved);
        const reopened = try Open.init(a, saved);
        defer reopened.deinit();
        const pictures = try reopened.session.pictureSources(a, 0, .base73);
        defer a.free(pictures);
        try t.expectEqual(@as(usize, if (action == .insert_picture) 2 else 1), pictures.len);
        const equations = try reopened.session.equationCellSources(a, 0);
        defer a.free(equations);
        try t.expectEqual(@as(usize, if (action == .insert_picture) 0 else 1), equations.len);
        const written = try reopened.session.copyText(a, 0, paragraph);
        defer a.free(written);
        try t.expect(written.len == 18 and written[0] == 11 and written[16] == 13);
        try t.expect(try o.history.undo(o.session));
        try o.expectSaved(before);
        try t.expect(try o.history.redo(o.session));
        try o.expectSaved(saved);
    };
}

/// The complete picture control, component and picture records.
fn pictureRecords(input: []const u8) ![]u8 {
    var source = try Source.open(a, input);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var tree = try @import("hwp5/edit/source_tree.zig").parse(a, raw, source.header.version(), .{});
    defer tree.deinit(a);
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    for (tree.nodes) |node| if (node.record.framing.tag == 85) {
        const control = tree.nodes[tree.nodes[node.parent.?].parent.?];
        const end = node.record.framing.offset + node.record.framing.raw.len;
        try out.appendSlice(a, raw[control.record.framing.offset..end]);
    };
    return out.toOwnedSlice(a);
}

test "live image H5 settled cell edits refuse stale and relabelled targets" {
    const input = try base();
    defer a.free(input);
    const o = try Open.init(a, input);
    defer o.deinit();
    _ = try change(o, .new_cell_text);
    const typed = try o.save();
    defer a.free(typed);
    const hosts = [_]?u32{ (try o.session.paragraph(0, 4)).source_node, (try o.session.paragraph(0, 5)).source_node };
    for ([_]Action{ .delete_picture, .delete_table }) |action| {
        // The target numbers belong to the settled section only.
        var direct = try prepare(o, action);
        switch (direct) {
            inline .delete_picture, .delete_table => |*request| {
                try t.expect(request.settled);
                request.settled = false;
            },
            else => unreachable,
        }
        if (o.history.applyBatch(o.session, &.{direct})) |_| return error.TestUnexpectedResult else |_| {}
        try o.expectSaved(typed);
        try t.expectEqual(hosts[0], (try o.session.paragraph(0, 4)).source_node);
        try t.expectEqual(hosts[1], (try o.session.paragraph(0, 5)).source_node);
    }
    var wrong = try insertion(o, 5, "x\x00\r\x00");
    try t.expectError(error.SourceBindingMismatch, o.history.applyBatch(o.session, &.{wrong}));
    wrong = try insertion(o, 5, "\r\x00");
    wrong.insert_image.box.width = 1_000_000;
    try t.expectError(error.InvalidPictureInsertionSize, o.history.applyBatch(o.session, &.{wrong}));
    try o.expectSaved(typed);
    try t.expectEqual(hosts[1], (try o.session.paragraph(0, 5)).source_node);
    const stale = [_]edit.Command{ try prepare(o, .insert_picture), try prepare(o, .delete_picture), try prepare(o, .delete_table) };
    _ = try change(o, .cell_text);
    const next = try o.save();
    defer a.free(next);
    for (stale) |late| try t.expectError(error.StaleMutationEpoch, o.history.applyBatch(o.session, &.{late}));
    try o.expectSaved(next);
}

test "live image H5 settled cell edits restore the typed section after every failed allocation" {
    const pictured = try base();
    defer a.free(pictured);
    for ([_]Pending{ .new_cell_text, .everything }) |pending| for (std.enums.values(Action)) |action| {
        errdefer std.debug.print("{t} then {t}\n", .{ pending, action });
        var failing = t.FailingAllocator.init(a, .{});
        const o = try Open.init(failing.allocator(), pictured);
        defer o.deinit();
        _ = try change(o, pending);
        const typed = try o.save();
        defer a.free(typed);
        const host = (try o.session.paragraph(0, 5)).source_node;
        var failures: usize = 0;
        var next: usize = 0;
        while (true) : (next += if (next < 32) 1 else 61) {
            const request = try prepare(o, action);
            failing.has_induced_failure = false;
            failing.fail_index = failing.alloc_index + next;
            const result = o.history.applyBatch(o.session, &.{request});
            failing.fail_index = std.math.maxInt(usize);
            if (result) |changed| {
                try t.expect(changed and !failing.has_induced_failure);
                break;
            } else |err| {
                try t.expect(failing.has_induced_failure);
                try t.expectEqual(error.OutOfMemory, err);
                failures += 1;
                try o.expectSaved(typed);
                try t.expectEqual(host, (try o.session.paragraph(0, 5)).source_node);
            }
        }
        try t.expect(failures > 32);
        try t.expect(try o.history.undo(o.session));
        try o.expectSaved(typed);
    };
}
