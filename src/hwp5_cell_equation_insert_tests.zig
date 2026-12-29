//! Existing project-authored HWP5 grid. A LIST record and its member header
//! share the table control as parent. No fixture uses an absolute byte offset.
const std = @import("std");
const t = std.testing;
const a = t.allocator;
const Session = @import("hwp5/edit/style_preservation.zig").Session;
const History = @import("hwp5/edit/history_v2.zig").History;
const Request = @import("hwp5/edit/equation_create_request.zig").Request;

fn fixture() ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(t.io, "tools/pages-demo/fixtures/hwp5-table-merge.hwp", a, .limited(2 * 1024 * 1024));
}

fn request(session: *Session, index: usize, unit: u32) !Request {
    return requestForParent(session, index, unit, 9);
}

fn requestForParent(session: *Session, index: usize, unit: u32, parent: u32) !Request {
    const p = try session.paragraph(0, index);
    try t.expectEqual(@as(?u32, parent), p.parent_node);
    return .{
        .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = (try session.currentSourceParagraphReference(0, index)).source.host, .unit = unit } },
        .script = "x over y",
        .font_size = 1000,
        .box = .{ .width = 6000, .height = 2000 },
        .color_rgb = 0x12a4c8,
        .baseline = 85,
        .line_mode = false,
        .profile = .observed_eq60_hyhwpEQ_zero_word,
    };
}

fn inspect(session: *Session, index: usize, unit: u32) !void {
    return inspectForParent(session, index, unit, 9);
}

fn inspectForParent(session: *Session, index: usize, unit: u32, parent: u32) !void {
    const sites = try session.equationSites(a, 0);
    defer a.free(sites);
    try t.expect(sites.len == 1 and sites[0].paragraph == index and sites[0].current_unit == unit);
    const p = try session.paragraph(0, index);
    try t.expect(p.parent_node == parent and sites[0].equation_node == p.source_node.? + 4);
}

test "HWP5 cell equation insert in an original empty cell and at a text boundary round trips" {
    const input = try fixture();
    defer a.free(input);
    for ([_]usize{ 2, 1, 6 }, [_]u32{ 0, 3, 1 }) |index, unit| {
        const session = try Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        const req = try request(session, index, unit);
        try t.expect(try history.applyBatch(session, &.{.{ .insert_equation = req }}));
        try inspect(session, index, unit);
        try t.expectError(error.LayoutReflowRequired, session.save(a, .{}));
        const saved = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved.bytes);
        const fresh = try Session.open(a, saved.bytes);
        defer fresh.close();
        try inspect(fresh, index, unit);
        try t.expect(try history.undo(session));
        try t.expectError(error.StaleMutationEpoch, history.applyBatch(session, &.{.{ .insert_equation = req }}));
        const undone = try session.save(a, .{});
        defer a.free(undone.bytes);
        try t.expectEqualSlices(u8, input, undone.bytes);
        try t.expect(try history.redo(session));
        const redone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(redone.bytes);
        try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
    }
}

test "HWP5 cell equation insert requires inline mode and a box inside the current cell" {
    const input = try fixture();
    defer a.free(input);
    const session = try Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try History.create(a, session, .{});
    defer history.deinit();
    var req = try request(session, 2, 0);
    req.line_mode = true;
    try t.expectError(error.UnsupportedEquationHost, history.applyBatch(session, &.{.{ .insert_equation = req }}));
    req.line_mode = false;
    req.box.width = 12001;
    try t.expectError(error.InvalidEquationBox, history.applyBatch(session, &.{.{ .insert_equation = req }}));
    const same = try session.save(a, .{});
    defer a.free(same.bytes);
    try t.expectEqualSlices(u8, input, same.bytes);
    // The stored height of a cell is a minimum. The row grows with its content.
    req.box = .{ .width = 12000, .height = 5000 };
    try t.expect(try history.applyBatch(session, &.{.{ .insert_equation = req }}));
    try inspect(session, 2, 0);
}

test "HWP5 cell equation keeps its LIST through script, color, deletion and history" {
    const input = try fixture();
    defer a.free(input);
    for ([_]usize{ 1, 2, 6 }, [_]u32{ 3, 0, 1 }) |index, unit| {
        const s = try Session.open(a, input);
        defer s.close();
        s.enableHistoryDelta();
        const h = try History.create(a, s, .{});
        defer h.deinit();
        try t.expect(try h.applyBatch(s, &.{.{ .insert_equation = try request(s, index, unit) }}));
        const proof = try s.equationCellSources(a, 0);
        defer a.free(proof);
        try t.expectEqual(@as(usize, 1), proof.len);
        const p = proof[0];
        try t.expect(p.table_node == 10 and p.list_node + 1 == p.paragraph_node and p.paragraph_node + 4 == p.node);
        const standalone = try s.equationInlinePrintSources(a, 0);
        defer a.free(standalone);
        try t.expectEqual(@as(usize, 0), standalone.len);
        const selector = @import("hwp5/edit/equation_script_edit.zig").Selector{ .section = 0, .equation_node = p.node, .layout = .version_only };
        const stale = try s.hwp5EquationDeletionTarget(a, 0, p.node);
        const before = try s.observeEquationScriptEdit(a, selector);
        try t.expect(try h.applyBatch(s, &.{.{ .edit_equation_script = .{ .before = before, .script = "alpha over beta" } }}));
        try t.expectError(error.StaleMutationEpoch, h.applyBatch(s, &.{.{ .delete_equation = stale }}));
        const color = try s.observeEquationColorEdit(a, selector);
        try t.expect(try h.applyBatch(s, &.{.{ .edit_equation_color = .{ .before = color.before, .expected_color_rgb = color.color_rgb, .color_rgb = 0x992277 } }}));
        const edited = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(edited.bytes);
        const fresh = try Session.open(a, edited.bytes);
        fresh.enableHistoryDelta();
        defer fresh.close();
        try inspect(fresh, index, unit);
        try t.expectEqual(@as(u32, 0x992277), (try fresh.observeEquationColorEdit(a, selector)).color_rgb);
        const target = try s.hwp5EquationDeletionTarget(a, 0, p.node);
        try t.expect(try h.applyBatch(s, &.{.{ .delete_equation = target }}));
        const removed = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(removed.bytes);
        const after = try Session.open(a, removed.bytes);
        defer after.close();
        const sites = try after.equationSites(a, 0);
        defer a.free(sites);
        try t.expectEqual(@as(usize, 0), sites.len);
        try t.expectEqual(@as(?u32, 9), (try after.paragraph(0, index)).parent_node);
        try t.expect(try h.undo(s));
        const restored = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(restored.bytes);
        try t.expectEqualSlices(u8, edited.bytes, restored.bytes);
        try t.expectError(error.StaleMutationEpoch, h.applyBatch(s, &.{.{ .delete_equation = target }}));
        try t.expect(try h.redo(s));
        const redone = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(redone.bytes);
        try t.expectEqualSlices(u8, removed.bytes, redone.bytes);
    }
}

test "HWP5 cell equation preserves later and earlier cells across insertion and deletion" {
    const input = try fixture();
    defer a.free(input);
    const s = try Session.open(a, input);
    defer s.close();
    s.enableHistoryDelta();
    const h = try History.create(a, s, .{});
    defer h.deinit();
    try t.expect(try h.applyBatch(s, &.{.{ .insert_equation = try request(s, 6, 1) }}));
    const first = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(first.bytes);
    const stale = try s.hwp5EquationDeletionTarget(a, 0, 36);
    var req = try request(s, 1, 3);
    req.script = "a over b";
    try t.expect(try h.applyBatch(s, &.{.{ .insert_equation = req }}));
    try t.expectError(error.StaleMutationEpoch, h.applyBatch(s, &.{.{ .delete_equation = stale }}));
    const pair = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(pair.bytes);
    try t.expect(try h.applyBatch(s, &.{.{ .insert_equation = try request(s, 2, 0) }}));
    const triple = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(triple.bytes);
    const fresh = try Session.open(a, triple.bytes);
    defer fresh.close();
    for ([_]*Session{ s, fresh }) |doc| {
        const proof = try doc.equationCellSources(a, 0);
        defer a.free(proof);
        try t.expectEqual(@as(usize, 3), proof.len);
        for (proof, [_]u32{ 16, 22, 40 }) |row, node| {
            try t.expect(row.table_node == 10 and row.node == node and row.paragraph_node + 4 == node and row.list_node + 5 == node);
        }
    }
    try t.expect(try h.applyBatch(s, &.{.{ .delete_equation = try s.hwp5EquationDeletionTarget(a, 0, 22) }}));
    const two = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(two.bytes);
    try t.expectEqualSlices(u8, pair.bytes, two.bytes);
    try t.expect(try h.undo(s));
    const again = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(again.bytes);
    try t.expectEqualSlices(u8, triple.bytes, again.bytes);
    try t.expect(try h.redo(s));
    try t.expect(try h.applyBatch(s, &.{.{ .delete_equation = try s.hwp5EquationDeletionTarget(a, 0, 16) }}));
    const one = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(one.bytes);
    try t.expectEqualSlices(u8, first.bytes, one.bytes);
}

test "HWP5 cell equation in either member of a split list matches reopening before insertion" {
    const input = try fixture();
    defer a.free(input);
    for ([_]usize{ 1, 2 }) |target| {
        const s = try Session.open(a, input);
        defer s.close();
        s.enableHistoryDelta();
        const h = try History.create(a, s, .{});
        defer h.deinit();
        try t.expect(try h.applyBatch(s, &.{.{ .split_paragraph = .{ .section = 0, .paragraph = 1, .at_unit = 1 } }}));
        const split = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(split.bytes);
        const fresh = try Session.open(a, split.bytes);
        defer fresh.close();
        fresh.enableHistoryDelta();
        const h2 = try History.create(a, fresh, .{});
        defer h2.deinit();
        var expected = try request(fresh, target, @intCast(target));
        expected.box.height = 1300;
        var live = try request(s, target, @intCast(target));
        live.box = expected.box;
        try t.expect(try h2.applyBatch(fresh, &.{.{ .insert_equation = expected }}));
        try t.expect(try h.applyBatch(s, &.{.{ .insert_equation = live }}));
        const direct = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(direct.bytes);
        const reopened = try fresh.save(a, .{ .allow_stale_layout = true });
        defer a.free(reopened.bytes);
        try t.expectEqualSlices(u8, reopened.bytes, direct.bytes);
        const rows = try s.equationCellSources(a, 0);
        defer a.free(rows);
        try t.expectEqual(@as(usize, 1), rows.len);
        const row = rows[0];
        try t.expect(row.table_node == 10 and row.list_node == 11 and row.paragraph_node == 12 + 3 * (target - 1) and row.node == row.paragraph_node + 4);
        var other = try request(s, 3 - target, 0);
        other.box.height = 1300;
        try t.expect(try h.applyBatch(s, &.{.{ .insert_equation = other }}));
        const both = try s.equationCellSources(a, 0);
        defer a.free(both);
        try t.expect(both.len == 2 and both[0].list_node == both[1].list_node);
        try t.expect(both[1].paragraph_node == both[0].paragraph_node + 5);
        try t.expect(try h.undo(s));
        const remove = try s.hwp5EquationDeletionTarget(a, 0, row.node);
        try t.expect(try h.applyBatch(s, &.{.{ .delete_equation = remove }}));
        const deleted = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(deleted.bytes);
        try t.expectEqualSlices(u8, split.bytes, deleted.bytes);
        try t.expect(try h.undo(s));
        const undone = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(undone.bytes);
        try t.expectEqualSlices(u8, direct.bytes, undone.bytes);
        try t.expect(try h.undo(s));
        const back = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(back.bytes);
        try t.expectEqualSlices(u8, split.bytes, back.bytes);
    }
}

test "HWP5 cell equation on a pending table is one edit with the same bytes as saving and reopening" {
    const source = try @import("new_document/root.zig").hwp5(a);
    defer a.free(source);
    for ([_]bool{ false, true, true }, [_]u32{ 3, 3, 4 }) |grid, unit| {
        const session = try Session.open(a, source);
        defer session.close();
        session.enableHistoryDelta();
        var ids = try session.planTableIdsWithAllocator(a, 4);
        defer ids.deinit(a);
        const plan = try @import("model/table_creation_plan.zig").create(2, 2, 20000, 5400, 4);
        var table = try @import("model/created_table.zig").create(a, ids.identity, ids.instance_id, plan, ids.paragraph_ids, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 0 }, 4);
        defer table.deinit(a);
        table.default_grid = grid;
        const contents: []const u8 = if (unit == 4) "앞😀\n뒤" else "앞😀뒤";
        for (0..2) |column| _ = try table.replaceText(a, 0, @intCast(column), contents, 100);
        const history = try History.create(a, session, .{});
        defer history.deinit();
        try t.expect(try history.applyBatch(session, &.{.{ .stage_table = .{ .section = 0, .paragraph = 0, .unit = 16, .table = &table, .options = @import("new_document/hwp5_profile_test_options.zig").creationOptions() } }}));
        const pending = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(pending.bytes);

        const req: @import("hwp5/edit/equation_create_request.zig").CreatedCellRequest = .{
            .target = .{ .point = .{ .section = 0, .table = table.identity, .row = 0, .column = 1 }, .unit = unit, .binding = try session.historyTicket() },
            .script = "x over y",
            .font_size = 1000,
            .box = .{ .width = 6000, .height = 2000 },
            .color_rgb = 0x12a4c8,
            .baseline = 85,
            .line_mode = false,
            .profile = .observed_eq60_hyhwpEQ_zero_word,
        };
        var bad = req;
        bad.target.point.table += 1;
        try t.expectError(error.InvalidCreatedTableIdentity, history.applyBatch(session, &.{.{ .insert_created_cell_equation = bad }}));
        bad = req;
        bad.target.unit = 2;
        try t.expectError(error.SplitSurrogatePair, history.applyBatch(session, &.{.{ .insert_created_cell_equation = bad }}));
        bad = req;
        bad.box.width = 10001;
        try t.expectError(error.InvalidEquationBox, history.applyBatch(session, &.{.{ .insert_created_cell_equation = bad }}));
        bad = req;
        bad.line_mode = true;
        try t.expectError(error.UnsupportedEquationHost, history.applyBatch(session, &.{.{ .insert_created_cell_equation = bad }}));
        const untouched = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(untouched.bytes);
        try t.expectEqualSlices(u8, pending.bytes, untouched.bytes);

        try t.expect(try history.applyBatch(session, &.{.{ .insert_created_cell_equation = req }}));
        // Fresh documents write two more page borders than the archived table.
        try inspectForParent(session, 2, unit, 11);
        const owners = try session.equationCellSources(a, 0);
        defer a.free(owners);
        try t.expectEqual(@as(usize, 1), owners.len);
        const saved = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved.bytes);
        const control = try Session.open(a, pending.bytes);
        defer control.close();
        control.enableHistoryDelta();
        const other = try History.create(a, control, .{});
        defer other.deinit();
        try t.expect(try other.applyBatch(control, &.{.{ .insert_equation = try requestForParent(control, 2, unit, 11) }}));
        const expected = try control.save(a, .{ .allow_stale_layout = true });
        defer a.free(expected.bytes);
        try t.expectEqualSlices(u8, expected.bytes, saved.bytes);
        try t.expectEqual(control.createdTableResources().border_count, session.createdTableResources().border_count);
        try t.expect(try history.undo(session));
        const undone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(undone.bytes);
        try t.expectEqualSlices(u8, pending.bytes, undone.bytes);
        const restored = try session.copyCreatedCellUtf8(a, req.target.point);
        defer a.free(restored);
        try t.expectEqualStrings(contents, restored);
        try t.expectError(error.StaleMutationEpoch, history.applyBatch(session, &.{.{ .insert_created_cell_equation = req }}));
        try t.expect(try history.redo(session));
        const redone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(redone.bytes);
        try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
    }
}

test "HWP5 cell equation binds the merged LIST and uses its full width" {
    const input = try fixture();
    defer a.free(input);
    const s = try Session.open(a, input);
    defer s.close();
    s.enableHistoryDelta();
    const h = try History.create(a, s, .{});
    defer h.deinit();
    const old = try request(s, 1, 3);
    try t.expect(try h.applyBatch(s, &.{.{ .edit_source_table_grid = .{
        .section = 0,
        .table_node = 10,
        .expected_rows = 2,
        .expected_columns = 3,
        .layout = .observed8,
        .merge = .{ .row = 0, .last_row = 0, .first_column = 0, .last_column = 1 },
    } }}));
    const merged = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(merged.bytes);
    try t.expectError(error.StaleMutationEpoch, h.applyBatch(s, &.{.{ .insert_equation = old }}));
    var req = try request(s, 1, 3);
    req.box.width = 24001;
    try t.expectError(error.InvalidEquationBox, h.applyBatch(s, &.{.{ .insert_equation = req }}));
    const unchanged = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(unchanged.bytes);
    try t.expectEqualSlices(u8, merged.bytes, unchanged.bytes);
    req.box.width = 18000;
    try t.expect(try h.applyBatch(s, &.{.{ .insert_equation = req }}));
    const inserted = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(inserted.bytes);
    const reopened = try Session.open(a, inserted.bytes);
    defer reopened.close();
    for ([_]*Session{ s, reopened }) |current| {
        try inspect(current, 1, 3);
        const sites = try current.equationCellSources(a, 0);
        defer a.free(sites);
        try t.expect(sites.len == 1 and sites[0].table_node == 10 and sites[0].list_node == 11 and sites[0].paragraph_node == 12);
    }
    const target = try s.hwp5EquationDeletionTarget(a, 0, 16);
    try t.expect(try h.applyBatch(s, &.{.{ .delete_equation = target }}));
    const removed = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(removed.bytes);
    try t.expectEqualSlices(u8, merged.bytes, removed.bytes);
    try t.expect(try h.undo(s));
    try inspect(s, 1, 3);
    try t.expect(try h.undo(s));
    const undone = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(undone.bytes);
    try t.expectEqualSlices(u8, merged.bytes, undone.bytes);
}
