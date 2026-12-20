const std = @import("std");
const editor = @import("hwpx/editor_session.zig");
const histories = @import("hwpx/editor_history.zig");
const color = @import("hwpx/equation_color.zig");
const a = std.testing.allocator;

fn load(comptime name: []const u8) ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/" ++ name ++ ".hwpx", a, .limited(8 * 1024 * 1024));
}

fn command(request: *const color.Request) histories.Command {
    return .{ .kind = .equation_color, .section = request.before.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .equation_color = request };
}

fn expectSave(s: *const editor.Session, expected: []const u8) !void {
    const bytes = try s.save();
    defer a.free(bytes);
    try std.testing.expectEqualSlices(u8, expected, bytes);
}

test "HWPX original equation color changes only the selected RGB and preserves exact history" {
    inline for (.{ .{ "equation-edit", 17 }, .{ "latex", 78 } }) |fixture| {
        const input = try load(fixture[0]);
        defer a.free(input);
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try histories.History.initV2(&s, .{});
        defer h.deinit();
        const capture = try h.captureEquationDelete(&s, a, 0, fixture[1]);
        try std.testing.expectEqual(@as(u32, 0), try color.current(a, &s, capture));
        try std.testing.expectError(error.StaleEquationColorLease, h.apply(&s, command(&.{ .before = capture, .expected_color_rgb = 2, .color_rgb = 2 })));
        try std.testing.expectError(error.InvalidCharacterColor, h.apply(&s, command(&.{ .before = capture, .expected_color_rgb = 0, .color_rgb = 0x1000000 })));
        try expectSave(&s, input);

        const tree = &s.sections[0].tree;
        const source = try a.dupe(u8, tree.source);
        defer a.free(source);
        const attribute = (try tree.attributeValue(a, fixture[1], "", "textColor")).?;
        const start = @intFromPtr(attribute.raw.ptr) - @intFromPtr(tree.source.ptr);
        const request: color.Request = .{ .before = capture, .expected_color_rgb = 0, .color_rgb = 0x1263e5 };
        try std.testing.expect(try h.apply(&s, command(&request)));
        try std.testing.expectEqual(@as(u32, 1), h.revision());
        try std.testing.expectError(error.StaleEquationColorLease, h.apply(&s, command(&request)));
        const changed_xml = s.sections[0].tree.source;
        try std.testing.expectEqualSlices(u8, source[0 .. start + 2], changed_xml[0 .. start + 2]);
        try std.testing.expectEqualStrings("1263e5", changed_xml[start + 2 .. start + 8]);
        try std.testing.expectEqualSlices(u8, source[start + 8 ..], changed_xml[start + 8 ..]);
        const edited = try s.save();
        defer a.free(edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        try std.testing.expectEqual(@as(u32, 0x1263e5), try color.current(a, &reopened, capture));
        try expectSave(&reopened, edited);
        try std.testing.expect(try h.undo(&s));
        try expectSave(&s, input);
        const undone = try h.captureEquationDelete(&s, a, 0, fixture[1]);
        try std.testing.expect(!try h.apply(&s, command(&.{ .before = undone, .expected_color_rgb = 0, .color_rgb = 0 })));
        try std.testing.expect(try h.redo(&s));
        try expectSave(&s, edited);
    }
}

test "HWPX original equation color wire requires exact numeric rgb and canonical lease" {
    const wire = @import("wasm/hwpx_equation_color_wire.zig");
    const capture = try wire.capture(a, 17, 2, 8, 3, 0x1263e5);
    defer a.free(capture);
    try std.testing.expectEqualStrings("{\"schemaVersion\":1,\"lease\":\"17\",\"section\":2,\"equationNode\":8,\"historyRevision\":3,\"colorRgb\":1205221}", capture);
    const start = "{\"schemaVersion\":1,\"lease\":\"17\",\"expectedColorRgb\":0,\"colorRgb\":";
    try std.testing.expectEqual(@as(u32, 0x1263e5), (try wire.parseApply(a, start ++ "1205221}")).color_rgb);
    try std.testing.expectError(error.InvalidCharacterColor, wire.parseApply(a, start ++ "16777216}"));
    try std.testing.expectError(error.InvalidEquationColorWire, wire.parseApply(a, start ++ "\"1205221\"}"));
    try std.testing.expectError(error.DuplicateField, wire.parseApply(a, start ++ "1,\"colorRgb\":2}"));
    try std.testing.expectError(error.InvalidEquationColorLease, wire.parseRelease(a, "{\"schemaVersion\":1,\"lease\":\"017\"}"));
}

test "HWPX original equation color rejects unsupported raw source and keeps mixed-case no-op" {
    const input = try load("equation-edit");
    defer a.free(input);
    var doc = try @import("hwpx/package.zig").inspectDocument(a, input, .{});
    defer doc.deinit(a);
    var tree = try doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const node = 17;
    const start_tag = tree.elements[node].start_tag;
    const old = "textColor=\"#000000\"";
    const start = start_tag.start + (std.mem.indexOf(u8, tree.source[start_tag.start..start_tag.end], old) orelse return error.MissingTestEquationColor);
    const entry = try @import("hwpx/original_object_delete_package.zig").sectionEntry(&doc, &tree, error.AmbiguousEquationTestSection);
    for ([_][]const u8{ "", "textColor='red'", "textColor='&#35;000000'", "textColor = '#aAbBcC'" }, 0..) |attribute, index| {
        const section = try std.mem.concat(a, u8, &.{ tree.source[0..start], attribute, tree.source[start + old.len ..] });
        defer a.free(section);
        const bytes = try @import("zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = entry, .bytes = section }}, .{});
        defer a.free(bytes);
        var s = try editor.open(a, bytes, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try histories.History.initV2(&s, .{});
        defer h.deinit();
        const binding = try h.captureEquationDelete(&s, a, 0, node);
        if (index == 3) {
            try std.testing.expectEqual(@as(u32, 0xaabbcc), try color.current(a, &s, binding));
            try std.testing.expect(!try h.apply(&s, command(&.{ .before = binding, .expected_color_rgb = 0xaabbcc, .color_rgb = 0xaabbcc })));
        } else {
            try std.testing.expectError(error.UnsupportedEquationColorSource, color.current(a, &s, binding));
            try std.testing.expectError(error.UnsupportedEquationColorSource, h.apply(&s, command(&.{ .before = binding, .expected_color_rgb = 0, .color_rgb = 0 })));
        }
        try expectSave(&s, bytes);
    }
}

test "HWPX original equation accepts only the current script when recapturing color" {
    const input = try load("equation-edit");
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try histories.History.initV2(&s, .{});
    defer h.deinit();
    const old = try h.captureEquationDelete(&s, a, 0, 17);
    const value = "검😀<& over b";
    try std.testing.expect(try h.apply(&s, .{ .kind = .equation_script, .section = 0, .paragraph = 0, .start = 0, .deleted = 0, .equation_node = 17, .inserted = value }));
    const scripted = try s.save();
    defer a.free(scripted);
    try std.testing.expectError(error.StaleEquationColorLease, h.apply(&s, command(&.{ .before = old, .expected_color_rgb = 0, .color_rgb = 0x12a4c8 })));
    const part = &s.sections[0];
    const options = @import("hwpx/equation_script_session.zig").options(&s);
    const original = part.tree.sourceOf(17);
    try std.testing.expect(!try part.equation_scripts.matchesSavedObject(a, &part.tree, 17, original, options));
    const fresh = try h.captureEquationDelete(&s, a, 0, 17);
    try std.testing.expect(try h.apply(&s, command(&.{ .before = fresh, .expected_color_rgb = 0, .color_rgb = 0x12a4c8 })));
    const text = try s.equationScript(0, 17);
    defer a.free(text);
    try std.testing.expectEqualStrings(value, text);
    const after = try s.save();
    defer a.free(after);
    try std.testing.expect(try h.undo(&s));
    try expectSave(&s, scripted);
    try std.testing.expect(try h.undo(&s));
    try expectSave(&s, input);
    try std.testing.expect(try h.redo(&s));
    try expectSave(&s, scripted);
    try std.testing.expect(try h.redo(&s));
    try expectSave(&s, after);
}
