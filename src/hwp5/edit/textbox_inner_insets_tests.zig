const std = @import("std");
const a = std.testing.allocator;
const insets = @import("textbox_inner_insets.zig");
const Session = @import("style_preservation.zig").Session;
const History = @import("editor_history.zig").History;
const Source = @import("../text_source.zig").Source;
const selector: @import("object_outer_margins.zig").Selector = .{ .section = 0, .kind = .textbox, .node = 12 };

fn fixture(path: []const u8) ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(1024 * 1024));
}

fn expectSaved(s: *Session, expected: []const u8, consent: bool) !void {
    const saved = try s.save(a, .{ .allow_stale_layout = consent });
    defer a.free(saved.bytes);
    try std.testing.expectEqualSlices(u8, expected, saved.bytes);
    try std.testing.expectEqual(consent, saved.layout_requires_reflow);
}

fn expectListOnly(before: []const u8, after: []const u8, list_node: usize, margins: insets.Margins) !void {
    var old = try Source.open(a, before);
    defer old.deinit();
    var current = try Source.open(a, after);
    defer current.deinit();
    const expected = try old.decodeSection(a, 0);
    defer a.free(expected);
    const actual = try current.decodeSection(a, 0);
    defer a.free(actual);
    var records = @import("../record.zig").Iterator.init(expected, .{});
    for (0..list_node) |_| _ = (try records.next()).?;
    const list = (try records.next()).?;
    try std.testing.expectEqual(@as(u10, 72), list.tag);
    try std.testing.expectEqual(@as(usize, 33), list.payload.len);
    const offset = list.offset + list.raw.len - list.payload.len + 8;
    inline for (.{ margins.left, margins.right, margins.top, margins.bottom }, 0..) |value, i|
        std.mem.writeInt(u16, expected[offset + 2 * i ..][0..2], @intCast(value), .little);
    try std.testing.expectEqualSlices(u8, expected, actual);
    var old_count: usize = 0;
    var new_count: usize = 0;
    for (old.file.entries, 0..) |entry, i| {
        if (entry.kind != 2) continue;
        old_count += 1;
        const path = try old.file.rootRelativePath(i);
        if (std.mem.eql(u8, path, "/BodyText/Section0")) continue;
        try std.testing.expectEqualSlices(u8, entry.content, try current.file.readStream(a, path));
    }
    for (current.file.entries) |entry| new_count += @intFromBool(entry.kind == 2);
    try std.testing.expectEqual(old_count, new_count);
}

test "H5 textbox inner insets exact cached Square source, consent and one history entry" {
    try roundTrip("tools/pages-demo/fixtures/hwp5-textbox-outer-margins.hwp", 12, 13);
}

test "H5 textbox inner insets observed raw1 leaves external reservation inputs exact" {
    try roundTrip("tools/pages-demo/fixtures/hwp5-textbox-vertical-margins.hwp", 12, 13);
}

test "H5 textbox inner insets captioned raw3 leaves separate caption and figure token exact" {
    try roundTrip("apps/docs/docs/public/editor/fixtures/textbox.hwp", 19, 20);
}

fn roundTrip(path: []const u8, component: u32, list_node: usize) !void {
    const target: @TypeOf(selector) = .{ .section = 0, .kind = .textbox, .node = component };
    const input = try fixture(path);
    defer a.free(input);
    const s = try Session.open(a, input);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    try expectSaved(s, input, false);
    const before = try s.textboxInnerInsets(target);
    try std.testing.expectEqual(list_node, before.list_node);
    try std.testing.expectEqual(@as(u32, 11763), before.width);
    try std.testing.expectEqual(@as(u32, 5476), before.height);
    try std.testing.expectEqual(insets.Margins{ .left = 283, .right = 283, .top = 283, .bottom = 283 }, before.margins);
    const request: insets.Request = .{ .binding = before, .expected = before.margins, .margins = .{
        .left = 9500,
        .right = 800,
        .top = 420,
        .bottom = 170,
    } };
    try std.testing.expectError(error.HistoryProtocol2Required, s.apply(.{ .edit_textbox_inner_insets = request }));
    try std.testing.expect(try h.apply(s, .{ .edit_textbox_inner_insets = request }));
    try std.testing.expectEqual(@as(usize, 1), h.stats().undoCount);
    try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
    const saved = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try std.testing.expect(saved.layout_requires_reflow);
    try expectListOnly(input, saved.bytes, list_node, request.margins);
    const reopened = try Session.open(a, saved.bytes);
    defer reopened.close();
    reopened.enableHistoryDelta();
    try std.testing.expectEqual(request.margins, (try reopened.textboxInnerInsets(target)).margins);
    try expectSaved(reopened, saved.bytes, false);
    try std.testing.expect(try h.undo(s));
    try expectSaved(s, input, false);
    try std.testing.expectError(error.StaleMutationEpoch, h.apply(s, .{ .edit_textbox_inner_insets = request }));
    const restored = try s.textboxInnerInsets(target);
    try std.testing.expect(!try h.apply(s, .{ .edit_textbox_inner_insets = .{
        .binding = restored,
        .expected = restored.margins,
        .margins = restored.margins,
    } }));
    try std.testing.expectEqual(@as(usize, 1), h.stats().redoCount);
    try std.testing.expect(try h.redo(s));
    try expectSaved(s, saved.bytes, true);
}

test "H5 textbox inner insets rejects wrong source selectors, witnesses and invalid fit" {
    const input = try fixture("tools/pages-demo/fixtures/hwp5-textbox-outer-margins.hwp");
    defer a.free(input);
    const s = try Session.open(a, input);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    for ([_]u32{ 11, 13, 14 }) |node| {
        try std.testing.expectError(error.InvalidOuterMarginTarget, s.textboxInnerInsets(.{ .section = 0, .kind = .textbox, .node = node }));
    }
    const before = try s.textboxInnerInsets(selector);
    var invalid: insets.Request = .{ .binding = before, .expected = before.margins, .margins = before.margins };
    invalid.expected.right += 1;
    try std.testing.expectError(error.StaleTextboxInnerInsets, h.apply(s, .{ .edit_textbox_inner_insets = invalid }));
    invalid.expected = before.margins;
    invalid.binding.list_node += 1;
    try std.testing.expectError(error.StaleTextboxInnerInsets, h.apply(s, .{ .edit_textbox_inner_insets = invalid }));
    invalid.binding = before;
    invalid.margins.left = 32768;
    try std.testing.expectError(error.InvalidTextboxInnerInsets, h.apply(s, .{ .edit_textbox_inner_insets = invalid }));
    invalid.margins.left = before.width - before.margins.right;
    try std.testing.expectError(error.InvalidTextboxInnerInsets, h.apply(s, .{ .edit_textbox_inner_insets = invalid }));
    try std.testing.expectEqual(@as(usize, 0), h.stats().undoCount);
    try expectSaved(s, input, false);
}

fn alteredWord(input: []const u8, node: usize, payload_offset: usize, value: u32) ![]u8 {
    var source = try Source.open(a, input);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var it = @import("../record.zig").Iterator.init(raw, .{});
    for (0..node) |_| _ = (try it.next()).?;
    const record = (try it.next()).?;
    const offset = record.offset + record.raw.len - record.payload.len + payload_offset;
    std.mem.writeInt(u32, raw[offset..][0..4], value, .little);
    const compressed = if (source.header.has(.compressed))
        try @import("../../compression/raw_deflate.zig").encodeStored(a, raw, 1024 * 1024)
    else
        null;
    defer if (compressed) |bytes| a.free(bytes);
    const nodes = try source.file.toNodes(a);
    defer a.free(nodes);
    const section = try source.file.nodeIndex((try source.file.findExact("/BodyText/Section0")).?);
    nodes[section].content = compressed orelse raw;
    return @import("../../cfb/writer.zig").write(a, nodes, .{});
}

test "H5 textbox inner insets alternate placement flags and non-figure captions refuse exactly" {
    const raw1 = "tools/pages-demo/fixtures/hwp5-textbox-vertical-margins.hwp";
    const raw3 = "apps/docs/docs/public/editor/fixtures/textbox.hwp";
    const cases = .{
        .{ raw1, @as(usize, 11), @as(u32, 0x012a0310), @as(u32, 12), error.UnsupportedTextboxInnerInsetsOwner },
        .{ raw1, @as(usize, 11), @as(u32, 0x002a0210), @as(u32, 12), error.UnsupportedTextboxInnerInsetsOwner },
        .{ raw3, @as(usize, 12), @as(u32, 0x246a0000), @as(u32, 19), error.UnsupportedTextboxInnerInsetsOwner },
        .{ raw3, @as(usize, 18), @as(u32, 4), @as(u32, 19), error.UnsupportedDrawingDeletionOwner },
    };
    inline for (cases) |case| {
        const original = try fixture(case[0]);
        defer a.free(original);
        const bytes = try alteredWord(original, case[1], 4, case[2]);
        defer a.free(bytes);
        const s = try Session.open(a, bytes);
        defer s.close();
        s.enableHistoryDelta();
        try std.testing.expectError(case[4], s.textboxInnerInsets(.{ .section = 0, .kind = .textbox, .node = case[3] }));
        try expectSaved(s, bytes, false);
    }
}

test "H5 textbox inner insets grouped bounds and source list survive reopen" {
    const input = try fixture("apps/docs/docs/public/editor/fixtures/shapecontainer-2.hwp");
    defer a.free(input);
    const s = try Session.open(a, input);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();

    const target: @TypeOf(selector) = .{ .section = 0, .kind = .textbox, .node = 19 };
    const sibling: @TypeOf(selector) = .{ .section = 0, .kind = .textbox, .node = 26 };
    const before = try s.textboxInnerInsets(target);
    try std.testing.expectEqual(@as(usize, 20), before.list_node);
    try std.testing.expectEqual(@as(u32, 2802), before.width);
    try std.testing.expectEqual(@as(u32, 2538), before.height);
    var request: insets.Request = .{ .binding = before, .expected = before.margins, .margins = .{
        .left = before.width,
        .right = 0,
        .top = 100,
        .bottom = 0,
    } };
    try std.testing.expectError(error.InvalidTextboxInnerInsets, h.apply(s, .{ .edit_textbox_inner_insets = request }));
    try expectSaved(s, input, false);
    request.margins.left = 120;
    try std.testing.expect(try h.apply(s, .{ .edit_textbox_inner_insets = request }));
    try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
    const saved = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try expectListOnly(input, saved.bytes, before.list_node, request.margins);

    const reopened = try Session.open(a, saved.bytes);
    defer reopened.close();
    reopened.enableHistoryDelta();
    try std.testing.expectEqual(request.margins, (try reopened.textboxInnerInsets(target)).margins);
    try std.testing.expectEqual(before.margins, (try reopened.textboxInnerInsets(sibling)).margins);
    try std.testing.expect(try h.undo(s));
    try expectSaved(s, input, false);
}

test "H5 textbox inner insets preserve pending Unicode edits inside the group" {
    const input = try fixture("apps/docs/docs/public/editor/fixtures/shapecontainer-2.hwp");
    defer a.free(input);
    const s = try Session.open(a, input);
    defer s.close();
    s.enableHistoryDelta();
    var history = try History.initV2(a, s, .{});
    defer history.deinit();
    try std.testing.expect(try history.apply(s, .{ .splice_text = .{
        .section = 0,
        .paragraph = 1,
        .start_unit = 0,
        .end_unit = 1,
        .utf8 = "한글😀é𐐷<&",
    } }));
    const edited = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(edited.bytes);
    const target: @TypeOf(selector) = .{ .section = 0, .kind = .textbox, .node = 19 };
    const binding = try s.textboxInnerInsets(target);
    const margins: insets.Margins = .{ .left = 120, .right = 0, .top = 0, .bottom = 0 };
    try std.testing.expect(try history.apply(s, .{ .edit_textbox_inner_insets = .{
        .binding = binding,
        .expected = binding.margins,
        .margins = margins,
    } }));
    const adjusted = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(adjusted.bytes);
    try expectListOnly(edited.bytes, adjusted.bytes, binding.list_node, margins);
    try std.testing.expect(try history.undo(s));
    try expectSaved(s, edited.bytes, edited.layout_requires_reflow);
    try std.testing.expect(try history.undo(s));
    try expectSaved(s, input, false);
}
