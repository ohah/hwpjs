const std = @import("std");
const paint = @import("drawing_outline_color.zig");
const Session = @import("style_preservation.zig").Session;
const History = @import("editor_history.zig").History;
const Source = @import("../text_source.zig").Source;
const a = std.testing.allocator;
const fixture = "apps/docs/docs/public/editor/fixtures/shaperect.hwp";

fn sameFile(s: *Session, expected: []const u8, consent: bool) !void {
    const saved = try s.save(a, .{ .allow_stale_layout = consent });
    defer a.free(saved.bytes);
    try std.testing.expectEqualSlices(u8, expected, saved.bytes);
}

fn colorOffset(record: @import("../record.zig").Record) !usize {
    try std.testing.expectEqual(@as(u10, 76), record.tag);
    try std.testing.expectEqualSlices(u8, "cer$", record.payload[0..4]);
    const second_id: usize = if (std.mem.eql(u8, "cer$", record.payload[4..8])) 4 else 0;
    const pairs = std.mem.readInt(u16, record.payload[46 + second_id ..][0..2], .little);
    return record.offset + record.raw.len - record.payload.len + 113 + second_id + 96 * @as(usize, pairs);
}

fn colorOnly(before: []const u8, after: []const u8, component: u32) !void {
    var original = try Source.open(a, before);
    defer original.deinit();
    var changed = try Source.open(a, after);
    defer changed.deinit();
    const expected = try original.decodeSection(a, 0);
    defer a.free(expected);
    const actual = try changed.decodeSection(a, 0);
    defer a.free(actual);
    var iter = @import("../record.zig").Iterator.init(expected, .{});
    for (0..component) |_| _ = (try iter.next()).?;
    const offset = try colorOffset((try iter.next()).?);
    @memcpy(expected[offset..][0..4], &[_]u8{ 0x12, 0x34, 0x56, 0 });
    try std.testing.expectEqualSlices(u8, expected, actual);
    var old_count: usize = 0;
    var new_count: usize = 0;
    for (original.file.entries, 0..) |entry, i| {
        if (entry.kind != 2) continue;
        old_count += 1;
        const path = try original.file.rootRelativePath(i);
        if (std.mem.eql(u8, path, "/BodyText/Section0")) continue;
        try std.testing.expectEqualSlices(u8, entry.content, try changed.file.readStream(a, path));
    }
    for (changed.file.entries) |entry| new_count += @intFromBool(entry.kind == 2);
    try std.testing.expectEqual(old_count, new_count);
}

test "HWP5 drawing fill color public bare rectangle preserves peer records and one-step history" {
    const file = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, fixture, a, .limited(2 * 1024 * 1024));
    defer a.free(file);
    const component: u32 = 13;
    const expected: u32 = 0x66ccff;
    const with_outline = try alteredRectangle(file, .active_outline);
    defer a.free(with_outline);
    for ([_][]const u8{ file, with_outline }) |input| {
        const s = try Session.open(a, input);
        defer s.close();
        s.enableHistoryDelta();
        var h = try History.initV2(a, s, .{});
        defer h.deinit();
        try sameFile(s, input, false);
        const binding = try s.drawingFillColor(0, component);
        try std.testing.expectEqual(expected, binding.color_rgb);
        try std.testing.expectEqual(@as(usize, component - 1), binding.control_node);
        const request: paint.Request = .{ .binding = binding, .expected_color_rgb = expected, .color_rgb = 0x123456 };
        try std.testing.expectError(error.HistoryProtocol2Required, s.apply(.{ .edit_drawing_fill_color = request }));
        try std.testing.expect(try h.apply(s, .{ .edit_drawing_fill_color = request }));
        try std.testing.expectEqual(@as(usize, 1), h.stats().undoCount);
        try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
        const after = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(after.bytes);
        try std.testing.expect(after.layout_requires_reflow);
        try colorOnly(input, after.bytes, component);
        const reopened = try Session.open(a, after.bytes);
        defer reopened.close();
        reopened.enableHistoryDelta();
        try std.testing.expectEqual(request.color_rgb, (try reopened.drawingFillColor(0, component)).color_rgb);
        try sameFile(reopened, after.bytes, false);
        try std.testing.expect(try h.undo(s));
        try sameFile(s, input, false);
        try std.testing.expectError(error.StaleDrawingFillColorLease, h.apply(s, .{ .edit_drawing_fill_color = request }));
        const restored = try s.drawingFillColor(0, component);
        try std.testing.expect(!try h.apply(s, .{ .edit_drawing_fill_color = .{
            .binding = restored,
            .expected_color_rgb = expected,
            .color_rgb = expected,
        } }));
        try std.testing.expectEqual(@as(usize, 1), h.stats().redoCount);
        try std.testing.expect(try h.redo(s));
        try sameFile(s, after.bytes, true);
    }
}

const Mutation = enum { alpha, reserved_color, unknown_fill, locked, active_outline };

fn alteredRectangle(input: []const u8, mutation: Mutation) ![]u8 {
    var source = try Source.open(a, input);
    defer source.deinit();
    const decoded = try source.decodeSection(a, 0);
    defer a.free(decoded);
    var iter = @import("../record.zig").Iterator.init(decoded, .{});
    for (0..12) |_| _ = (try iter.next()).?;
    const control = (try iter.next()).?;
    const component = (try iter.next()).?;
    const at = try colorOffset(component);
    switch (mutation) {
        .alpha => decoded[at + 16] = 1,
        .reserved_color => decoded[at + 3] = 1,
        .unknown_fill => std.mem.writeInt(u32, decoded[at - 4 ..][0..4], 9, .little),
        .active_outline => decoded[at - 9] |= 1,
        .locked => {
            const flags = decoded[control.offset + control.raw.len - control.payload.len + 4 ..][0..4];
            std.mem.writeInt(u32, flags, std.mem.readInt(u32, flags, .little) | 0x40000000, .little);
        },
    }
    const compressed = if (source.header.has(.compressed))
        try @import("../../compression/raw_deflate.zig").encodeStored(a, decoded, 2 * 1024 * 1024)
    else
        null;
    defer if (compressed) |bytes| a.free(bytes);
    const nodes = try source.file.toNodes(a);
    defer a.free(nodes);
    const section = try source.file.nodeIndex((try source.file.findExact("/BodyText/Section0")).?);
    nodes[section].content = compressed orelse decoded;
    return @import("../../cfb/writer.zig").write(a, nodes, .{});
}

test "HWP5 drawing fill color translucent, opaque, reserved and locked source profiles refuse" {
    const file = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, fixture, a, .limited(2 * 1024 * 1024));
    defer a.free(file);
    const cases = .{
        .{ Mutation.alpha, error.UnsupportedDrawingFillColorOwner },
        .{ Mutation.reserved_color, error.UnsupportedDrawingFillColorOwner },
        .{ Mutation.unknown_fill, error.UnsupportedDrawingFillColorOwner },
        .{ Mutation.locked, error.DrawingFillColorReadOnly },
    };
    inline for (cases) |entry| {
        const input = try alteredRectangle(file, entry[0]);
        defer a.free(input);
        const s = try Session.open(a, input);
        defer s.close();
        s.enableHistoryDelta();
        try std.testing.expectError(entry[1], s.drawingFillColor(0, 13));
        try sameFile(s, input, false);
    }
}

test "HWP5 drawing fill color physical selector and exact expected RGB are required" {
    const file = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, fixture, a, .limited(2 * 1024 * 1024));
    defer a.free(file);
    const s = try Session.open(a, file);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    for ([_]u32{ 12, 14, 16, 24, 27 }) |wrong|
        try std.testing.expectError(error.UnsupportedDrawingFillColorOwner, s.drawingFillColor(0, wrong));
    const binding = try s.drawingFillColor(0, 13);
    var request: paint.Request = .{ .binding = binding, .expected_color_rgb = 0, .color_rgb = 0x123456 };
    try std.testing.expectError(error.StaleDrawingOutlineColorLease, h.apply(s, .{ .edit_drawing_outline_color = request }));
    try std.testing.expectError(error.StaleDrawingFillColorLease, h.apply(s, .{ .edit_drawing_fill_color = request }));
    request.expected_color_rgb = binding.color_rgb;
    request.color_rgb = 0x1000000;
    try std.testing.expectError(error.InvalidCharacterColor, h.apply(s, .{ .edit_drawing_fill_color = request }));
    try std.testing.expectEqual(@as(usize, 0), h.stats().undoCount);
    try sameFile(s, file, false);
}

test "HWP5 drawing fill color binds only the selected direct group member" {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/shapecontainer-2.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    const s = try Session.open(a, input);
    defer s.close();
    s.enableHistoryDelta();
    var history = try History.initV2(a, s, .{});
    defer history.deinit();
    for ([_]u32{ 13, 16, 19 }) |node|
        try std.testing.expectError(error.UnsupportedDrawingFillColorOwner, s.drawingFillColor(0, node));
    const binding = try s.drawingFillColor(0, 14);
    try std.testing.expectEqual(@as(u32, 0x787878), binding.color_rgb);
    try std.testing.expectEqual(@as(usize, 12), binding.control_node);
    try std.testing.expect(try history.apply(s, .{ .edit_drawing_fill_color = .{
        .binding = binding,
        .expected_color_rgb = 0x787878,
        .color_rgb = 0x123456,
    } }));
    const changed = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(changed.bytes);
    try colorOnly(input, changed.bytes, 14);
    try std.testing.expect(try history.undo(s));
    try sameFile(s, input, false);
}
