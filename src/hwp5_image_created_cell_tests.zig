const std = @import("std");
const t = std.testing;
const a = t.allocator;
const edit = @import("hwp5/edit/style_preservation.zig");
const History = @import("hwp5/edit/editor_history.zig").History;
const Request = @import("hwp5/edit/image_created_cell.zig").Request;
const png = @embedFile("testing/fixtures/image-source-crop/own-quadrants.png");
const jpeg = @embedFile("testing/fixtures/image-source-crop/own-quadrants.jpg");

fn verify(s: *edit.Session, request: Request) !void {
    const refs = try s.currentParagraphReferences(a, 0, 10);
    defer a.free(refs);
    try t.expectEqual(@as(usize, 5), refs.len);
    for (refs) |ref| try t.expect(ref == .source);
    const before = request.expected_text_utf16le;
    const peer = try s.copyText(a, 0, 1);
    defer a.free(peer);
    try t.expectEqualSlices(u8, before, peer);
    const got = try s.copyText(a, 0, 2);
    defer a.free(got);
    const at = request.unit * 2;
    try t.expectEqual(before.len + 16, got.len);
    try t.expectEqualSlices(u8, before[0..at], got[0..at]);
    const witness = try @import("hwp5/body/object_anchor_write.zig").create(@import("hwp5/body/control_rules.zig").drawing_id);
    try t.expectEqualSlices(u8, &witness, got[at..][0..16]);
    try t.expectEqualSlices(u8, before[at..], got[at + 16 ..]);
    const pictures = try s.pictureSources(a, 0, .base73);
    defer a.free(pictures);
    try t.expectEqual(@as(usize, 1), pictures.len);
    try t.expectEqual(@as(usize, 19), pictures[0].owner_node);
    const bytes = try s.binaryResource(a, pictures[0].bin_data_id, 1048576);
    defer a.free(bytes);
    try t.expectEqualSlices(u8, request.image, bytes);
}

test "live image H5 generated cell resolves identical neighbors through table records in one history edge" {
    const source = try @import("new_document/root.zig").hwp5(a);
    defer a.free(source);
    for ([_][]const u8{ png, jpeg }, [_]u32{ 3, 4 }) |image, unit| {
        const s = try edit.Session.open(a, source);
        defer s.close();
        s.enableHistoryDelta();
        var ids = try s.planTableIdsWithAllocator(a, 4);
        defer ids.deinit(a);
        const plan = try @import("model/table_creation_plan.zig").create(2, 2, 20000, 5400, 4);
        var table = try @import("model/created_table.zig").create(a, ids.identity, ids.instance_id, plan, ids.paragraph_ids, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 0 }, 4);
        defer table.deinit(a);
        table.default_grid = unit == 4;
        for (0..2) |column| _ = try table.replaceText(a, 0, @intCast(column), "앞😀\n뒤", 100);
        var history = try History.initV2(a, s, .{});
        defer history.deinit();
        try t.expect(try history.apply(s, .{ .stage_table = .{ .section = 0, .paragraph = 0, .unit = 16, .table = &table, .options = @import("new_document/hwp5_profile_test_options.zig").creationOptions() } }));
        const point = @import("hwp5/edit/created_cell_text.zig").Point{ .section = 0, .table = table.identity, .row = 0, .column = 1 };
        const text = try s.copyCurrentParagraphTextUtf16(a, 0, .{ .created_cell = point });
        defer a.free(text);
        const request: Request = .{ .point = point, .unit = unit, .binding = try s.historyTicket(), .expected_text_utf16le = text, .box = .{ .width = 2400, .height = 1200 }, .image = image };
        var bad = request;
        bad.point.table += 1;
        try t.expectError(error.InvalidCreatedTableIdentity, history.apply(s, .{ .insert_created_cell_image = bad }));
        bad = request;
        bad.expected_text_utf16le = "\r\x00";
        try t.expectError(error.SourceBindingMismatch, history.apply(s, .{ .insert_created_cell_image = bad }));
        bad = request;
        bad.box.width = 10001;
        try t.expectError(error.InvalidPictureInsertionSize, history.apply(s, .{ .insert_created_cell_image = bad }));
        try t.expectEqual(@as(u32, 1), history.revision());
        try t.expect(try history.apply(s, .{ .insert_created_cell_image = request }));
        try t.expectEqual(@as(u32, 2), history.revision());
        try verify(s, request);
        const saved = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved.bytes);
        const fresh = try edit.Session.open(a, saved.bytes);
        defer fresh.close();
        try verify(fresh, request);
        const count: usize = if (table.default_grid) 1 else 0;
        try t.expectEqual(count, fresh.createdTableResources().border_count);
        try t.expectEqual(count, s.createdTableResources().border_count);
        try t.expect(try history.undo(s));
        const restored = try s.copyCreatedCellUtf8(a, point);
        defer a.free(restored);
        try t.expectEqualStrings("앞😀\n뒤", restored);
        try t.expectError(error.StaleMutationEpoch, history.apply(s, .{ .insert_created_cell_image = request }));
        try t.expect(try history.redo(s));
        const redone = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(redone.bytes);
        try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
    }
}
