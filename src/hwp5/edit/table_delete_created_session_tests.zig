const std = @import("std");
const a = std.testing.allocator;
const Session = @import("style_preservation.zig").Session;
const History = @import("editor_history.zig").History;
const values = @import("created_table_values.zig");
const model = @import("../../model/created_table.zig");
const fixture_options = @import("../../new_document/hwp5_profile_test_options.zig");

fn stage(session: *Session, history: *History, text: []const u8, attributes: u32) !u64 {
    var ids = try session.planTableIdsWithAllocator(a, 1);
    defer ids.deinit(a);
    var table = try model.create(a, ids.identity, ids.instance_id, try @import("../../model/table_creation_plan.zig").create(1, 1, 7200, 1800, 1), ids.paragraph_ids, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 0 }, 1);
    defer table.deinit(a);
    _ = try table.replaceText(a, 0, 0, text, 1024);
    var options = fixture_options.creationOptions();
    options.cell.attributes = attributes;
    try std.testing.expect(try history.apply(session, .{ .stage_table = .{
        .section = 0,
        .paragraph = 0,
        .unit = 16,
        .table = &table,
        .options = options,
    } }));
    return ids.identity;
}

fn save(session: *Session) ![]u8 {
    return (try session.save(a, .{ .allow_stale_layout = true })).bytes;
}

fn expectSaved(session: *Session, expected: []const u8) !void {
    const actual = try save(session);
    defer a.free(actual);
    try std.testing.expectEqualSlices(u8, expected, actual);
}

fn tableBytes(input: []const u8, instance: u32) ![]u8 {
    var source = try @import("../text_source.zig").Source.open(a, input);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var tree = try @import("source_tree.zig").parse(a, raw, source.header.version(), .{});
    defer tree.deinit(a);
    const common = @import("../body/object_common.zig");
    const table_id = @import("../body/control_rules.zig").table_id;
    for (tree.nodes) |node| {
        if (node.record.value != .control_header or node.record.value.control_header.id != table_id) continue;
        if ((try common.parseControl(node.record.value.control_header)).instance_id != instance) continue;
        const stop = if (node.subtree_end == tree.nodes.len) raw.len else tree.nodes[node.subtree_end].record.framing.offset;
        return a.dupe(u8, raw[node.record.framing.offset..stop]);
    }
    return error.MissingTestTable;
}

test "live HWP5 generated table deletion preserves peer bytes and rejects stale ABA and foreign receipts" {
    const input = try @import("../../new_document/root.zig").hwp5(a);
    defer a.free(input);
    const session = try Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    const removed = try stage(session, &history, "지울 표", 0);
    const peer = try stage(session, &history, "다른 표😀", 0);
    const before = try save(session);
    defer a.free(before);
    const receipt = try session.observeCreatedTableDeletion(a, 0, removed);
    const peer_identity = (try session.observeCreatedTableDeletion(a, 0, peer)).target.instance_id;
    const original_peer = try tableBytes(before, peer_identity);
    defer a.free(original_peer);
    try std.testing.expectError(error.InvalidCreatedTableIdentity, session.observeCreatedTableDeletion(a, 0, 0));
    try std.testing.expectError(error.HistoryProtocol2Required, session.apply(.{ .delete_created_table = receipt }));
    var forged = receipt;
    forged.target.anchor.unit += 1;
    try std.testing.expectError(error.SourceBindingMismatch, history.apply(session, .{ .delete_created_table = forged }));
    try std.testing.expectEqual(@as(u32, 2), history.revision());
    try expectSaved(session, before);

    try std.testing.expect(try history.apply(session, .{ .delete_created_table = receipt }));
    try std.testing.expectEqual(@as(u32, 3), history.revision());
    try std.testing.expectEqual(@as(usize, 1), try session.pendingTableCount(0));
    try std.testing.expectError(error.InvalidCreatedTableIdentity, session.observeCreatedTableDeletion(a, 0, removed));
    try std.testing.expectError(error.StaleMutationEpoch, history.apply(session, .{ .delete_created_table = receipt }));
    const after = try save(session);
    defer a.free(after);
    const actual_peer = try tableBytes(after, peer_identity);
    defer a.free(actual_peer);
    try std.testing.expectEqualSlices(u8, original_peer, actual_peer);
    try std.testing.expectError(error.MissingTestTable, tableBytes(after, receipt.target.instance_id));
    const reopened = try Session.open(a, after);
    defer reopened.close();
    reopened.enableHistoryDelta();
    try std.testing.expectEqual(@as(usize, 0), try reopened.pendingTableCount(0));
    try std.testing.expectError(error.InvalidCreatedTableIdentity, reopened.observeCreatedTableDeletion(a, 0, peer));
    const bindings = try reopened.tableBindings(a, 0);
    defer a.free(bindings);
    try std.testing.expectEqual(@as(usize, 1), bindings.len);
    try expectSaved(reopened, after);

    try std.testing.expect(try history.undo(session));
    try expectSaved(session, before);
    try std.testing.expectEqualDeep(receipt.target, (try session.observeCreatedTableDeletion(a, 0, removed)).target);
    try std.testing.expectError(error.StaleMutationEpoch, history.apply(session, .{ .delete_created_table = receipt }));
    try std.testing.expect(try history.redo(session));
    try expectSaved(session, after);

    const foreign = try Session.open(a, input);
    defer foreign.close();
    foreign.enableHistoryDelta();
    var foreign_history = try History.initV2(a, foreign, .{});
    defer foreign_history.deinit();
    try std.testing.expectError(error.SourceBindingMismatch, foreign_history.apply(foreign, .{ .delete_created_table = receipt }));
}

test "live HWP5 generated table deletion refuses protected and dependent owners" {
    const input = try @import("../../new_document/root.zig").hwp5(a);
    defer a.free(input);
    const session = try Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    const protected = try stage(session, &history, "보호 셀", 1 << 17);
    try std.testing.expectError(error.ProtectedTableDeletionTarget, session.observeCreatedTableDeletion(a, 0, protected));

    const plan = try @import("../../model/table_creation_plan.zig").create(1, 1, 7200, 1800, 1);
    const resources: model.Resources = .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 0 };
    var target = try model.create(a, 10, 11, plan, &.{12}, resources, 1);
    defer target.deinit(a);
    var peer = try model.create(a, 20, 21, plan, &.{22}, resources, 1);
    defer peer.deinit(a);
    var entries = [_]values.Entry{
        .{ .anchor = .{ .host = .{ .original_node = 12 }, .unit = 0 }, .value = .{ .table = target, .options = fixture_options.creationOptions() } },
        .{ .anchor = .{ .host = .{ .generated_instance = 12 }, .unit = 0 }, .value = .{ .table = peer, .options = fixture_options.creationOptions() } },
    };
    const parts = [_]values.Values{ .{ .entries = entries[0..1] }, .{ .entries = entries[1..2] } };
    const document = @import("../../model/document.zig");
    var sections = [_]document.Section{
        .{ .paragraphs = &.{}, .source_record_count = 0 },
        .{ .paragraphs = &.{}, .source_record_count = 0 },
    };
    const doc: document.Document = .{ .format = .hwp5, .sections = &sections };
    const deletion = @import("table_delete_created_session.zig");
    try std.testing.expectError(error.UnsupportedTableDeletionReference, deletion.validateDependencies(a, &doc, &parts, 0, 0));
    entries[1].anchor.host = .{ .original_node = 12 };
    try deletion.validateDependencies(a, &doc, &parts, 0, 0);
}
