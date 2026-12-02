const std = @import("std");
const a = std.testing.allocator;
const editor = @import("editor_session.zig");
const history = @import("editor_history.zig");
const service = @import("original_table_default_insets_history.zig");
const bindings = @import("table_display_bindings.zig");
const limit = 1024 * 1024;

fn command(request: *const service.Request) history.Command {
    return .{ .kind = .original_table_default_insets, .section = request.before.section, .paragraph = request.before.paragraph, .start = 0, .deleted = 0, .inserted = "", .original_table_default_insets = request };
}

fn expectSave(session: *editor.Session, expected: []const u8) !void {
    const actual = try session.save();
    defer a.free(actual);
    try std.testing.expectEqualSlices(u8, expected, actual);
}

fn fixture(protected: bool) ![]u8 {
    const input = try @import("original_cell_insets_file_fixture.zig").make(a);
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    const rows = try bindings.read(a, &session, 0);
    defer a.free(rows);
    try std.testing.expectEqual(@as(usize, 4), rows.len);
    const part = &session.sections[0];
    const tree = &part.tree;
    const override = tree.elements[rows[1].owner.cell_node].start_tag;
    const override_tag = try std.mem.replaceOwned(u8, a, tree.source[override.start..override.end], "hasMargin=\"0\"", "hasMargin=\"1\"");
    defer a.free(override_tag);
    const other = tree.elements[rows[3].owner.cell_node].start_tag;
    const other_tag = try std.mem.replaceOwned(u8, a, tree.source[other.start..other.end], "protect=\"0\"", if (protected) "protect=\"1\"" else "protect=\"0\"");
    defer a.free(other_tag);
    const xml = try @import("xml_source_writer.zig").write(a, tree.source, &.{
        .{ .start = override.start, .end = override.end, .text = "", .start_tag = override_tag },
        .{ .start = other.start, .end = other.end, .text = "", .start_tag = other_tag },
    }, limit);
    defer a.free(xml);
    return @import("../zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = part.entry_index, .bytes = xml }}, .{});
}

test "original table default insets rewrite one margin and preserve mixed override cells and exact history" {
    const input = try fixture(false);
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var managed = try history.History.initV2(&session, .{});
    defer managed.deinit();
    const rows = try bindings.read(a, &session, 0);
    defer a.free(rows);
    const before = try managed.originalTableDefaultInsets(&session, a, 0, rows[1].paragraph);
    try std.testing.expect(!before.readOnly);
    try std.testing.expectEqualDeep([4]u32{ 144, 288, 432, 576 }, before.margins);
    var request: service.Request = .{ .before = before, .value = .{ 720, null, null, null } };
    try std.testing.expect(try managed.apply(&session, command(&request)));
    const saved = try session.save();
    defer a.free(saved);
    try std.testing.expectEqual(before.historyRevision + 1, managed.revision());
    try std.testing.expectError(error.StaleOriginalTableInsets, managed.apply(&session, command(&request)));
    try expectSave(&session, saved);

    var reopened = try editor.open(a, saved, .{});
    defer reopened.deinit();
    var original = try editor.open(a, input, .{});
    defer original.deinit();
    const original_xml = original.sections[0].tree.source;
    const expected = try std.mem.replaceOwned(u8, a, original_xml, "<hp:inMargin left=\"144\"", "<hp:inMargin left=\"720\"");
    defer a.free(expected);
    try std.testing.expectEqualStrings(expected, reopened.sections[0].tree.source);
    const new_rows = try bindings.read(a, &reopened, 0);
    defer a.free(new_rows);
    for (rows, new_rows) |old_row, new_row| {
        try std.testing.expectEqualStrings(original.sections[0].tree.sourceOf(old_row.owner.cell_node), reopened.sections[0].tree.sourceOf(new_row.owner.cell_node));
    }
    const override = try @import("table_cell_margin_values.zig").read(a, &reopened.sections[0].tree, new_rows[1].owner.cell_node);
    try std.testing.expectEqual(@as(?bool, true), override.has_margin);
    try std.testing.expectEqualDeep(@as(?[4]?i64, .{ 10, 20, 30, 40 }), override.margin);
    try std.testing.expect(try managed.undo(&session));
    try expectSave(&session, input);
    const again = try managed.originalTableDefaultInsets(&session, a, 0, rows[1].paragraph);
    request = .{ .before = again, .value = .{ 144, null, null, null } };
    try std.testing.expect(!try managed.apply(&session, command(&request)));
    try std.testing.expect(try managed.redo(&session));
    try expectSave(&session, saved);
}

test "original table default insets reject protected inheritors and exhausted frames atomically" {
    for ([_]bool{ false, true }) |protected| {
        const input = try fixture(protected);
        defer a.free(input);
        var session = try editor.open(a, input, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var managed = try history.History.initV2(&session, .{});
        defer managed.deinit();
        const rows = try bindings.read(a, &session, 0);
        defer a.free(rows);
        const before = try managed.originalTableDefaultInsets(&session, a, 0, rows[0].paragraph);
        try std.testing.expectEqual(protected, before.readOnly);
        const request: service.Request = .{ .before = before, .value = .{ if (protected) 720 else 9800, null, null, null } };
        if (protected) {
            try std.testing.expectError(error.OriginalTableInsetsReadOnly, managed.apply(&session, command(&request)));
        } else {
            try std.testing.expectError(error.InvalidCellInsetsInnerBox, managed.apply(&session, command(&request)));
        }
        try std.testing.expectEqual(before.historyRevision, managed.revision());
        try expectSave(&session, input);
    }
}

test "original table default insets clear known inheriting caches and preserve override caches" {
    const input = try fixture(false);
    defer a.free(input);
    var original = try editor.open(a, input, .{});
    defer original.deinit();
    const original_rows = try bindings.read(a, &original, 0);
    defer a.free(original_rows);
    const part = &original.sections[0];
    const tree = &part.tree;
    const cache = "<hp:linesegarray><hp:lineseg textpos=\"0\" vertpos=\"0\" vertsize=\"800\" textheight=\"800\" baseline=\"600\" spacing=\"0\" horzpos=\"0\" horzsize=\"1000\" flags=\"0\"/></hp:linesegarray>";
    const Writer = @import("xml_source_writer.zig");
    var changes: [4]Writer.Change = undefined;
    for (original_rows, &changes) |row, *change| {
        const p = tree.elements[row.owner.list_node].first_child.?;
        const at = tree.elements[p].end_tag.?.start;
        change.* = .{ .start = at, .end = at, .text = "", .serialized_xml = cache };
    }
    const xml = try Writer.write(a, tree.source, &changes, limit);
    defer a.free(xml);
    const bytes = try @import("../zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = part.entry_index, .bytes = xml }}, .{});
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var managed = try history.History.initV2(&session, .{});
    defer managed.deinit();
    const before = try managed.originalTableDefaultInsets(&session, a, 0, original_rows[0].paragraph);
    const request: service.Request = .{ .before = before, .value = .{ 720, null, null, null } };
    try std.testing.expect(try managed.apply(&session, command(&request)));
    const after = &session.sections[0].tree;
    const rows = try bindings.read(a, &session, 0);
    defer a.free(rows);
    for (rows, 0..) |row, index| {
        const retained = std.mem.count(u8, after.sourceOf(row.owner.cell_node), cache);
        try std.testing.expectEqual(@as(usize, if (index == 1) 1 else 0), retained);
    }
}
