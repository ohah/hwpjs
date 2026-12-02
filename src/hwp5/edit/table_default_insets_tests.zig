const std = @import("std");
const a = std.testing.allocator;
const edit = @import("style_preservation.zig");
const History = @import("editor_history.zig").History;
const plan = @import("table_default_insets_plan.zig");

fn selectors(session: *edit.Session) ![]plan.Selector {
    const bindings = try session.tableBindings(a, 0);
    defer a.free(bindings);
    const result = try a.alloc(plan.Selector, bindings.len);
    for (bindings, result) |binding, *selector|
        selector.* = .{ .section = 0, .table_node = binding.table_node, .list_node = binding.list_node, .paragraph = binding.paragraph };
    return result;
}
fn saved(session: *edit.Session) ![]u8 {
    return (try session.save(a, .{ .allow_stale_layout = true })).bytes;
}

fn expectExactTablePatch(before: []const u8, after: []const u8, table_node: u32, left: i16) !void {
    const Source = @import("../text_source.zig").Source;
    var old = try Source.open(a, before);
    defer old.deinit();
    var current = try Source.open(a, after);
    defer current.deinit();
    const old_section = try old.decodeSection(a, 0);
    defer a.free(old_section);
    const new_section = try current.decodeSection(a, 0);
    defer a.free(new_section);
    var tree = try @import("source_tree.zig").parse(a, old_section, old.header.version(), .{});
    defer tree.deinit(a);
    const record = tree.nodes[table_node].record.framing;
    try std.testing.expectEqual(@as(u10, 77), record.tag);
    const at = record.offset + record.raw.len - record.payload.len + 10;
    std.mem.writeInt(i16, old_section[at..][0..2], left, .little);
    try std.testing.expectEqualSlices(u8, old_section, new_section);
    var old_count: usize = 0;
    var new_count: usize = 0;
    for (current.file.entries) |entry| new_count += @intFromBool(entry.kind != 0);
    for (old.file.entries, 0..) |entry, index| {
        if (entry.kind == 0) continue;
        old_count += 1;
        const path = try old.file.rootRelativePath(index);
        const other = current.file.entries[(try current.file.findExact(path)) orelse return error.MissingUntouchedStream];
        try std.testing.expectEqual(entry.kind, other.kind);
        if (entry.kind == 2 and !std.mem.eql(u8, path, "/BodyText/Section0"))
            try std.testing.expectEqualSlices(u8, entry.content, other.content);
    }
    try std.testing.expectEqual(old_count, new_count);
}

test "HWP5 table default insets public source exact TABLE bytes and undo redo reopen" {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/hwp5-table-insert-default-border.hwp", a, .limited(2_000_000));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    const cells = try selectors(session);
    defer a.free(cells);
    try std.testing.expectEqual(@as(usize, 25), cells.len);
    const before = try session.tableDefaultInsets(a, cells[0]);
    try std.testing.expectEqual(@as(u32, 5), before.rows);
    try std.testing.expectEqual(@as(u32, 5), before.columns);
    try std.testing.expectEqualDeep([4]u32{ 0, 0, 0, 0 }, before.margins);
    const baseline = try saved(session);
    defer a.free(baseline);
    const request: plan.Request = .{ .before = before, .patch = .{ 720, null, null, null } };
    try std.testing.expectError(error.HistoryProtocol2Required, session.apply(.{ .set_table_default_insets = request }));
    try std.testing.expect(try history.apply(session, .{ .set_table_default_insets = request }));
    try std.testing.expectEqual(@as(u32, 1), history.revision());
    const edited = try saved(session);
    defer a.free(edited);
    try expectExactTablePatch(baseline, edited, before.selector.table_node, 720);
    try std.testing.expectError(error.StaleMutationEpoch, history.apply(session, .{ .set_table_default_insets = request }));

    const fresh = try session.tableDefaultInsets(a, cells[0]);
    try std.testing.expect(!try history.apply(session, .{ .set_table_default_insets = .{ .before = fresh, .patch = request.patch } }));
    try std.testing.expectEqual(@as(u32, 1), history.revision());
    try std.testing.expect(try history.undo(session));
    const undone = try saved(session);
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, baseline, undone);
    try std.testing.expect(try history.redo(session));
    const redone = try saved(session);
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, edited, redone);
    const reopened = try edit.Session.open(a, edited);
    defer reopened.close();
    reopened.enableHistoryDelta();
    const from_disk = try reopened.cellInsets(a, cells[0]);
    try std.testing.expectEqualDeep([4]?i64{ 720, 0, 0, 0 }, from_disk.source.table);
    try std.testing.expect(!from_disk.source.use_cell.?);
}

test "HWP5 table default insets preserve custom and dormant cell margins and reject aliases" {
    const input = try @import("cell_insets_file_fixture.zig").make(a);
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    const cells = try selectors(session);
    defer a.free(cells);
    try std.testing.expectEqual(@as(usize, 4), cells.len);
    const individual = try session.cellInsets(a, cells[1]);
    try std.testing.expect(try history.apply(session, .{ .set_cell_insets = .{ .before = individual, .patch = .{ .custom = .{ 100, 200, 300, 400 } } } }));

    const before = try session.tableDefaultInsets(a, cells[0]);
    var alias = cells[0];
    alias.list_node = cells[1].list_node;
    try std.testing.expectError(error.InvalidCellDisplayOwner, session.tableDefaultInsets(a, alias));
    try std.testing.expectError(error.InvalidCellInsetsInnerBox, history.apply(session, .{ .set_table_default_insets = .{ .before = before, .patch = .{ 9999, null, null, null } } }));
    try std.testing.expectEqual(@as(u32, 1), history.revision());
    const baseline = try saved(session);
    defer a.free(baseline);
    const current = try session.tableDefaultInsets(a, cells[1]);
    try std.testing.expect(try history.apply(session, .{ .set_table_default_insets = .{ .before = current, .patch = .{ 720, null, null, null } } }));
    const edited = try saved(session);
    defer a.free(edited);
    try expectExactTablePatch(baseline, edited, before.selector.table_node, 720);
    const custom = try session.cellInsets(a, cells[1]);
    try std.testing.expect(custom.source.use_cell.?);
    try std.testing.expectEqualDeep([4]?i64{ 100, 200, 300, 400 }, custom.source.cell);
    const inherited = try session.cellInsets(a, cells[0]);
    try std.testing.expect(!inherited.source.use_cell.?);
    try std.testing.expectEqualDeep([4]?i64{ 10, 20, 30, 40 }, inherited.source.cell);
    try std.testing.expectEqualDeep([4]?i64{ 720, 288, 432, 576 }, inherited.source.table);
}

test "HWP5 table default insets refuse protected tables" {
    const input = try @import("cell_insets_file_fixture.zig").makeWithAttributes(a, 1 << 17);
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    const cells = try selectors(session);
    defer a.free(cells);
    const before = try session.tableDefaultInsets(a, cells[0]);
    try std.testing.expect(before.read_only);
    try std.testing.expectError(error.TableDefaultInsetsReadOnly, history.apply(session, .{ .set_table_default_insets = .{ .before = before, .patch = .{ 720, null, null, null } } }));
    try std.testing.expectEqual(@as(u32, 0), history.revision());
}
