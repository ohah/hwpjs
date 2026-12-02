const std = @import("std");
const a = std.testing.allocator;
const Session = @import("style_preservation.zig").Session;
const History = @import("editor_history.zig").History;
const Source = @import("../text_source.zig").Source;

fn save(session: *Session) ![]u8 {
    return (try session.save(a, .{ .allow_stale_layout = true })).bytes;
}
fn section(input: []const u8) ![]u8 {
    var source = try Source.open(a, input);
    defer source.deinit();
    return source.decodeSection(a, 0);
}

test "live HWP5 table deletion uses selected public table and restores exact history" {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/hwp5-table-insert-default-border.hwp", a, .limited(2_000_000));
    defer a.free(input);
    const session = try Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    const baseline = try save(session);
    defer a.free(baseline);
    const capture = try session.observeTableDeletion(a, 0, 10);
    try std.testing.expectError(error.InvalidTableDeletionTarget, session.observeTableDeletion(a, 0, 9));
    try std.testing.expectError(error.HistoryProtocol2Required, session.apply(.{ .delete_table = capture }));
    var wrong = capture;
    wrong.target.control_node += 1;
    try std.testing.expectError(error.SourceBindingMismatch, history.apply(session, .{ .delete_table = wrong }));
    try std.testing.expectEqual(@as(u32, 0), history.revision());
    try std.testing.expect(try history.apply(session, .{ .delete_table = capture }));
    try std.testing.expectEqual(@as(u32, 1), history.revision());
    try std.testing.expectError(error.StaleMutationEpoch, history.apply(session, .{ .delete_table = capture }));

    const changed = try save(session);
    defer a.free(changed);
    try @import("../chart/delete_verify.zig").verify(a, baseline, changed, 0);
    const detached = try @import("table_deletion_file.zig").transform(a, baseline, 0, &.{10}, .{});
    defer a.free(detached);
    const expected = try section(detached);
    defer a.free(expected);
    const actual = try section(changed);
    defer a.free(actual);
    try std.testing.expectEqualSlices(u8, expected, actual);
    const reopened = try Session.open(a, changed);
    defer reopened.close();
    const bindings = try reopened.tableBindings(a, 0);
    defer a.free(bindings);
    try std.testing.expectEqual(@as(usize, 0), bindings.len);
    try std.testing.expect(try history.undo(session));
    const undone = try save(session);
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, baseline, undone);
    try std.testing.expectError(error.StaleMutationEpoch, history.apply(session, .{ .delete_table = capture }));
    try std.testing.expect(try history.redo(session));
    const redone = try save(session);
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, changed, redone);
}

test "live HWP5 table deletion refuses protected and foreign owners" {
    const input = try @import("cell_insets_file_fixture.zig").makeWithAttributes(a, 1 << 17);
    defer a.free(input);
    const protected = try Session.open(a, input);
    defer protected.close();
    protected.enableHistoryDelta();
    const cells = try protected.tableBindings(a, 0);
    defer a.free(cells);
    try std.testing.expectEqual(@as(usize, 4), cells.len);
    try std.testing.expectError(error.ProtectedTableDeletionTarget, protected.observeTableDeletion(a, 0, cells[0].table_node));

    const other_input = try @import("cell_insets_file_fixture.zig").make(a);
    defer a.free(other_input);
    const first = try Session.open(a, other_input);
    defer first.close();
    first.enableHistoryDelta();
    const source_cells = try first.tableBindings(a, 0);
    defer a.free(source_cells);
    const remote = try first.observeTableDeletion(a, 0, source_cells[0].table_node);
    const second = try Session.open(a, other_input);
    defer second.close();
    second.enableHistoryDelta();
    var history = try History.initV2(a, second, .{});
    defer history.deinit();
    try std.testing.expectError(error.SourceBindingMismatch, history.apply(second, .{ .delete_table = remote }));
    try std.testing.expectEqual(@as(u32, 0), history.revision());
}
