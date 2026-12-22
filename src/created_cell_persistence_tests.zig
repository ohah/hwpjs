const std = @import("std");
const a = std.testing.allocator;
const model = @import("model/created_table.zig");
const Request = @import("model/created_cell_properties_values.zig").Request;
const Ticket = @import("model/history_mutation_epoch.zig").Ticket;
const h5 = @import("hwp5/edit/style_preservation.zig");
const H5History = @import("hwp5/edit/editor_history.zig").History;
const hx = @import("hwpx/editor_session.zig");
const HxHistory = @import("hwpx/editor_history.zig").History;
fn change(identity: u64, ticket: Ticket) Request {
    var request: Request = .{ .address = .{ .section = 0, .identity = identity, .row = 0, .column = 1 }, .expected_ticket = ticket, .expected = .{ .width = 100, .height = 20 }, .size = .{ .width = 110, .height = 30 }, .appearance = .{ .background = .{ .solid = .{ .color = 0x123456 } } } };
    request.appearance.border.edges[0] = .{ .style = .SOLID, .width_hundredth_mm = 10, .color = 0x234567 };
    return request;
}
fn h5Stage(session: *h5.Session, history: *H5History) !u64 {
    return h5StageWithGrid(session, history, false);
}
fn h5StageWithGrid(session: *h5.Session, history: *H5History, grid: bool) !u64 {
    return h5StageAt(session, history, grid, 16);
}
fn h5StageAt(session: *h5.Session, history: *H5History, grid: bool, unit: u32) !u64 {
    var ids = try session.planTableIdsWithAllocator(a, 4);
    defer ids.deinit(a);
    var table = try model.create(a, ids.identity, ids.instance_id, try @import("model/table_creation_plan.zig").create(2, 2, 200, 20, 4), ids.paragraph_ids, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 0 }, 4);
    defer table.deinit(a);
    table.default_grid = grid;
    _ = try table.replaceText(a, 0, 1, "셀😀", 100);
    try std.testing.expect(try history.apply(session, .{ .stage_table = .{ .section = 0, .paragraph = 0, .unit = unit, .table = &table, .options = @import("new_document/hwp5_profile_test_options.zig").creationOptions() } }));
    return table.identity;
}
fn h5Saved(session: *h5.Session) ![]u8 {
    return (try session.save(a, .{ .allow_stale_layout = true })).bytes;
}
fn h5Raw(saved: []const u8) !void {
    var source = try @import("hwp5/text_source.zig").Source.open(a, saved);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var it = @import("hwp5/record.zig").Iterator.init(raw, .{});
    var cells: usize = 0;
    while (try it.next()) |record| if (record.tag == 72) {
        // Own writer's explicit observed8 prefix, followed by table80 fields.
        try std.testing.expectEqual(@as(usize, 34), record.payload.len);
        const selected = cells == 1;
        try std.testing.expectEqual(@as(u32, if (selected) 110 else 100), std.mem.readInt(u32, record.payload[16..20], .little));
        try std.testing.expectEqual(@as(u32, if (selected) 30 else 20), std.mem.readInt(u32, record.payload[20..24], .little));
        try std.testing.expectEqual(@as(u16, if (selected) 1 else 0), std.mem.readInt(u16, record.payload[32..34], .little));
        cells += 1;
    };
    try std.testing.expectEqual(@as(usize, 4), cells);
    const info = try source.decodeDocInfo(a, 1000000);
    defer a.free(info);
    var resources = @import("hwp5/record.zig").Iterator.init(info, .{});
    var count: usize = 0;
    while (try resources.next()) |record| if (record.tag == 20) {
        count += 1;
        const fill = try @import("hwp5/docinfo/border_fill.zig").BorderFill.parse(record.payload);
        try std.testing.expectEqual(@as(u32, 0x563412), fill.fill.data.known.pattern.?.background);
        try std.testing.expectEqual(@as(u32, 0x674523), fill.borders[0].color);
    };
    try std.testing.expectEqual(@as(usize, 1), count);
}
fn hxStage(session: *hx.Session, history: *HxHistory) !u64 {
    return hxStageWithGrid(session, history, false);
}
fn hxStageWithGrid(session: *hx.Session, history: *HxHistory, grid: bool) !u64 {
    var table = try @import("hwpx/created_table_prepare.zig").prepare(session, 0, 1, 0, 2, 2, 200, 20, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 1 });
    defer table.deinit(a);
    table.default_grid = grid;
    _ = try table.replaceText(a, 0, 1, "셀😀", 100);
    try std.testing.expect(try history.apply(session, .{ .kind = .created_table_stage, .section = 0, .paragraph = 1, .start = 0, .deleted = 0, .inserted = "", .created_table = &table }));
    return table.identity;
}
fn hxRaw(saved: []const u8) !void {
    var reopened = try hx.open(a, saved, .{});
    defer reopened.deinit();
    const tree = &reopened.sections[0].tree;
    const uri = @import("hwpx/document_xml.zig").paragraph_uri;
    var cells: usize = 0;
    var owners: usize = 0;
    var selected_id: ?u32 = null;
    for (tree.elements, 0..) |element, node| {
        if (element.is(uri, "cellSz")) {
            const width = (try tree.attributeValue(a, node, "", "width")).?;
            const height = (try tree.attributeValue(a, node, "", "height")).?;
            try std.testing.expectEqual(@as(u32, if (cells == 1) 110 else 100), try @import("hwpx/table_xml_fields.zig").unsigned(a, width, 4096));
            try std.testing.expectEqual(@as(u32, if (cells == 1) 30 else 20), try @import("hwpx/table_xml_fields.zig").unsigned(a, height, 4096));
            cells += 1;
        }
        if (element.is(uri, "tc")) {
            const id = (try tree.attributeValue(a, node, "", "borderFillIDRef")).?;
            const value = try @import("hwpx/table_xml_fields.zig").unsigned(a, id, 4096);
            try std.testing.expect(if (owners == 1) value != 1 else value == 1);
            if (owners == 1) selected_id = value;
            owners += 1;
        }
    }
    try std.testing.expectEqual(@as(usize, 4), cells);
    try std.testing.expectEqual(@as(usize, 4), owners);
    var document = try @import("hwpx/package.zig").inspectDocument(a, saved, .{});
    defer document.deinit(a);
    var header = try document.readHeaderTree(a, .{});
    defer header.deinit(a);
    var resources: usize = 0;
    for (header.elements) |element| if (element.is(@import("hwpx/document_xml.zig").head_uri, "borderFill")) {
        resources += 1;
    };
    try std.testing.expectEqual(@as(usize, 2), resources);
    const node = try @import("hwpx/border_fill_resource_patch.zig").sourceNode(a, &header, selected_id.?);
    const observed = try @import("hwpx/border_fill_xml_patch.zig").observeSelected(a, &header, node, try @import("hwpx/table_cell_background_session.zig").profile(&reopened), .{ true, false, false, false }, true);
    try std.testing.expectEqual(@as(u32, 0x123456), observed.background.?.solid.color);
    try std.testing.expectEqual(@as(u32, 0x234567), observed.edges[0].color.?);
    try std.testing.expect(std.mem.indexOf(u8, header.sourceOf(node), "#123456") != null);
    try std.testing.expect(std.mem.indexOf(u8, header.sourceOf(node), "#234567") != null);
}
test "created cell persistence H5 own size appearance COW one history save raw fresh reopen undo redo" {
    const input = try @import("new_document/root.zig").hwp5(a);
    defer a.free(input);
    const session = try h5.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    var history = try H5History.initV2(a, session, .{});
    defer history.deinit();
    const id = try h5Stage(session, &history);
    const before = try h5Saved(session);
    defer a.free(before);
    const request = change(id, try session.historyTicket());
    const revision = history.revision();
    try std.testing.expect(try history.apply(session, .{ .edit_created_cell_properties = request }));
    try std.testing.expectEqual(revision + 1, history.revision());
    try std.testing.expectError(error.LayoutReflowRequired, session.save(a, .{}));
    const after = try h5Saved(session);
    defer a.free(after);
    try h5Raw(after);
    const reopened = try h5.Session.open(a, after);
    defer reopened.close();
    try std.testing.expectEqual(@as(usize, 0), try reopened.pendingTableCount(0));
    try std.testing.expect(try history.undo(session));
    const undone = try h5Saved(session);
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, before, undone);
    try std.testing.expect(try history.redo(session));
    const redone = try h5Saved(session);
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, after, redone);
}
test "created cell persistence HX own size appearance COW one history save raw fresh reopen undo redo" {
    const input = try @import("new_document/root.zig").hwpx(a);
    defer a.free(input);
    var session = try hx.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true; // Same protocol setting as official Native WASM open.
    var history = try HxHistory.initV2(&session, .{});
    defer history.deinit();
    const id = try hxStage(&session, &history);
    const before = try session.save();
    defer a.free(before);
    const request = change(id, try session.createdCellPropertiesTicket());
    const revision = history.revision();
    try std.testing.expect(try history.apply(&session, .{ .kind = .created_cell_properties, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .created_cell_properties = &request }));
    try std.testing.expectEqual(revision + 1, history.revision());
    const after = try session.save();
    defer a.free(after);
    try hxRaw(after);
    try std.testing.expect(try history.undo(&session));
    const undone = try session.save();
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, before, undone);
    try std.testing.expect(try history.redo(&session));
    const redone = try session.save();
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, after, redone);
}
test "created cell persistence H5 stale restored frame refuses while valid prior redo and saved bytes remain" {
    const input = try @import("new_document/root.zig").hwp5(a);
    defer a.free(input);
    const session = try h5.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    var history = try H5History.initV2(a, session, .{});
    defer history.deinit();
    const id = try h5Stage(session, &history);
    const request = change(id, try session.historyTicket());
    try std.testing.expect(try history.apply(session, .{ .edit_created_cell_properties = request }));
    const after = try h5Saved(session);
    defer a.free(after);
    try std.testing.expect(try history.undo(session));
    const before = try h5Saved(session);
    defer a.free(before);
    try std.testing.expectError(error.StaleMutationEpoch, history.apply(session, .{ .edit_created_cell_properties = request }));
    const failed = try h5Saved(session);
    defer a.free(failed);
    try std.testing.expectEqualSlices(u8, before, failed);
    try std.testing.expect(try history.redo(session));
    const redone = try h5Saved(session);
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, after, redone);
}
test "created cell persistence HX stale restored frame refuses while valid prior redo and saved bytes remain" {
    const input = try @import("new_document/root.zig").hwpx(a);
    defer a.free(input);
    var session = try hx.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try HxHistory.initV2(&session, .{});
    defer history.deinit();
    const id = try hxStage(&session, &history);
    const request = change(id, try session.createdCellPropertiesTicket());
    try std.testing.expect(try history.apply(&session, .{ .kind = .created_cell_properties, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .created_cell_properties = &request }));
    const after = try session.save();
    defer a.free(after);
    try std.testing.expect(try history.undo(&session));
    const before = try session.save();
    defer a.free(before);
    try std.testing.expectError(error.StaleMutationEpoch, history.apply(&session, .{ .kind = .created_cell_properties, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .created_cell_properties = &request }));
    const failed = try session.save();
    defer a.free(failed);
    try std.testing.expectEqualSlices(u8, before, failed);
    try std.testing.expect(try history.redo(&session));
    const redone = try session.save();
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, after, redone);
}
test "created cell persistence geometry and appearance survive grid address movement without aliasing" {
    var source = try model.create(a, 17, 19, try @import("model/table_creation_plan.zig").create(2, 2, 200, 20, 4), &.{ 1, 2, 3, 4 }, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 1 }, 4);
    defer source.deinit(a);
    const ticket: Ticket = .{ .binding = .{ .document = 1, .generation = 2, .owner = 3 }, .epoch = 4 };
    var prepared = (try @import("model/created_cell_properties_table.zig").prepare(a, &source, 0, ticket, change(17, ticket), 100000)).?;
    defer prepared.deinit(a);
    var edited = try @import("model/created_table_grid.zig").edit(a, &prepared, .{ .insert_column = 1 }, &.{ 5, 6 }, .{ .max_cells = 6, .max_text_bytes = 100000 });
    defer edited.deinit(a);
    try std.testing.expectEqual(@as(u32, 110), (try edited.cell(0, 2)).width);
    try std.testing.expectEqual(@as(u32, 30), (try edited.cell(0, 2)).height);
    try std.testing.expectEqual(@as(u32, 0x123456), edited.cell_properties[2].appearance.background.?.solid.color);
    try std.testing.expectEqual(@as(u32, 100), (try source.cell(0, 1)).width);
}
test "created cell persistence appearance only preserves original uniform grid resize policy" {
    var source = try model.create(a, 17, 19, try @import("model/table_creation_plan.zig").create(2, 2, 200, 20, 4), &.{ 1, 2, 3, 4 }, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 1 }, 4);
    defer source.deinit(a);
    const ticket: Ticket = .{ .binding = .{ .document = 1, .generation = 2, .owner = 3 }, .epoch = 4 };
    var request = change(17, ticket);
    request.size = .{};
    var prepared = (try @import("model/created_cell_properties_table.zig").prepare(a, &source, 0, ticket, request, 100000)).?;
    defer prepared.deinit(a);
    var edited = try @import("model/created_table_grid.zig").edit(a, &prepared, .{ .insert_column = 1 }, &.{ 5, 6 }, .{ .max_cells = 6, .max_text_bytes = 100000 });
    defer edited.deinit(a);
    try std.testing.expectEqual(@as(u32, 200), (try edited.extent()).width);
    for (0..3) |column| try std.testing.expectEqual((try edited.plan.cell(0, @intCast(column))).width, (try edited.cell(0, @intCast(column))).width);
}
test "created cell persistence H5 repeated exact owned property no op keeps revision and full saved bytes" {
    const input = try @import("new_document/root.zig").hwp5(a);
    defer a.free(input);
    const session = try h5.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    var history = try H5History.initV2(a, session, .{});
    defer history.deinit();
    const id = try h5Stage(session, &history);
    const first = change(id, try session.historyTicket());
    try std.testing.expect(try history.apply(session, .{ .edit_created_cell_properties = first }));
    const before = try h5Saved(session);
    defer a.free(before);
    const revision = history.revision();
    var next = change(id, try session.historyTicket());
    next.expected = .{ .width = 110, .height = 30 };
    try std.testing.expect(!try history.apply(session, .{ .edit_created_cell_properties = next }));
    try std.testing.expectEqual(revision, history.revision());
    const after = try h5Saved(session);
    defer a.free(after);
    try std.testing.expectEqualSlices(u8, before, after);
}
test "created cell persistence H5 COW zero resource clone dedup exact limit and one less atomic refusal" {
    const input = try @import("new_document/root.zig").hwp5(a);
    defer a.free(input);
    var source = try @import("hwp5/text_source.zig").Source.open(a, input);
    defer source.deinit();
    const info = try source.decodeDocInfo(a, 1000000);
    defer a.free(info);
    const original = try a.dupe(u8, info);
    defer a.free(original);
    const batch = @import("hwp5/edit/created_cell_resource_batch.zig");
    const requests = [_]batch.Request{ .{ .source_id = 0, .patch = .{ .background = .{ .solid = .{ .color = 0x123456 } } } }, .{ .source_id = 0, .patch = .{ .background = .{ .solid = .{ .color = 0x123456 } } } } };
    const result = try batch.write(a, info, source.header.version(), &requests, 1000000);
    defer a.free(result.bytes);
    defer a.free(result.ids);
    try std.testing.expectEqual(@as(usize, 1), result.border_count);
    try std.testing.expectEqual(@as(u16, 1), result.ids[0]);
    try std.testing.expectEqual(result.ids[0], result.ids[1]);
    const exact = try batch.write(a, info, source.header.version(), &requests, result.bytes.len);
    defer a.free(exact.bytes);
    defer a.free(exact.ids);
    try std.testing.expectEqualSlices(u8, result.bytes, exact.bytes);
    try std.testing.expectError(error.LimitExceeded, batch.write(a, info, source.header.version(), &requests, result.bytes.len - 1));
    try std.testing.expectEqualSlices(u8, original, info);
}
test "created cell persistence HX repeated exact owned property no op keeps revision and full saved bytes" {
    const input = try @import("new_document/root.zig").hwpx(a);
    defer a.free(input);
    var session = try hx.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try HxHistory.initV2(&session, .{});
    defer history.deinit();
    const id = try hxStage(&session, &history);
    const first = change(id, try session.createdCellPropertiesTicket());
    try std.testing.expect(try history.apply(&session, .{ .kind = .created_cell_properties, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .created_cell_properties = &first }));
    const before = try session.save();
    defer a.free(before);
    const revision = history.revision();
    var next = change(id, try session.createdCellPropertiesTicket());
    next.expected = .{ .width = 110, .height = 30 };
    try std.testing.expect(!try history.apply(&session, .{ .kind = .created_cell_properties, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .created_cell_properties = &next }));
    try std.testing.expectEqual(revision, history.revision());
    const after = try session.save();
    defer a.free(after);
    try std.testing.expectEqualSlices(u8, before, after);
}

test "created cell persistence default grid materializes one HWP5 border for all cells" {
    const input = try @import("new_document/root.zig").hwp5(a);
    defer a.free(input);
    const session = try h5.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    var history = try H5History.initV2(a, session, .{});
    defer history.deinit();
    _ = try h5StageWithGrid(session, &history, true);
    const saved = try h5Saved(session);
    defer a.free(saved);
    var source = try @import("hwp5/text_source.zig").Source.open(a, saved);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var it = @import("hwp5/record.zig").Iterator.init(raw, .{});
    var cells: usize = 0;
    while (try it.next()) |record| if (record.tag == 72) {
        try std.testing.expectEqual(@as(u16, 1), std.mem.readInt(u16, record.payload[32..34], .little));
        cells += 1;
    };
    try std.testing.expectEqual(@as(usize, 4), cells);
    const info = try source.decodeDocInfo(a, 1000000);
    defer a.free(info);
    var resources = @import("hwp5/record.zig").Iterator.init(info, .{});
    var count: usize = 0;
    while (try resources.next()) |record| if (record.tag == 20) {
        const fill = try @import("hwp5/docinfo/border_fill.zig").BorderFill.parse(record.payload);
        for (fill.borders[0..4]) |edge| {
            try std.testing.expectEqual(@as(u8, 1), edge.kind);
            try std.testing.expectEqual(@as(u8, 1), edge.width);
        }
        count += 1;
    };
    try std.testing.expectEqual(@as(usize, 1), count);
    try std.testing.expect(try history.undo(session));
    const undone = try h5Saved(session);
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, input, undone);
    try std.testing.expect(try history.redo(session));
    const redone = try h5Saved(session);
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, saved, redone);
}

test "created cell persistence default grid materializes one HWPX border for all cells" {
    const input = try @import("new_document/root.zig").hwpx(a);
    defer a.free(input);
    var session = try hx.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try HxHistory.initV2(&session, .{});
    defer history.deinit();
    _ = try hxStageWithGrid(&session, &history, true);
    const saved = try session.save();
    defer a.free(saved);
    var reopened = try hx.open(a, saved, .{});
    defer reopened.deinit();
    const tree = &reopened.sections[0].tree;
    const uri = @import("hwpx/document_xml.zig").paragraph_uri;
    var identity: ?u32 = null;
    var cells: usize = 0;
    for (tree.elements, 0..) |element, i| {
        if (!element.is(uri, "tc") and !element.is(uri, "tbl")) continue;
        const id = (try @import("hwpx/table_xml_fields.zig").optionalUnsigned(a, tree, i, "borderFillIDRef", 64)).?;
        try std.testing.expect(id != 1);
        if (identity) |expected| try std.testing.expectEqual(expected, id) else identity = id;
        if (element.is(uri, "tc")) cells += 1;
    }
    try std.testing.expectEqual(@as(usize, 4), cells);
    var document = try @import("hwpx/package.zig").inspectDocument(a, saved, .{});
    defer document.deinit(a);
    var header = try document.readHeaderTree(a, .{});
    defer header.deinit(a);
    const node = try @import("hwpx/border_fill_resource_patch.zig").sourceNode(a, &header, identity.?);
    const observed = try @import("hwpx/border_fill_xml_patch.zig").observeSelected(a, &header, node, try @import("hwpx/table_cell_background_session.zig").profile(&reopened), @splat(true), false);
    for (observed.edges) |edge| {
        try std.testing.expectEqual(.SOLID, edge.style.?);
        try std.testing.expectEqual(@as(u16, 12), edge.width_hundredth_mm.?);
    }
    try std.testing.expect(try history.undo(&session));
    const undone = try session.save();
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, input, undone);
    try std.testing.expect(try history.redo(&session));
    const redone = try session.save();
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, saved, redone);
}

test "created cell persistence default grid retains explicit NONE over the effective base" {
    var table = try model.create(a, 1, 2, try @import("model/table_creation_plan.zig").create(1, 1, 100, 20, 1), &.{3}, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 0 }, 1);
    defer table.deinit(a);
    const appearance = @import("model/border_fill_patch.zig");
    const observed: appearance.Value = .{ .edges = @splat(.{ .style = .NONE }) };
    const request: appearance.Patch = .{ .border = .{ .edges = .{ .{ .style = .NONE }, null, null, null } } };
    try std.testing.expect(!appearance.has(table.canonicalCellAppearance(observed, request)));
    table.default_grid = true;
    const override = table.canonicalCellAppearance(observed, request);
    const merged = appearance.merge(table.defaultAppearance(), override);
    try std.testing.expectEqual(.NONE, merged.border.edges[0].?.style.?);
    try std.testing.expectEqual(.SOLID, merged.border.edges[1].?.style.?);
}

fn hxInsetArchives(before: []const u8, after: []const u8) !void {
    var source = try hx.open(a, before, .{});
    defer source.deinit();
    var candidate = try hx.open(a, after, .{});
    defer candidate.deinit();
    const left = &source.sections[0].tree;
    const right = &candidate.sections[0].tree;
    const uri = @import("hwpx/document_xml.zig").paragraph_uri;
    var cells: usize = 0;
    for (left.elements, right.elements, 0..) |old, new, index| {
        if (!old.is(uri, "tc")) continue;
        try std.testing.expect(new.is(uri, "tc"));
        const value = try @import("hwpx/table_display_cell.zig").read(a, right, index);
        if (value.row == 0 and value.column == 1) {
            const owner = try std.mem.replaceOwned(u8, a, left.sourceOf(index), "hasMargin=\"0\"", "hasMargin=\"1\"");
            defer a.free(owner);
            const expected = try std.mem.replaceOwned(u8, a, owner, "<hp:cellMargin left=\"0\" right=\"0\" top=\"0\" bottom=\"0\"/>", "<hp:cellMargin left=\"5\" right=\"6\" top=\"3\" bottom=\"4\"/>");
            defer a.free(expected);
            try std.testing.expectEqualStrings(expected, right.sourceOf(index));
            try std.testing.expectEqualStrings(left.source[0..old.start_tag.start], right.source[0..new.start_tag.start]);
            try std.testing.expectEqualStrings(left.source[old.end..], right.source[new.end..]);
        } else {
            try std.testing.expectEqualStrings(left.sourceOf(index), right.sourceOf(index));
        }
        cells += 1;
    }
    try std.testing.expectEqual(@as(usize, 4), cells);
    const zip = @import("zip/archive.zig");
    var old_zip = try zip.open(a, before, .{});
    defer old_zip.deinit();
    var new_zip = try zip.open(a, after, .{});
    defer new_zip.deinit();
    try std.testing.expectEqual(old_zip.entries.len, new_zip.entries.len);
    for (old_zip.entries, new_zip.entries, 0..) |old, new, index| {
        try std.testing.expectEqualStrings(old.name, new.name);
        if (index != source.sections[0].entry_index) {
            try std.testing.expectEqual(old.method, new.method);
            try std.testing.expectEqualSlices(u8, old.compressed, new.compressed);
        }
    }
}

test "created cell persistence HX insets only selected cell, undo redo and dormant inheritance" {
    const input = try @import("new_document/root.zig").hwpx(a);
    defer a.free(input);
    var session = try hx.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try HxHistory.initV2(&session, .{});
    defer history.deinit();
    const id = try hxStage(&session, &history);
    const address = @import("model/created_cell_properties_values.zig").Address{ .section = 0, .identity = id, .row = 0, .column = 1 };
    const observe = @import("hwpx/created_cell_properties_session.zig").observeInsets;
    const baseline = try observe(&session, address);
    try std.testing.expect(!baseline.source.use_cell);
    try std.testing.expectEqualDeep([4]u32{ 0, 0, 0, 0 }, baseline.effective);
    const before = try session.save();
    defer a.free(before);

    var request: @import("model/created_cell_properties_values.zig").Request = .{
        .address = address,
        .expected_ticket = baseline.ticket,
        .expected = baseline.frame,
        .insets = .{ .expected = baseline.source, .patch = .{ .custom = .{ 5, 6, 3, 4 } } },
    };
    var command: @import("hwpx/editor_history.zig").Command = .{ .kind = .created_cell_properties, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .created_cell_properties = &request };
    const revision = history.revision();
    var same = request;
    same.insets.?.patch = .inherit;
    command.created_cell_properties = &same;
    try std.testing.expect(!try history.apply(&session, command));
    const table = &session.sections[0].created_tables.entries.items[0].table;
    try std.testing.expectError(error.UnsupportedCreatedCellInsets, @import("model/created_cell_properties_table.zig").prepareWithAlignmentBase(a, table, 0, baseline.ticket, request, 1024 * 1024, .top));
    var invalid = request;
    invalid.insets.?.patch = .{ .custom = .{ 50, 50, 0, 0 } };
    command.created_cell_properties = &invalid;
    try std.testing.expectError(error.InvalidCellInsetsInnerBox, history.apply(&session, command));
    invalid.insets.?.patch = .{ .custom = .{ 32768, null, null, null } };
    try std.testing.expectError(error.UnsupportedCellInsets, history.apply(&session, command));
    const unchanged = try session.save();
    defer a.free(unchanged);
    try std.testing.expectEqualSlices(u8, before, unchanged);
    try std.testing.expectEqual(revision, history.revision());

    command.created_cell_properties = &request;
    try std.testing.expect(try history.apply(&session, command));
    try std.testing.expectEqual(revision + 1, history.revision());
    try std.testing.expectError(error.StaleMutationEpoch, history.apply(&session, command));
    const custom = try observe(&session, address);
    try std.testing.expect(custom.source.use_cell);
    try std.testing.expectEqualDeep([4]u32{ 5, 6, 3, 4 }, custom.effective);
    const after = try session.save();
    defer a.free(after);
    try hxInsetArchives(before, after);

    var shrink = request;
    shrink.expected_ticket = custom.ticket;
    shrink.insets = null;
    shrink.size.width = 11;
    command.created_cell_properties = &shrink;
    try std.testing.expectError(error.InvalidCellInsetsInnerBox, history.apply(&session, command));
    const still_after = try session.save();
    defer a.free(still_after);
    try std.testing.expectEqualSlices(u8, after, still_after);
    try std.testing.expectEqual(revision + 1, history.revision());
    command.created_cell_properties = &request;

    try std.testing.expect(try history.undo(&session));
    const undone = try session.save();
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, before, undone);
    try std.testing.expect(try history.redo(&session));
    const redone = try session.save();
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, after, redone);

    const current = try observe(&session, address);
    request.expected_ticket = current.ticket;
    request.insets.?.patch = .inherit;
    try std.testing.expectError(error.StaleCreatedCellInsets, history.apply(&session, command));
    request.insets.?.expected = current.source;
    try std.testing.expect(try history.apply(&session, command));
    const inherited = try observe(&session, address);
    try std.testing.expect(!inherited.source.use_cell);
    try std.testing.expectEqualDeep([4]u32{ 5, 6, 3, 4 }, inherited.source.cell);
    try std.testing.expectEqualDeep([4]u32{ 0, 0, 0, 0 }, inherited.effective);
    const retained = try session.save();
    defer a.free(retained);
    var reopened = try hx.open(a, retained, .{});
    defer reopened.deinit();
    for (reopened.sections[0].tree.elements, 0..) |element, node| {
        if (!element.is(@import("hwpx/document_xml.zig").paragraph_uri, "tc")) continue;
        const value = try @import("hwpx/table_display_cell.zig").read(a, &reopened.sections[0].tree, node);
        if (value.row == 0 and value.column == 1) {
            return;
        }
    }
    return error.MissingCreatedCell;
}

fn h5InsetSection(bytes: []const u8) ![]u8 {
    var source = try @import("hwp5/text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    return source.decodeSection(a, 0);
}

fn expectH5InsetsArchive(before: []const u8, after: []const u8, own: bool) !void {
    const original = try h5InsetSection(before);
    defer a.free(original);
    const actual = try h5InsetSection(after);
    defer a.free(actual);
    const expected = try a.dupe(u8, original);
    defer a.free(expected);
    var iter = @import("hwp5/record.zig").Iterator.init(original, .{});
    var cells: usize = 0;
    while (try iter.next()) |record| if (record.tag == 72) {
        try std.testing.expectEqual(@as(usize, 34), record.payload.len);
        if (cells == 1) {
            const selected = @intFromPtr(record.payload.ptr) - @intFromPtr(original.ptr);
            if (own) std.mem.writeInt(u32, expected[selected + 4 ..][0..4], 1 << 16, .little);
            for ([_]i16{ 5, 6, 3, 4 }, 0..) |side, axis|
                std.mem.writeInt(i16, expected[selected + 24 + axis * 2 ..][0..2], side, .little);
        }
        cells += 1;
    };
    try std.testing.expectEqual(@as(usize, 4), cells);
    try std.testing.expectEqualSlices(u8, expected, actual);
    const cfb = @import("hwp5/text_source.zig").Source;
    var old_file = try cfb.open(a, before);
    defer old_file.deinit();
    var new_file = try cfb.open(a, after);
    defer new_file.deinit();
    var old_count: usize = 0;
    var new_count: usize = 0;
    for (new_file.file.entries) |entry| new_count += @intFromBool(entry.kind != 0);
    for (old_file.file.entries, 0..) |entry, index| {
        if (entry.kind == 0) continue;
        old_count += 1;
        const path = try old_file.file.rootRelativePath(index);
        const other = new_file.file.entries[(try new_file.file.findExact(path)).?];
        try std.testing.expectEqual(entry.kind, other.kind);
        if (entry.kind == 2 and !std.mem.eql(u8, path, "/BodyText/Section0"))
            try std.testing.expectEqualSlices(u8, entry.content, other.content);
    }
    try std.testing.expectEqual(old_count, new_count);
}

test "created cell persistence H5 insets only selected list bytes preserve peers and undo redo" {
    const input = try @import("new_document/root.zig").hwp5(a);
    defer a.free(input);
    const session = try h5.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    var history = try H5History.initV2(a, session, .{});
    defer history.deinit();
    const identity = try h5Stage(session, &history);
    try std.testing.expect(session.supportsHwp5CreatedCellInsets());
    const address: @import("model/created_cell_properties_values.zig").Address = .{ .section = 0, .identity = identity, .row = 0, .column = 1 };
    const baseline = try session.hwp5CreatedCellInsets(address);
    try std.testing.expect(!baseline.source.use_cell);
    try std.testing.expectEqualDeep([4]u32{ 0, 0, 0, 0 }, baseline.effective);
    const before = try h5Saved(session);
    defer a.free(before);
    var request: Request = .{
        .address = address,
        .expected_ticket = baseline.ticket,
        .expected = baseline.frame,
        .insets = .{ .expected = baseline.source, .patch = .{ .custom = .{ 5, 6, 3, 4 } } },
    };
    try std.testing.expectError(error.HistoryProtocol2Required, session.apply(.{ .edit_created_cell_properties = request }));
    const revision = history.revision();
    var invalid = request;
    invalid.insets.?.patch = .{ .custom = .{ 50, 50, 0, 0 } };
    try std.testing.expectError(error.InvalidCellInsetsInnerBox, history.apply(session, .{ .edit_created_cell_properties = invalid }));
    const unchanged = try h5Saved(session);
    defer a.free(unchanged);
    try std.testing.expectEqualSlices(u8, before, unchanged);
    try std.testing.expectEqual(revision, history.revision());
    request.expected_ticket = try session.historyTicket();
    try std.testing.expect(try history.apply(session, .{ .edit_created_cell_properties = request }));
    try std.testing.expectEqual(revision + 1, history.revision());
    try std.testing.expectError(error.StaleMutationEpoch, history.apply(session, .{ .edit_created_cell_properties = request }));
    const custom = try session.hwp5CreatedCellInsets(address);
    try std.testing.expect(custom.source.use_cell);
    try std.testing.expectEqualDeep([4]u32{ 5, 6, 3, 4 }, custom.effective);
    const json = try session.hwp5CreatedCellInsetsProjection(a);
    defer a.free(json);
    const projection = try std.json.parseFromSlice(std.json.Value, a, json, .{});
    defer projection.deinit();
    const rows = projection.value.object.get("insets").?.array.items;
    try std.testing.expectEqual(@as(usize, 4), rows.len);
    try std.testing.expect(rows[1].object.get("source").?.object.get("use_cell").?.bool);
    try std.testing.expect(!rows[0].object.get("source").?.object.get("use_cell").?.bool);
    const after = try h5Saved(session);
    defer a.free(after);
    try expectH5InsetsArchive(before, after, true);
    try std.testing.expect(try history.undo(session));
    const undone = try h5Saved(session);
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, before, undone);
    try std.testing.expect(try history.redo(session));
    const redone = try h5Saved(session);
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, after, redone);

    const current = try session.hwp5CreatedCellInsets(address);
    request.expected_ticket = current.ticket;
    request.insets = .{ .expected = current.source, .patch = .inherit };
    try std.testing.expect(try history.apply(session, .{ .edit_created_cell_properties = request }));
    const inherited = try session.hwp5CreatedCellInsets(address);
    try std.testing.expect(!inherited.source.use_cell);
    try std.testing.expectEqualDeep([4]u32{ 5, 6, 3, 4 }, inherited.source.cell);
    try std.testing.expectEqualDeep([4]u32{ 0, 0, 0, 0 }, inherited.effective);
    const stored = try h5Saved(session);
    defer a.free(stored);
    try expectH5InsetsArchive(before, stored, false);
}

test "created cell persistence H5 insets on a table inserted into the public 5.1.0.1 fixture" {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/charstyle.hwp", a, .limited(4_000_000));
    defer a.free(input);
    var source = try @import("hwp5/text_source.zig").Source.open(a, input);
    defer source.deinit();
    try std.testing.expectEqual(@as(u32, 0x05010001), source.header.version().raw);

    const session = try h5.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    var history = try H5History.initV2(a, session, .{});
    defer history.deinit();
    const text = try session.copyText(a, 0, 0);
    defer a.free(text);
    try std.testing.expectEqual(@as(u16, 13), std.mem.readInt(u16, text[text.len - 2 ..][0..2], .little));
    const identity = try h5StageAt(session, &history, true, @intCast(text.len / 2 - 1));
    const before = try h5Saved(session);
    defer a.free(before);
    const address: @import("model/created_cell_properties_values.zig").Address = .{ .section = 0, .identity = identity, .row = 0, .column = 1 };
    const baseline = try session.hwp5CreatedCellInsets(address);
    try std.testing.expect(!baseline.source.use_cell);
    try std.testing.expectEqualDeep([4]u32{ 0, 0, 0, 0 }, baseline.effective);
    const request: Request = .{
        .address = address,
        .expected_ticket = baseline.ticket,
        .expected = baseline.frame,
        .insets = .{ .expected = baseline.source, .patch = .{ .custom = .{ 5, 6, 3, 4 } } },
    };
    try std.testing.expect(try history.apply(session, .{ .edit_created_cell_properties = request }));
    const after = try h5Saved(session);
    defer a.free(after);
    try expectH5InsetsArchive(before, after, true);
    try std.testing.expectError(error.StaleMutationEpoch, history.apply(session, .{ .edit_created_cell_properties = request }));
    try std.testing.expect(try history.undo(session));
    const undone = try h5Saved(session);
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, before, undone);
    try std.testing.expect(try history.redo(session));
    const redone = try h5Saved(session);
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, after, redone);
}

test "created cell persistence H5 insets profile rejects unproved layout and version" {
    const profile = @import("hwp5/edit/created_cell_insets_profile.zig");
    var options = @import("new_document/hwp5_profile_test_options.zig").creationOptions();
    try std.testing.expect(profile.supports(.{ .raw = 0x05000300 }, options));
    try std.testing.expect(!profile.supports(.{ .raw = 0x05000302 }, options));
    try std.testing.expect(profile.supports(.{ .raw = 0x05010001 }, options));
    try std.testing.expect(!profile.supports(.{ .raw = 0x05010000 }, options));
    try std.testing.expect(!profile.supports(.{ .raw = 0x05010002 }, options));
    options.table.margins[0] = 1;
    try std.testing.expect(!profile.supports(.{ .raw = 0x05000300 }, options));
    options.table.margins[0] = 0;
    options.cell.attributes = 1 << 17;
    try std.testing.expect(!profile.supports(.{ .raw = 0x05000300 }, options));
    options.cell.attributes = 0;
    options.cell.layout = .spec6;
    options.cell.unknown = null;
    try std.testing.expect(!profile.supports(.{ .raw = 0x05000300 }, options));
}

fn expectH5CreatedDiagonalArchive(before: []const u8, after: []const u8, grid: bool) !void {
    const original = try h5InsetSection(before);
    defer a.free(original);
    const actual = try h5InsetSection(after);
    defer a.free(actual);
    const expected = try a.dupe(u8, original);
    defer a.free(expected);
    const resource_id: u16 = if (grid) 2 else 1;
    var iter = @import("hwp5/record.zig").Iterator.init(original, .{});
    var cells: usize = 0;
    while (try iter.next()) |record| if (record.tag == 72) {
        try std.testing.expectEqual(@as(usize, 34), record.payload.len);
        try std.testing.expectEqual(@as(u16, if (grid) 1 else 0), std.mem.readInt(u16, record.payload[32..34], .little));
        if (cells == 1) {
            const offset = @intFromPtr(record.payload.ptr) - @intFromPtr(original.ptr);
            std.mem.writeInt(u16, expected[offset + 32 ..][0..2], resource_id, .little);
        }
        cells += 1;
    };
    try std.testing.expectEqual(@as(usize, 4), cells);
    try std.testing.expectEqualSlices(u8, expected, actual);

    const source_type = @import("hwp5/text_source.zig").Source;
    var source = try source_type.open(a, after);
    defer source.deinit();
    var old_source = try source_type.open(a, before);
    defer old_source.deinit();
    const info = try source.decodeDocInfo(a, 1000000);
    defer a.free(info);
    const old_info = try old_source.decodeDocInfo(a, 1000000);
    defer a.free(old_info);
    var old_resources = try @import("hwp5/edit/cell_background_write.zig").resourceIndex(a, old_info, old_source.header.version(), 1000000);
    defer old_resources.deinit(a);
    var resources = try @import("hwp5/edit/cell_background_write.zig").resourceIndex(a, info, source.header.version(), 1000000);
    defer resources.deinit(a);
    try std.testing.expectEqual(old_resources.resources.len + 1, resources.resources.len);
    const empty: [40]u8 = @splat(0);
    var payload = empty;
    if (grid) {
        const base = (try old_resources.resource(1)).payload;
        try std.testing.expectEqualSlices(u8, base, (try resources.resource(1)).payload);
        try std.testing.expectEqual(payload.len, base.len);
        @memcpy(&payload, base);
    }
    // Straight cross direction bits, fifth SOLID stroke, 0.20mm, RGB 0x123456.
    std.mem.writeInt(u16, payload[0..2], 0x0048, .little);
    payload[26] = 1;
    payload[27] = 3;
    std.mem.writeInt(u32, payload[28..32], 0x563412, .little);
    try std.testing.expectEqualSlices(u8, &payload, (try resources.resource(resource_id)).payload);
}

test "created cell persistence H5 diagonal owns one selected resource and exact history" {
    const input = try @import("new_document/root.zig").hwp5(a);
    defer a.free(input);
    for ([_]bool{ false, true }) |grid| {
        const session = try h5.Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        var history = try H5History.initV2(a, session, .{});
        defer history.deinit();
        const id = try h5StageWithGrid(session, &history, grid);
        const before = try h5Saved(session);
        defer a.free(before);
        const revision = history.revision();
        var intent: Request = .{
            .address = .{ .section = 0, .identity = id, .row = 0, .column = 1 },
            .expected_ticket = try session.historyTicket(),
            .expected = .{ .width = 100, .height = 20 },
            .appearance = .{ .diagonal = .{ .directions = .cross } },
        };
        try std.testing.expectError(error.IncompleteCellDiagonalStroke, history.apply(session, .{ .edit_created_cell_properties = intent }));
        try std.testing.expectEqual(revision, history.revision());
        const unaffected = try h5Saved(session);
        defer a.free(unaffected);
        try std.testing.expectEqualSlices(u8, before, unaffected);

        intent.expected_ticket = try session.historyTicket();
        intent.appearance.diagonal.?.stroke = .{ .style = .SOLID, .width_hundredth_mm = 20, .color = 0x123456 };
        try std.testing.expect(try history.apply(session, .{ .edit_created_cell_properties = intent }));
        try std.testing.expectEqual(revision + 1, history.revision());
        const after = try h5Saved(session);
        defer a.free(after);
        try expectH5CreatedDiagonalArchive(before, after, grid);
        try std.testing.expectError(error.StaleMutationEpoch, history.apply(session, .{ .edit_created_cell_properties = intent }));
        intent.expected_ticket = try session.historyTicket();
        try std.testing.expect(!try history.apply(session, .{ .edit_created_cell_properties = intent }));
        try std.testing.expectEqual(revision + 1, history.revision());

        try std.testing.expect(try history.undo(session));
        const undone = try h5Saved(session);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);
        try std.testing.expect(try history.redo(session));
        const redone = try h5Saved(session);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, after, redone);
        const reopened = try h5.Session.open(a, after);
        defer reopened.close();
        const saved = try h5Saved(reopened);
        defer a.free(saved);
        try std.testing.expectEqualSlices(u8, after, saved);
    }
}

test "created cell persistence H5 table defaults preserve custom and dormant LIST bytes" {
    const input = try @import("new_document/root.zig").hwp5(a);
    defer a.free(input);
    const session = try h5.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    var history = try H5History.initV2(a, session, .{});
    defer history.deinit();
    const identity = try h5Stage(session, &history);
    const Address = @import("model/created_cell_properties_values.zig").Address;
    const inherited: Address = .{ .section = 0, .identity = identity, .row = 0, .column = 0 };
    const custom: Address = .{ .section = 0, .identity = identity, .row = 0, .column = 1 };
    const override = try session.hwp5CreatedCellInsets(custom);
    try std.testing.expect(try history.apply(session, .{ .edit_created_cell_properties = .{
        .address = custom,
        .expected_ticket = override.ticket,
        .expected = override.frame,
        .insets = .{ .expected = override.source, .patch = .{ .custom = .{ 5, 6, 3, 4 } } },
    } }));
    const address: h5.Session.CreatedTableDefaultInsetsAddress = .{ .section = 0, .identity = identity };
    const before = try session.hwp5CreatedTableDefaultInsets(address);
    try std.testing.expectEqualDeep([4]u32{ 0, 0, 0, 0 }, before.margins);
    const saved_before = try h5Saved(session);
    defer a.free(saved_before);
    var request: h5.Session.CreatedTableDefaultInsetsRequest = .{
        .address = address,
        .expected_ticket = before.ticket,
        .expected = before.margins,
        .patch = .{ 5000, null, 2, null },
    };
    try std.testing.expectError(error.HistoryProtocol2Required, session.apply(.{ .set_created_table_default_insets = request }));
    const revision = history.revision();
    try std.testing.expectError(error.InvalidCellInsetsInnerBox, history.apply(session, .{ .set_created_table_default_insets = request }));
    try std.testing.expectEqual(revision, history.revision());

    request.expected_ticket = try session.historyTicket();
    request.patch[0] = 5;
    try std.testing.expect(try history.apply(session, .{ .set_created_table_default_insets = request }));
    try std.testing.expectEqual(revision + 1, history.revision());
    try std.testing.expectError(error.StaleMutationEpoch, history.apply(session, .{ .set_created_table_default_insets = request }));
    const live = try session.hwp5CreatedCellInsets(inherited);
    try std.testing.expect(!live.source.use_cell);
    try std.testing.expectEqualDeep([4]u32{ 0, 0, 0, 0 }, live.source.cell);
    try std.testing.expectEqualDeep([4]u32{ 5, 0, 2, 0 }, live.effective);
    try std.testing.expectEqualDeep(live.effective, live.table_defaults);
    const retained = try session.hwp5CreatedCellInsets(custom);
    try std.testing.expect(retained.source.use_cell);
    try std.testing.expectEqualDeep([4]u32{ 5, 6, 3, 4 }, retained.effective);

    const saved_after = try h5Saved(session);
    defer a.free(saved_after);
    const old_section = try h5InsetSection(saved_before);
    defer a.free(old_section);
    const new_section = try h5InsetSection(saved_after);
    defer a.free(new_section);
    var records = @import("hwp5/record.zig").Iterator.init(old_section, .{});
    var table_offset: ?usize = null;
    while (try records.next()) |record| {
        if (record.tag != 77) continue;
        try std.testing.expect(table_offset == null);
        table_offset = @intFromPtr(record.payload.ptr) - @intFromPtr(old_section.ptr);
    }
    const offset = table_offset orelse return error.MissingTestTable;
    std.mem.writeInt(i16, old_section[offset + 10 ..][0..2], 5, .little);
    std.mem.writeInt(i16, old_section[offset + 14 ..][0..2], 2, .little);
    try std.testing.expectEqualSlices(u8, old_section, new_section);

    const json = try session.hwp5CreatedCellInsetsProjection(a);
    defer a.free(json);
    const projection = try std.json.parseFromSlice(std.json.Value, a, json, .{});
    defer projection.deinit();
    const rows = projection.value.object.get("insets").?.array.items;
    try std.testing.expectEqual(@as(usize, 4), rows.len);
    try std.testing.expectEqual(@as(i64, 5), rows[0].object.get("table_defaults").?.array.items[0].integer);

    const fresh = try session.hwp5CreatedTableDefaultInsets(address);
    request.expected_ticket = fresh.ticket;
    request.expected = fresh.margins;
    try std.testing.expect(!try history.apply(session, .{ .set_created_table_default_insets = request }));
    try std.testing.expectEqual(revision + 1, history.revision());
    try std.testing.expect(try history.undo(session));
    const undone = try h5Saved(session);
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, saved_before, undone);
    try std.testing.expect(try history.redo(session));
    const redone = try h5Saved(session);
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, saved_after, redone);
    const reopened = try h5.Session.open(a, saved_after);
    defer reopened.close();
    const layouts = try reopened.cellLayoutSources(a, 0);
    defer a.free(layouts);
    try std.testing.expectEqual(@as(usize, 4), layouts.len);
    try std.testing.expect(!layouts[0].has_margin);
    try std.testing.expect(layouts[1].has_margin);
}
