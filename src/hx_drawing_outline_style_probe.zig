const std = @import("std");
const editor = @import("hwpx/editor_session.zig");
const histories = @import("hwpx/editor_history.zig");
const styles = @import("hwpx/drawing_outline_style.zig");
const a = std.testing.allocator;

fn fixture() ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/shapeline.hwpx", a, .limited(8 * 1024 * 1024));
}

fn command(request: *const styles.Request) histories.Command {
    return .{ .kind = .drawing_outline_style, .section = request.binding.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .drawing_outline_style = request };
}

fn exactSave(s: *const editor.Session, expected: []const u8) !void {
    const bytes = try s.save();
    defer a.free(bytes);
    try std.testing.expectEqualSlices(u8, expected, bytes);
}

test "HWPX original line outline style changes only the direct style leaf and preserves history" {
    const input = try fixture();
    defer a.free(input);
    const cases = [_]struct { node: u32, shape: usize, style: styles.Style, xml: []const u8 }{
        // The file calls the dotted line DASH and the dashed line DOT.
        .{ .node = 31, .shape = 41, .style = .dot, .xml = "DASH" },
        .{ .node = 48, .shape = 58, .style = .@"dash-dot", .xml = "DASH_DOT" },
    };
    for (cases) |case| {
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try histories.History.initV2(&s, .{});
        defer h.deinit();
        const binding = try h.captureDrawingOutlineStyle(&s, a, 0, case.node);
        try std.testing.expectEqual(styles.Style.solid, binding.style);
        try std.testing.expectError(error.StaleDrawingOutlineStyleLease, h.apply(&s, command(&.{ .binding = binding, .expected_style = .dash, .style = .dot })));
        try exactSave(&s, input);
        const tree = &s.sections[0].tree;
        const raw = (try tree.attributeValue(a, case.shape, "", "style")).?.borrowedNormalizedUtf8().?;
        const start = @intFromPtr(raw.ptr) - @intFromPtr(tree.source.ptr);
        const expected = try std.mem.concat(a, u8, &.{ tree.source[0..start], case.xml, tree.source[start + raw.len ..] });
        defer a.free(expected);
        const request: styles.Request = .{ .binding = binding, .expected_style = .solid, .style = case.style };
        try std.testing.expect(try h.apply(&s, command(&request)));
        try std.testing.expectEqual(@as(u32, 1), h.revision());
        try std.testing.expectError(error.StaleDrawingOutlineStyleLease, h.apply(&s, command(&request)));
        try std.testing.expectEqualStrings(expected, s.sections[0].tree.source);
        const edited = try s.save();
        defer a.free(edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        const fresh = try styles.observe(a, &reopened, 1, 0, 0, case.node);
        try std.testing.expectEqual(case.style, fresh.style);
        try exactSave(&reopened, edited);
        try std.testing.expect(try h.undo(&s));
        try exactSave(&s, input);
        const undone = try h.captureDrawingOutlineStyle(&s, a, 0, case.node);
        try std.testing.expect(!try h.apply(&s, command(&.{ .binding = undone, .expected_style = .solid, .style = .solid })));
        try std.testing.expect(try h.redo(&s));
        try exactSave(&s, edited);
    }
}

test "HWPX original line outline style refuses non-visible and unsupported source" {
    const input = try fixture();
    defer a.free(input);
    var doc = try @import("hwpx/package.zig").inspectDocument(a, input, .{});
    defer doc.deinit(a);
    var tree = try doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const entry = try @import("hwpx/original_object_delete_package.zig").sectionEntry(&doc, &tree, error.AmbiguousDrawingOutlineStyleOwner);
    const cases = .{
        .{ 41, "style=\"SOLID\"", "style=\"NONE\"", error.UnsupportedDrawingOutlineStyleOwner },
        .{ 41, "style=\"SOLID\"", "style=\"WAVE\"", error.UnsupportedLineStrokeStyle },
        .{ 41, "style=\"SOLID\"", "style=\"LONG_DASH\"", error.UnsupportedDrawingOutlineStyleOwner },
        .{ 41, "style=\"SOLID\"", "style=\"&#83;OLID\"", error.UnsupportedDrawingOutlineStyleOwner },
        .{ 31, "lock=\"0\"", "lock=\"1\"", error.DrawingOutlineStyleReadOnly },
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
        try std.testing.expectError(case[3], styles.observe(a, &altered, 1, 0, 0, 31));
        try exactSave(&altered, file);
    }
}
