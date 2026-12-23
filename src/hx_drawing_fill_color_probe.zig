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
test "HWPX original bare rectangle fill RGB preserves exact saved source and history" {
    const cases = .{
        .{ "shaperect", @as(u32, 31), @as(usize, 43), @as(u32, 0x66ccff) },
        .{ "shapecontainer-2", @as(u32, 41), @as(usize, 55), @as(u32, 0x787878) },
    };
    inline for (cases) |entry| {
        const case = .{ .node = entry[1], .brush = entry[2], .rgb = entry[3] };
        const bytes = try load(entry[0]);
        defer a.free(bytes);
        var s = try editor.open(a, bytes, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try histories.History.initV2(&s, .{});
        defer h.deinit();
        const binding = try h.captureDrawingFillColor(&s, a, 0, case.node);
        try std.testing.expectEqual(case.rgb, binding.color_rgb);
        try std.testing.expectError(error.StaleDrawingFillColorLease, h.apply(&s, command(&.{ .binding = binding, .expected_color_rgb = 1, .color_rgb = 1 })));
        try std.testing.expectError(error.InvalidCharacterColor, h.apply(&s, command(&.{ .binding = binding, .expected_color_rgb = case.rgb, .color_rgb = 0x1000000 })));
        try exactSave(&s, bytes);
        const tree = &s.sections[0].tree;
        const raw = (try tree.attributeValue(a, case.brush, "", "faceColor")).?.borrowedNormalizedUtf8().?;
        const start = @intFromPtr(raw.ptr) - @intFromPtr(tree.source.ptr);
        const expected = try std.mem.concat(a, u8, &.{ tree.source[0 .. start + 1], "e56312", tree.source[start + 7 ..] });
        defer a.free(expected);
        const request: color.Request = .{ .binding = binding, .expected_color_rgb = case.rgb, .color_rgb = 0x1263e5 };
        try std.testing.expect(try h.apply(&s, command(&request)));
        try std.testing.expectEqual(@as(u32, 1), h.revision());
        try std.testing.expectError(error.StaleDrawingFillColorLease, h.apply(&s, command(&request)));
        try std.testing.expectEqualStrings(expected, s.sections[0].tree.source);
        const saved = try s.save();
        defer a.free(saved);
        var reopened = try editor.open(a, saved, .{});
        defer reopened.deinit();
        try std.testing.expectEqual(@as(u32, 0x1263e5), (try color.observePart(a, &reopened, 1, 0, 0, case.node, .fill)).color_rgb);
        try exactSave(&reopened, saved);
        try std.testing.expect(try h.undo(&s));
        try exactSave(&s, bytes);
        const undone = try h.captureDrawingFillColor(&s, a, 0, case.node);
        try std.testing.expect(!try h.apply(&s, command(&.{ .binding = undone, .expected_color_rgb = case.rgb, .color_rgb = case.rgb })));
        try std.testing.expect(try h.redo(&s));
        try exactSave(&s, saved);
    }
}

test "HWPX original bare rectangle fill RGB refuses noneditable or non-solid brushes" {
    const input = try load("shaperect");
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    for ([_]u32{ 52, 83, 102 }) |node| {
        try std.testing.expectError(error.UnsupportedDrawingFillColorOwner, color.observePart(a, &s, 1, 0, 0, node, .fill));
    }
    try exactSave(&s, input);
    const tree = &s.sections[0].tree;
    var doc = try @import("hwpx/package.zig").inspectDocument(a, input, .{});
    defer doc.deinit(a);
    const index = try @import("hwpx/original_object_delete_package.zig").sectionEntry(&doc, tree, error.AmbiguousDrawingFillColorOwner);
    const cases = .{
        .{ 31, "lock=\"0\"", "lock=\"1\"", error.DrawingFillColorReadOnly },
        .{ 43, "alpha=\"0\"", "alpha=\"1\"", error.UnsupportedDrawingFillColorOwner },
        .{ 43, "alpha=\"0\"", "alpha=\"0\" hatchStyle=\"SLASH\"", error.UnsupportedDrawingFillColorOwner },
        .{ 43, "faceColor=\"#FFCC66\"", "faceColor=\"&#35;FFCC66\"", error.UnsupportedDrawingFillColorOwner },
    };
    inline for (cases) |case| {
        const tag = tree.elements[case[0]].start_tag;
        const start = tag.start + (std.mem.indexOf(u8, tree.source[tag.start..tag.end], case[1]) orelse return error.MissingTestFillAttribute);
        const bytes = try std.mem.concat(a, u8, &.{ tree.source[0..start], case[2], tree.source[start + case[1].len ..] });
        defer a.free(bytes);
        const file = try @import("zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = index, .bytes = bytes }}, .{});
        defer a.free(file);
        var altered = try editor.open(a, file, .{});
        defer altered.deinit();
        try std.testing.expectError(case[3], color.observePart(a, &altered, 1, 0, 0, 31, .fill));
        try exactSave(&altered, file);
    }
}
