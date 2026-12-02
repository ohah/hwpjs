const std = @import("std");
const editor = @import("editor_session.zig");
const histories = @import("editor_history.zig");
const snapshot = @import("chart_current_snapshot.zig");
const structure = @import("chart_series_structure.zig");
const Request = @import("chart_series_structure_history.zig").Request;
const Profile = @import("chart_create_profile.zig").Profile;
const Series = @import("chart_create_data.zig").Series;
const a = std.testing.allocator;

fn hash(bytes: []const u8) [32]u8 {
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &digest, .{});
    return digest;
}

fn wrapper(session: *const editor.Session) !usize {
    const nodes = try snapshot.nodes(a, session, 0);
    defer a.free(nodes);
    try std.testing.expectEqual(@as(usize, 1), nodes.len);
    return nodes[0];
}

fn valueCommand(node: usize, point: usize, value: []const u8) histories.Command {
    return .{ .kind = .chart_point, .paragraph = 0, .start = 0, .deleted = 0, .inserted = value, .chart_node = node, .chart_point = point };
}

fn structureCommand(request: *const Request) histories.Command {
    return .{ .kind = .chart_series_structure, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .chart_series_structure = request };
}

fn expectSave(session: *editor.Session, expected: []const u8) !void {
    const bytes = try session.save();
    defer a.free(bytes);
    try std.testing.expectEqualSlices(u8, expected, bytes);
}

fn exercise(comptime fixture_kind: []const u8, comptime evidence_file: []const u8, p: Profile, change: structure.Change) !void {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "fixtures/newcharts/chart-create-" ++ fixture_kind ++ ".hwpx", a, .limited(1024 * 1024));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();

    const base = try session.save();
    defer a.free(base);
    try std.testing.expect(try history.apply(&session, valueCommand(try wrapper(&session), 3, "7.25")));
    const before = try session.save();
    defer a.free(before);
    const capture_serial = session.mutation_serial;
    const capture_revision = history.revision();
    var captured = try history.captureChartSeries(&session, a, 0, try wrapper(&session));
    defer captured.deinit();
    try std.testing.expectEqual(capture_serial, session.mutation_serial);
    try std.testing.expectEqual(capture_revision, history.revision());
    try std.testing.expectEqualDeep(@as(?Profile, p), captured.profile);
    try std.testing.expectEqual(@as(usize, if (change == .remove) 2 else 1), captured.series.len);
    try std.testing.expectEqualStrings("S<&_x0041_😀", captured.series[0].name);
    try std.testing.expectEqualStrings("_x0041_", captured.categories[2]);
    const request: Request = .{ .binding = captured.binding, .change = change };
    try std.testing.expectEqual(hash(before), request.binding.package_sha256);

    var foreign = try editor.open(a, input, .{});
    defer foreign.deinit();
    foreign.history_delta_managed = true;
    var other_history = try histories.History.initV2(&foreign, .{});
    defer other_history.deinit();
    try std.testing.expect(try other_history.apply(&foreign, valueCommand(try wrapper(&foreign), 3, "7.25")));
    var other = try other_history.captureChartSeries(&foreign, a, 0, try wrapper(&foreign));
    defer other.deinit();
    try std.testing.expectEqual(captured.binding.package_sha256, other.binding.package_sha256);
    try std.testing.expectEqual(captured.binding.mutation_serial, other.binding.mutation_serial);
    try std.testing.expectError(error.StaleChartSeriesStructure, other_history.apply(&foreign, structureCommand(&request)));

    var wrong = request;
    wrong.binding.chart_sha256[0] ^= 1;
    try std.testing.expectError(error.SourceBindingMismatch, history.apply(&session, structureCommand(&wrong)));
    wrong = request;
    wrong.binding.pair_sha256[0] ^= 1;
    try std.testing.expectError(error.SourceBindingMismatch, history.apply(&session, structureCommand(&wrong)));
    const before_count = history.revisionCount();
    const before_serial = session.mutation_serial;
    try std.testing.expect(try history.apply(&session, structureCommand(&request)));
    try std.testing.expectEqual(before_count + 1, history.revisionCount());
    try std.testing.expectEqual(before_serial + 1, session.mutation_serial);
    const structural_revision = history.revision();
    const structural = try session.save();
    defer a.free(structural);

    const post_point: usize = if (change == .append) 9 else 4;
    const post_value = if (change == .append) "-9.50" else "8.50";
    try std.testing.expect(try history.apply(&session, valueCommand(try wrapper(&session), post_point, post_value)));
    const final = try session.save();
    defer a.free(final);

    try std.testing.expect(try history.undo(&session));
    try std.testing.expectEqual(structural_revision, history.revision());
    try expectSave(&session, structural);
    try std.testing.expect(try history.undo(&session));
    try expectSave(&session, before);

    // Even an identical package after undo is a different mutation epoch.
    try std.testing.expectError(error.StaleChartSeriesStructure, history.apply(&session, structureCommand(&request)));
    var refused = request;
    refused.binding.revision = history.revision();
    refused.binding.mutation_serial = session.mutation_serial;
    refused.change = .{ .remove = 999 };
    const retained_count = history.revisionCount();
    try std.testing.expectError(error.ChartSeriesNotFound, history.apply(&session, structureCommand(&refused)));
    try std.testing.expectEqual(refused.binding.revision, history.revision());
    try std.testing.expectEqual(refused.binding.mutation_serial, session.mutation_serial);
    try std.testing.expectEqual(retained_count, history.revisionCount());
    try expectSave(&session, before);

    try std.testing.expect(try history.undo(&session));
    try expectSave(&session, base);
    try std.testing.expect(try history.redo(&session));
    try expectSave(&session, before);
    try std.testing.expect(try history.redo(&session));
    try expectSave(&session, structural);
    try std.testing.expect(try history.redo(&session));
    try expectSave(&session, final);
    try std.testing.expect(!try history.redo(&session));

    var fresh = try editor.open(a, final, .{});
    defer fresh.deinit();
    var points = try snapshot.read(a, &fresh, 0, try wrapper(&fresh));
    defer points.deinit(a);
    try std.testing.expectEqual(@as(usize, if (change == .append) 12 else 6), points.values.points.len);
    try std.testing.expectEqualStrings("7.25", points.values.points[3].value);
    try std.testing.expectEqualStrings(post_value, points.values.points[post_point].value);
    try expectSave(&fresh, final);

    if (try @import("../testing/evidence_output.zig").Sink.fromEnviron(a, std.testing.io, std.testing.environ, "HWPJS_SERIES_HISTORY_EVIDENCE")) |value| {
        var sink = value;
        defer sink.deinit();
        try sink.writeFile(evidence_file, final);
    }
}

const appended: Series = .{ .name = "추가 계열<&😀", .values = &.{ "-3.25", "4", "5" } };

test "series structure managed history bar add mixed edits and reopen" {
    try exercise("barChart", "bar-add-values.hwpx", .{ .kind = .barChart, .bar_direction = .bar, .grouping = .percentStacked }, .{ .append = appended });
}

test "series structure managed history line add mixed edits and reopen" {
    try exercise("lineChart", "line-add-values.hwpx", .{ .kind = .lineChart, .grouping = .stacked }, .{ .append = appended });
}

test "series structure managed history public percent area adds with point edits and reopens" {
    try exercise("areaChart", "area-add-values.hwpx", .{ .kind = .areaChart, .grouping = .percentStacked }, .{ .append = appended });
}

test "series structure managed history doughnut remove mixed edits and reopen" {
    try exercise("doughnutChart", "doughnut-remove-values.hwpx", .{ .kind = .doughnutChart }, .{ .remove = 1 });
}

test "series structure capture remaps a shifted wrapper in the saved candidate" {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "fixtures/newcharts/chart-create-barChart.hwpx", a, .limited(1024 * 1024));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    const live_node = try wrapper(&session);
    try std.testing.expect(try history.apply(&session, .{ .kind = .split_anchored, .paragraph = session.sections[0].first_paragraph, .start = 0, .deleted = 0, .inserted = "" }));
    const shifted = try session.save();
    defer a.free(shifted);
    var saved = try editor.open(a, shifted, .{});
    defer saved.deinit();
    const physical = try wrapper(&saved);
    try std.testing.expect(physical != live_node);
    var capture = try history.captureChartSeries(&session, a, 0, live_node);
    defer capture.deinit();
    try std.testing.expectEqual(live_node, capture.binding.live_wrapper);
    try std.testing.expectEqual(physical, capture.binding.saved_wrapper);
    const request: Request = .{ .binding = capture.binding, .change = .{ .append = appended } };
    var wrong = request;
    wrong.binding.saved_wrapper = live_node;
    try std.testing.expectError(error.SourceBindingMismatch, history.apply(&session, structureCommand(&wrong)));
    try expectSave(&session, shifted);
    try std.testing.expect(try history.apply(&session, structureCommand(&request)));
    const after = try session.save();
    defer a.free(after);
    var fresh = try editor.open(a, after, .{});
    defer fresh.deinit();
    var points = try snapshot.read(a, &fresh, 0, try wrapper(&fresh));
    defer points.deinit(a);
    try std.testing.expectEqualStrings("-3.25", points.values.points[9].value);
    try std.testing.expect(try history.undo(&session));
    try expectSave(&session, shifted);
    try std.testing.expect(try history.redo(&session));
    try expectSave(&session, after);
}

const combo_xml = @embedFile("../testing/fixtures/chart-combo-structure.xml");
const transaction = @import("chart_series_structure_package.zig");

fn comboArchive(xml: []const u8) ![]u8 {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "fixtures/newcharts/chart-create-barChart.hwpx", a, .limited(1024 * 1024));
    defer a.free(input);
    var single = try editor.open(a, input, .{});
    defer single.deinit();
    var source = try transaction.load(a, input, 0, .{ .wrapper = try wrapper(&single) }, 1024 * 1024);
    defer source.deinit(a);
    const ole = try @import("chart_create_ole.zig").create(a, xml);
    defer a.free(ole);
    return @import("../zip/replace_writer.zig").write(a, input, &.{
        .{ .entry_index = source.chart_index, .bytes = xml },
        .{ .entry_index = source.ole_index, .bytes = ole },
    }, .{});
}

fn terminalBarXml() ![]u8 {
    var tree = try @import("chart_tree.zig").parse(a, combo_xml, 0, .{});
    defer tree.deinit(a);
    const tags = [_][]const u8{ "<c:order val=\"2\"/>", "<c:order val=\"3\"/>", "<c:order val=\"0\"/>", "<c:order val=\"1\"/>" };
    var changes: [4]@import("xml_source_writer.zig").Change = undefined;
    var count: usize = 0;
    for (tree.elements) |node| {
        if (!node.is(@import("chart_namespace.zig").uri, "order")) continue;
        if (count == tags.len) return error.InvalidTestFixture;
        changes[count] = .{ .start = node.start_tag.start, .end = node.end, .text = "", .serialized_xml = tags[count] };
        count += 1;
    }
    try std.testing.expectEqual(tags.len, count);
    return @import("xml_source_writer.zig").write(a, combo_xml, &changes, 1024 * 1024);
}

fn checkUnrelatedArchive(before: *const transaction.Source, after: *const transaction.Source) !void {
    const old_entries = before.document.archive.entries;
    const new_entries = after.document.archive.entries;
    try std.testing.expectEqual(old_entries.len, new_entries.len);
    for (old_entries, new_entries, 0..) |old, new, i| {
        try std.testing.expectEqualStrings(old.name, new.name);
        if (i == before.chart_index or i == before.ole_index) continue;
        const previous = try before.document.archive.decode(old, 1024 * 1024);
        defer a.free(previous);
        const current = try after.document.archive.decode(new, 1024 * 1024);
        defer a.free(current);
        try std.testing.expectEqualSlices(u8, previous, current);
    }
}

fn exerciseCombo(xml: []const u8, selected_index: usize) !void {
    const input = try comboArchive(xml);
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    const chart = try wrapper(&session);
    var before = try transaction.load(a, input, 0, .{ .wrapper = chart }, 1024 * 1024);
    defer before.deinit(a);
    var tree = try @import("chart_tree.zig").parse(a, before.xml, 0, .{});
    defer tree.deinit(a);
    var plots = try @import("chart_plot_values.zig").collect(a, &tree, .{});
    defer plots.deinit(a);
    const chosen = plots.plots[selected_index];
    const peer = plots.plots[1 - selected_index];
    const selection: structure.PlotSelection = .{ .node = chosen.node, .chart_sha256 = hash(before.xml) };
    const v0 = history.revision();
    try std.testing.expectError(error.UnsupportedChartSeriesStructure, history.captureChartSeries(&session, a, 0, chart));
    var captured_peer = try history.captureChartSeriesSelected(&session, a, 0, chart, .{ .node = peer.node, .chart_sha256 = selection.chart_sha256 });
    defer captured_peer.deinit();
    try std.testing.expectEqual(peer.kind, captured_peer.profile.?.kind);
    try std.testing.expectError(error.StaleChartPlotSelection, history.captureChartSeriesSelected(&session, a, 0, chart, .{ .node = chosen.node, .chart_sha256 = @splat(0) }));
    try std.testing.expectError(error.InvalidChartPlotSelection, history.captureChartSeriesSelected(&session, a, 0, chart, .{ .node = chosen.series_nodes[0], .chart_sha256 = selection.chart_sha256 }));
    try std.testing.expectEqual(v0, history.revision());
    try expectSave(&session, input);
    var captured = try history.captureChartSeriesSelected(&session, a, 0, chart, selection);
    defer captured.deinit();
    try std.testing.expectEqual(chosen.kind, captured.profile.?.kind);
    try std.testing.expectEqual(chosen.node, captured.binding.plot_node.?);
    try std.testing.expectEqual(@as(usize, 2), captured.series.len);
    try std.testing.expectEqualStrings(if (selected_index == 0) "Bar A" else "Line A", captured.series[0].name);
    const request: Request = .{ .binding = captured.binding, .change = .{ .append = .{ .name = "New", .values = &.{ "7", "-3", "15" } } } };
    try std.testing.expect(try history.apply(&session, structureCommand(&request)));
    const output = try session.save();
    defer a.free(output);
    try std.testing.expectError(error.StaleChartSeriesStructure, history.apply(&session, structureCommand(&request)));
    try std.testing.expectError(error.StaleChartPlotSelection, history.captureChartSeriesSelected(&session, a, 0, try wrapper(&session), selection));
    try expectSave(&session, output);

    var reopened = try editor.open(a, output, .{});
    defer reopened.deinit();
    var saved = try transaction.load(a, output, 0, .{ .wrapper = try wrapper(&reopened) }, 1024 * 1024);
    defer saved.deinit(a);
    try checkUnrelatedArchive(&before, &saved);
    var after_tree = try @import("chart_tree.zig").parse(a, saved.xml, 0, .{});
    defer after_tree.deinit(a);
    var after_plots = try @import("chart_plot_values.zig").collect(a, &after_tree, .{});
    defer after_plots.deinit(a);
    try std.testing.expectEqualStrings(tree.sourceOf(peer.node), after_tree.sourceOf(after_plots.plots[1 - selected_index].node));
    const insertion = tree.elements[chosen.series_nodes[1]].end;
    const inserted = after_plots.plots[selected_index].series_nodes;
    try std.testing.expectEqual(@as(usize, 3), inserted.len);
    const added = after_tree.sourceOf(inserted[2]);
    try std.testing.expect(std.mem.startsWith(u8, added, "<c:ser><c:idx val=\"4\"/><c:order val=\"4\"/><c:tx><c:v>New</c:v>"));
    const expected = try std.mem.concat(a, u8, &.{ before.xml[0..insertion], added, before.xml[insertion..] });
    defer a.free(expected);
    try std.testing.expectEqualStrings(expected, saved.xml);

    try std.testing.expect(try history.undo(&session));
    try expectSave(&session, input);
    try std.testing.expect(try history.redo(&session));
    try expectSave(&session, output);

    var after_capture = try history.captureChartSeriesSelected(&session, a, 0, try wrapper(&session), .{ .node = after_plots.plots[selected_index].node, .chart_sha256 = hash(saved.xml) });
    defer after_capture.deinit();
    const remove: Request = .{ .binding = after_capture.binding, .change = .{ .remove = captured.series[0].index } };
    try std.testing.expect(try history.apply(&session, structureCommand(&remove)));
    const shortened = try session.save();
    defer a.free(shortened);
    var removed = try transaction.load(a, shortened, 0, .{ .wrapper = try wrapper(&session) }, 1024 * 1024);
    defer removed.deinit(a);
    try checkUnrelatedArchive(&saved, &removed);
    var work = std.heap.ArenaAllocator.init(a);
    defer work.deinit();
    const remaining = try structure.readCombo(work.allocator(), removed.xml, .{ .node = chosen.node, .chart_sha256 = hash(removed.xml) });
    try std.testing.expectEqual(@as(usize, 2), remaining.identities.len);
    try std.testing.expectEqual(captured.series[1].index, remaining.identities[0].index);
    try std.testing.expectEqual(@as(u32, 4), remaining.identities[1].index);
    try std.testing.expectEqual(@as(u32, 2), remaining.identities[0].order);
    try std.testing.expectEqual(@as(u32, 3), remaining.identities[1].order);
    const removed_site = after_tree.elements[inserted[0]];
    const kept = after_tree.elements[inserted[1]];
    const added_site = after_tree.elements[inserted[2]];
    const kept_order = after_tree.elements[after_tree.elements[kept.first_child.?].next_sibling.?];
    const added_order = after_tree.elements[after_tree.elements[added_site.first_child.?].next_sibling.?];
    const expected_remove = try std.mem.concat(a, u8, &.{
        saved.xml[0..removed_site.start_tag.start], saved.xml[removed_site.end..kept_order.start_tag.start],
        "<c:order val=\"2\"/>",                     saved.xml[kept_order.end..added_order.start_tag.start],
        "<c:order val=\"3\"/>",                     saved.xml[added_order.end..],
    });
    defer a.free(expected_remove);
    try std.testing.expectEqualStrings(expected_remove, removed.xml);
    if (try @import("../testing/evidence_output.zig").Sink.fromEnviron(a, std.testing.io, std.testing.environ, "HWPJS_COMBO_SERIES_EVIDENCE")) |value| {
        var sink = value;
        defer sink.deinit();
        if (selected_index == 0) {
            try sink.writeFile("bar-original.hwpx", input);
            try sink.writeFile("bar-appended.hwpx", output);
            try sink.writeFile("bar-removed.hwpx", shortened);
        } else {
            try sink.writeFile("line-original.hwpx", input);
            try sink.writeFile("line-appended.hwpx", output);
            try sink.writeFile("line-removed.hwpx", shortened);
        }
    }
}

test "combo series structure managed archive edits selected terminal line" {
    try exerciseCombo(combo_xml, 1);
}

test "combo series structure managed archive edits selected terminal bar" {
    const xml = try terminalBarXml();
    defer a.free(xml);
    try exerciseCombo(xml, 0);
}

test "series structure categorical parity public radar surface and 3D files save history and reopen" {
    for ([_]struct { fixture: []const u8, profile: Profile }{
        .{ .fixture = "radarChart", .profile = .{ .kind = .radarChart, .radar_style = .marker } },
        .{ .fixture = "surfaceChart", .profile = .{ .kind = .surfaceChart, .wireframe = false } },
        .{ .fixture = "surface3DChart", .profile = .{ .kind = .surface3DChart, .wireframe = true } },
        .{ .fixture = "bar3DChart", .profile = .{ .kind = .bar3DChart, .bar_direction = .col, .grouping = .stacked } },
        .{ .fixture = "line3DChart", .profile = .{ .kind = .line3DChart, .grouping = .standard } },
        .{ .fixture = "area3DChart", .profile = .{ .kind = .area3DChart, .grouping = .standard } },
    }) |case| {
        const path = try std.fmt.allocPrint(a, "apps/docs/docs/public/editor/fixtures/chart-create-{s}.hwpx", .{case.fixture});
        defer a.free(path);
        const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(1024 * 1024));
        defer a.free(input);
        var session = try editor.open(a, input, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();
        const before = try session.save();
        defer a.free(before);
        var first = try history.captureChartSeries(&session, a, 0, try wrapper(&session));
        defer first.deinit();
        try std.testing.expectEqualDeep(@as(?Profile, case.profile), first.profile);
        try std.testing.expectEqual(appended.values.len, first.categories.len);
        const add: Request = .{ .binding = first.binding, .change = .{ .append = appended } };
        try std.testing.expect(try history.apply(&session, structureCommand(&add)));
        const added = try session.save();
        defer a.free(added);
        try std.testing.expectError(error.StaleChartSeriesStructure, history.apply(&session, structureCommand(&add)));
        var second = try history.captureChartSeries(&session, a, 0, try wrapper(&session));
        defer second.deinit();
        try std.testing.expectEqual(first.series.len + 1, second.series.len);
        try std.testing.expectEqualStrings(appended.name, second.series[second.series.len - 1].name);
        const remove: Request = .{ .binding = second.binding, .change = .{ .remove = first.series[0].index } };
        try std.testing.expect(try history.apply(&session, structureCommand(&remove)));
        const removed = try session.save();
        defer a.free(removed);
        try std.testing.expect(try history.undo(&session));
        try expectSave(&session, added);
        try std.testing.expect(try history.undo(&session));
        try expectSave(&session, before);
        try std.testing.expect(try history.redo(&session));
        try expectSave(&session, added);
        try std.testing.expect(try history.redo(&session));
        try expectSave(&session, removed);

        var reopened = try editor.open(a, removed, .{});
        defer reopened.deinit();
        reopened.history_delta_managed = true;
        var fresh_history = try histories.History.initV2(&reopened, .{});
        defer fresh_history.deinit();
        var fresh = try fresh_history.captureChartSeries(&reopened, a, 0, try wrapper(&reopened));
        defer fresh.deinit();
        try std.testing.expectEqualDeep(first.profile, fresh.profile);
        try std.testing.expectEqual(first.series.len, fresh.series.len);
        try std.testing.expectEqual(second.series[second.series.len - 1].index, fresh.series[fresh.series.len - 1].index);
        try expectSave(&reopened, removed);

        if (try @import("../testing/evidence_output.zig").Sink.fromEnviron(a, std.testing.io, std.testing.environ, "HWPJS_HX_CATEGORICAL_PARITY_OUTPUT")) |value| {
            var sink = value;
            defer sink.deinit();
            for ([_][]const u8{ before, added, removed }, [_][]const u8{ "before", "added", "removed" }) |bytes, label| {
                const evidence = try std.fmt.allocPrint(a, "{s}-{s}.hwpx", .{ case.fixture, label });
                defer a.free(evidence);
                try sink.writeFile(evidence, bytes);
            }
        }
    }
}

test "HWPX right axis bounds keep exact managed archive and redo on no-op" {
    const t = std.testing;
    const axis = @import("chart_right_axis_bounds.zig");
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "tools/pages-demo/fixtures/hwpx-editable-dual-axis-combo.hwpx", a, .limited(1024 * 1024));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    const before = try session.save();
    defer a.free(before);
    var first = try history.captureChartRightAxis(&session, a, 0, @intCast(try wrapper(&session)));
    defer first.deinit();
    const original: axis.Bounds = .{ .minimum = "900", .maximum = "1700" };
    const changed: axis.Bounds = .{ .minimum = "8e2", .maximum = "1800.00" };
    try t.expect(axis.same(first.right_bounds.?, original));
    var request: Request = .{ .binding = first.binding, .right_axis_change = .{ .expected = original, .value = changed } };

    request.right_axis_change.?.expected.minimum = "900.0";
    try t.expectError(error.StaleChartRightAxisBounds, history.apply(&session, structureCommand(&request)));
    request.right_axis_change.?.expected = original;
    request.right_axis_change.?.value.minimum = "1001";
    try t.expectError(error.InvalidChartCombinationBounds, history.apply(&session, structureCommand(&request)));
    try expectSave(&session, before);
    request.right_axis_change.?.value = changed;
    try t.expect(try history.apply(&session, structureCommand(&request)));
    const edited = try session.save();
    defer a.free(edited);
    try t.expectError(error.StaleChartSeriesStructure, history.apply(&session, structureCommand(&request)));
    try t.expect(try history.undo(&session));
    try expectSave(&session, before);

    var again = try history.captureChartRightAxis(&session, a, 0, @intCast(try wrapper(&session)));
    defer again.deinit();
    request = .{ .binding = again.binding, .right_axis_change = .{ .expected = original, .value = original } };
    const serial = session.mutation_serial;
    const revision = history.revision();
    try t.expect(!try history.apply(&session, structureCommand(&request)));
    try t.expectEqual(serial, session.mutation_serial);
    try t.expectEqual(revision, history.revision());
    try t.expect(try history.redo(&session));
    try expectSave(&session, edited);

    var reopened = try editor.open(a, edited, .{});
    defer reopened.deinit();
    reopened.history_delta_managed = true;
    var fresh_history = try histories.History.initV2(&reopened, .{});
    defer fresh_history.deinit();
    var fresh = try fresh_history.captureChartRightAxis(&reopened, a, 0, @intCast(try wrapper(&reopened)));
    defer fresh.deinit();
    try t.expect(axis.same(fresh.right_bounds.?, changed));
}

test "HWPX chart kind conversion managed redo survives verified no-op" {
    const t = std.testing;
    const kind = @import("chart_kind_edit.zig");
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/chart-create-lineChart.hwpx", a, .limited(1024 * 1024));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    var first = try history.captureChartKind(&session, a, 0, @intCast(try wrapper(&session)));
    defer first.deinit();
    try t.expectEqualDeep(kind.Observation{ .kind = .lineChart, .grouping = .stacked }, first.kind_observation.?);
    var change: Request = .{ .binding = first.binding, .kind_change = .{ .expected = .lineChart, .value = .areaChart } };
    try t.expect(try history.apply(&session, structureCommand(&change)));
    const edited = try session.save();
    defer a.free(edited);
    try t.expectError(error.StaleChartSeriesStructure, history.apply(&session, structureCommand(&change)));
    try t.expect(try history.undo(&session));
    try expectSave(&session, input);
    var fresh = try history.captureChartKind(&session, a, 0, @intCast(try wrapper(&session)));
    defer fresh.deinit();
    change = .{ .binding = fresh.binding, .kind_change = .{ .expected = .areaChart, .value = .areaChart } };
    try t.expectError(error.StaleChartKind, history.apply(&session, structureCommand(&change)));
    change.kind_change = .{ .expected = .lineChart, .value = .lineChart };
    const serial = session.mutation_serial;
    const revision = history.revision();
    try t.expect(!try history.apply(&session, structureCommand(&change)));
    try t.expectEqual(serial, session.mutation_serial);
    try t.expectEqual(revision, history.revision());
    try t.expect(try history.redo(&session));
    try expectSave(&session, edited);

    var reopened = try editor.open(a, edited, .{});
    defer reopened.deinit();
    reopened.history_delta_managed = true;
    var fresh_history = try histories.History.initV2(&reopened, .{});
    defer fresh_history.deinit();
    var captured = try fresh_history.captureChartKind(&reopened, a, 0, @intCast(try wrapper(&reopened)));
    defer captured.deinit();
    try t.expectEqualDeep(kind.Observation{ .kind = .areaChart, .grouping = .stacked }, captured.kind_observation.?);
}

test "HWPX bar direction managed redo survives verified no-op" {
    const t = std.testing;
    const direction = @import("chart_bar_direction_edit.zig");
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/chart-create-barChart.hwpx", a, .limited(1024 * 1024));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    var first = try history.captureChartDirection(&session, a, 0, @intCast(try wrapper(&session)));
    defer first.deinit();
    try t.expectEqualDeep(direction.Observation{ .direction = .bar, .grouping = .percentStacked, .plot_kind = .barChart }, first.direction_observation.?);
    var change: Request = .{ .binding = first.binding, .direction_change = .{ .expected = .bar, .value = .col } };
    try t.expect(try history.apply(&session, structureCommand(&change)));
    const edited = try session.save();
    defer a.free(edited);
    try t.expectError(error.StaleChartSeriesStructure, history.apply(&session, structureCommand(&change)));
    try t.expect(try history.undo(&session));
    try expectSave(&session, input);
    var fresh = try history.captureChartDirection(&session, a, 0, @intCast(try wrapper(&session)));
    defer fresh.deinit();
    change = .{ .binding = fresh.binding, .direction_change = .{ .expected = .col, .value = .col } };
    try t.expectError(error.StaleChartBarDirection, history.apply(&session, structureCommand(&change)));
    change.direction_change = .{ .expected = .bar, .value = .bar };
    const serial = session.mutation_serial;
    const revision = history.revision();
    try t.expect(!try history.apply(&session, structureCommand(&change)));
    try t.expectEqual(serial, session.mutation_serial);
    try t.expectEqual(revision, history.revision());
    try t.expect(try history.redo(&session));
    try expectSave(&session, edited);

    var reopened = try editor.open(a, edited, .{});
    defer reopened.deinit();
    reopened.history_delta_managed = true;
    var fresh_history = try histories.History.initV2(&reopened, .{});
    defer fresh_history.deinit();
    var captured = try fresh_history.captureChartDirection(&reopened, a, 0, @intCast(try wrapper(&reopened)));
    defer captured.deinit();
    try t.expectEqualDeep(direction.Observation{ .direction = .col, .grouping = .percentStacked, .plot_kind = .barChart }, captured.direction_observation.?);
}

test "HWPX bar direction observed profile managed redo survives verified no-op" {
    const t = std.testing;
    const direction = @import("chart_bar_direction_edit.zig");
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/chart-data-edit.hwpx", a, .limited(1024 * 1024));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    var first = try history.captureChartDirection(&session, a, 0, @intCast(try wrapper(&session)));
    defer first.deinit();
    try t.expectEqualDeep(direction.Observation{ .direction = .col, .grouping = .clustered, .plot_kind = .barChart }, first.direction_observation.?);
    var change: Request = .{ .binding = first.binding, .direction_change = .{ .expected = .col, .value = .bar } };
    try t.expect(try history.apply(&session, structureCommand(&change)));
    const edited = try session.save();
    defer a.free(edited);
    try t.expectError(error.StaleChartSeriesStructure, history.apply(&session, structureCommand(&change)));
    try t.expect(try history.undo(&session));
    try expectSave(&session, input);
    var fresh = try history.captureChartDirection(&session, a, 0, @intCast(try wrapper(&session)));
    defer fresh.deinit();
    change = .{ .binding = fresh.binding, .direction_change = .{ .expected = .bar, .value = .bar } };
    try t.expectError(error.StaleChartBarDirection, history.apply(&session, structureCommand(&change)));
    change.direction_change = .{ .expected = .col, .value = .col };
    const serial = session.mutation_serial;
    const revision = history.revision();
    try t.expect(!try history.apply(&session, structureCommand(&change)));
    try t.expectEqual(serial, session.mutation_serial);
    try t.expectEqual(revision, history.revision());
    try t.expect(try history.redo(&session));
    try expectSave(&session, edited);

    var reopened = try editor.open(a, edited, .{});
    defer reopened.deinit();
    reopened.history_delta_managed = true;
    var fresh_history = try histories.History.initV2(&reopened, .{});
    defer fresh_history.deinit();
    var captured = try fresh_history.captureChartDirection(&reopened, a, 0, @intCast(try wrapper(&reopened)));
    defer captured.deinit();
    try t.expectEqualDeep(direction.Observation{ .direction = .bar, .grouping = .clustered, .plot_kind = .barChart }, captured.direction_observation.?);
}

test "HWPX bar grouping observed overlap roundtrips through one managed history per edit" {
    const t = std.testing;
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/chart-data-edit.hwpx", a, .limited(1024 * 1024));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    const node: u32 = @intCast(try wrapper(&session));
    var first = try history.captureChartGrouping(&session, a, 0, node);
    defer first.deinit();
    try t.expectEqual(.clustered, first.direction_observation.?.grouping);
    var request: Request = .{ .binding = first.binding, .grouping_change = .{ .expected = .clustered, .value = .stacked } };
    try t.expect(try history.apply(&session, structureCommand(&request)));
    const stacked = try session.save();
    defer a.free(stacked);
    try t.expect(try history.undo(&session));
    try expectSave(&session, input);
    var fresh = try history.captureChartGrouping(&session, a, 0, node);
    defer fresh.deinit();
    request = .{ .binding = fresh.binding, .grouping_change = .{ .expected = .clustered, .value = .clustered } };
    try t.expect(!try history.apply(&session, structureCommand(&request)));
    try t.expect(try history.redo(&session));
    try expectSave(&session, stacked);
    var reopened = try editor.open(a, stacked, .{});
    defer reopened.deinit();
    reopened.history_delta_managed = true;
    var fresh_history = try histories.History.initV2(&reopened, .{});
    defer fresh_history.deinit();
    var after = try fresh_history.captureChartGrouping(&reopened, a, 0, node);
    defer after.deinit();
    try t.expectEqual(.stacked, after.direction_observation.?.grouping);
    var dir = try fresh_history.captureChartDirection(&reopened, a, 0, node);
    defer dir.deinit();
    try t.expectEqual(.stacked, dir.direction_observation.?.grouping);
    request = .{ .binding = after.binding, .grouping_change = .{ .expected = .stacked, .value = .clustered } };
    try t.expect(try fresh_history.apply(&reopened, structureCommand(&request)));
    var reverse_pair = try @import("chart_source_context.zig").load(a, &reopened, 0, node);
    defer reverse_pair.deinit(a);
    var original = try editor.open(a, input, .{});
    defer original.deinit();
    var original_chart = try @import("chart_source_context.zig").load(a, &original, 0, node);
    defer original_chart.deinit(a);
    try t.expectEqualStrings(original_chart.tree.source, reverse_pair.tree.source);
}

test "HWPX line area grouping preserves verified no-op redo and 3D reopen" {
    const t = std.testing;
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/chart-create-area3DChart.hwpx", a, .limited(1024 * 1024));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    const node: u32 = @intCast(try wrapper(&session));
    var first = try history.captureChartLineAreaGrouping(&session, a, 0, node);
    defer first.deinit();
    try t.expectEqual(.area3DChart, first.line_area_grouping_observation.?.plot_kind);
    try t.expectEqual(.standard, first.line_area_grouping_observation.?.grouping);
    var request: Request = .{ .binding = first.binding, .line_area_grouping_change = .{ .expected = .standard, .value = .percentStacked } };
    try t.expect(try history.apply(&session, structureCommand(&request)));
    const edited = try session.save();
    defer a.free(edited);
    try t.expect(try history.undo(&session));
    try expectSave(&session, input);
    var fresh = try history.captureChartLineAreaGrouping(&session, a, 0, node);
    defer fresh.deinit();
    request = .{ .binding = fresh.binding, .line_area_grouping_change = .{ .expected = .stacked, .value = .stacked } };
    try t.expectError(error.StaleChartLineAreaGrouping, history.apply(&session, structureCommand(&request)));
    request.line_area_grouping_change = .{ .expected = .standard, .value = .standard };
    try t.expect(!try history.apply(&session, structureCommand(&request)));
    try t.expect(try history.redo(&session));
    try expectSave(&session, edited);
    var reopened = try editor.open(a, edited, .{});
    defer reopened.deinit();
    reopened.history_delta_managed = true;
    var fresh_history = try histories.History.initV2(&reopened, .{});
    defer fresh_history.deinit();
    var after = try fresh_history.captureChartLineAreaGrouping(&reopened, a, 0, node);
    defer after.deinit();
    try t.expectEqual(.area3DChart, after.line_area_grouping_observation.?.plot_kind);
    try t.expectEqual(.percentStacked, after.line_area_grouping_observation.?.grouping);
}

test "HWPX chart 3D kind conversion managed redo survives verified no-op" {
    const t = std.testing;
    const kind = @import("chart_kind_edit.zig");
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/chart-create-line3DChart.hwpx", a, .limited(1024 * 1024));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    try t.expectError(error.UnsupportedChartKindConversion, history.captureChartKind(&session, a, 0, @intCast(try wrapper(&session))));
    var first = try history.captureChartKind3D(&session, a, 0, @intCast(try wrapper(&session)));
    defer first.deinit();
    try t.expectEqualDeep(kind.Observation{ .kind = .line3DChart, .grouping = .standard }, first.kind_observation.?);
    var change: Request = .{ .binding = first.binding, .kind_change = .{ .expected = .line3DChart, .value = .area3DChart } };
    try t.expect(try history.apply(&session, structureCommand(&change)));
    const edited = try session.save();
    defer a.free(edited);
    try t.expectError(error.StaleChartSeriesStructure, history.apply(&session, structureCommand(&change)));
    try t.expect(try history.undo(&session));
    try expectSave(&session, input);
    var fresh = try history.captureChartKind3D(&session, a, 0, @intCast(try wrapper(&session)));
    defer fresh.deinit();
    change = .{ .binding = fresh.binding, .kind_change = .{ .expected = .area3DChart, .value = .area3DChart } };
    try t.expectError(error.StaleChartKind, history.apply(&session, structureCommand(&change)));
    change.kind_change = .{ .expected = .line3DChart, .value = .line3DChart };
    const serial = session.mutation_serial;
    const revision = history.revision();
    try t.expect(!try history.apply(&session, structureCommand(&change)));
    try t.expectEqual(serial, session.mutation_serial);
    try t.expectEqual(revision, history.revision());
    try t.expect(try history.redo(&session));
    try expectSave(&session, edited);

    var reopened = try editor.open(a, edited, .{});
    defer reopened.deinit();
    reopened.history_delta_managed = true;
    var fresh_history = try histories.History.initV2(&reopened, .{});
    defer fresh_history.deinit();
    var captured = try fresh_history.captureChartKind3D(&reopened, a, 0, @intCast(try wrapper(&reopened)));
    defer captured.deinit();
    try t.expectEqualDeep(kind.Observation{ .kind = .area3DChart, .grouping = .standard }, captured.kind_observation.?);
}
