const std = @import("std");
const editor = @import("hwpx/editor_session.zig");
const histories = @import("hwpx/editor_history.zig");
const caption = @import("hwpx/table_caption_side.zig");
const a = std.testing.allocator;

fn fixture() ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/table-caption.hwpx", a, .limited(8 * 1024 * 1024));
}

fn command(request: *const caption.Request) histories.Command {
    return .{ .kind = .table_caption_side, .section = request.binding.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .table_caption_side = request };
}

fn expectSave(s: *const editor.Session, expected: []const u8) !void {
    const bytes = try s.save();
    defer a.free(bytes);
    try std.testing.expectEqualSlices(u8, expected, bytes);
}

test "HWPX original table caption side switches both ways and retains its exact paragraph queue" {
    const input = try fixture();
    defer a.free(input);
    const Case = struct { table: u32, caption_node: u32, id: u32, cache: usize, from: caption.Side, to: caption.Side, old: []const u8, new: []const u8 };
    const cases = [_]Case{
        .{ .table = 31, .caption_node = 35, .id = 1748212109, .cache = 59, .from = .top, .to = .bottom, .old = "TOP", .new = "BOTTOM" },
        .{ .table = 63, .caption_node = 67, .id = 1748212110, .cache = 91, .from = .bottom, .to = .top, .old = "BOTTOM", .new = "TOP" },
    };
    for (cases) |case| {
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try histories.History.initV2(&s, .{});
        defer h.deinit();
        const capture = try h.captureTableCaptionSide(&s, a, 0, case.table);
        try std.testing.expectEqual(case.from, capture.side);
        try std.testing.expectEqual(case.caption_node, capture.caption_node);
        try std.testing.expectError(error.StaleTableCaptionSideLease, h.apply(&s, command(&.{ .binding = capture, .expected = case.to, .side = case.to })));
        try std.testing.expect(!try h.apply(&s, command(&.{ .binding = capture, .expected = case.from, .side = case.from })));
        try expectSave(&s, input);
        const tree = &s.sections[0].tree;
        const raw = (try tree.attributeValue(a, case.caption_node, "", "side")).?.borrowedNormalizedUtf8().?;
        try std.testing.expectEqualStrings(case.old, raw);
        const pos = @intFromPtr(raw.ptr) - @intFromPtr(tree.source.ptr);
        const cache = tree.elements[case.cache];
        const expected = try std.mem.concat(a, u8, &.{
            tree.source[0..pos], case.new, tree.source[pos + raw.len .. cache.start_tag.start], tree.source[cache.end..],
        });
        defer a.free(expected);
        const request: caption.Request = .{ .binding = capture, .expected = case.from, .side = case.to };
        try std.testing.expect(try h.apply(&s, command(&request)));
        try std.testing.expectEqual(@as(u32, 1), h.revision());
        try std.testing.expectError(error.StaleTableCaptionSideLease, h.apply(&s, command(&request)));
        try std.testing.expectEqualStrings(expected, s.sections[0].tree.source);
        const edited = try s.save();
        defer a.free(edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        const after = try @import("hwpx/original_table_delete.zig").findUnique(a, &reopened.sections[0].tree, case.id);
        const observed = try caption.observe(a, &reopened, 1, 0, 0, @intCast(after));
        try std.testing.expectEqual(case.to, observed.side);
        try expectSave(&reopened, edited);
        try std.testing.expect(try h.undo(&s));
        try expectSave(&s, input);
        const undone = try h.captureTableCaptionSide(&s, a, 0, case.table);
        try std.testing.expect(!try h.apply(&s, command(&.{ .binding = undone, .expected = case.from, .side = case.from })));
        try std.testing.expect(try h.redo(&s));
        try expectSave(&s, edited);
    }
}

test "HWPX original table caption side refuses lateral owners, locks, aliases and unknown caches" {
    const input = try fixture();
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try histories.History.initV2(&s, .{});
    defer h.deinit();
    try std.testing.expectError(error.UnsupportedTableCaptionSideOwner, h.captureTableCaptionSide(&s, a, 0, 95));
    try expectSave(&s, input);
    var doc = try @import("hwpx/package.zig").inspectDocument(a, input, .{});
    defer doc.deinit(a);
    const tree = &s.sections[0].tree;
    const entry = try @import("hwpx/original_object_delete_package.zig").sectionEntry(&doc, tree, error.AmbiguousTableCaptionSideOwner);
    const cases = .{
        .{ 31, "lock=\"0\"", "lock=\"1\"", error.ProtectedTableCaptionSideOwner },
        .{ 31, "id=\"1748212109\"", "id=\"1748212110\"", error.AmbiguousOriginalTableDeleteOwner },
        .{ 36, "linkListIDRef=\"0\"", "linkListIDRef=\"1\"", error.UnsupportedTableCaptionSideOwner },
        .{ 35, "side=\"TOP\"", "side=\"&#84;OP\"", error.UnsupportedTableCaptionSideOwner },
        .{ 60, "flags=\"393216\"", "flags=\"4\"", error.UnsupportedSourceLineCache },
    };
    inline for (cases) |case| {
        const tag = tree.elements[case[0]].start_tag;
        const position = tag.start + (std.mem.indexOf(u8, tree.source[tag.start..tag.end], case[1]) orelse return error.MissingTestCaptionAttribute);
        const xml = try std.mem.concat(a, u8, &.{ tree.source[0..position], case[2], tree.source[position + case[1].len ..] });
        defer a.free(xml);
        const changed = try @import("zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = entry, .bytes = xml }}, .{});
        defer a.free(changed);
        var other = try editor.open(a, changed, .{});
        defer other.deinit();
        try std.testing.expectError(case[3], caption.observe(a, &other, 1, 0, 0, 31));
        try expectSave(&other, changed);
    }
}

test "HWPX original table caption side wire is exact and excludes lateral values" {
    const wire = @import("wasm/hwpx_table_caption_side_wire.zig");
    const start = "{\"schemaVersion\":1,\"lease\":\"17\",\"expected\":\"top\",\"side\":";
    const request = try wire.parseApply(a, start ++ "\"bottom\"}");
    try std.testing.expectEqual(@as(u64, 17), request.lease);
    try std.testing.expectEqual(caption.Side.top, request.expected);
    try std.testing.expectEqual(caption.Side.bottom, request.side);
    try std.testing.expectError(error.InvalidTableCaptionSideRequest, wire.parseApply(a, start ++ "\"left\"}"));
    try std.testing.expectError(error.InvalidTableCaptionSideRequest, wire.parseApply(a, start ++ "\"BOTTOM\"}"));
    try std.testing.expectError(error.InvalidTableCaptionSideRequest, wire.parseApply(a, start ++ "\"bottom\",\"extra\":true}"));
    try std.testing.expectError(error.InvalidTableCaptionSideRequest, wire.parseRelease(a, "{\"schemaVersion\":1,\"lease\":\"017\"}"));
    const capture = try wire.capture(a, 17, .{ .scope = 1, .serial = 2, .revision = 3, .section = 0, .table_node = 31, .caption_node = 35, .side = .top, .package_sha256 = @splat(0) });
    defer a.free(capture);
    try std.testing.expectEqualStrings("{\"schemaVersion\":1,\"lease\":\"17\",\"section\":0,\"tableNode\":31,\"captionNode\":35,\"historyRevision\":3,\"side\":\"top\"}", capture);
}
