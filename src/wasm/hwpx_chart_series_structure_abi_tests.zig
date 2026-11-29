const std = @import("std");
const bridge = @import("hwpx_chart_series_structure_bridge.zig");
const editor = @import("../hwpx/editor_session.zig");
const histories = @import("../hwpx/editor_history.zig");
const snapshots = @import("../hwpx/chart_current_snapshot.zig");
const a = std.testing.allocator;

const Metadata = struct {
    schemaVersion: u32,
    leaseKey: []const u8,
    plotKind: []const u8,
    categories: []const []const u8,
    series: []const struct { idx: u32, name: []const u8 },
};
const add = "{\"schemaVersion\":1,\"add\":{\"name\":\"계열😀\",\"values\":[\"1.50\",\"-0\",\"9\"]}}";
const remove = "{\"schemaVersion\":1,\"remove\":1}";

fn capture(store: *bridge.Store, context: bridge.Context) !std.json.Parsed(Metadata) {
    const nodes = try snapshots.nodes(a, context.session, 0);
    defer a.free(nodes);
    try std.testing.expectEqual(@as(usize, 1), nodes.len);
    const output = try bridge.capture(a, store, context, 0, @intCast(nodes[0]));
    defer a.free(output);
    // Model copying the shared output buffer before freeing it.
    return std.json.parseFromSlice(Metadata, a, output, .{ .allocate = .alloc_always });
}

test "HX series structure ABI lease expiry consumption and saved readback" {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "fixtures/newcharts/chart-create-barChart.hwpx", a, .limited(1024 * 1024));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    var generation: @import("../model/document_text_read_generation.zig").State = .{};
    var context: bridge.Context = .{ .session = &session, .history = &history, .generation = &generation, .instance_epoch = 1 };
    var store: bridge.Store = .{};
    defer store.clear();

    var old = try capture(&store, context);
    defer old.deinit();
    try std.testing.expectEqual(@as(u32, 1), old.value.schemaVersion);
    try std.testing.expectEqualStrings("barChart", old.value.plotKind);
    try std.testing.expectEqualStrings("한<&", old.value.categories[0]);
    try std.testing.expectEqual(@as(u32, 0), old.value.series[0].idx);
    try std.testing.expectEqualStrings("S<&_x0041_😀", old.value.series[0].name);
    var current = try capture(&store, context);
    defer current.deinit();
    try std.testing.expectError(error.StaleChartSeriesCapture, store.take(old.value.leaseKey));
    try std.testing.expectError(error.InvalidChartSeriesCapture, store.take("01"));
    const bad_body = try store.take(current.value.leaseKey);
    try std.testing.expectError(error.InvalidChartSeriesStructureWire, bridge.apply(a, bad_body, context, "{}"));
    try std.testing.expectError(error.StaleChartSeriesCapture, store.take(current.value.leaseKey));
    try std.testing.expectEqual(@as(u32, 0), history.revision());

    var stale = try capture(&store, context);
    defer stale.deinit();
    try generation.enterMutation();
    try std.testing.expectError(error.StaleChartSeriesCapture, bridge.apply(a, try store.take(stale.value.leaseKey), context, add));
    try std.testing.expectError(error.StaleChartSeriesCapture, store.take(stale.value.leaseKey));

    var closed = try capture(&store, context);
    defer closed.deinit();
    // Open a second actual Session and preserve the instance's token counter.
    {
        var second = try editor.open(a, input, .{});
        defer second.deinit();
        second.history_delta_managed = true;
        var second_history = try histories.History.initV2(&second, .{});
        defer second_history.deinit();
        const next: bridge.Context = .{ .session = &second, .history = &second_history, .generation = &generation, .instance_epoch = 2 };
        try std.testing.expectError(error.StaleChartSeriesCapture, bridge.apply(a, try store.take(closed.value.leaseKey), next, add));
        store.clear();
        var release = try capture(&store, next);
        defer release.deinit();
        try std.testing.expectError(error.StaleChartSeriesCapture, store.take(closed.value.leaseKey));
        try bridge.release(try store.take(release.value.leaseKey), next);
        try std.testing.expectError(error.StaleChartSeriesCapture, store.take(release.value.leaseKey));
        try std.testing.expectEqual(@as(u32, 0), second_history.revision());
    }

    var append_key = try capture(&store, context);
    defer append_key.deinit();
    try bridge.apply(a, try store.take(append_key.value.leaseKey), context, add);
    try std.testing.expectError(error.StaleChartSeriesCapture, store.take(append_key.value.leaseKey));
    try std.testing.expectEqual(@as(usize, 2), history.revisionCount());
    var remove_key = try capture(&store, context);
    defer remove_key.deinit();
    try std.testing.expectEqual(@as(u32, 1), remove_key.value.series[1].idx);
    try std.testing.expectEqualStrings("계열😀", remove_key.value.series[1].name);
    const after_add = try session.save();
    defer a.free(after_add);
    var reopened = try editor.open(a, after_add, .{});
    defer reopened.deinit();
    const nodes = try snapshots.nodes(a, &reopened, 0);
    defer a.free(nodes);
    var points = try snapshots.read(a, &reopened, 0, nodes[0]);
    defer points.deinit(a);
    try std.testing.expectEqualStrings("1.50", points.values.points[9].value);
    try std.testing.expectEqualStrings("-0", points.values.points[10].value);
    try bridge.apply(a, try store.take(remove_key.value.leaseKey), context, remove);
    try std.testing.expectEqual(@as(usize, 3), history.revisionCount());
    var final = try capture(&store, context);
    defer final.deinit();
    try std.testing.expectEqual(@as(usize, 1), final.value.series.len);
    const rev = history.revision();
    const last = try store.take(final.value.leaseKey);
    try std.testing.expectError(error.LastChartSeries, bridge.apply(a, last, context, "{\"schemaVersion\":1,\"remove\":0}"));
    try std.testing.expectError(error.StaleChartSeriesCapture, store.take(final.value.leaseKey));
    try std.testing.expectEqual(rev, history.revision());

    var read_locked = try capture(&store, context);
    defer read_locked.deinit();
    context.read_scope_active = true;
    try std.testing.expectError(error.ReadObservationScopeActive, bridge.apply(a, try store.take(read_locked.value.leaseKey), context, add));
    context.read_scope_active = false;
    try std.testing.expectError(error.StaleChartSeriesCapture, store.take(read_locked.value.leaseKey));

    store.serial = std.math.maxInt(u64);
    try std.testing.expectError(error.ChartSeriesCaptureExhausted, capture(&store, context));
    try std.testing.expect(store.lease == null);
}

test "HX series structure ABI checks bounded canonical keys and generated signatures" {
    var store: bridge.Store = .{ .serial = std.math.maxInt(u64) };
    store.clear();
    try std.testing.expectEqual(std.math.maxInt(u64), store.serial);
    try std.testing.expectError(error.StaleChartSeriesCapture, store.take("18446744073709551615"));
    try std.testing.expectError(error.InvalidChartSeriesCapture, store.take("18446744073709551616"));
    const schema = @import("abi_schema.zig").hwpx_chart_series_structure_signatures;
    const expected = [_]usize{ 0, 2, 4, 2 };
    try std.testing.expectEqual(expected.len, schema.len);
    for (schema, expected) |entry, count| {
        try std.testing.expectEqual(count, entry.params.len);
        for (entry.params) |param| try std.testing.expectEqualStrings("i32", param);
        try std.testing.expectEqual(@as(usize, 1), entry.results.len);
        try std.testing.expectEqualStrings("i32", entry.results[0]);
    }
}

test "HX series structure ABI wire registration" {
    _ = @import("../hwpx/chart_series_structure_wire.zig");
}
