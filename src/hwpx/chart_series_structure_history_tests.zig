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
