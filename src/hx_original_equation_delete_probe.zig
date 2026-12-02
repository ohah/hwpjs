const std = @import("std");
const editor = @import("hwpx/editor_session.zig");
const histories = @import("hwpx/editor_history.zig");
const delete = @import("hwpx/equation_delete.zig");
const a = std.testing.allocator;

fn load(comptime name: []const u8) ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/" ++ name ++ ".hwpx", a, .limited(8 * 1024 * 1024));
}

fn command(binding: *const delete.Binding) histories.Command {
    return .{ .kind = .equation_delete, .section = binding.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .equation_delete = binding };
}

fn expectSave(s: *const editor.Session, expected: []const u8) !void {
    const bytes = try s.save();
    defer a.free(bytes);
    try std.testing.expectEqualSlices(u8, expected, bytes);
}

test "HWPX original equation deletion retains adjacent text and equation peers with managed history" {
    inline for (.{ .{ "equation-edit", 17, 0 }, .{ "latex", 78, 19 } }) |fixture| {
        const input = try load(fixture[0]);
        defer a.free(input);
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var history = try histories.History.initV2(&s, .{});
        defer history.deinit();
        const binding = try history.captureEquationDelete(&s, a, 0, fixture[1]);
        try std.testing.expect(try history.apply(&s, command(&binding)));
        try std.testing.expectEqual(@as(u32, 1), history.revision());
        try std.testing.expectError(error.StaleEquationDeleteCapture, history.apply(&s, command(&binding)));
        const sites = try @import("hwpx/equation_display_sites.zig").read(a, &s, 0);
        defer a.free(sites);
        try std.testing.expectEqual(@as(usize, fixture[2]), sites.len);
        const edited = try s.save();
        defer a.free(edited);
        try std.testing.expect(try history.undo(&s));
        try expectSave(&s, input);
        try std.testing.expect(try history.redo(&s));
        try expectSave(&s, edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        try expectSave(&reopened, edited);
    }
}

test "HWPX original equation deletion refuses locked ambiguous and referenced atoms" {
    const input = try load("equation-edit");
    defer a.free(input);
    const package = @import("hwpx/package.zig");
    var doc = try package.inspectDocument(a, input, .{});
    defer doc.deinit(a);
    var tree = try doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const e = tree.elements[17];
    const raw = tree.sourceOf(17);
    const locked = try std.mem.replaceOwned(u8, a, raw, "lock=\"0\"", "lock=\"1\"");
    defer a.free(locked);
    const alias = try std.mem.replaceOwned(u8, a, raw, "id=\"200\"", "id=\"+0200\"");
    defer a.free(alias);
    const duplicate = try std.mem.concat(a, u8, &.{ raw, alias });
    defer a.free(duplicate);
    const connector = try std.mem.concat(a, u8, &.{ raw, "<hp:connectLine><hp:startPt subjectIDRef='+0200'/></hp:connectLine>" });
    defer a.free(connector);
    const field = try std.mem.concat(a, u8, &.{ raw, "<hp:ctrl><hp:fieldBegin id='50' type='CROSSREF' editable='0' fieldid='51'/></hp:ctrl><hp:t>1</hp:t><hp:ctrl><hp:fieldEnd beginIDRef='50' fieldid='51'/></hp:ctrl>" });
    defer a.free(field);
    const publication = @import("hwpx/original_object_delete_package.zig");
    const entry = try publication.sectionEntry(&doc, &tree, error.AmbiguousEquationDeleteOwner);
    for ([_][]const u8{ locked, duplicate, connector, field }, [_]anyerror{
        error.ProtectedEquationDeleteOwner,  error.AmbiguousEquationDeleteOwner,
        error.ReferencedEquationDeleteOwner, error.ReferencedEquationDeleteOwner,
    }) |replacement, refusal| {
        const section = try std.mem.concat(a, u8, &.{ tree.source[0..e.start_tag.start], replacement, tree.source[e.end..] });
        defer a.free(section);
        const bytes = try @import("zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = entry, .bytes = section }}, .{});
        defer a.free(bytes);
        var s = try editor.open(a, bytes, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var history = try histories.History.initV2(&s, .{});
        defer history.deinit();
        try std.testing.expectError(refusal, history.captureEquationDelete(&s, a, 0, 17));
        try expectSave(&s, bytes);
    }
}
