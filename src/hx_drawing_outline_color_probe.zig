const std = @import("std");
const editor = @import("hwpx/editor_session.zig");
const histories = @import("hwpx/editor_history.zig");
const color = @import("hwpx/drawing_color.zig");
const a = std.testing.allocator;

fn load(comptime fixture: []const u8) ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/" ++ fixture ++ ".hwpx", a, .limited(8 * 1024 * 1024));
}
fn command(request: *const color.Request) histories.Command {
    return .{ .kind = .drawing_color, .section = request.binding.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .drawing_color = request };
}
fn exactSave(s: *const editor.Session, expected: []const u8) !void {
    const bytes = try s.save();
    defer a.free(bytes);
    try std.testing.expectEqualSlices(u8, expected, bytes);
}

// Hangul 10.0.0.5060 saved these files, so their colors are in the byte order of HWP5.
test "HWPX original line outline RGB preserves exact saved source and history" {
    const bytes = try load("shapeline");
    defer a.free(bytes);
    const Case = struct { node: u32, line_shape: usize, rgb: u32 };
    const cases = [_]Case{ .{ .node = 31, .line_shape = 41, .rgb = 0 }, .{ .node = 48, .line_shape = 58, .rgb = 0x0099ff } };
    for (cases) |case| {
        var s = try editor.open(a, bytes, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try histories.History.initV2(&s, .{});
        defer h.deinit();
        const binding = try h.captureDrawingOutlineColor(&s, a, 0, case.node);
        try std.testing.expectEqual(case.rgb, binding.color_rgb);
        try std.testing.expectError(error.StaleDrawingOutlineColorLease, h.apply(&s, command(&.{ .binding = binding, .expected_color_rgb = 1, .color_rgb = 1 })));
        try std.testing.expectError(error.InvalidCharacterColor, h.apply(&s, command(&.{ .binding = binding, .expected_color_rgb = case.rgb, .color_rgb = 0x1000000 })));
        try exactSave(&s, bytes);
        const tree = &s.sections[0].tree;
        const raw = (try tree.attributeValue(a, case.line_shape, "", "color")).?.borrowedNormalizedUtf8().?;
        const start = @intFromPtr(raw.ptr) - @intFromPtr(tree.source.ptr);
        const expected = try std.mem.concat(a, u8, &.{ tree.source[0 .. start + 1], "e56312", tree.source[start + 7 ..] });
        defer a.free(expected);
        const request: color.Request = .{ .binding = binding, .expected_color_rgb = case.rgb, .color_rgb = 0x1263e5 };
        try std.testing.expect(try h.apply(&s, command(&request)));
        try std.testing.expectEqual(@as(u32, 1), h.revision());
        try std.testing.expectError(error.StaleDrawingOutlineColorLease, h.apply(&s, command(&request)));
        try std.testing.expectEqualStrings(expected, s.sections[0].tree.source);
        const saved = try s.save();
        defer a.free(saved);
        var reopened = try editor.open(a, saved, .{});
        defer reopened.deinit();
        try std.testing.expectEqual(@as(u32, 0x1263e5), (try color.observe(a, &reopened, 1, 0, 0, case.node)).color_rgb);
        try exactSave(&reopened, saved);
        try std.testing.expect(try h.undo(&s));
        try exactSave(&s, bytes);
        const undone = try h.captureDrawingOutlineColor(&s, a, 0, case.node);
        try std.testing.expect(!try h.apply(&s, command(&.{ .binding = undone, .expected_color_rgb = case.rgb, .color_rgb = case.rgb })));
        try std.testing.expect(try h.redo(&s));
        try exactSave(&s, saved);
    }
}

test "HWPX original rectangle outline RGB preserves exact saved source and history" {
    const bytes = try load("shaperect");
    defer a.free(bytes);
    const Case = struct { node: u32, line_shape: usize, rgb: u32 };
    const cases = [_]Case{ .{ .node = 83, .line_shape = 93, .rgb = 0 }, .{ .node = 102, .line_shape = 112, .rgb = 0xff0033 } };
    for (cases) |case| {
        var s = try editor.open(a, bytes, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try histories.History.initV2(&s, .{});
        defer h.deinit();
        const binding = try h.captureDrawingOutlineColor(&s, a, 0, case.node);
        try std.testing.expectEqual(case.rgb, binding.color_rgb);
        try std.testing.expectError(error.StaleDrawingOutlineColorLease, h.apply(&s, command(&.{ .binding = binding, .expected_color_rgb = 1, .color_rgb = 1 })));
        try std.testing.expectError(error.InvalidCharacterColor, h.apply(&s, command(&.{ .binding = binding, .expected_color_rgb = case.rgb, .color_rgb = 0x1000000 })));
        try exactSave(&s, bytes);
        const tree = &s.sections[0].tree;
        const raw = (try tree.attributeValue(a, case.line_shape, "", "color")).?.borrowedNormalizedUtf8().?;
        const start = @intFromPtr(raw.ptr) - @intFromPtr(tree.source.ptr);
        const expected = try std.mem.concat(a, u8, &.{ tree.source[0 .. start + 1], "e56312", tree.source[start + 7 ..] });
        defer a.free(expected);
        const request: color.Request = .{ .binding = binding, .expected_color_rgb = case.rgb, .color_rgb = 0x1263e5 };
        try std.testing.expect(try h.apply(&s, command(&request)));
        try std.testing.expectEqual(@as(u32, 1), h.revision());
        try std.testing.expectError(error.StaleDrawingOutlineColorLease, h.apply(&s, command(&request)));
        try std.testing.expectEqualStrings(expected, s.sections[0].tree.source);
        const saved = try s.save();
        defer a.free(saved);
        var reopened = try editor.open(a, saved, .{});
        defer reopened.deinit();
        try std.testing.expectEqual(@as(u32, 0x1263e5), (try color.observe(a, &reopened, 1, 0, 0, case.node)).color_rgb);
        try exactSave(&reopened, saved);
        try std.testing.expect(try h.undo(&s));
        try exactSave(&s, bytes);
        const undone = try h.captureDrawingOutlineColor(&s, a, 0, case.node);
        try std.testing.expect(!try h.apply(&s, command(&.{ .binding = undone, .expected_color_rgb = case.rgb, .color_rgb = case.rgb })));
        try std.testing.expect(try h.redo(&s));
        try exactSave(&s, saved);
    }
}

test "HWPX original line outline RGB refuses invisible unknown or protected source" {
    const input = try load("shapeline");
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    const tree = &s.sections[0].tree;
    var doc = try @import("hwpx/package.zig").inspectDocument(a, input, .{});
    defer doc.deinit(a);
    const index = try @import("hwpx/original_object_delete_package.zig").sectionEntry(&doc, tree, error.AmbiguousDrawingOutlineColorOwner);
    const cases = .{
        .{ 31, "lock=\"0\"", "lock=\"1\"", error.DrawingOutlineColorReadOnly },
        .{ 41, "style=\"SOLID\"", "style=\"NONE\"", error.UnsupportedDrawingOutlineColorOwner },
        .{ 41, "color=\"#000000\"", "color=\"&#35;000000\"", error.UnsupportedDrawingOutlineColorOwner },
        .{ 41, "alpha=\"0\"", "alpha=\"1\"", error.UnsupportedLineStrokeDecoration },
    };
    inline for (cases) |case| {
        const tag = tree.elements[case[0]].start_tag;
        const start = tag.start + (std.mem.indexOf(u8, tree.source[tag.start..tag.end], case[1]) orelse return error.MissingTestLineAttribute);
        const xml = try std.mem.concat(a, u8, &.{ tree.source[0..start], case[2], tree.source[start + case[1].len ..] });
        defer a.free(xml);
        const file = try @import("zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = index, .bytes = xml }}, .{});
        defer a.free(file);
        var altered = try editor.open(a, file, .{});
        defer altered.deinit();
        try std.testing.expectError(case[3], color.observe(a, &altered, 1, 0, 0, 31));
        try exactSave(&altered, file);
    }
    const rect = try load("shaperect");
    defer a.free(rect);
    var other = try editor.open(a, rect, .{});
    defer other.deinit();
    try std.testing.expectError(error.UnsupportedDrawingOutlineColorOwner, color.observe(a, &other, 1, 0, 0, 31));
    try std.testing.expectError(error.UnsupportedDrawingOutlineColorOwner, color.observe(a, &other, 1, 0, 0, 52));
    try exactSave(&other, rect);
    const grouped = try load("shapecontainer-2");
    defer a.free(grouped);
    var group = try editor.open(a, grouped, .{});
    defer group.deinit();
    try std.testing.expectError(error.UnsupportedDrawingOutlineColorOwner, color.observe(a, &group, 1, 0, 0, 31));
    try exactSave(&group, grouped);
}
