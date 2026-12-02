const std = @import("std");
const a = std.testing.allocator;
const editor = @import("editor_session.zig");
const history = @import("editor_history.zig");
const service = @import("created_cell_properties_session.zig");
const cell = @import("../model/created_cell_properties_values.zig");
const wire = @import("../wasm/created_cell_properties_wire.zig");

fn tableCommand(request: *const service.TableDefaultsRequest) history.Command {
    return .{ .kind = .created_table_default_insets, .section = request.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .created_table_default_insets = request };
}

fn expectSave(session: *const editor.Session, expected: []const u8) !void {
    const saved = try session.save();
    defer a.free(saved);
    try std.testing.expectEqualSlices(u8, expected, saved);
}

fn expectWire(session: *const editor.Session, address: cell.Address, defaults: ?[4]u32) !void {
    const point = try service.observeInsets(session, address);
    const point_json = try wire.insetsObservation(a, point);
    defer a.free(point_json);
    var point_value = try std.json.parseFromSlice(std.json.Value, a, point_json, .{});
    defer point_value.deinit();
    const bulk_json = try @import("created_cell_insets_projection.zig").read(a, session);
    defer a.free(bulk_json);
    var bulk = try std.json.parseFromSlice(std.json.Value, a, bulk_json, .{});
    defer bulk.deinit();
    const rows = bulk.value.object.get("insets").?.array.items;
    try std.testing.expectEqual(@as(usize, 4), rows.len);
    for ([_]?std.json.Value{ point_value.value.object.get("table_defaults"), rows[0].object.get("table_defaults") }) |actual| {
        try std.testing.expectEqual(defaults != null, actual != null);
        if (defaults) |expected| for (actual.?.array.items, expected) |value, axis|
            try std.testing.expectEqual(@as(i64, axis), value.integer);
    }
}

test "generated table default insets preserve overrides and history while changing authored HWPX inner margin" {
    const blank = try @import("../new_document/root.zig").hwpx(a);
    defer a.free(blank);
    var session = try editor.open(a, blank, .{});
    defer session.deinit();
    var table = try @import("created_table_prepare.zig").prepare(&session, 0, 1, 0, 2, 2, 8000, 1000, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 1 });
    defer table.deinit(a);
    try std.testing.expect(try @import("created_table_session.zig").stage(&session, 0, 1, 0, &table));
    session.history_delta_managed = true;
    var managed = try history.History.initV2(&session, .{});
    defer managed.deinit();
    const inherited: cell.Address = .{ .section = 0, .identity = table.identity, .row = 0, .column = 0 };
    var custom = inherited;
    custom.column = 1;
    try expectWire(&session, inherited, null);

    const old_custom = try service.observeInsets(&session, custom);
    var override: cell.Request = .{
        .address = custom,
        .expected_ticket = old_custom.ticket,
        .expected = old_custom.frame,
        .insets = .{ .expected = old_custom.source, .patch = .{ .custom = .{ 9, 8, 7, 6 } } },
    };
    const override_command: history.Command = .{ .kind = .created_cell_properties, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .created_cell_properties = &override };
    try std.testing.expect(try managed.apply(&session, override_command));
    const before = try session.save();
    defer a.free(before);
    const start = managed.revision();

    const observed = try service.observeTableDefaults(&session, 0, table.identity);
    try std.testing.expectEqualDeep([4]u32{ 0, 0, 0, 0 }, observed.margins);
    var request: service.TableDefaultsRequest = .{
        .section = 0,
        .identity = table.identity,
        .expected_ticket = observed.ticket,
        .expected = observed.margins,
        .patch = .{ 4000, null, null, null },
    };
    try std.testing.expectError(error.InvalidCellInsetsInnerBox, managed.apply(&session, tableCommand(&request)));
    try expectSave(&session, before);
    request.expected_ticket = (try service.observeTableDefaults(&session, 0, table.identity)).ticket;
    request.patch = .{ 120, null, 220, null };
    try std.testing.expect(try managed.apply(&session, tableCommand(&request)));
    try std.testing.expectEqual(start + 1, managed.revision());
    try std.testing.expectError(error.StaleMutationEpoch, managed.apply(&session, tableCommand(&request)));

    const defaults = [4]u32{ 120, 0, 220, 0 };
    try expectWire(&session, inherited, defaults);
    try std.testing.expectEqualDeep(defaults, (try service.observeInsets(&session, inherited)).effective);
    try std.testing.expectEqualDeep([4]u32{ 9, 8, 7, 6 }, (try service.observeInsets(&session, custom)).effective);
    const edited = try session.save();
    defer a.free(edited);
    var old = try editor.open(a, before, .{});
    defer old.deinit();
    var fresh = try editor.open(a, edited, .{});
    defer fresh.deinit();
    try std.testing.expectEqual(@as(usize, 0), fresh.sections[0].created_tables.entries.items.len);
    const expected_xml = try std.mem.replaceOwned(u8, a, old.sections[0].tree.source, "<hp:inMargin left=\"0\" right=\"0\" top=\"0\" bottom=\"0\"/>", "<hp:inMargin left=\"120\" right=\"0\" top=\"220\" bottom=\"0\"/>");
    defer a.free(expected_xml);
    try std.testing.expectEqualStrings(expected_xml, fresh.sections[0].tree.source);

    try std.testing.expect(try managed.undo(&session));
    try expectSave(&session, before);
    const undo_observed = try service.observeTableDefaults(&session, 0, table.identity);
    request.expected_ticket = undo_observed.ticket;
    request.expected = undo_observed.margins;
    request.patch = .{ 0, null, null, null };
    try std.testing.expect(!try managed.apply(&session, tableCommand(&request)));
    try std.testing.expect(try managed.redo(&session));
    try expectSave(&session, edited);

    const active_custom = try service.observeInsets(&session, custom);
    override.expected_ticket = active_custom.ticket;
    override.expected = active_custom.frame;
    override.insets = .{ .expected = active_custom.source, .patch = .inherit };
    try std.testing.expect(try managed.apply(&session, override_command));
    const restored_inheritance = try service.observeInsets(&session, custom);
    try std.testing.expectEqualDeep(defaults, restored_inheritance.effective);
    try std.testing.expectEqualDeep([4]u32{ 9, 8, 7, 6 }, restored_inheritance.source.cell);
}
