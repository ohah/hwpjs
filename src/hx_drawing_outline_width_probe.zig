const std = @import("std");
const editor = @import("hwpx/editor_session.zig");
const histories = @import("hwpx/editor_history.zig");
const width = @import("hwpx/drawing_outline_width.zig");
const a = std.testing.allocator;

fn fixture() ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/shapeline.hwpx", a, .limited(8 * 1024 * 1024));
}

fn command(request: *const width.Request) histories.Command {
    return .{ .kind = .drawing_outline_width, .section = request.binding.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .drawing_outline_width = request };
}

fn exactSave(s: *const editor.Session, expected: []const u8) !void {
    const bytes = try s.save();
    defer a.free(bytes);
    try std.testing.expectEqualSlices(u8, expected, bytes);
}

test "HWPX original line outline width derives exact column bounds and preserves history" {
    const input = try fixture();
    defer a.free(input);
    const cases = [_]struct { node: u32, shape: usize, width: u32, max: u32 }{
        .{ .node = 31, .shape = 41, .width = 33, .max = 1692 },
        .{ .node = 48, .shape = 58, .width = 850, .max = 2292 },
    };
    for (cases) |case| {
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try histories.History.initV2(&s, .{});
        defer h.deinit();
        const binding = try h.captureDrawingOutlineWidth(&s, a, 0, case.node);
        try std.testing.expectEqual(case.width, binding.width);
        try std.testing.expectEqual(case.max, binding.max_width);
        try std.testing.expectError(error.DrawingOutlineWidthDoesNotFit, h.apply(&s, command(&.{ .binding = binding, .expected_width = case.width, .width = case.max + 1 })));
        try std.testing.expectError(error.StaleDrawingOutlineWidthLease, h.apply(&s, command(&.{ .binding = binding, .expected_width = 1, .width = 1 })));
        try exactSave(&s, input);
        const tree = &s.sections[0].tree;
        const raw = (try tree.attributeValue(a, case.shape, "", "width")).?.borrowedNormalizedUtf8().?;
        const start = @intFromPtr(raw.ptr) - @intFromPtr(tree.source.ptr);
        var buffer: [10]u8 = undefined;
        const digits = try std.fmt.bufPrint(&buffer, "{d}", .{case.max});
        const expected = try std.mem.concat(a, u8, &.{ tree.source[0..start], digits, tree.source[start + raw.len ..] });
        defer a.free(expected);
        const request: width.Request = .{ .binding = binding, .expected_width = case.width, .width = case.max };
        try std.testing.expect(try h.apply(&s, command(&request)));
        try std.testing.expectEqual(@as(u32, 1), h.revision());
        try std.testing.expectError(error.StaleDrawingOutlineWidthLease, h.apply(&s, command(&request)));
        try std.testing.expectEqualStrings(expected, s.sections[0].tree.source);
        const edited = try s.save();
        defer a.free(edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        const fresh = try width.observe(a, &reopened, 1, 0, 0, case.node);
        try std.testing.expectEqual(case.max, fresh.width);
        try std.testing.expectEqual(case.max, fresh.max_width);
        try exactSave(&reopened, edited);
        try std.testing.expect(try h.undo(&s));
        try exactSave(&s, input);
        const undone = try h.captureDrawingOutlineWidth(&s, a, 0, case.node);
        try std.testing.expect(!try h.apply(&s, command(&.{ .binding = undone, .expected_width = case.width, .width = case.width })));
        try std.testing.expect(try h.redo(&s));
        try exactSave(&s, edited);
    }
}

test "HWPX original line outline width refuses unfitted and flow-dependent source" {
    const input = try fixture();
    defer a.free(input);
    var doc = try @import("hwpx/package.zig").inspectDocument(a, input, .{});
    defer doc.deinit(a);
    var tree = try doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const entry = try @import("hwpx/original_object_delete_package.zig").sectionEntry(&doc, &tree, error.AmbiguousDrawingOutlineWidthOwner);
    const cases = .{
        .{ 9, "left=\"8504\"", "left=\"9350\"", error.DrawingOutlineWidthDoesNotFit },
        .{ 29, "colCount=\"1\"", "colCount=\"2\"", error.UnsupportedDrawingOutlineWidthOwner },
        .{ 63, "flowWithText=\"0\"", "flowWithText=\"1\"", error.UnsupportedDrawingOutlineWidthOwner },
        .{ 41, "width=\"33\"", "width=\"033\"", error.UnsupportedDrawingOutlineWidthOwner },
        .{ 31, "lock=\"0\"", "lock=\"1\"", error.DrawingOutlineWidthReadOnly },
    };
    inline for (cases) |case| {
        const tag = tree.elements[case[0]].start_tag;
        const start = tag.start + (std.mem.indexOf(u8, tree.source[tag.start..tag.end], case[1]) orelse return error.MissingTestLineAttribute);
        const xml = try std.mem.concat(a, u8, &.{ tree.source[0..start], case[2], tree.source[start + case[1].len ..] });
        defer a.free(xml);
        const file = try @import("zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = entry, .bytes = xml }}, .{});
        defer a.free(file);
        var altered = try editor.open(a, file, .{});
        defer altered.deinit();
        try std.testing.expectError(case[3], width.observe(a, &altered, 1, 0, 0, 31));
        try exactSave(&altered, file);
    }
}
