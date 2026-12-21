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

test "live image H5 5.1 existing body keeps section prefix, optional page numbering and unrelated line records" {
    inline for (.{ "charstyle.hwp", "strikethrough.hwp", "page.hwp", "headerfooter.hwp" }) |name| {
        try existingBody("apps/docs/docs/public/editor/fixtures/" ++ name);
    }
}

fn existingBody(path: []const u8) !void {
    const source = try std.Io.Dir.cwd().readFileAlloc(t.io, path, a, .limited(2 * 1024 * 1024));
    defer a.free(source);
    const s = try edit.Session.open(a, source);
    defer s.close();
    s.enableHistoryDelta();
    var ids = try s.planTableIdsWithAllocator(a, 4);
    defer ids.deinit(a);
    const plan = try @import("model/table_creation_plan.zig").create(2, 2, 20000, 5400, 4);
    var table = try @import("model/created_table.zig").create(a, ids.identity, ids.instance_id, plan, ids.paragraph_ids, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 0 }, 4);
    defer table.deinit(a);
    var history = try History.initV2(a, s, .{});
    defer history.deinit();
    const body = try s.copyText(a, 0, 0);
    defer a.free(body);
    const at: u32 = @intCast(body.len / 2 - 1);
    try t.expect(try history.apply(s, .{ .stage_table = .{ .section = 0, .paragraph = 0, .unit = at, .table = &table, .options = @import("new_document/hwp5_profile_test_options.zig").creationOptions() } }));
    const before = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(before.bytes);
    const point = @import("hwp5/edit/created_cell_text.zig").Point{ .section = 0, .table = table.identity, .row = 0, .column = 1 };
    const text = try s.copyCurrentParagraphTextUtf16(a, 0, .{ .created_cell = point });
    defer a.free(text);
    const request: Request = .{ .point = point, .unit = 0, .binding = try s.historyTicket(), .expected_text_utf16le = text, .box = .{ .width = 2400, .height = 1200 }, .image = png };
    try t.expect(try history.apply(s, .{ .insert_created_cell_image = request }));
    const saved = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    const fresh = try edit.Session.open(a, saved.bytes);
    defer fresh.close();
    const pictures = try fresh.pictureSources(a, 0, .base73);
    defer a.free(pictures);
    try t.expectEqual(@as(usize, 1), pictures.len);
    const paragraph = try fresh.paragraph(0, 2);
    const owner = paragraph.source_node.?;
    fresh.enableHistoryDelta();
    const more = try @import("hwp5/edit/history_v2.zig").History.create(a, fresh, .{});
    defer more.deinit();
    const selector: @import("hwp5/edit/picture_crop.zig").Selector = .{ .section = 0, .picture_node = @intCast(pictures[0].picture_node) };
    const crop = try fresh.pictureCrop(selector);
    try t.expect(try more.applyBatch(fresh, &.{.{ .set_picture_crop = .{ .before = crop, .rect = .{ .left = 37, .top = 51, .right = 2337, .bottom = 2113 } } }}));
    const target = try fresh.hwp5PictureDeletionTarget(a, 0, selector.picture_node);
    try t.expect(try more.applyBatch(fresh, &.{.{ .delete_picture = target }}));
    const remaining = try fresh.pictureSources(a, 0, .base73);
    defer a.free(remaining);
    try t.expectEqual(@as(usize, 0), remaining.len);
    try t.expect(try more.undo(fresh));
    try t.expectEqual(@as(i32, 37), (try fresh.pictureCrop(selector)).rect.left);
    const Source = @import("hwp5/text_source.zig").Source;
    var old_file = try Source.open(a, before.bytes);
    defer old_file.deinit();
    var new_file = try Source.open(a, saved.bytes);
    defer new_file.deinit();
    const first = try old_file.decodeSection(a, 0);
    defer a.free(first);
    const second = try new_file.decodeSection(a, 0);
    defer a.free(second);
    const parse = @import("hwp5/edit/source_tree.zig").parse;
    var prior = try parse(a, first, old_file.header.version(), .{});
    defer prior.deinit(a);
    var next = try parse(a, second, new_file.header.version(), .{});
    defer next.deinit(a);
    try t.expectEqual(prior.nodes.len + 3, next.nodes.len);
    const end = prior.nodes[owner].subtree_end;
    for (prior.nodes, 0..) |record, i| {
        if (i == owner or i == owner + 1) continue;
        try t.expectEqualSlices(u8, record.record.framing.raw, next.nodes[if (i < end) i else i + 3].record.framing.raw);
    }
    try t.expect(try history.undo(s));
    const undone = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(undone.bytes);
    try t.expectEqualSlices(u8, before.bytes, undone.bytes);
    try t.expect(try history.redo(s));
    const redone = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
}

test "live image H5 5.1 omitted CR mask still requires the exact original table and prefix" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/page.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(bytes);
    const session = try edit.Session.open(a, bytes);
    defer session.close();
    var ids = try session.planTableIdsWithAllocator(a, 1);
    defer ids.deinit(a);
    const plan = try @import("model/table_creation_plan.zig").create(1, 1, 14400, 7200, 1);
    var table = try @import("model/created_table.zig").create(a, ids.identity, ids.instance_id, plan, ids.paragraph_ids, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 0 }, 1);
    defer table.deinit(a);
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    const body = try session.copyText(a, 0, 0);
    defer a.free(body);
    try t.expect(try history.apply(session, .{ .stage_table = .{ .section = 0, .paragraph = 0, .unit = @intCast(body.len / 2 - 1), .table = &table, .options = @import("new_document/hwp5_profile_test_options.zig").creationOptions() } }));
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    var source = try @import("hwp5/text_source.zig").Source.open(a, saved.bytes);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    const version = source.header.version();
    var tree = try @import("hwp5/edit/source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const rules = @import("hwp5/body/control_rules.zig");
    const host = @import("hwp5/edit/cell_table_host.zig");
    const ctrl = for (tree.nodes, 0..) |node, i| {
        if (node.record.value == .control_header and node.record.value.control_header.id == rules.table_id) break i;
    } else return error.TestUnexpectedResult;
    try t.expect(host.matches(tree, version, ctrl));
    try t.expect(!host.matches(tree, version, ctrl - 1));
    try t.expect(!host.matches(tree, .{ .raw = 0x05000300 }, ctrl));
    const head = &tree.nodes[0].record.value.header;
    const original = head.*;
    head.break_flags = 0;
    try t.expect(!host.matches(tree, version, ctrl));
    head.* = original;
    head.control_mask ^= 1 << 21;
    try t.expect(!host.matches(tree, version, ctrl));
    head.* = original;
    head.control_mask |= 1 << 10;
    try t.expect(!host.matches(tree, version, ctrl));
    head.* = original;
    const text = tree.nodes[1].record.framing.payload;
    // Reserved bytes for section, column, page number and table, then terminal CR.
    for ([_]usize{ 8, 24, 40, text.len - 10, text.len - 2 }) |at| {
        const offset = @intFromPtr(text.ptr) - @intFromPtr(raw.ptr) + at;
        raw[offset] ^= 1;
        try t.expect(!host.matches(tree, version, ctrl));
        raw[offset] ^= 1;
    }
    try t.expect(host.matches(tree, version, ctrl));
}
