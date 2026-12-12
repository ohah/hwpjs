const std = @import("std");
const editor = @import("hwpx/editor_session.zig");
const histories = @import("hwpx/editor_history.zig");
const insets = @import("hwpx/textbox_inner_insets.zig");
const a = std.testing.allocator;
const before_margins: insets.Margins = .{ .left = 283, .right = 283, .top = 283, .bottom = 283 };
const after_margins: insets.Margins = .{ .left = 610, .right = 283, .top = 450, .bottom = 283 };

fn load(comptime name: []const u8) ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/" ++ name ++ ".hwpx", a, .limited(8 * 1024 * 1024));
}
fn command(request: *const insets.Request) histories.Command {
    return .{ .kind = .textbox_inner_insets, .section = request.binding.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .textbox_inner_insets = request };
}
fn expectSave(s: *const editor.Session, expected: []const u8) !void {
    const bytes = try s.save();
    defer a.free(bytes);
    try std.testing.expectEqualSlices(u8, expected, bytes);
}
test "HWPX textbox inner insets preserve geometry and exact history" {
    inline for (.{ .{ "shaperect", 52, 20200, 3450 }, .{ "textbox", 31, 11763, 5476 } }) |fixture| {
        const input = try load(fixture[0]);
        defer a.free(input);
        var session = try editor.open(a, input, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();
        const binding = try history.captureTextboxInnerInsets(&session, a, 0, fixture[1]);
        try std.testing.expectEqual(before_margins, binding.margins);
        try std.testing.expectEqual(@as(u32, fixture[2]), binding.width);
        try std.testing.expectEqual(@as(u32, fixture[3]), binding.height);
        var invalid = after_margins;
        invalid.left = std.math.maxInt(u32);
        try std.testing.expectError(error.InvalidTextboxInnerInsets, history.apply(&session, command(&.{ .binding = binding, .expected = before_margins, .margins = invalid })));
        try expectSave(&session, input);
        const request: insets.Request = .{ .binding = binding, .expected = before_margins, .margins = after_margins };
        try std.testing.expect(try history.apply(&session, command(&request)));
        try std.testing.expectEqual(@as(u32, 1), history.revision());
        try std.testing.expectError(error.StaleTextboxInnerInsets, history.apply(&session, command(&request)));
        const edited = try session.save();
        defer a.free(edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        const observed = try insets.observe(a, &reopened, 1, 0, 0, fixture[1]);
        try std.testing.expectEqual(after_margins, observed.margins);
        try std.testing.expectEqual(binding.width, observed.width);
        try std.testing.expectEqual(binding.height, observed.height);
        try expectSave(&reopened, edited);
        try std.testing.expect(try history.undo(&session));
        try expectSave(&session, input);
        const undone = try history.captureTextboxInnerInsets(&session, a, 0, fixture[1]);
        try std.testing.expect(!try history.apply(&session, command(&.{ .binding = undone, .expected = before_margins, .margins = before_margins })));
        try std.testing.expect(try history.redo(&session));
        try expectSave(&session, edited);
    }
}

test "HWPX textbox inner insets refuse locked linked signed missing and collapsed source" {
    const input = try load("textbox");
    defer a.free(input);
    const package = @import("hwpx/package.zig");
    var doc = try package.inspectDocument(a, input, .{});
    defer doc.deinit(a);
    var tree = try doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const node = 31;
    const rect = tree.elements[node];
    const entry = try @import("hwpx/original_object_delete_package.zig").sectionEntry(&doc, &tree, error.AmbiguousTextboxInnerInsetsOwner);
    const changes = .{
        .{ "lock=\"0\"", "lock=\"1\"", error.TextboxInnerInsetsReadOnly },
        .{ "linkListIDRef=\"0\"", "linkListIDRef=\"73\"", error.UnsupportedTextboxInnerInsetsOwner },
        .{ "<hp:textMargin left=\"283\"", "<hp:textMargin left=\"-1\"", error.UnsupportedTextboxInnerInsetsOwner },
        .{ "<hp:textMargin left=\"283\"", "<hp:textMargin", error.UnsupportedTextboxInnerInsetsOwner },
        .{ "<hp:textMargin left=\"283\"", "<hp:textMargin left=\"11763\"", error.InvalidTextboxInnerInsets },
    };
    inline for (changes) |change| {
        const raw = tree.sourceOf(node);
        const pos = std.mem.indexOf(u8, raw, change[0]) orelse return error.MissingTestFixtureField;
        const start = rect.start_tag.start + pos;
        const section = try std.mem.concat(a, u8, &.{ tree.source[0..start], change[1], tree.source[start + change[0].len ..] });
        defer a.free(section);
        const bytes = try @import("zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = entry, .bytes = section }}, .{});
        defer a.free(bytes);
        var session = try editor.open(a, bytes, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();
        try std.testing.expectError(change[2], history.captureTextboxInnerInsets(&session, a, 0, node));
        try expectSave(&session, bytes);
    }
}

test "HWPX textbox inner insets wire requires exact u32 fields and decimal lease" {
    const parse = @import("wasm/textbox_inner_insets_wire.zig").parse;
    const expected = ",\"expected\":{\"left\":283,\"right\":283,\"top\":283,\"bottom\":283}";
    const tail = ",\"right\":283,\"top\":450,\"bottom\":283}}";
    const request = "{\"schemaVersion\":1,\"leaseKey\":\"1\"" ++ expected ++ ",\"margins\":{\"left\":";
    try std.testing.expectEqual(after_margins, (try parse(a, request ++ "610" ++ tail)).margins);
    inline for (.{ "\"610\"", "610.0", "-1", "4294967296" }) |bad| {
        try std.testing.expectError(error.InvalidTextboxInnerInsetsRequest, parse(a, request ++ bad ++ tail));
    }
    try std.testing.expectError(error.DuplicateField, parse(a, request ++ "610,\"left\":610" ++ tail));
}

test "HWPX textbox inner insets preserve pending Unicode edits inside the group" {
    const input = try load("shapecontainer-2");
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    try std.testing.expect(try history.apply(&session, .{
        .kind = .plain,
        .section = 0,
        .paragraph = 2,
        .start = 0,
        .deleted = 1,
        .inserted = "한글😀é𐐷<&",
    }));
    const text_only = try session.save();
    defer a.free(text_only);
    const binding = try history.captureTextboxInnerInsets(&session, a, 0, 94);
    const margins: insets.Margins = .{ .left = 120, .right = 0, .top = 0, .bottom = 0 };
    try std.testing.expect(try history.apply(&session, command(&.{
        .binding = binding,
        .expected = binding.margins,
        .margins = margins,
    })));
    const adjusted = try session.save();
    defer a.free(adjusted);
    var reopened = try editor.open(a, adjusted, .{});
    defer reopened.deinit();
    try std.testing.expectEqual(margins, (try insets.observe(a, &reopened, 1, 0, 0, 94)).margins);
    try std.testing.expect(std.mem.indexOf(u8, reopened.sections[0].tree.sourceOf(94), "한글😀é𐐷&lt;&amp;") != null);
    try std.testing.expect(try history.undo(&session));
    try expectSave(&session, text_only);
    try std.testing.expect(try history.undo(&session));
    try expectSave(&session, input);
}
