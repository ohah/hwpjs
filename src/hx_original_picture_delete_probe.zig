const std = @import("std");
const editor = @import("hwpx/editor_session.zig");
const histories = @import("hwpx/editor_history.zig");
const deletion = @import("hwpx/picture_delete.zig");
const picture_owner = @import("hwpx/picture_owner.zig");
const package = @import("hwpx/package.zig");
const publication = @import("hwpx/original_object_delete_package.zig");
const uri = @import("hwpx/document_xml.zig").paragraph_uri;
const a = std.testing.allocator;

fn load(comptime file: []const u8) ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/" ++ file, a, .limited(8 * 1024 * 1024));
}

fn command(binding: *const deletion.Binding) histories.Command {
    return .{ .kind = .picture_delete, .section = binding.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .picture_delete = binding };
}

fn expectSave(s: *const editor.Session, expected: []const u8) !void {
    const bytes = try s.save();
    defer a.free(bytes);
    try std.testing.expectEqualSlices(u8, expected, bytes);
}

fn expectPictureCount(s: *const editor.Session, expected: usize) !void {
    var count: usize = 0;
    for (s.sections[0].tree.elements) |element| {
        if (element.is(uri, "pic")) count += 1;
    }
    try std.testing.expectEqual(expected, count);
}

test "HWPX standalone picture deletion manages anchored and shared-image sources" {
    inline for (.{ .{ "anchored-picture.hwpx", 12, 0 }, .{ "picture-resize.hwpx", 12, 0 }, .{ "shapepict-scaled.hwpx", 31, 1 } }) |fixture| {
        const input = try load(fixture[0]);
        defer a.free(input);
        var session = try editor.open(a, input, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();

        const bound = try history.capturePictureDelete(&session, a, 0, fixture[1]);
        var peer = try editor.open(a, input, .{});
        defer peer.deinit();
        peer.history_delta_managed = true;
        var peer_history = try histories.History.initV2(&peer, .{});
        defer peer_history.deinit();
        _ = try peer_history.capturePictureDelete(&peer, a, 0, fixture[1]);
        try std.testing.expectError(error.StalePictureDeleteCapture, peer_history.apply(&peer, command(&bound)));
        try expectSave(&peer, input);

        try std.testing.expect(try history.apply(&session, command(&bound)));
        const removed = try session.save();
        defer a.free(removed);
        try expectPictureCount(&session, fixture[2]);
        try std.testing.expectError(error.StalePictureDeleteCapture, history.apply(&session, command(&bound)));
        try std.testing.expect(try history.undo(&session));
        try expectSave(&session, input);
        try std.testing.expect(try history.redo(&session));
        try expectSave(&session, removed);

        var reopened = try editor.open(a, removed, .{});
        defer reopened.deinit();
        try expectPictureCount(&reopened, fixture[2]);
        try expectSave(&reopened, removed);
    }
}

test "HWPX standalone picture deletion preserves the group anchor and refuses locked and duplicate owners" {
    const grouped = try load("shapecontainer-2.hwpx");
    defer a.free(grouped);
    var group_session = try editor.open(a, grouped, .{});
    defer group_session.deinit();
    group_session.history_delta_managed = true;
    var group_history = try histories.History.initV2(&group_session, .{});
    defer group_history.deinit();
    const anchor = try picture_owner.read(a, &group_session, 0, 61);
    try std.testing.expectEqual(@as(usize, 31), anchor.anchor_node);
    const group_tree = &group_session.sections[0].tree;
    const group_picture = group_tree.elements[61];
    const group_expected = try std.mem.concat(a, u8, &.{
        group_tree.source[0..group_picture.start_tag.start],
        group_tree.source[group_picture.end..],
    });
    defer a.free(group_expected);
    const group_binding = try group_history.capturePictureDelete(&group_session, a, 0, 61);
    try std.testing.expect(try group_history.apply(&group_session, command(&group_binding)));
    try expectPictureCount(&group_session, 0);
    try std.testing.expectEqualStrings(group_expected, group_session.sections[0].tree.source);
    try std.testing.expect(try group_history.undo(&group_session));
    try expectSave(&group_session, grouped);

    const input = try load("anchored-picture.hwpx");
    defer a.free(input);
    var document = try package.inspectDocument(a, input, .{});
    defer document.deinit(a);
    var tree = try document.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const node = tree.elements[12];
    const picture = tree.sourceOf(12);
    const locked = try std.mem.replaceOwned(u8, a, picture, "lock=\"0\"", "lock=\"1\"");
    defer a.free(locked);
    try std.testing.expect(!std.mem.eql(u8, locked, picture));
    const doubled = try std.mem.concat(a, u8, &.{ picture, picture });
    defer a.free(doubled);
    const entry = try publication.sectionEntry(&document, &tree, error.AmbiguousPictureDeleteOwner);
    for ([_][]const u8{ locked, doubled }, [_]anyerror{ error.ProtectedPictureDeleteOwner, error.AmbiguousPictureDeleteOwner }) |replacement, expected| {
        const section = try @import("hwpx/xml_source_writer.zig").write(a, tree.source, &.{.{
            .start = node.start_tag.start,
            .end = node.end,
            .text = "",
            .serialized_xml = replacement,
        }}, 8 * 1024 * 1024);
        defer a.free(section);
        const modified = try @import("zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = entry, .bytes = section }}, .{});
        defer a.free(modified);
        var session = try editor.open(a, modified, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();
        try std.testing.expectError(expected, history.capturePictureDelete(&session, a, 0, 12));
        try expectSave(&session, modified);
    }
}
