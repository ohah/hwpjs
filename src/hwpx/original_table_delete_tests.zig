const std = @import("std");
const a = std.testing.allocator;
const editor = @import("editor_session.zig");
const history = @import("editor_history.zig");
const deletion = @import("original_table_delete.zig");
const package = @import("package.zig");
const fields = @import("table_xml_fields.zig");
const fixture = "apps/docs/docs/public/editor/fixtures/hwpx-table-insert-default-border.hwpx";
const limit = 8 * 1024 * 1024;

fn first(tree: *const @import("xml_part_tree.zig").Tree, local: []const u8) !usize {
    for (tree.elements, 0..) |_, node| if (fields.childIs(tree, node, local)) return node;
    return error.MissingTestElement;
}

fn command(binding: *const deletion.Binding) history.Command {
    return .{ .kind = .original_table_delete, .section = binding.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .original_table_delete = binding };
}

fn expectSave(session: *editor.Session, expected: []const u8) !void {
    const bytes = try session.save();
    defer a.free(bytes);
    try std.testing.expectEqualSlices(u8, expected, bytes);
}

test "live original table deletion removes one public body table with exact archive history" {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, fixture, a, .limited(limit));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var managed = try history.History.initV2(&session, .{});
    defer managed.deinit();
    const source = &session.sections[0].tree;
    const node = try first(source, "tbl");
    const old_revision = managed.revision();
    const old_count = managed.revisionCount();
    const receipt = try deletion.observe(a, &session, old_revision, 0, node);
    try std.testing.expect(try managed.apply(&session, command(&receipt)));
    try std.testing.expectEqual(old_count + 1, managed.revisionCount());
    const saved = try session.save();
    defer a.free(saved);
    try std.testing.expectError(error.StaleOriginalTableDeleteCapture, managed.apply(&session, command(&receipt)));
    try expectSave(&session, saved);

    var original = try package.inspectDocument(a, input, .{});
    defer original.deinit(a);
    var edited = try package.inspectDocument(a, saved, .{});
    defer edited.deinit(a);
    var original_tree = try original.readSectionTree(a, 0, .{});
    defer original_tree.deinit(a);
    var edited_tree = try edited.readSectionTree(a, 0, .{});
    defer edited_tree.deinit(a);
    var expected = try @import("table_deletion.zig").prepare(a, &original_tree, node, limit);
    defer expected.deinit(a);
    try std.testing.expectEqualStrings(expected.bytes, edited_tree.source);
    try std.testing.expectError(error.MissingTestElement, first(&edited_tree, "tbl"));
    try std.testing.expectEqual(original.archive.entries.len, edited.archive.entries.len);
    const section_entry = original.manifest.items[original_tree.item_index].entry_index.?;
    for (original.archive.entries, edited.archive.entries, 0..) |before, after, index| {
        try std.testing.expectEqualStrings(before.name, after.name);
        if (index == section_entry) continue;
        const old_bytes = try original.archive.decode(before, limit);
        defer a.free(old_bytes);
        const new_bytes = try edited.archive.decode(after, limit);
        defer a.free(new_bytes);
        try std.testing.expectEqualSlices(u8, old_bytes, new_bytes);
    }

    try std.testing.expect(try managed.undo(&session));
    try expectSave(&session, input);
    try std.testing.expectError(error.StaleOriginalTableDeleteCapture, managed.apply(&session, command(&receipt)));
    try std.testing.expect(try managed.redo(&session));
    try expectSave(&session, saved);
    var reopened = try editor.open(a, saved, .{});
    defer reopened.deinit();
    try std.testing.expectError(error.MissingTestElement, first(&reopened.sections[0].tree, "tbl"));
}

test "live original table deletion refuses protection and duplicate physical identities atomically" {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, fixture, a, .limited(limit));
    defer a.free(input);
    var base = try editor.open(a, input, .{});
    defer base.deinit();
    const part = &base.sections[0];
    const tree = &part.tree;
    const node = try first(tree, "tbl");
    const cell = try first(tree, "tc");
    const cell_tag = tree.elements[cell].start_tag;
    const protected = try std.mem.replaceOwned(u8, a, tree.source[cell_tag.start..cell_tag.end], "protect=\"0\"", "protect=\"1\"");
    defer a.free(protected);
    const table_end = tree.elements[node].end;
    const writer = @import("xml_source_writer.zig");
    for ([_]struct { change: writer.Change, err: anyerror }{
        .{ .change = .{ .start = cell_tag.start, .end = cell_tag.end, .text = "", .start_tag = protected }, .err = error.ProtectedOriginalTableDeleteOwner },
        .{ .change = .{ .start = table_end, .end = table_end, .text = "", .serialized_xml = tree.sourceOf(node) }, .err = error.AmbiguousOriginalTableDeleteOwner },
    }) |case| {
        const xml = try writer.write(a, tree.source, &.{case.change}, limit);
        defer a.free(xml);
        const bytes = try @import("../zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = part.entry_index, .bytes = xml }}, .{});
        defer a.free(bytes);
        var session = try editor.open(a, bytes, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var managed = try history.History.initV2(&session, .{});
        defer managed.deinit();
        try std.testing.expectError(case.err, deletion.observe(a, &session, managed.revision(), 0, node));
        try expectSave(&session, bytes);
    }
}

test "live original table deletion preserves a pending cell edit in its undo target" {
    const input = try @import("original_cell_insets_file_fixture.zig").make(a);
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var managed = try history.History.initV2(&session, .{});
    defer managed.deinit();
    const node = try first(&session.sections[0].tree, "tbl");
    const cells = try @import("table_display_bindings.zig").read(a, &session, 0);
    defer a.free(cells);
    const previous = try deletion.observe(a, &session, managed.revision(), 0, node);
    try std.testing.expect(try managed.apply(&session, .{
        .section = 0,
        .paragraph = cells[0].paragraph,
        .start = 0,
        .deleted = 0,
        .inserted = "Edited",
    }));
    try std.testing.expectError(error.StaleOriginalTableDeleteCapture, managed.apply(&session, command(&previous)));
    const with_edit = try session.save();
    defer a.free(with_edit);
    try std.testing.expect(!std.mem.eql(u8, input, with_edit));
    const recaptured = try deletion.observe(a, &session, managed.revision(), 0, node);
    try std.testing.expect(try managed.apply(&session, command(&recaptured)));
    try std.testing.expect(try managed.undo(&session));
    try expectSave(&session, with_edit);
    try std.testing.expect(try managed.undo(&session));
    try expectSave(&session, input);
}
