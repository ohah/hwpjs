const std = @import("std");
const a = std.testing.allocator;
const side = @import("table_caption_side.zig");
const Session = @import("style_preservation.zig").Session;
const History = @import("editor_history.zig").History;
const Source = @import("../text_source.zig").Source;
const public = "apps/docs/docs/public/editor/fixtures/";

fn load(path: []const u8) ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(2 * 1024 * 1024));
}

fn sameFile(s: *Session, bytes: []const u8, consent: bool) !void {
    const current = try s.save(a, .{ .allow_stale_layout = consent });
    defer a.free(current.bytes);
    try std.testing.expectEqualSlices(u8, bytes, current.bytes);
}

fn expectOneByte(before: []const u8, after: []const u8, list: u32, payload_len: usize, expected: side.Side) !void {
    var old = try Source.open(a, before);
    defer old.deinit();
    var changed = try Source.open(a, after);
    defer changed.deinit();
    const expected_section = try old.decodeSection(a, 0);
    defer a.free(expected_section);
    const changed_section = try changed.decodeSection(a, 0);
    defer a.free(changed_section);
    var it = @import("../record.zig").Iterator.init(expected_section, .{});
    for (0..list) |_| _ = (try it.next()).?;
    const record = (try it.next()).?;
    try std.testing.expectEqual(@as(u10, 72), record.tag);
    try std.testing.expectEqual(payload_len, record.payload.len);
    const offset = record.offset + record.raw.len - record.payload.len + 8;
    try std.testing.expectEqual(@as(u8, @backingInt(expected)), (expected_section[offset] ^ 1) & 3);
    expected_section[offset] ^= 1;
    try std.testing.expectEqualSlices(u8, expected_section, changed_section);
    var prior_count: usize = 0;
    var after_count: usize = 0;
    for (old.file.entries, 0..) |entry, index| {
        if (entry.kind != 2) continue;
        prior_count += 1;
        const path = try old.file.rootRelativePath(index);
        if (std.mem.eql(u8, path, "/BodyText/Section0")) continue;
        try std.testing.expectEqualSlices(u8, entry.content, try changed.file.readStream(a, path));
    }
    for (changed.file.entries) |entry| after_count += @intFromBool(entry.kind == 2);
    try std.testing.expectEqual(prior_count, after_count);
}

fn roundTrip(input: []const u8, table: u32, list: u32, number: usize, payload_len: usize, expected: side.Side, replacement: side.Side) !void {
    const s = try Session.open(a, input);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();

    try sameFile(s, input, false);
    const before = try s.tableCaptionSide(0, table);
    try std.testing.expectEqual(list, before.caption_node);
    try std.testing.expectEqual(number, before.number_node);
    try std.testing.expectEqual(expected, before.side);
    const request: side.Request = .{ .binding = before, .expected = expected, .side = replacement };
    try std.testing.expectError(error.HistoryProtocol2Required, s.apply(.{ .edit_table_caption_side = request }));
    try std.testing.expect(try h.apply(s, .{ .edit_table_caption_side = request }));
    try std.testing.expectEqual(@as(usize, 1), h.stats().undoCount);
    try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
    const after = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(after.bytes);
    try std.testing.expect(after.layout_requires_reflow);
    try expectOneByte(input, after.bytes, list, payload_len, replacement);
    try std.testing.expectEqual(replacement, (try s.tableCaptionSide(0, table)).side);

    const fresh = try Session.open(a, after.bytes);
    defer fresh.close();
    fresh.enableHistoryDelta();
    try std.testing.expectEqual(replacement, (try fresh.tableCaptionSide(0, table)).side);
    try sameFile(fresh, after.bytes, false);
    try std.testing.expect(try h.undo(s));
    try sameFile(s, input, false);
    try std.testing.expectError(error.StaleTableCaptionSideLease, h.apply(s, .{ .edit_table_caption_side = request }));
    const restored = try s.tableCaptionSide(0, table);
    try std.testing.expect(!try h.apply(s, .{ .edit_table_caption_side = .{
        .binding = restored,
        .expected = expected,
        .side = expected,
    } }));
    try std.testing.expectEqual(@as(usize, 1), h.stats().redoCount);
    try sameFile(s, input, false);
    try std.testing.expect(try h.redo(s));
    try sameFile(s, after.bytes, true);
}

test "HWP5 original table caption side public 5.0.1.7 Top and Bottom exact source and history" {
    const file = try load(public ++ "table-caption.hwp");
    defer a.free(file);
    try roundTrip(file, 19, 13, 18, 22, .top, .bottom);
    try roundTrip(file, 35, 29, 34, 22, .bottom, .top);
}

test "HWP5 original table caption side public 5.1.0.1 Top and Bottom preserve observed zero tail" {
    const file = try load(public ++ "table2.hwp");
    defer a.free(file);
    try roundTrip(file, 19, 13, 18, 30, .bottom, .top);
    try roundTrip(file, 31, 25, 30, 30, .top, .bottom);
}

test "HWP5 original table caption side wrong owner lateral caption and forged claim are exact refusals" {
    const file = try load(public ++ "table-caption.hwp");
    defer a.free(file);
    const s = try Session.open(a, file);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    for ([_]u32{ 12, 13, 51, 67, 119 }) |node|
        try std.testing.expectError(error.UnsupportedTableCaptionSideOwner, s.tableCaptionSide(0, node));
    const bound = try s.tableCaptionSide(0, 19);
    var change: side.Request = .{ .binding = bound, .expected = .bottom, .side = .top };
    try std.testing.expectError(error.StaleTableCaptionSideLease, h.apply(s, .{ .edit_table_caption_side = change }));
    change.expected = .top;
    change.side = .bottom;
    change.binding.caption_node = 29;
    try std.testing.expectError(error.StaleTableCaptionSideLease, h.apply(s, .{ .edit_table_caption_side = change }));
    try std.testing.expectEqual(@as(usize, 0), h.stats().undoCount);
    try sameFile(s, file, false);
}
