const std = @import("std");
const outline = @import("drawing_outline_color.zig");
const Session = @import("style_preservation.zig").Session;
const History = @import("editor_history.zig").History;
const Source = @import("../text_source.zig").Source;
const a = std.testing.allocator;
const fixture = "apps/docs/docs/public/editor/fixtures/shapeline.hwp";
const rectangle_fixture = "apps/docs/docs/public/editor/fixtures/shaperect.hwp";

fn sameFile(s: *Session, expected: []const u8, consent: bool) !void {
    const saved = try s.save(a, .{ .allow_stale_layout = consent });
    defer a.free(saved.bytes);
    try std.testing.expectEqualSlices(u8, expected, saved.bytes);
}

fn colorOffset(record: @import("../record.zig").Record) !usize {
    try std.testing.expectEqual(@as(u10, 76), record.tag);
    try std.testing.expect(std.mem.eql(u8, "nil$nil$", record.payload[0..8]) or
        std.mem.eql(u8, "cer$cer$", record.payload[0..8]));
    const pairs = std.mem.readInt(u16, record.payload[50..52], .little);
    return record.offset + record.raw.len - record.payload.len + 100 + 96 * @as(usize, pairs);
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

test "HWP5 drawing outline color public lines preserve peer records and one-step history" {
    const file = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, fixture, a, .limited(2 * 1024 * 1024));
    defer a.free(file);
    try roundTrip(file, 13, 0);
    try roundTrip(file, 16, 0x0099ff);
}

test "HWP5 drawing outline color public bare rectangle keeps no-fill or hatch and peer records exact" {
    const file = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, rectangle_fixture, a, .limited(2 * 1024 * 1024));
    defer a.free(file);
    try roundTrip(file, 24, 0);
    try roundTrip(file, 27, 0xff0033);
}

fn roundTrip(file: []const u8, component: u32, expected: u32) !void {
    const s = try Session.open(a, file);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    try sameFile(s, file, false);
    const binding = try s.drawingOutlineColor(0, component);
    try std.testing.expectEqual(expected, binding.color_rgb);
    try std.testing.expectEqual(@as(usize, component - 1), binding.control_node);
    const request: outline.Request = .{ .binding = binding, .expected_color_rgb = expected, .color_rgb = 0x123456 };
    try std.testing.expectError(error.HistoryProtocol2Required, s.apply(.{ .edit_drawing_outline_color = request }));
    try std.testing.expect(try h.apply(s, .{ .edit_drawing_outline_color = request }));
    try std.testing.expectEqual(@as(usize, 1), h.stats().undoCount);
    try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
    const after = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(after.bytes);
    try std.testing.expect(after.layout_requires_reflow);
    try colorOnly(file, after.bytes, component);
    const reopened = try Session.open(a, after.bytes);
    defer reopened.close();
    reopened.enableHistoryDelta();
    try std.testing.expectEqual(request.color_rgb, (try reopened.drawingOutlineColor(0, component)).color_rgb);
    try sameFile(reopened, after.bytes, false);
    try std.testing.expect(try h.undo(s));
    try sameFile(s, file, false);
    try std.testing.expectError(error.StaleDrawingOutlineColorLease, h.apply(s, .{ .edit_drawing_outline_color = request }));
    const restored = try s.drawingOutlineColor(0, component);
    try std.testing.expect(!try h.apply(s, .{ .edit_drawing_outline_color = .{
        .binding = restored,
        .expected_color_rgb = expected,
        .color_rgb = expected,
    } }));
    try std.testing.expectEqual(@as(usize, 1), h.stats().redoCount);
    try std.testing.expect(try h.redo(s));
    try sameFile(s, after.bytes, true);
}

const Mutation = enum { inactive, reserved_color, arrows, locked, pattern_alpha };

fn alteredOutline(input: []const u8, component_node: u32, mutation: Mutation) ![]u8 {
    var source = try Source.open(a, input);
    defer source.deinit();
    const decoded = try source.decodeSection(a, 0);
    defer a.free(decoded);
    var iter = @import("../record.zig").Iterator.init(decoded, .{});
    for (0..component_node - 1) |_| _ = (try iter.next()).?;
    const control = (try iter.next()).?;
    const component = (try iter.next()).?;
    const at = try colorOffset(component);
    const attrs = decoded[at + 8 ..][0..4];
    const previous = std.mem.readInt(u32, attrs, .little);
    switch (mutation) {
        .inactive => std.mem.writeInt(u32, attrs, previous & ~@as(u32, 63), .little),
        .reserved_color => decoded[at + 3] = 1,
        .pattern_alpha => decoded[at + 33] = 1,
        .arrows => std.mem.writeInt(u32, attrs, previous | (1 << 10), .little),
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

test "HWP5 drawing outline color inactive, ambiguous representations and section locks refuse" {
    const file = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, fixture, a, .limited(2 * 1024 * 1024));
    defer a.free(file);
    const cases = .{
        .{ Mutation.inactive, error.UnsupportedDrawingOutlineColorOwner },
        .{ Mutation.reserved_color, error.UnsupportedDrawingOutlineColorOwner },
        .{ Mutation.arrows, error.UnsupportedDrawingOutlineColorOwner },
        .{ Mutation.locked, error.DrawingOutlineColorReadOnly },
    };
    inline for (cases) |entry| {
        const input = try alteredOutline(file, 16, entry[0]);
        defer a.free(input);
        const s = try Session.open(a, input);
        defer s.close();
        s.enableHistoryDelta();
        try std.testing.expectError(entry[1], s.drawingOutlineColor(0, 16));
        try sameFile(s, input, false);
    }
}

test "HWP5 drawing outline color physical selector and exact expected RGB are required" {
    const file = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, fixture, a, .limited(2 * 1024 * 1024));
    defer a.free(file);
    const s = try Session.open(a, file);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    for ([_]u32{ 15, 17 }) |wrong|
        try std.testing.expectError(error.UnsupportedDrawingOutlineColorOwner, s.drawingOutlineColor(0, wrong));
    const binding = try s.drawingOutlineColor(0, 16);
    var request: outline.Request = .{ .binding = binding, .expected_color_rgb = 0, .color_rgb = 0x123456 };
    try std.testing.expectError(error.StaleDrawingOutlineColorLease, h.apply(s, .{ .edit_drawing_outline_color = request }));
    request.expected_color_rgb = binding.color_rgb;
    request.color_rgb = 0x1000000;
    try std.testing.expectError(error.InvalidCharacterColor, h.apply(s, .{ .edit_drawing_outline_color = request }));
    try std.testing.expectEqual(@as(usize, 0), h.stats().undoCount);
    try sameFile(s, file, false);
}

test "HWP5 drawing outline color rectangle rejects inactive, textbox, non-opaque and locked owners" {
    const file = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, rectangle_fixture, a, .limited(2 * 1024 * 1024));
    defer a.free(file);
    const s = try Session.open(a, file);
    defer s.close();
    s.enableHistoryDelta();
    for ([_]u32{ 13, 16, 23, 25 }) |node|
        try std.testing.expectError(error.UnsupportedDrawingOutlineColorOwner, s.drawingOutlineColor(0, node));
    try sameFile(s, file, false);
    const cases = .{
        .{ Mutation.pattern_alpha, error.UnsupportedDrawingOutlineColorOwner },
        .{ Mutation.reserved_color, error.UnsupportedDrawingOutlineColorOwner },
        .{ Mutation.locked, error.DrawingOutlineColorReadOnly },
    };
    inline for (cases) |entry| {
        const input = try alteredOutline(file, 27, entry[0]);
        defer a.free(input);
        const edited = try Session.open(a, input);
        defer edited.close();
        edited.enableHistoryDelta();
        try std.testing.expectError(entry[1], edited.drawingOutlineColor(0, 27));
        try sameFile(edited, input, false);
    }
}
