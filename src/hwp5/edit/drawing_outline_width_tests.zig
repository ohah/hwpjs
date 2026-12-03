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

fn widthOffset(record: @import("../record.zig").Record) !usize {
    try std.testing.expectEqual(@as(u10, 76), record.tag);
    try std.testing.expectEqualSlices(u8, "nil$nil$", record.payload[0..8]);
    const pairs = std.mem.readInt(u16, record.payload[50..52], .little);
    return record.offset + record.raw.len - record.payload.len + 104 + 96 * @as(usize, pairs);
}

fn widthOnly(before: []const u8, after: []const u8, component: u32, width: u32) !void {
    return strokeOnly(before, after, component, .{ .width = width });
}

const StrokeChange = union(enum) { width: u32, style: u8 };

fn strokeOnly(before: []const u8, after: []const u8, component: u32, change: StrokeChange) !void {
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
    const offset = try widthOffset((try iter.next()).?);
    switch (change) {
        .width => |width| std.mem.writeInt(i32, expected[offset..][0..4], @intCast(width), .little),
        .style => |raw| expected[offset + 4] = (expected[offset + 4] & 0xc0) | raw,
    }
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

test "HWP5 drawing outline width public lines preserve cap, peer records and history" {
    const file = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, fixture, a, .limited(2 * 1024 * 1024));
    defer a.free(file);
    for ([_]u32{ 13, 16 }, [_]u32{ 33, 850 }, [_]u32{ 1692, 2292 }, [_]u32{ 150, 425 }) |component, old_width, max_width, new_width| {
        const s = try Session.open(a, file);
        defer s.close();
        s.enableHistoryDelta();
        var h = try History.initV2(a, s, .{});
        defer h.deinit();
        var request: outline.WidthRequest = .{
            .binding = try s.drawingOutlineWidth(0, component),
            .expected_width = old_width,
            .width = new_width,
        };
        try std.testing.expectEqual(old_width, request.binding.width);
        try std.testing.expectEqual(max_width, request.binding.max_width);
        try std.testing.expectError(error.HistoryProtocol2Required, s.apply(.{ .edit_drawing_outline_width = request }));
        request.width = max_width + 1;
        try std.testing.expectError(error.DrawingOutlineWidthDoesNotFit, h.apply(s, .{ .edit_drawing_outline_width = request }));
        request.width = 0;
        try std.testing.expectError(error.InvalidDrawingOutlineWidthRequest, h.apply(s, .{ .edit_drawing_outline_width = request }));
        try sameFile(s, file, false);
        request.width = max_width;
        try std.testing.expect(try h.apply(s, .{ .edit_drawing_outline_width = request }));
        try std.testing.expectEqual(max_width, (try s.drawingOutlineWidth(0, component)).width);
        try std.testing.expect(try h.undo(s));
        try sameFile(s, file, false);
        try std.testing.expectError(error.StaleDrawingOutlineWidthLease, h.apply(s, .{ .edit_drawing_outline_width = request }));
        request.binding = try s.drawingOutlineWidth(0, component);
        request.width = old_width;
        try std.testing.expect(!try h.apply(s, .{ .edit_drawing_outline_width = request }));
        try std.testing.expectEqual(@as(usize, 1), h.stats().redoCount);

        request.binding = try s.drawingOutlineWidth(0, component);
        request.width = new_width;
        try std.testing.expect(try h.apply(s, .{ .edit_drawing_outline_width = request }));
        try std.testing.expectEqual(@as(usize, 1), h.stats().undoCount);
        try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
        const after = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(after.bytes);
        try widthOnly(file, after.bytes, component, new_width);
        try std.testing.expect(after.layout_requires_reflow);
        const reopened = try Session.open(a, after.bytes);
        defer reopened.close();
        reopened.enableHistoryDelta();
        try std.testing.expectEqual(new_width, (try reopened.drawingOutlineWidth(0, component)).width);
        try sameFile(reopened, after.bytes, false);
        try std.testing.expect(try h.undo(s));
        try sameFile(s, file, false);
        try std.testing.expect(try h.redo(s));
        try sameFile(s, after.bytes, true);
    }
}

test "HWP5 drawing outline width rejects bare rectangles while outline color admits them" {
    const file = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, rectangle_fixture, a, .limited(2 * 1024 * 1024));
    defer a.free(file);
    const s = try Session.open(a, file);
    defer s.close();
    s.enableHistoryDelta();
    for ([_]u32{ 24, 27 }) |component| {
        _ = try s.drawingOutlineColor(0, component);
        try std.testing.expectError(error.UnsupportedDrawingOutlineWidthOwner, s.drawingOutlineWidth(0, component));
    }
    try sameFile(s, file, false);
}

test "HWP5 drawing outline style public lines preserve cap, peer records and history" {
    const file = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, fixture, a, .limited(2 * 1024 * 1024));
    defer a.free(file);
    const patterns = [_]outline.OutlineStyle{ .dash, .dot, .@"dash-dot", .@"dash-dot-dot" };
    for (patterns, 2..) |pattern, raw| {
        const component: u32 = if (raw % 2 == 0) 13 else 16;
        const peer: u32 = if (component == 13) 16 else 13;
        const s = try Session.open(a, file);
        defer s.close();
        s.enableHistoryDelta();
        var h = try History.initV2(a, s, .{});
        defer h.deinit();
        const original = try s.drawingOutlineStyle(0, component);
        try std.testing.expectEqual(outline.OutlineStyle.solid, original.style);
        var request: outline.StyleRequest = .{ .binding = original, .expected_style = .dot, .style = pattern };
        try std.testing.expectError(error.HistoryProtocol2Required, s.apply(.{ .edit_drawing_outline_style = request }));
        try std.testing.expectError(error.StaleDrawingOutlineStyleLease, h.apply(s, .{ .edit_drawing_outline_style = request }));
        try sameFile(s, file, false);
        request.expected_style = .solid;
        try std.testing.expect(try h.apply(s, .{ .edit_drawing_outline_style = request }));
        try std.testing.expectEqual(@as(usize, 1), h.stats().undoCount);
        try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
        const after = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(after.bytes);
        try strokeOnly(file, after.bytes, component, .{ .style = @intCast(raw) });
        const reopened = try Session.open(a, after.bytes);
        defer reopened.close();
        reopened.enableHistoryDelta();
        try std.testing.expectEqual(pattern, (try reopened.drawingOutlineStyle(0, component)).style);
        try std.testing.expectEqual(outline.OutlineStyle.solid, (try reopened.drawingOutlineStyle(0, peer)).style);
        try sameFile(reopened, after.bytes, false);
        try std.testing.expect(try h.undo(s));
        try sameFile(s, file, false);
        try std.testing.expectError(error.StaleDrawingOutlineStyleLease, h.apply(s, .{ .edit_drawing_outline_style = request }));
        request.binding = try s.drawingOutlineStyle(0, component);
        request.style = .solid;
        try std.testing.expect(!try h.apply(s, .{ .edit_drawing_outline_style = request }));
        try std.testing.expect(try h.redo(s));
        try sameFile(s, after.bytes, true);
    }
}

test "HWP5 drawing outline style rejects bare rectangles while outline color admits them" {
    const file = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, rectangle_fixture, a, .limited(2 * 1024 * 1024));
    defer a.free(file);
    const s = try Session.open(a, file);
    defer s.close();
    s.enableHistoryDelta();
    for ([_]u32{ 24, 27 }) |component| {
        _ = try s.drawingOutlineColor(0, component);
        try std.testing.expectError(error.UnsupportedDrawingOutlineStyleOwner, s.drawingOutlineStyle(0, component));
    }
    try sameFile(s, file, false);
}
