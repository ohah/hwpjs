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

fn expectListOnly(before: []const u8, after: []const u8, margins: insets.Margins) !void {
    var old = try Source.open(a, before);
    defer old.deinit();
    var current = try Source.open(a, after);
    defer current.deinit();
    const expected = try old.decodeSection(a, 0);
    defer a.free(expected);
    const actual = try current.decodeSection(a, 0);
    defer a.free(actual);
    var records = @import("../record.zig").Iterator.init(expected, .{});
    for (0..13) |_| _ = (try records.next()).?;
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
    const input = try fixture("tools/pages-demo/fixtures/hwp5-textbox-outer-margins.hwp");
    defer a.free(input);
    const s = try Session.open(a, input);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    try expectSaved(s, input, false);
    const before = try s.textboxInnerInsets(selector);
    try std.testing.expectEqual(@as(usize, 13), before.list_node);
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
    try expectListOnly(input, saved.bytes, request.margins);
    const reopened = try Session.open(a, saved.bytes);
    defer reopened.close();
    reopened.enableHistoryDelta();
    try std.testing.expectEqual(request.margins, (try reopened.textboxInnerInsets(selector)).margins);
    try expectSaved(reopened, saved.bytes, false);
    try std.testing.expect(try h.undo(s));
    try expectSaved(s, input, false);
    try std.testing.expectError(error.StaleMutationEpoch, h.apply(s, .{ .edit_textbox_inner_insets = request }));
    const restored = try s.textboxInnerInsets(selector);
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

    const vertical = try fixture("tools/pages-demo/fixtures/hwp5-textbox-vertical-margins.hwp");
    defer a.free(vertical);
    const unsupported = try Session.open(a, vertical);
    defer unsupported.close();
    unsupported.enableHistoryDelta();
    try std.testing.expectError(error.UnsupportedTextboxInnerInsetsOwner, unsupported.textboxInnerInsets(selector));
    try expectSaved(unsupported, vertical, false);
}
