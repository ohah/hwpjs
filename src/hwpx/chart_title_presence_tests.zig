const std = @import("std");
const a = std.testing.allocator;
const service = @import("chart_title_presence.zig");
const editor = @import("editor_session.zig");
const history_mod = @import("editor_history.zig");
const paired = @import("chart_series_structure_package.zig");
const title_edit = @import("chart_title_edit.zig");
const test_title = "  새 제목 😀 <&> _x0041_  ";

fn digest(bytes: []const u8) [32]u8 {
    var hash: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &hash, .{});
    return hash;
}

fn command(request: *const service.Request) history_mod.Command {
    return .{ .kind = .chart_title_presence, .section = request.binding.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .chart_title_presence = request };
}

fn expectSave(session: *const editor.Session, expected: []const u8) !void {
    const bytes = try session.save();
    defer a.free(bytes);
    try std.testing.expectEqualSlices(u8, expected, bytes);
}

fn createFixture() ![]u8 {
    const source = try @import("../new_document/hwpx.zig").create(a);
    defer a.free(source);
    const result = try @import("chart_create.zig").prepare(a, source, .{
        .expected_source_sha256 = digest(source),
        .target = .{ .section = 0, .paragraph = 1, .unit = 0, .expected_text = "" },
        .size = .{ .width = 21600, .height = 14400 },
        .data = .{ .categories = &.{"A"}, .series = &.{
            .{ .name = "S", .values = &.{"1"}, .family = .column, .value_axis = .primary },
            .{ .name = "L", .values = &.{"2"}, .family = .line, .value_axis = .secondary },
        }, .combo = .{ .secondary_axis = .{ .minimum = "0", .maximum = "10" } } },
    });
    // Transfer the allocated bytes to the test.
    return result.bytes;
}

fn observe(session: *editor.Session, history: *const history_mod.History, wrapper: u32) !service.Observation {
    return service.observe(a, session, .{ .instance = 1, .view = 1, .revision = history.revision() }, 0, wrapper);
}

test "HWPX chart title presence edits the exact pair and preserves managed archive history" {
    const base = try createFixture();
    defer a.free(base);
    var session = try editor.open(a, base, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try history_mod.History.initV2(&session, .{});
    defer history.deinit();
    const wrappers = try @import("chart_current_snapshot.zig").nodes(a, &session, 0);
    defer a.free(wrappers);
    const wrapper: u32 = @intCast(wrappers[0]);
    const absent = try observe(&session, &history, wrapper);
    defer absent.deinit(a);
    try std.testing.expect(absent.title == null);
    const add: service.Request = .{ .binding = absent.binding, .expected = null, .value = test_title };
    const start = history.revisionCount();
    try std.testing.expect(try history.apply(&session, command(&add)));
    try std.testing.expectEqual(start + 1, history.revisionCount());
    try std.testing.expectError(error.StaleChartTitlePresence, history.apply(&session, command(&add)));
    const titled = try session.save();
    defer a.free(titled);
    const captured = try observe(&session, &history, wrapper);
    defer captured.deinit(a);
    try std.testing.expectEqualStrings(test_title, captured.title.?);

    var original = try paired.load(a, base, 0, .{ .wrapper = wrapper }, 1024 * 1024);
    defer original.deinit(a);
    var present = try paired.load(a, titled, 0, .{ .wrapper = wrapper }, 1024 * 1024);
    defer present.deinit(a);
    const entries = original.document.archive.entries;
    try std.testing.expectEqual(entries.len, present.document.archive.entries.len);
    for (entries, present.document.archive.entries, 0..) |left, right, index| {
        try std.testing.expectEqualStrings(left.name, right.name);
        if (index == original.chart_index or index == original.ole_index) continue;
        const x = try original.document.archive.decode(left, 1024 * 1024);
        defer a.free(x);
        const y = try present.document.archive.decode(right, 1024 * 1024);
        defer a.free(y);
        try std.testing.expectEqualSlices(u8, x, y);
    }
    const title_at = @import("chart_create_title.zig").chart_start.len;
    const title_end = std.mem.indexOf(u8, present.xml, "</c:title>").? + "</c:title>".len;
    try std.testing.expectEqualStrings(original.xml[0..title_at], present.xml[0..title_at]);
    try std.testing.expectEqualStrings(original.xml[title_at..], present.xml[title_end..]);
    _ = try @import("chart_series_structure.zig").discoverCombo(a, present.xml);

    const replaced = "다시\n변경";
    const writable = try title_edit.observe(a, &session, .{ .instance = 1, .view = 1, .revision = history.revision() }, 0, wrapper);
    defer writable.deinit(a);
    try std.testing.expect(try history.apply(&session, .{
        .kind = .chart_rich_text,
        .section = 0,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = replaced,
        .chart_node = wrapper,
        .chart_text = writable.ordinal,
    }));
    const replaced_bytes = try session.save();
    defer a.free(replaced_bytes);
    const recaptured = try observe(&session, &history, wrapper);
    defer recaptured.deinit(a);
    try std.testing.expectEqualStrings(replaced, recaptured.title.?);
    const remove: service.Request = .{ .binding = recaptured.binding, .expected = replaced, .value = null };
    try std.testing.expect(try history.apply(&session, command(&remove)));
    const cleared = try session.save();
    defer a.free(cleared);
    var cleared_pair = try paired.load(a, cleared, 0, .{ .wrapper = wrapper }, 1024 * 1024);
    defer cleared_pair.deinit(a);
    try std.testing.expectEqualStrings(original.xml, cleared_pair.xml);
    var reopened = try editor.open(a, cleared, .{});
    defer reopened.deinit();
    const empty = try observe(&reopened, &history, wrapper);
    defer empty.deinit(a);
    try std.testing.expect(empty.title == null);

    try std.testing.expect(try history.undo(&session));
    try expectSave(&session, replaced_bytes);
    try std.testing.expect(try history.undo(&session));
    try expectSave(&session, titled);
    try std.testing.expect(try history.undo(&session));
    try expectSave(&session, base);
    try std.testing.expect(try history.redo(&session));
    try expectSave(&session, titled);
    try std.testing.expect(try history.redo(&session));
    try expectSave(&session, replaced_bytes);
    try std.testing.expect(try history.redo(&session));
    try expectSave(&session, cleared);
}

test "HWPX chart title presence refuses a foreign direct title while legacy capture remains writable" {
    const base = try createFixture();
    defer a.free(base);
    var first = try editor.open(a, base, .{});
    defer first.deinit();
    const wrappers = try @import("chart_current_snapshot.zig").nodes(a, &first, 0);
    defer a.free(wrappers);
    const wrapper: u32 = @intCast(wrappers[0]);
    var pair = try paired.load(a, base, 0, .{ .wrapper = wrapper }, 1024 * 1024);
    defer pair.deinit(a);
    const owned = try @import("chart_create_title.zig").insert(a, pair.xml, test_title);
    defer a.free(owned);
    const foreign = try std.mem.replaceOwned(u8, a, owned, "<a:r><a:t>", "<a:r><a:rPr lang=\"ko-KR\"/><a:t>");
    defer a.free(foreign);
    const fixture = try paired.replaceBoundXml(a, base, &pair, foreign, 1024 * 1024, .created);
    defer a.free(fixture);
    var session = try editor.open(a, fixture, .{});
    defer session.deinit();
    const frame: service.Frame = .{ .instance = 1, .view = 1, .revision = 0 };
    try std.testing.expectError(error.UnsupportedChartTitlePresence, service.observe(a, &session, frame, 0, wrapper));
    const legacy = try title_edit.observe(a, &session, frame, 0, wrapper);
    defer legacy.deinit(a);
    try std.testing.expectEqualStrings(test_title, legacy.title);
    try expectSave(&session, fixture);
}

test "HWPX chart title presence switches the Korean bar title and automatic flag together" {
    const t = std.testing;
    const dir = "apps/docs/docs/public/editor/fixtures/";
    const yes = "<c:autoTitleDeleted val=\"1\"/>";
    const no = "<c:autoTitleDeleted val=\"0\"/>";
    const limit = 2 * 1024 * 1024;
    const bar = @import("chart_bar_direction_edit.zig");
    for ([_][]const u8{ dir ++ "chart-data-edit.hwpx", dir ++ "hwpx-table-insert-default-border.hwpx" }) |file| {
        const base = try std.Io.Dir.cwd().readFileAlloc(t.io, file, a, .limited(limit));
        defer a.free(base);
        var session = try editor.open(a, base, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try history_mod.History.initV2(&session, .{});
        defer history.deinit();
        const wrappers = try @import("chart_current_snapshot.zig").nodes(a, &session, 0);
        defer a.free(wrappers);
        const wrapper: u32 = @intCast(wrappers[0]);
        const titled = try observe(&session, &history, wrapper);
        defer titled.deinit(a);
        try t.expectEqualStrings("차트 데이터 편집 예제", titled.title.?);
        const remove: service.Request = .{ .binding = titled.binding, .expected = titled.title, .value = null };
        try t.expect(try history.apply(&session, command(&remove)));
        try t.expectError(error.StaleChartTitlePresence, history.apply(&session, command(&remove)));
        const empty = try session.save();
        defer a.free(empty);
        var prior = try paired.loadForProfile(a, base, 0, .{ .wrapper = wrapper }, limit, .authored_title);
        defer prior.deinit(a);
        var current = try paired.loadForProfile(a, empty, 0, .{ .wrapper = wrapper }, limit, .authored_title);
        defer current.deinit(a);
        const start = std.mem.indexOf(u8, prior.xml, "<c:title>").?;
        const after = std.mem.indexOf(u8, prior.xml, no).? + no.len;
        try t.expectEqualStrings(prior.xml[0..start], current.xml[0..start]);
        try t.expectEqualStrings(yes, current.xml[start..][0..yes.len]);
        try t.expectEqualStrings(prior.xml[after..], current.xml[start + yes.len ..]);
        var parsed = try @import("chart_tree.zig").parse(a, current.xml, 0, .{});
        defer parsed.deinit(a);
        const transposed = try bar.write(a, &parsed, .{ .expected = .col, .value = .bar }, limit);
        defer a.free(transposed);
        const stacked = try @import("chart_bar_grouping_edit.zig").write(a, &parsed, .{ .expected = .clustered, .value = .stacked }, limit);
        defer a.free(stacked);
        const absent = try observe(&session, &history, wrapper);
        defer absent.deinit(a);
        try t.expect(absent.title == null);
        const add: service.Request = .{ .binding = absent.binding, .expected = null, .value = test_title };
        try t.expect(try history.apply(&session, command(&add)));
        const saved = try session.save();
        defer a.free(saved);
        var final = try paired.loadForProfile(a, saved, 0, .{ .wrapper = wrapper }, limit, .authored_title);
        defer final.deinit(a);
        const expected = try std.mem.replaceOwned(u8, a, prior.xml, titled.title.?, "  새 제목 😀 &lt;&amp;&gt; _x0041_  ");
        defer a.free(expected);
        try t.expectEqualStrings(expected, final.xml);
        try t.expect(try history.undo(&session));
        try expectSave(&session, empty);
        try t.expect(try history.undo(&session));
        try expectSave(&session, base);
        try t.expect(try history.redo(&session));
        try t.expect(try history.redo(&session));
        try expectSave(&session, saved);

        for ([_][]const u8{ "", yes, no ++ no, "<c:autoTitleDeleted val=\"false\"/>", no ++ "<!--gap-->" }) |sub| {
            const xml = try std.mem.replaceOwned(u8, a, prior.xml, no, sub);
            defer a.free(xml);
            const changed = try paired.replaceBoundXml(a, base, &prior, xml, limit, .authored_title);
            defer a.free(changed);
            var bad = try editor.open(a, changed, .{});
            defer bad.deinit();
            try t.expectError(error.UnsupportedChartTitlePresence, observe(&bad, &history, wrapper));
            try expectSave(&bad, changed);
        }
    }
}
