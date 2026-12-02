const std = @import("std");
const a = std.testing.allocator;
const session_mod = @import("editor_session.zig");
const history = @import("editor_history.zig");
const deletion = @import("created_table_delete_session.zig");
const cells = @import("created_cell_properties_session.zig");

fn insert(session: *session_mod.Session, managed: *history.History, label: []const u8) !u64 {
    var table = try @import("created_table_prepare.zig").prepare(session, 0, 1, 0, 2, 2, 8000, 1000, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 1 });
    defer table.deinit(a);
    _ = try table.replaceText(a, 0, 0, label, 100);
    try std.testing.expect(try managed.apply(session, .{
        .kind = .created_table_stage,
        .section = 0,
        .paragraph = 1,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .created_table = &table,
    }));
    return table.identity;
}

fn command(binding: *const deletion.Binding) history.Command {
    return .{ .kind = .created_table_delete, .section = binding.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .created_table_delete = binding };
}

fn expectSave(session: *const session_mod.Session, expected: []const u8) !void {
    const saved = try session.save();
    defer a.free(saved);
    try std.testing.expectEqualSlices(u8, expected, saved);
}

test "live generated table deletion preserves same-host peers and restores rows and overrides" {
    const blank = try @import("../new_document/root.zig").hwpx(a);
    defer a.free(blank);
    var session = try session_mod.open(a, blank, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var managed = try history.History.initV2(&session, .{});
    defer managed.deinit();
    const target = try insert(&session, &managed, "삭제할 셀 😀");
    const peer = try insert(&session, &managed, "남는 셀");
    try std.testing.expect(try managed.apply(&session, .{
        .kind = .created_table_grid,
        .section = 0,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .created_table_identity = target,
        .created_grid = .{ .insert_row = 1 },
    }));
    const address: @import("../model/created_cell_properties_values.zig").Address = .{ .section = 0, .identity = target, .row = 1, .column = 1 };
    const observed = try cells.observeInsets(&session, address);
    const change: @import("../model/created_cell_properties_values.zig").Request = .{
        .address = address,
        .expected_ticket = observed.ticket,
        .expected = observed.frame,
        .insets = .{ .expected = observed.source, .patch = .{ .custom = .{ 9, 8, 7, 6 } } },
    };
    try std.testing.expect(try managed.apply(&session, .{
        .kind = .created_cell_properties,
        .section = 0,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .created_cell_properties = &change,
    }));
    var values = try session.sections[0].created_tables.clone(a);
    defer values.deinit(a);
    const before = try session.save();
    defer a.free(before);
    const basis = session.source.ptr;
    const revision = managed.revision();
    const count = managed.revisionCount();
    const capture = try deletion.observe(&session, revision, 0, target);
    try std.testing.expect(try managed.apply(&session, command(&capture)));
    try std.testing.expectEqual(count + 1, managed.revisionCount());
    try std.testing.expectEqual(basis, session.source.ptr);
    try std.testing.expectEqualDeep(values.entries.items[1..], session.sections[0].created_tables.entries.items);
    const after = try session.save();
    defer a.free(after);

    var reopened = try session_mod.open(a, after, .{});
    defer reopened.deinit();
    const rows = try @import("table_display_bindings.zig").read(a, &reopened, 0);
    defer a.free(rows);
    try std.testing.expectEqual(@as(usize, 4), rows.len);
    const text = try reopened.anchorText(0, rows[0].paragraph);
    defer a.free(text);
    try std.testing.expectEqualStrings("남는 셀", text);

    try std.testing.expect(try managed.undo(&session));
    try std.testing.expectEqualDeep(values.entries.items, session.sections[0].created_tables.entries.items);
    try expectSave(&session, before);
    try std.testing.expectError(error.StaleCreatedTableDeleteCapture, managed.apply(&session, command(&capture)));
    try std.testing.expect(try managed.redo(&session));
    try std.testing.expectEqualDeep(values.entries.items[1..], session.sections[0].created_tables.entries.items);
    try expectSave(&session, after);
    try std.testing.expectEqual(peer, session.sections[0].created_tables.entries.items[0].table.identity);

    const replacement = try insert(&session, &managed, "새 표");
    try std.testing.expectEqual(target, replacement);
    var stale = capture;
    stale.revision = managed.revision();
    try std.testing.expectError(error.StaleCreatedTableDeleteCapture, managed.apply(&session, command(&stale)));
    const fresh = try deletion.observe(&session, managed.revision(), 0, replacement);
    try std.testing.expect(try managed.apply(&session, command(&fresh)));
    try expectSave(&session, after);
}

test "live generated table deletion refuses a dependent anchor and rolls back a failed save" {
    const blank = try @import("../new_document/root.zig").hwpx(a);
    defer a.free(blank);
    var session = try session_mod.open(a, blank, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var managed = try history.History.initV2(&session, .{});
    defer managed.deinit();
    const target = try insert(&session, &managed, "one");
    _ = try insert(&session, &managed, "two");
    const revision = managed.revision();
    const before = try session.save();
    defer a.free(before);
    const entries = session.sections[0].created_tables.entries.items;
    const original = entries[1].anchor;
    entries[1].anchor.paragraph = .{ .generated_id = entries[0].table.cells[0].paragraph_id };
    try std.testing.expectError(error.UnsupportedTableDeletionReference, deletion.observe(&session, revision, 0, target));
    entries[1].anchor = original;
    const capture = try deletion.observe(&session, revision, 0, target);

    const options = session.options;
    session.options.max_output_bytes = 1;
    try std.testing.expectError(error.LimitExceeded, managed.apply(&session, command(&capture)));
    session.options = options;
    try std.testing.expectEqual(revision, managed.revision());
    try expectSave(&session, before);
}
