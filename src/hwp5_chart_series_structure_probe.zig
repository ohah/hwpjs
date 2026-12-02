const std = @import("std");
const a = std.testing.allocator;
const Session = @import("hwp5/edit/style_preservation.zig").Session;
const History = @import("hwp5/edit/history_v2.zig").History;
const structure = @import("hwp5/chart/series_structure.zig");
const LiteralLease = @import("hwp5/chart/literal_edit_lease.zig").Lease;

fn lease(session: *Session) !LiteralLease {
    const rows = try session.hwp5ChartCandidates(a);
    defer a.free(rows);
    try std.testing.expectEqual(@as(usize, 1), rows.len);
    return session.hwp5ChartLiteralEditLease(a, rows[0].section, rows[0].owner.control_node);
}
fn saved(session: *Session) ![]u8 {
    return (try session.save(a, .{ .allow_stale_layout = true })).bytes;
}
fn removal(offer: structure.Offer) structure.Change {
    return .{ .remove = .{ .seriesNode = offer.seriesNode, .index = offer.index, .order = offer.order } };
}
fn request(session: *Session, source: *const LiteralLease, binding: structure.Binding, change: structure.Change) !structure.Request {
    const bytes = try session.hwp5ChartSeriesStructurePreview(a, binding, change, 8 * 1024 * 1024);
    defer a.free(bytes);
    const preview = try std.json.parseFromSlice(struct { scope: []const u8, xml_sha256: [32]u8 }, a, bytes, .{ .ignore_unknown_fields = true });
    defer preview.deinit();
    try std.testing.expectEqualStrings("hwp5-chart-series-structure-preview", preview.value.scope);
    const p = source.context.input;
    // The Native test checks registration, dimensions and hash binding. The
    // real host painter is a separate transport test.
    return .{
        .binding = binding,
        .change = change,
        .rendered = .{
            .source_xml_sha256 = preview.value.xml_sha256,
            .pixel_width = binding.pixel_width,
            .pixel_height = binding.pixel_height,
            .bytes = p.file.entries[p.presentation_entry].content[40..],
        },
    };
}

test "H5 combo series structure real shared and right charts append and remove in either plot" {
    for ([_][]const u8{
        "tools/pages-demo/fixtures/hwp5-editable-shared-axis-combo.hwp",
        "tools/pages-demo/fixtures/hwp5-editable-dual-axis-combo.hwp",
    }, 0..) |path, variant| {
        const raw = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(8 * 1024 * 1024));
        defer a.free(raw);
        for (0..2) |selected| {
            const session = try Session.open(a, raw);
            defer session.close();
            session.enableHistoryDelta();
            const history = try History.create(a, session, .{});
            defer history.deinit();
            var initial = try lease(session);
            defer initial.deinit(a);
            const section = initial.target.section;
            const control = initial.target.owner.control_node;
            var inventory = try session.hwp5ChartSeriesStructureDiscover(a, section, control);
            defer inventory.deinit();
            try std.testing.expectEqual(@as(usize, 3), inventory.categories.len);
            const plot = inventory.plots[selected];
            const peer = inventory.plots[1 - selected];
            try std.testing.expect(plot.canAdd and !plot.series[0].canRemove);
            try std.testing.expectError(error.SourceBindingMismatch, session.hwp5ChartSeriesStructureCapture(a, section, control, plot.series[0].seriesNode));
            const binding = try session.hwp5ChartSeriesStructureCapture(a, section, control, plot.plotNode);
            try std.testing.expectError(error.CannotRemoveLastChartPlotSeries, session.hwp5ChartSeriesStructurePreview(a, binding, removal(plot.series[0]), 4096));
            try std.testing.expectError(error.SourceBindingMismatch, session.hwp5ChartSeriesStructurePreview(a, binding, removal(peer.series[0]), 4096));
            if (variant == 1 and selected == 1) {
                try std.testing.expectError(error.InvalidChartCombinationBounds, session.hwp5ChartSeriesStructurePreview(a, binding, .{ .append = .{ .name = "Outside", .values = &.{ "1", "1", "1" } } }, 4096));
            }
            const original = try saved(session);
            defer a.free(original);
            const values: []const []const u8 = if (variant == 1 and selected == 1) &.{ "1100", "1200", "1300" } else &.{ "-3", "10.25", "14" };
            const add = try request(session, &initial, binding, .{ .append = .{ .name = "New <series>", .values = values } });
            try std.testing.expectError(error.HistoryProtocol2Required, session.apply(.{ .edit_chart_series_structure = add }));
            var bad = add;
            bad.rendered.source_xml_sha256[0] ^= 1;
            try std.testing.expectError(error.StaleChartCreatePreview, history.applyBatch(session, &.{.{ .edit_chart_series_structure = bad }}));
            const refused = try saved(session);
            defer a.free(refused);
            try std.testing.expectEqualSlices(u8, original, refused);

            const add_binding = try session.hwp5ChartSeriesStructureCapture(a, section, control, plot.plotNode);
            const fresh_add = try request(session, &initial, add_binding, add.change);
            try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_series_structure = fresh_add }}));
            try std.testing.expectError(error.StaleMutationEpoch, session.hwp5ChartSeriesStructurePreview(a, add_binding, add.change, 4096));
            const added = try saved(session);
            defer a.free(added);
            var current = try lease(session);
            defer current.deinit(a);
            var updated = try session.hwp5ChartSeriesStructureDiscover(a, section, control);
            defer updated.deinit();
            try std.testing.expectEqual(@as(usize, 2), updated.plots[selected].series.len);
            try std.testing.expectEqualStrings("New <series>", updated.plots[selected].series[1].name);
            try std.testing.expectEqualStrings(peer.series[0].name, updated.plots[1 - selected].series[0].name);
            try std.testing.expectEqualSlices(u8, &initial.target.resource_sha256, &(try retainedDigest(session, initial.target.owner.ordinal)));

            const picked = updated.plots[selected];
            const delete_binding = try session.hwp5ChartSeriesStructureCapture(a, section, control, picked.plotNode);
            const remove = try request(session, &current, delete_binding, removal(picked.series[0]));
            try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_series_structure = remove }}));
            const removed = try saved(session);
            defer a.free(removed);
            const reopened = try Session.open(a, removed);
            defer reopened.close();
            reopened.enableHistoryDelta();
            var disk = try lease(reopened);
            defer disk.deinit(a);
            var final = try structure.inventory(a, &disk.context.patch);
            defer final.deinit();
            try std.testing.expectEqual(@as(usize, 1), final.plots[selected].series.len);
            try std.testing.expectEqualStrings("New <series>", final.plots[selected].series[0].name);
            try std.testing.expectEqualStrings(peer.series[0].name, final.plots[1 - selected].series[0].name);
            try std.testing.expectEqual(current.context.patch.combo_placement, disk.context.patch.combo_placement);
            try std.testing.expect(try history.undo(session));
            const undo = try saved(session);
            defer a.free(undo);
            try std.testing.expectEqualSlices(u8, added, undo);
            try std.testing.expect(try history.redo(session));
            const redo = try saved(session);
            defer a.free(redo);
            try std.testing.expectEqualSlices(u8, removed, redo);

            if (try @import("testing/evidence_output.zig").Sink.fromEnviron(a, std.testing.io, std.testing.environ, "HWPJS_SERIES_STRUCTURE_OUTPUT")) |value| {
                var sink = value;
                defer sink.deinit();
                const output = try std.fmt.allocPrint(a, "v{d}-plot{d}-removed.hwp", .{ variant, selected });
                defer a.free(output);
                try sink.writeFile(output, removed);
            }
        }
    }
}

fn retainedDigest(session: *Session, ordinal: u16) ![32]u8 {
    const bytes = try session.binaryResource(a, ordinal, 8 * 1024 * 1024);
    defer a.free(bytes);
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &digest, .{});
    return digest;
}

test "H5 single series structure public column, bar, line and area preserve registered history" {
    const root = "apps/docs/docs/public/editor/fixtures/";
    for ([_]struct { name: []const u8, kind: []const u8, count: usize }{
        .{ .name = "hwp5-chart-create.hwp", .kind = "barChart", .count = 1 },
        .{ .name = "hwp5-chart-create-horizontal-bar.hwp", .kind = "barChart", .count = 1 },
        .{ .name = "hwp5-chart-create-line.hwp", .kind = "lineChart", .count = 1 },
        .{ .name = "hwp5-chart-create-area.hwp", .kind = "areaChart", .count = 2 },
    }) |fixture| {
        const path = try std.mem.concat(a, u8, &.{ root, fixture.name });
        defer a.free(path);
        const raw = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(8 * 1024 * 1024));
        defer a.free(raw);
        const session = try Session.open(a, raw);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        var initial = try lease(session);
        defer initial.deinit(a);
        const section = initial.target.section;
        const control = initial.target.owner.control_node;
        var inventory = try session.hwp5ChartSeriesStructureDiscover(a, section, control);
        defer inventory.deinit();
        try std.testing.expectEqual(@as(usize, 1), inventory.plots.len);
        try std.testing.expectEqual(@as(usize, 3), inventory.categories.len);
        const plot = inventory.plots[0];
        try std.testing.expectEqualStrings(fixture.kind, @tagName(plot.kind));
        try std.testing.expectEqual(fixture.count, plot.series.len);
        try std.testing.expect(plot.canAdd);
        try std.testing.expectEqual(fixture.count > 1, plot.series[0].canRemove);
        try std.testing.expectError(error.SourceBindingMismatch, session.hwp5ChartSeriesStructureCapture(a, section, control, plot.series[0].seriesNode));
        const binding = try session.hwp5ChartSeriesStructureCapture(a, section, control, plot.plotNode);
        if (fixture.count == 1)
            try std.testing.expectError(error.CannotRemoveLastChartPlotSeries, session.hwp5ChartSeriesStructurePreview(a, binding, removal(plot.series[0]), 4096));
        try std.testing.expectError(error.InvalidChartCreateShape, session.hwp5ChartSeriesStructurePreview(a, binding, .{ .append = .{ .name = "short", .values = &.{"1"} } }, 4096));

        const original = try saved(session);
        defer a.free(original);
        const add = try request(session, &initial, binding, .{ .append = .{ .name = "Peer 😀 <&>", .values = &.{ "-3", "10.25", "14" } } });
        var wrong_raster = add;
        wrong_raster.rendered.source_xml_sha256[0] ^= 1;
        try std.testing.expectError(error.StaleChartCreatePreview, history.applyBatch(session, &.{.{ .edit_chart_series_structure = wrong_raster }}));
        const unchanged = try saved(session);
        defer a.free(unchanged);
        try std.testing.expectEqualSlices(u8, original, unchanged);
        try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_series_structure = add }}));
        try std.testing.expectError(error.StaleMutationEpoch, session.hwp5ChartSeriesStructurePreview(a, binding, add.change, 4096));
        const added = try saved(session);
        defer a.free(added);
        var current = try lease(session);
        defer current.deinit(a);
        var observed = try structure.inventory(a, &current.context.patch);
        defer observed.deinit();
        const after = observed.plots[0];
        try std.testing.expectEqual(fixture.count + 1, after.series.len);
        try std.testing.expectEqualStrings("Peer 😀 <&>", after.series[fixture.count].name);
        try std.testing.expectEqualSlices(u8, &initial.target.resource_sha256, &(try retainedDigest(session, initial.target.owner.ordinal)));

        const later = try session.hwp5ChartSeriesStructureCapture(a, section, control, after.plotNode);
        const remove = try request(session, &current, later, removal(after.series[0]));
        try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_series_structure = remove }}));
        const removed = try saved(session);
        defer a.free(removed);
        const fresh = try Session.open(a, removed);
        defer fresh.close();
        fresh.enableHistoryDelta();
        var disk = try lease(fresh);
        defer disk.deinit(a);
        var final = try structure.inventory(a, &disk.context.patch);
        defer final.deinit();
        try std.testing.expectEqual(fixture.count, final.plots[0].series.len);
        try std.testing.expectEqualStrings("Peer 😀 <&>", final.plots[0].series[fixture.count - 1].name);
        try std.testing.expectEqual(initial.context.patch.profile, disk.context.patch.profile);
        try std.testing.expectEqualDeep(initial.context.patch.data.data.categories, disk.context.patch.data.data.categories);

        for ([_][]const u8{ added, original }) |expected| {
            try std.testing.expect(try history.undo(session));
            const bytes = try saved(session);
            defer a.free(bytes);
            try std.testing.expectEqualSlices(u8, expected, bytes);
        }
        for ([_][]const u8{ added, removed }) |expected| {
            try std.testing.expect(try history.redo(session));
            const bytes = try saved(session);
            defer a.free(bytes);
            try std.testing.expectEqualSlices(u8, expected, bytes);
        }
    }
}
