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

test "H5 single series structure public 2D and 3D charts preserve registered history" {
    const root = "apps/docs/docs/public/editor/fixtures/";
    for ([_]struct { name: []const u8, kind: []const u8, count: usize }{
        .{ .name = "hwp5-chart-create.hwp", .kind = "barChart", .count = 1 },
        .{ .name = "hwp5-chart-create-horizontal-bar.hwp", .kind = "barChart", .count = 1 },
        .{ .name = "hwp5-chart-create-line.hwp", .kind = "lineChart", .count = 1 },
        .{ .name = "hwp5-chart-create-doughnut.hwp", .kind = "doughnutChart", .count = 1 },
        .{ .name = "hwp5-chart-create-area.hwp", .kind = "areaChart", .count = 2 },
        .{ .name = "hwp5-chart-create-stacked-column.hwp", .kind = "barChart", .count = 2 },
        .{ .name = "hwp5-chart-create-stacked-bar.hwp", .kind = "barChart", .count = 2 },
        .{ .name = "hwp5-chart-create-percent-stacked-column.hwp", .kind = "barChart", .count = 2 },
        .{ .name = "hwp5-chart-create-percent-stacked-bar.hwp", .kind = "barChart", .count = 2 },
        .{ .name = "hwp5-chart-create-3d-bar.hwp", .kind = "bar3DChart", .count = 1 },
        .{ .name = "hwp5-chart-create-area-3d.hwp", .kind = "area3DChart", .count = 1 },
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
        try std.testing.expectEqual(initial.context.patch.profile, inventory.single_profile.?);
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
        if (plot.kind == .doughnutChart) {
            try std.testing.expectError(error.EmptyPieMagnitude, session.hwp5ChartSeriesStructurePreview(a, binding, .{ .append = .{ .name = "empty ring", .values = &.{ "0", "0", "0" } } }, 4096));
            try std.testing.expectError(error.InvalidChartNumericValue, session.hwp5ChartSeriesStructurePreview(a, binding, .{ .append = .{ .name = "negative", .values = &.{ "0", "-1", "1" } } }, 4096));
        }
        const first: []const u8 = if (plot.kind == .doughnutChart) "0" else "-3";
        const add = try request(session, &initial, binding, .{ .append = .{ .name = "Peer 😀 <&>", .values = &.{ first, "10.25", "14" } } });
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

const create_profile = @import("hwp5/chart/create_profile.zig");
const chart_data = @import("hwpx/chart_create_data.zig");

fn ownFixture(profile: create_profile.Profile, data: chart_data.Data, title: ?[]const u8) ![]u8 {
    const input = try @import("new_document/hwp5.zig").create(a);
    defer a.free(input);
    const session = try Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try History.create(a, session, .{});
    defer history.deinit();
    const text = try session.copyCurrentParagraphTextUtf16(a, 0, try session.currentSourceParagraphReference(0, 0));
    defer a.free(text);
    const xml = try create_profile.createWithTitle(a, data, profile, title);
    defer a.free(xml);
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(xml, &digest, .{});
    try std.testing.expect(try history.applyBatch(session, &.{.{ .insert_chart = .{
        .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = .{ .original_node = (try session.paragraph(0, 0)).source_node.? }, .unit = 16 } },
        .expected_text_utf16le = text,
        .box = .{ .width = 12000, .height = 12000 },
        .data = data,
        .rendered = .{ .source_xml_sha256 = digest, .pixel_width = 64, .pixel_height = 64, .bytes = @embedFile("hwp5/chart/test_fixtures/create-own-lines-64.png") },
        .profile = profile,
        .title = title,
    } }}));
    return saved(session);
}

test "H5 single series structure synthesized 3D column and line preserve title and depth axis" {
    const title = "  깊이 😀 <&>  ";
    const data: chart_data.Data = .{
        .categories = &.{ "A", "B" },
        .series = &.{.{ .name = "Front", .values = &.{ "5", "-2" } }},
    };
    for ([_]struct { seed: create_profile.Profile, kind: []const u8 }{
        .{ .seed = .spec24_registered_png_presentation_column_3d_v1, .kind = "bar3DChart" },
        .{ .seed = .spec24_registered_png_presentation_line_3d_v1, .kind = "line3DChart" },
    }) |variant| {
        const raw = try ownFixture(variant.seed, data, title);
        defer a.free(raw);
        const session = try Session.open(a, raw);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        var initial = try lease(session);
        defer initial.deinit(a);
        const location = initial.target;
        var inventory = try session.hwp5ChartSeriesStructureDiscover(a, location.section, location.owner.control_node);
        defer inventory.deinit();
        try std.testing.expectEqual(@as(usize, 1), inventory.plots.len);
        try std.testing.expectEqualStrings(variant.kind, @tagName(inventory.plots[0].kind));
        try std.testing.expectEqual(create_profile.chartProfile(variant.seed).?.kind, initial.context.patch.values.plots.plots[0].kind);
        const binding = try session.hwp5ChartSeriesStructureCapture(a, location.section, location.owner.control_node, inventory.plots[0].plotNode);
        const add = try request(session, &initial, binding, .{ .append = .{ .name = "Back", .values = &.{ "-3", "4" } } });
        try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_series_structure = add }}));
        var current = try lease(session);
        defer current.deinit(a);
        try std.testing.expectEqual(@as(usize, 3), current.context.patch.values.axes.items.len);
        try std.testing.expectEqualStrings(title, (try @import("hwp5/chart/literal_edit_xml.zig").authoredTitle(&current.context.patch.values)).?);
        var rows = try structure.inventory(a, &current.context.patch);
        defer rows.deinit();
        const fresh = try session.hwp5ChartSeriesStructureCapture(a, location.section, location.owner.control_node, rows.plots[0].plotNode);
        const remove = try request(session, &current, fresh, removal(rows.plots[0].series[1]));
        try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_series_structure = remove }}));
        var final = try lease(session);
        defer final.deinit(a);
        try std.testing.expectEqualStrings(initial.context.patch.xml, final.context.patch.xml);
    }
}

test "H5 single series structure rejects signed stack overflow while percent preserves finite tokens" {
    for ([_]struct { seed: create_profile.Profile, percent: bool }{
        .{ .seed = .spec24_registered_png_presentation_stacked_column_v1, .percent = false },
        .{ .seed = .spec24_registered_png_presentation_stacked_bar_v1, .percent = false },
        .{ .seed = .spec24_registered_png_presentation_percent_stacked_column_v1, .percent = true },
        .{ .seed = .spec24_registered_png_presentation_percent_stacked_bar_v1, .percent = true },
    }) |variant| {
        const data: chart_data.Data = .{ .categories = &.{ "Positive", "Negative" }, .series = &.{.{ .name = "First", .values = &.{ "1e308", "-1e308" } }} };
        const raw = try ownFixture(variant.seed, data, null);
        defer a.free(raw);
        const session = try Session.open(a, raw);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        var initial = try lease(session);
        defer initial.deinit(a);
        const target = initial.target;
        const binding = try session.hwp5ChartSeriesStructureCapture(a, target.section, target.owner.control_node, initial.context.patch.values.plots.plots[0].node);
        const change: structure.Change = .{ .append = .{ .name = "Second", .values = &.{ "1e308", "-1e308" } } };
        if (variant.percent) {
            const add = try request(session, &initial, binding, change);
            try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_series_structure = add }}));
            var later = try lease(session);
            defer later.deinit(a);
            try std.testing.expectEqualDeep(change.append.values, later.context.patch.data.data.series[1].values);
        } else {
            try std.testing.expectError(error.ChartStackOverflow, session.hwp5ChartSeriesStructurePreview(a, binding, change, 8192));
            const after = try saved(session);
            defer a.free(after);
            try std.testing.expectEqualSlices(u8, raw, after);
        }
    }
}

const literal_profile = @import("hwp5/chart/literal_edit_profile.zig");

fn exerciseRadarSurface(raw: []const u8, kind: structure.PlotKind, profile: literal_profile.Profile, categories: usize, authored_title: ?[]const u8) !void {
    const session = try Session.open(a, raw);
    defer session.close();
    session.enableHistoryDelta();
    const history = try History.create(a, session, .{});
    defer history.deinit();
    var initial = try lease(session);
    defer initial.deinit(a);
    const target = initial.target;
    const section = target.section;
    const control = target.owner.control_node;
    var inventory = try session.hwp5ChartSeriesStructureDiscover(a, section, control);
    defer inventory.deinit();
    try std.testing.expectEqual(@as(usize, 1), inventory.plots.len);
    try std.testing.expectEqual(categories, inventory.categories.len);
    try std.testing.expectEqual(profile, inventory.single_profile.?);
    const plot = inventory.plots[0];
    try std.testing.expectEqual(kind, plot.kind);
    const minimum: usize = if (kind == .radarChart) 1 else 2;
    try std.testing.expectEqual(minimum, plot.series.len);
    try std.testing.expect(plot.canAdd);
    for (plot.series) |series| try std.testing.expect(!series.canRemove);

    const binding = try session.hwp5ChartSeriesStructureCapture(a, section, control, plot.plotNode);
    const remove_error: anyerror = if (kind == .radarChart) error.CannotRemoveLastChartPlotSeries else error.CannotRemoveBelowChartSurfaceSeriesMinimum;
    const forbidden = removal(plot.series[0]);
    try std.testing.expectError(remove_error, session.hwp5ChartSeriesStructurePreview(a, binding, forbidden, 4096));
    const forged: structure.Request = .{
        .binding = binding,
        .change = forbidden,
        .rendered = .{
            .source_xml_sha256 = binding.source_xml_sha256,
            .pixel_width = binding.pixel_width,
            .pixel_height = binding.pixel_height,
            .bytes = initial.context.input.file.entries[initial.context.input.presentation_entry].content[40..],
        },
    };
    try std.testing.expectError(remove_error, history.applyBatch(session, &.{.{ .edit_chart_series_structure = forged }}));
    const original = try saved(session);
    defer a.free(original);
    try std.testing.expectEqualSlices(u8, raw, original);

    const numbers = try a.alloc([]const u8, categories);
    defer a.free(numbers);
    for (numbers, 0..) |*value, index| value.* = if (index % 2 == 0) "7.25" else "-2";
    const add = try request(session, &initial, binding, .{ .append = .{ .name = "새 계열 😀 <&>", .values = numbers } });
    try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_series_structure = add }}));
    const added = try saved(session);
    defer a.free(added);
    var current = try lease(session);
    defer current.deinit(a);
    var updated = try structure.inventory(a, &current.context.patch);
    defer updated.deinit();
    const after = updated.plots[0];
    try std.testing.expectEqual(minimum + 1, after.series.len);
    for (after.series) |series| try std.testing.expect(series.canRemove);
    try std.testing.expectEqualStrings("새 계열 😀 <&>", after.series[minimum].name);

    const fresh = try session.hwp5ChartSeriesStructureCapture(a, section, control, after.plotNode);
    const remove = try request(session, &current, fresh, removal(after.series[0]));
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
    try std.testing.expectEqual(profile, final.single_profile.?);
    try std.testing.expectEqual(minimum, final.plots[0].series.len);
    try std.testing.expectEqualStrings("새 계열 😀 <&>", final.plots[0].series[minimum - 1].name);
    try std.testing.expectEqualDeep(numbers, disk.context.patch.data.data.series[minimum - 1].values);
    try std.testing.expectEqualDeep(authored_title, try @import("hwp5/chart/literal_edit_xml.zig").authoredTitle(&disk.context.patch.values));
    try std.testing.expectEqualSlices(u8, &target.resource_sha256, &(try retainedDigest(reopened, target.owner.ordinal)));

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

test "H5 single series structure public radar and surfaces enforce family minima" {
    const root = "apps/docs/docs/public/editor/fixtures/";
    for ([_]struct { file: []const u8, kind: structure.PlotKind, profile: literal_profile.Profile, categories: usize }{
        .{ .file = "hwp5-chart-create-radar.hwp", .kind = .radarChart, .profile = .spec24_filled_radar_literals_v1, .categories = 13 },
        .{ .file = "hwp5-chart-create-surface-wireframe.hwp", .kind = .surfaceChart, .profile = .spec24_wireframe_surface_literals_v1, .categories = 3 },
        .{ .file = "hwp5-chart-create-surface-3d.hwp", .kind = .surface3DChart, .profile = .spec24_filled_surface_3d_literals_v1, .categories = 3 },
    }) |fixture| {
        const path = try std.mem.concat(a, u8, &.{ root, fixture.file });
        defer a.free(path);
        const raw = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(8 * 1024 * 1024));
        defer a.free(raw);
        try exerciseRadarSurface(raw, fixture.kind, fixture.profile, fixture.categories, null);
    }
}

test "H5 single series structure authored radar and surface variants keep title and canonical family" {
    const title = "  새 제목 😀 <&>  ";
    const rows: []const chart_data.Series = &.{
        .{ .name = "First", .values = &.{ "10", "-3", "4" } },
        .{ .name = "Second", .values = &.{ "-5", "7", "9" } },
    };
    for ([_]struct { kind: structure.PlotKind, profile: literal_profile.Profile }{
        .{ .kind = .radarChart, .profile = .spec24_standard_radar_literals_v1 },
        .{ .kind = .radarChart, .profile = .spec24_marker_radar_literals_v1 },
        .{ .kind = .surfaceChart, .profile = .spec24_filled_surface_literals_v1 },
        .{ .kind = .surface3DChart, .profile = .spec24_wireframe_surface_3d_literals_v1 },
    }) |fixture| {
        const data: chart_data.Data = .{
            .categories = &.{ "A", "B", "C" },
            .series = if (fixture.kind == .radarChart) rows[0..1] else rows,
        };
        const raw = try ownFixture(literal_profile.createProfile(fixture.profile), data, title);
        defer a.free(raw);
        try exerciseRadarSurface(raw, fixture.kind, fixture.profile, 3, title);
    }
}

fn xyDigest(bytes: []const u8) [32]u8 {
    var result: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &result, .{});
    return result;
}

test "H5 XY series structure discovery measures retained caches and line-only minimum" {
    const chart = @import("hwpx/chart_create_data.zig");
    const writer = @import("hwp5/chart/create_profile.zig");
    const literal = @import("hwp5/chart/literal_edit_xml.zig");
    const many = try a.alloc([]const u8, 4096);
    defer a.free(many);
    @memset(many, "1");
    for ([_]struct { profile: writer.Profile, retained_points: []const usize, expected: usize }{
        .{ .profile = .spec24_registered_png_presentation_scatter_line_v1, .retained_points = &.{ 4096, 4095 }, .expected = 0 },
        .{ .profile = .spec24_registered_png_presentation_scatter_line_v1, .retained_points = &.{ 4096, 4094 }, .expected = 2 },
        .{ .profile = .spec24_registered_png_presentation_scatter_v1, .retained_points = &.{ 4096, 4095 }, .expected = 1 },
        .{ .profile = .spec24_registered_png_presentation_bubble_v1, .retained_points = &.{ 2730, 2730 }, .expected = 1 },
        .{ .profile = .spec24_registered_png_presentation_scatter_v1, .retained_points = &(@as([64]usize, @splat(1))), .expected = 0 },
    }) |case| {
        var series: [chart.max_series]chart.Series = undefined;
        for (series[0..case.retained_points.len], case.retained_points) |*row, length| {
            row.* = .{
                .name = "Own",
                .values = many[0..length],
                .x_values = many[0..length],
                .bubble_sizes = if (case.profile == .spec24_registered_png_presentation_bubble_v1) many[0..length] else null,
            };
        }
        const xml = try writer.create(a, .{ .series = series[0..case.retained_points.len], .categories = &.{} }, case.profile);
        defer a.free(xml);
        var prepared = try literal.prepare(a, xml, xyDigest(xml), &.{}, chart.max_xml_bytes);
        defer prepared.deinit(a);
        var inventory = try structure.inventory(a, &prepared);
        defer inventory.deinit();
        try std.testing.expectEqual(@as(?usize, case.expected), inventory.max_append_points);
        try std.testing.expectEqual(case.expected != 0, inventory.plots[0].canAdd);
        try std.testing.expectEqual(@as(usize, 0), inventory.categories.len);
        if (case.expected == 2) {
            // XML-only prepare consumes only the source digest and physical plot.
            var binding: structure.Binding = undefined;
            binding.source_xml_sha256 = xyDigest(xml);
            binding.plot_node = inventory.plots[0].plotNode;
            var append: structure.Change = .{ .append_xy = .{ .name = "Peer", .values = many[0..3], .x_values = many[0..3] } };
            try std.testing.expectError(error.LimitExceeded, structure.prepare(a, xml, binding, append, chart.max_xml_bytes));
            append.append_xy.values = many[0..2];
            append.append_xy.x_values = many[0..2];
            var at_limit = try structure.prepare(a, xml, binding, append, chart.max_xml_bytes);
            defer at_limit.deinit(a);
            var next = try structure.inventory(a, &at_limit);
            defer next.deinit();
            try std.testing.expectEqual(@as(?usize, 0), next.max_append_points);
            try std.testing.expect(!next.plots[0].canAdd);
        }
    }
}

const category = @import("hwp5/chart/category_structure.zig");

fn categoryRequest(session: *Session, source: *const LiteralLease, binding: category.Binding, change: category.Change) !category.Request {
    const output = try session.hwp5ChartCategoryStructurePreview(a, binding, change, 8 * 1024 * 1024);
    defer a.free(output);
    const preview = try std.json.parseFromSlice(struct { scope: []const u8, xml_sha256: [32]u8, changed: bool }, a, output, .{ .ignore_unknown_fields = true });
    defer preview.deinit();
    try std.testing.expectEqualStrings("hwp5-chart-category-structure-preview", preview.value.scope);
    try std.testing.expect(preview.value.changed);
    const original = source.context.input;
    return .{
        .binding = binding,
        .change = change,
        .rendered = .{
            .source_xml_sha256 = preview.value.xml_sha256,
            .pixel_width = binding.pixel_width,
            .pixel_height = binding.pixel_height,
            .bytes = original.file.entries[original.presentation_entry].content[40..],
        },
    };
}

test "H5 category structure shared and right combos edit every mirror and persist exact history" {
    for ([_][]const u8{ "shared", "dual" }) |axis| {
        const path = try std.fmt.allocPrint(a, "tools/pages-demo/fixtures/hwp5-editable-{s}-axis-combo.hwp", .{axis});
        defer a.free(path);
        const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(8 * 1024 * 1024));
        defer a.free(input);
        const session = try Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        const before = try saved(session);
        defer a.free(before);
        var original = try lease(session);
        defer original.deinit(a);
        const section = original.target.section;
        const control = original.target.owner.control_node;
        var captured = try session.hwp5ChartCategoryStructureCapture(a, section, control);
        defer captured.deinit();
        try std.testing.expectEqual(@as(usize, 2), captured.min_categories);
        try std.testing.expectEqual(@as(usize, 4096), captured.max_categories);
        try std.testing.expectEqual(@as(usize, 2), captured.series.len);
        try std.testing.expect(captured.series[0].plotNode != captured.series[1].plotNode);
        const label = "  새 😀 _x0041_ <&>  ";
        const high = std.mem.eql(u8, axis, "dual");
        var cells = [_]category.Value{
            .{ .seriesNode = captured.series[0].seriesNode, .value = "-7.25" },
            .{ .seriesNode = captured.series[1].seriesNode, .value = if (high) "1250" else "21" },
        };
        const append: category.Change = .{ .append_category = .{ .label = label, .values = &cells } };
        std.mem.swap(category.Value, &cells[0], &cells[1]);
        try std.testing.expectError(error.SourceBindingMismatch, session.hwp5ChartCategoryStructurePreview(a, captured.binding, append, 8192));
        std.mem.swap(category.Value, &cells[0], &cells[1]);
        if (high) {
            cells[1].value = "1";
            try std.testing.expectError(error.InvalidChartCombinationBounds, session.hwp5ChartCategoryStructurePreview(a, captured.binding, append, 8192));
            cells[1].value = "1250";
        }
        const add = try categoryRequest(session, &original, captured.binding, append);
        try std.testing.expectError(error.HistoryProtocol2Required, session.apply(.{ .edit_chart_category_structure = add }));
        try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_category_structure = add }}));
        try std.testing.expectError(error.StaleMutationEpoch, session.hwp5ChartCategoryStructurePreview(a, captured.binding, append, 8192));
        const added = try saved(session);
        defer a.free(added);
        var active = try lease(session);
        defer active.deinit(a);
        const next = active.context.patch.data.data;
        try std.testing.expectEqualStrings(label, next.categories[next.categories.len - 1]);
        try std.testing.expectEqualStrings(cells[0].value, next.series[0].values[next.categories.len - 1]);
        try std.testing.expectEqualStrings(cells[1].value, next.series[1].values[next.categories.len - 1]);
        try std.testing.expectEqual(active.context.patch.combo_placement, original.context.patch.combo_placement);

        var second = try session.hwp5ChartCategoryStructureCapture(a, section, control);
        defer second.deinit();
        const remove: category.Change = .{ .remove_category = .{ .categoryIndex = 1, .expectedLabel = second.categories[1] } };
        try std.testing.expectError(error.SourceBindingMismatch, session.hwp5ChartCategoryStructurePreview(a, second.binding, .{ .remove_category = .{ .categoryIndex = 1, .expectedLabel = "forged" } }, 8192));
        const drop = try categoryRequest(session, &active, second.binding, remove);
        try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_category_structure = drop }}));
        const removed = try saved(session);
        defer a.free(removed);
        const reopened = try Session.open(a, removed);
        defer reopened.close();
        reopened.enableHistoryDelta();
        var fresh = try lease(reopened);
        defer fresh.deinit(a);
        const final = fresh.context.patch.data.data;
        try std.testing.expectEqualDeep(@as([]const []const u8, &.{ next.categories[0], next.categories[2], label }), final.categories);
        for (final.series, next.series) |current, old|
            try std.testing.expectEqualDeep(@as([]const []const u8, &.{ old.values[0], old.values[2], old.values[3] }), current.values);
        try std.testing.expectEqualSlices(u8, &original.target.resource_sha256, &(try retainedDigest(reopened, original.target.owner.ordinal)));
        try std.testing.expect(try history.undo(session));
        const undone = try saved(session);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, added, undone);
        try std.testing.expect(try history.undo(session));
        const initial = try saved(session);
        defer a.free(initial);
        try std.testing.expectEqualSlices(u8, before, initial);
        try std.testing.expect(try history.redo(session));
        try std.testing.expect(try history.redo(session));
        const redone = try saved(session);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, removed, redone);
    }
}

test "H5 category structure retains family category floors and post-change numeric admission" {
    const creator = @import("hwp5/chart/create_profile.zig");
    const model = @import("hwpx/chart_create_data.zig");
    const literal = @import("hwp5/chart/literal_edit_xml.zig");
    const two: []const []const u8 = &.{ "1", "0" };
    for ([_]struct { profile: creator.Profile, source: model.Data, failure: anyerror }{
        .{ .profile = .spec24_registered_png_presentation_pie_v1, .source = .{ .categories = &.{ "A", "B" }, .series = &.{.{ .name = "Slice", .values = two }} }, .failure = error.EmptyPieMagnitude },
        .{ .profile = .spec24_registered_png_presentation_pie_of_pie_v1, .source = .{ .categories = &.{ "A", "B" }, .series = &.{.{ .name = "Slice", .values = two }} }, .failure = error.CannotRemoveBelowChartCategoryMinimum },
        .{ .profile = .spec24_registered_png_presentation_radar_marker_v1, .source = .{ .categories = &.{ "A", "B", "C" }, .series = &.{.{ .name = "Radar", .values = &.{ "1", "2", "3" } }} }, .failure = error.CannotRemoveBelowChartCategoryMinimum },
    }) |case| {
        const xml = try creator.create(a, case.source, case.profile);
        defer a.free(xml);
        var binding: category.Binding = undefined;
        binding.source_xml_sha256 = xyDigest(xml);
        try std.testing.expectError(case.failure, category.prepare(a, xml, binding, .{ .remove_category = .{ .categoryIndex = 0, .expectedLabel = "A" } }, model.max_xml_bytes));
    }

    const source: model.Data = .{
        .categories = &.{"A"},
        .series = &.{
            .{ .name = "High", .values = &.{"10"}, .stock_role = .high },
            .{ .name = "Low", .values = &.{"1"}, .stock_role = .low },
            .{ .name = "Close", .values = &.{"5"}, .stock_role = .close },
        },
    };
    const xml = try creator.create(a, source, .spec24_registered_png_presentation_stock_hlc_v1);
    defer a.free(xml);
    var binding: category.Binding = undefined;
    binding.source_xml_sha256 = xyDigest(xml);
    var before = try literal.prepare(a, xml, binding.source_xml_sha256, &.{}, model.max_xml_bytes);
    defer before.deinit(a);
    const nodes = before.values.plots.plots[0].series_nodes;
    var values = [_]category.Value{
        .{ .seriesNode = nodes[0], .value = "9" },
        .{ .seriesNode = nodes[1], .value = "0" },
        .{ .seriesNode = nodes[2], .value = "10" },
    };
    const append: category.Change = .{ .append_category = .{ .label = "B", .values = &values } };
    try std.testing.expectError(error.InvalidChartStockValues, category.prepare(a, xml, binding, append, model.max_xml_bytes));
    values[2].value = "5";
    var after = try category.prepare(a, xml, binding, append, model.max_xml_bytes);
    defer after.deinit(a);
    try std.testing.expectEqualStrings("B", after.data.data.categories[1]);
    for (after.data.data.series, source.series) |current, prior| try std.testing.expectEqual(prior.stock_role, current.stock_role);
}

const points = @import("hwp5/chart/point_structure.zig");

fn pointRequest(session: *Session, source: *const LiteralLease, binding: points.Binding, change: points.Change) !points.Request {
    const output = try session.hwp5ChartPointStructurePreview(a, binding, change, 8 * 1024 * 1024);
    defer a.free(output);
    const preview = try std.json.parseFromSlice(struct { scope: []const u8, xml_sha256: [32]u8, changed: bool }, a, output, .{ .ignore_unknown_fields = true });
    defer preview.deinit();
    try std.testing.expectEqualStrings("hwp5-chart-point-structure-preview", preview.value.scope);
    try std.testing.expect(preview.value.changed);
    const input = source.context.input;
    return .{
        .binding = binding,
        .change = change,
        .rendered = .{
            .source_xml_sha256 = preview.value.xml_sha256,
            .pixel_width = binding.pixel_width,
            .pixel_height = binding.pixel_height,
            .bytes = input.file.entries[input.presentation_entry].content[40..],
        },
    };
}

test "H5 point structure public scatter and bubble preserve peer rows save and history" {
    for ([_][]const u8{ "scatter", "scatter-curve", "bubble" }) |kind| {
        const path = try std.fmt.allocPrint(a, "tools/pages-demo/fixtures/hwp5-chart-create-{s}.hwp", .{kind});
        defer a.free(path);
        const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(8 * 1024 * 1024));
        defer a.free(input);
        const session = try Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        const before = try saved(session);
        defer a.free(before);
        var original = try lease(session);
        defer original.deinit(a);
        const section = original.target.section;
        const control = original.target.owner.control_node;
        var current = try session.hwp5ChartPointStructureCapture(a, section, control);
        defer current.deinit();
        try std.testing.expectEqual(@as(usize, 2), current.series.len);
        const selected = current.series[0];
        try std.testing.expectEqual(@as(usize, 1), selected.minPoints);
        try std.testing.expectEqual(@as(usize, 4096), selected.maxPoints);
        const bubble = std.mem.eql(u8, kind, "bubble");
        const next: points.Point = .{ .x = selected.points[0].x, .y = "-20.5", .size = if (bubble) "1.25" else null };
        var append: points.Change = .{ .append_point = .{ .seriesNode = selected.seriesNode, .point = next } };
        append.append_point.point.size = if (bubble) null else "20";
        try std.testing.expectError(error.InvalidChartPointStructure, session.hwp5ChartPointStructurePreview(a, current.binding, append, 8192));
        if (bubble) {
            append.append_point.point.size = "-1";
            try std.testing.expectError(error.InvalidChartNumericValue, session.hwp5ChartPointStructurePreview(a, current.binding, append, 8192));
        }
        append.append_point.point = next;
        const add = try pointRequest(session, &original, current.binding, append);
        try std.testing.expectError(error.HistoryProtocol2Required, session.apply(.{ .edit_chart_point_structure = add }));
        try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_point_structure = add }}));
        try std.testing.expectError(error.StaleMutationEpoch, session.hwp5ChartPointStructurePreview(a, current.binding, append, 8192));
        const added = try saved(session);
        defer a.free(added);
        var after = try session.hwp5ChartPointStructureCapture(a, section, control);
        defer after.deinit();
        try std.testing.expectEqualDeep(next, after.series[0].points[selected.points.len]);
        try std.testing.expectEqualDeep(current.series[1].points, after.series[1].points);
        var active = try lease(session);
        defer active.deinit(a);
        var remove: points.Change = .{ .remove_point = .{
            .seriesNode = after.series[0].seriesNode,
            .pointIndex = 1,
            .expected = after.series[0].points[1],
        } };
        remove.remove_point.expected.y = "999999";
        try std.testing.expectError(error.SourceBindingMismatch, session.hwp5ChartPointStructurePreview(a, after.binding, remove, 8192));
        remove.remove_point.expected = after.series[0].points[1];
        const drop = try pointRequest(session, &active, after.binding, remove);
        try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_point_structure = drop }}));
        const removed = try saved(session);
        defer a.free(removed);
        const reopened = try Session.open(a, removed);
        defer reopened.close();
        reopened.enableHistoryDelta();
        var disk = try reopened.hwp5ChartPointStructureCapture(a, section, control);
        defer disk.deinit();
        try std.testing.expectEqualDeep(after.series[0].points[0], disk.series[0].points[0]);
        try std.testing.expectEqualDeep(after.series[0].points[2..], disk.series[0].points[1..]);
        try std.testing.expectEqualDeep(current.series[1].points, disk.series[1].points);
        try std.testing.expectEqualSlices(u8, &original.target.resource_sha256, &(try retainedDigest(reopened, original.target.owner.ordinal)));
        try std.testing.expect(try history.undo(session));
        const undo_added = try saved(session);
        defer a.free(undo_added);
        try std.testing.expectEqualSlices(u8, added, undo_added);
        try std.testing.expect(try history.undo(session));
        const undo_before = try saved(session);
        defer a.free(undo_before);
        try std.testing.expectEqualSlices(u8, before, undo_before);
        try std.testing.expect(try history.redo(session));
        try std.testing.expect(try history.redo(session));
        const redo_removed = try saved(session);
        defer a.free(redo_removed);
        try std.testing.expectEqualSlices(u8, removed, redo_removed);
    }
}

test "H5 point structure preserves line-only minima and distinguishes exact duplicate-coordinate tuples" {
    const creator = @import("hwp5/chart/create_profile.zig");
    const model = @import("hwpx/chart_create_data.zig");
    const literal = @import("hwp5/chart/literal_edit_xml.zig");
    for ([_]creator.Profile{ .spec24_registered_png_presentation_scatter_line_v1, .spec24_registered_png_presentation_scatter_smooth_v1 }) |profile| {
        const data: model.Data = .{ .categories = &.{}, .series = &.{.{
            .name = "Coordinates",
            .x_values = &.{ "-0", "-0" },
            .values = &.{ "1.00", "2" },
        }} };
        const base = try creator.createWithTitle(a, data, profile, "  좌표 😀 &  ");
        defer a.free(base);
        var binding: points.Binding = undefined;
        binding.source_xml_sha256 = xyDigest(base);
        var before = try literal.prepare(a, base, binding.source_xml_sha256, &.{}, model.max_xml_bytes);
        defer before.deinit(a);
        const node = before.values.plots.plots[0].series_nodes[0];
        const remove: points.Change = .{ .remove_point = .{ .seriesNode = node, .pointIndex = 0, .expected = .{ .x = "-0", .y = "1.00" } } };
        try std.testing.expectError(error.CannotRemoveBelowChartPointMinimum, points.prepare(a, base, binding, remove, model.max_xml_bytes));
        var added = try points.prepare(a, base, binding, .{ .append_point = .{ .seriesNode = node, .point = .{ .x = "-0", .y = "3" } } }, model.max_xml_bytes);
        defer added.deinit(a);
        binding.source_xml_sha256 = added.sha256;
        var incorrect = remove;
        incorrect.remove_point.expected.y = "1";
        try std.testing.expectError(error.SourceBindingMismatch, points.prepare(a, added.xml, binding, incorrect, model.max_xml_bytes));
        var removed = try points.prepare(a, added.xml, binding, remove, model.max_xml_bytes);
        defer removed.deinit(a);
        try std.testing.expectEqualDeep(@as([]const []const u8, &.{ "2", "3" }), removed.data.data.series[0].values);
        try std.testing.expectEqualStrings("  좌표 😀 &  ", (try literal.authoredTitle(&removed.values)).?);
    }
}
