const std = @import("std");
const a = std.testing.allocator;
const api = @import("chart_create.zig");
const create = @import("chart_create_xml.zig");
const title_editor = @import("chart_title_edit.zig");
const title_writer = @import("chart_create_title.zig");
const structure = @import("chart_series_structure.zig");
const editor = @import("editor_session.zig");
const History = @import("editor_history.zig").History;
const chart_tree = @import("chart_tree.zig");
const title = "  한글 😀 <&> _x0041_  ";
const input_wire = "{\"target\":{\"section\":0,\"paragraph\":1,\"unit\":0,\"expected_text\":\"\"},\"size\":{\"width\":21600,\"height\":14400},\"data\":{\"categories\":[\"A\"],\"series\":[{\"name\":\"S\",\"values\":[\"1\"]}]}";

fn digest(bytes: []const u8) [32]u8 {
    var result: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &result, .{});
    return result;
}

fn fragment(xml: []const u8) ![]const u8 {
    const first = std.mem.indexOf(u8, xml, "<c:title>") orelse return error.MissingChartTitle;
    const end = std.mem.indexOfPos(u8, xml, first, "</c:title>") orelse return error.MissingChartTitle;
    return xml[first .. end + "</c:title>".len];
}

test "chart create title strict optional wire and scalar limits" {
    var absent = try api.parseRequest(a, input_wire ++ "}", @splat(0));
    defer absent.deinit();
    try std.testing.expect(absent.request.title == null);
    var parsed = try api.parseRequest(a, input_wire ++ ",\"title\":\"" ++ title ++ "\"}", @splat(0));
    defer parsed.deinit();
    try std.testing.expectEqualStrings(title, parsed.request.title.?);
    for ([_][]const u8{
        "null", "true", "9", "\"\"", "\"\\t\"", "\"\\r\"", "\"\\n\"", "\"\\u0000\"", "\"\\uffff\"", "\"A\",\"title\":\"B\"",
    }) |value| {
        const wire = try std.mem.concat(a, u8, &.{ input_wire, ",\"title\":", value, "}" });
        defer a.free(wire);
        if (api.parseRequest(a, wire, @splat(0))) |accepted| {
            var owned = accepted;
            owned.deinit();
            return error.ExpectedChartTitleRefusal;
        } else |err| try std.testing.expect(err != error.OutOfMemory);
    }
    var emoji: [4 * 129]u8 = undefined;
    for (0..129) |index| @memcpy(emoji[index * 4 ..][0..4], "😀");
    const ascii: [129]u8 = @splat('a');
    try title_writer.validate(emoji[0 .. 4 * 128]);
    try std.testing.expectError(error.InvalidChartCreateTitle, title_writer.validate(&emoji));
    try std.testing.expectError(error.InvalidChartCreateTitle, title_writer.validate(&ascii));
}

test "chart create title joins all authored envelopes without changing untitled bytes" {
    const legacy: api.Data = .{ .categories = &.{"A"}, .series = &.{.{ .name = "S", .values = &.{"1"} }} };
    const profile: api.Profile = .{ .kind = .bar3DChart, .bar_direction = .col, .grouping = .clustered };
    for ([_]struct { data: api.Data, chart: ?api.Profile = null }{
        .{ .data = legacy },
        .{ .data = legacy, .chart = profile },
        .{ .data = combo(false) },
        .{ .data = combo(true) },
    }) |example| {
        const old = try create.createFor(a, example.data, example.chart);
        defer a.free(old);
        if (example.chart == null and example.data.combo == null)
            try std.testing.expectEqualStrings(@embedFile("chart_create_legacy_golden.xml"), old);
        const emitted = try title_writer.insert(a, old, title);
        defer a.free(emitted);
        const raw = try fragment(emitted);
        const start = @intFromPtr(raw.ptr) - @intFromPtr(emitted.ptr);
        try std.testing.expect(std.mem.endsWith(u8, emitted[0..start], "<c:chart>"));
        try std.testing.expectEqualStrings(old[0..start], emitted[0..start]);
        try std.testing.expectEqualStrings(old[start..], emitted[start + raw.len ..]);
        try std.testing.expect(std.mem.indexOf(u8, raw, "  한글 😀 &lt;&amp;&gt; _x0041_  ") != null);

        var tree = try chart_tree.parse(a, emitted, 0, .{});
        defer tree.deinit(a);
        const chart = tree.elements[0].first_child.?;
        try std.testing.expect((try title_writer.canonicalNode(a, &tree, chart)) != null);
    }
}

fn combo(dual: bool) api.Data {
    return .{
        .categories = &.{"A"},
        .series = if (dual) &.{
            .{ .name = "Bar", .values = &.{"1"}, .family = .column, .value_axis = .primary },
            .{ .name = "Line", .values = &.{"2"}, .family = .line, .value_axis = .secondary },
        } else &.{
            .{ .name = "Bar", .values = &.{"1"}, .family = .column, .value_axis = .primary },
            .{ .name = "Line", .values = &.{"2"}, .family = .line, .value_axis = .primary },
        },
        .combo = if (dual) .{ .secondary_axis = .{ .minimum = "0", .maximum = "10" } } else .{},
    };
}

test "chart create title series structure preserves title on single and both combo plots" {
    const profile: api.Profile = .{ .kind = .lineChart, .grouping = .standard };
    const first: api.Series = .{ .name = "S", .values = &.{"1"} };
    const next: api.Series = .{ .name = "New", .values = &.{"3"} };
    const single: api.Data = .{ .categories = &.{"A"}, .series = &.{first} };
    const plain = try create.createFor(a, single, profile);
    defer a.free(plain);
    const original = try title_writer.insert(a, plain, title);
    defer a.free(original);
    const added = try structure.write(a, original, single, .{ .expected_xml_sha256 = digest(original), .profile = profile, .change = .{ .append = next } });
    defer a.free(added.xml);
    try std.testing.expectEqualStrings(try fragment(original), try fragment(added.xml));
    const removed = try structure.write(a, added.xml, .{ .categories = single.categories, .series = &.{ first, next } }, .{
        .expected_xml_sha256 = digest(added.xml),
        .profile = profile,
        .change = .{ .remove = added.identity.index },
    });
    defer a.free(removed.xml);
    try std.testing.expectEqualStrings(original, removed.xml);

    for ([_]bool{ false, true }) |dual| {
        const old = try create.createFor(a, combo(dual), null);
        defer a.free(old);
        const titled = try title_writer.insert(a, old, title);
        defer a.free(titled);
        const observed = try structure.discoverCombo(a, titled);
        for (observed.plots, 0..) |plot, index| {
            const combo_added = try structure.writeCombo(a, titled, .{ .node = plot.plotNode, .chart_sha256 = observed.chartSha256 }, .{ .append = next });
            defer a.free(combo_added.xml);
            const after = try structure.discoverCombo(a, combo_added.xml);
            try std.testing.expectEqualStrings(try fragment(titled), try fragment(combo_added.xml));
            const combo_removed = try structure.writeCombo(a, combo_added.xml, .{ .node = after.plots[index].plotNode, .chart_sha256 = after.chartSha256 }, .{ .remove = combo_added.identity.index });
            defer a.free(combo_removed.xml);
            try std.testing.expectEqualStrings(titled, combo_removed.xml);
        }
        const raw = try fragment(titled);
        const bad = try std.mem.replaceOwned(u8, a, titled, raw, "<c:title><c:tx><c:strRef/></c:tx></c:title>");
        defer a.free(bad);
        try std.testing.expectError(error.UnsupportedChartSeriesStructure, structure.discoverCombo(a, bad));
    }
}

test "chart create title paired package can edit title and exact history reopens" {
    const input = try @import("../new_document/hwpx.zig").create(a);
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try History.initV2(&session, .{});
    defer history.deinit();
    var request = try api.parseRequest(a, input_wire ++ ",\"title\":\"" ++ title ++ "\"}", digest(input));
    defer request.deinit();
    try std.testing.expect(try history.apply(&session, .{ .kind = .chart_create, .paragraph = 1, .start = 0, .deleted = 0, .inserted = "", .chart_create = &request.request }));
    const created = try session.save();
    defer a.free(created);
    const wrappers = try @import("chart_current_snapshot.zig").nodes(a, &session, 0);
    defer a.free(wrappers);
    const wrapper = wrappers[0];
    const captured = try title_editor.observe(a, &session, .{ .instance = 1, .view = 1, .revision = history.revision() }, 0, @intCast(wrapper));
    defer captured.deinit(a);
    try std.testing.expectEqualStrings(title, captured.title);
    const new_title = "다른 제목\n😀";
    try std.testing.expect(try history.apply(&session, .{ .kind = .chart_rich_text, .paragraph = 0, .start = 0, .deleted = 0, .inserted = new_title, .chart_node = wrapper, .chart_text = captured.ordinal }));
    const edited = try session.save();
    defer a.free(edited);
    var reopened = try editor.open(a, edited, .{});
    defer reopened.deinit();
    var pair = try @import("chart_series_structure_package.zig").load(a, edited, 0, .{ .wrapper = wrapper }, 1024 * 1024);
    defer pair.deinit(a);
    const current = try title_editor.observe(a, &reopened, .{ .instance = 2, .view = 0, .revision = 0 }, 0, @intCast(wrapper));
    defer current.deinit(a);
    try std.testing.expectEqualStrings(new_title, current.title);
    const series_edit = try structure.write(a, pair.xml, request.request.data, .{ .expected_xml_sha256 = digest(pair.xml), .profile = null, .change = .{ .append = .{ .name = "Peer", .values = &.{"4"} } } });
    defer a.free(series_edit.xml);
    try std.testing.expectEqualStrings(try fragment(pair.xml), try fragment(series_edit.xml));

    try std.testing.expect(try history.undo(&session));
    try expectSave(&session, created);
    try std.testing.expect(try history.undo(&session));
    try expectSave(&session, input);
    try std.testing.expect(try history.redo(&session));
    try expectSave(&session, created);
    try std.testing.expect(try history.redo(&session));
    try expectSave(&session, edited);
}

fn expectSave(session: *const editor.Session, expected: []const u8) !void {
    const saved = try session.save();
    defer a.free(saved);
    try std.testing.expectEqualSlices(u8, expected, saved);
}
