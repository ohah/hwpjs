//! Native entrypoints prepared only. Test raster proves transport, not painter fidelity.
const std = @import("std");
const a = std.testing.allocator;
const edit = @import("../edit/style_preservation.zig");
const History = @import("../edit/history_v2.zig").History;
const Request = @import("create_request.zig").Request;
const data = @import("create_test_fixture.zig").data;
const png = @embedFile("test_fixtures/create-transport-bars-64.png");
const Fixture = struct {
    input: []u8,
    expected: []u8,
    session: *edit.Session,
    fn open() !Fixture {
        const input = try @import("../../new_document/hwp5.zig").create(a);
        errdefer a.free(input);
        var source = try @import("../text_source.zig").Source.open(a, input);
        defer source.deinit();
        const raw = try source.decodeSection(a, 0);
        defer a.free(raw);
        var doc = try @import("../model_projection.zig").fromDecodedSections(a, source.header.version(), &.{raw});
        defer doc.deinit(a);
        const expected = try @import("../edit/plain_text_content.zig").textBytes(a, doc.sections[0].paragraphs[0]);
        errdefer a.free(expected);
        const session = try edit.Session.open(a, input);
        session.enableHistoryDelta();
        return .{ .input = input, .expected = expected, .session = session };
    }
    fn deinit(self: *Fixture) void {
        self.session.close();
        a.free(self.expected);
        a.free(self.input);
    }
    fn request(self: Fixture) !Request {
        const xml = try @import("../../hwpx/chart_create_xml.zig").create(a, data);
        defer a.free(xml);
        var digest: [32]u8 = undefined;
        std.crypto.hash.sha2.Sha256.hash(xml, &digest, .{});
        return .{
            .target = .{ .section = 0, .binding = try self.session.historyTicket(), .anchor = .{ .host = .{ .original_node = (try self.session.paragraph(0, 0)).source_node.? }, .unit = 16 } },
            .expected_text_utf16le = self.expected,
            .box = .{ .width = 12000, .height = 12000 },
            .data = data,
            .rendered = .{ .source_xml_sha256 = digest, .pixel_width = 64, .pixel_height = 64, .bytes = png },
            .profile = .spec24_registered_png_presentation_v1,
        };
    }
};
fn checkChart(session: *edit.Session) !void {
    const rows = try session.hwp5ChartCandidatesWithLayout(a, .spec24);
    defer a.free(rows);
    try std.testing.expectEqual(@as(usize, 1), rows.len);
    try std.testing.expectEqual(@import("candidate_snapshot.zig").State.modern_chart, rows[0].resource.state);
    try std.testing.expectEqual(@as(?usize, 1), rows[0].resource.presentation_streams);
    var display = try session.hwp5ChartDisplayWithLayout(a, rows[0].section, rows[0].owner.control_node, .spec24);
    defer display.deinit(a);
    var found: usize = 0;
    for (display.values.points.points) |point| {
        for ([_][]const u8{ "10", "20", "30" }) |literal| if (std.mem.eql(u8, point.value, literal)) {
            found += 1;
        };
    }
    try std.testing.expectEqual(@as(usize, 3), found);
    const resource = try session.binaryResource(a, rows[0].owner.ordinal, 1048576);
    defer a.free(resource);
    var ole = try @import("../../ole/container.zig").open(a, resource, .observed_size_prefix, .{ .strict = true });
    defer ole.deinit();
    const p = try ole.findExact("/\x02OlePres000") orelse return error.MissingChartPresentation;
    try @import("create_png_presentation.zig").verify(ole.entries[p].content, png, 64, 64);
    try std.testing.expectEqual(@as(?usize, null), try ole.findExact("/Contents"));
}
test "H5 chart integrated Native explicit creation file write fresh reopen and managed undo redo exact bytes" {
    var fixture = try Fixture.open();
    defer fixture.deinit();
    const history = try History.create(a, fixture.session, .{});
    defer history.deinit();
    try std.testing.expect(try history.applyBatch(fixture.session, &.{.{ .insert_chart = try fixture.request() }}));
    try checkChart(fixture.session);
    const saved = try fixture.session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    var tmp = std.testing.tmpDir(.{});
    defer tmp.cleanup();
    try tmp.dir.writeFile(std.testing.io, .{ .sub_path = "created-chart.hwp", .data = saved.bytes });
    const disk = try tmp.dir.readFileAlloc(std.testing.io, "created-chart.hwp", a, .limited(64 * 1024 * 1024));
    defer a.free(disk);
    try std.testing.expectEqualSlices(u8, saved.bytes, disk);
    const fresh = try edit.Session.open(a, disk);
    defer fresh.close();
    try checkChart(fresh);
    try std.testing.expect(try history.undo(fixture.session));
    const undone = try fixture.session.save(a, .{});
    defer a.free(undone.bytes);
    try std.testing.expectEqualSlices(u8, fixture.input, undone.bytes);
    try std.testing.expect(try history.redo(fixture.session));
    const redone = try fixture.session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try std.testing.expectEqualSlices(u8, saved.bytes, redone.bytes);
    try checkChart(fixture.session);
}
fn rejectKeepsRedo(comptime expected_text: bool) !void {
    var fixture = try Fixture.open();
    defer fixture.deinit();
    const history = try History.create(a, fixture.session, .{});
    defer history.deinit();
    try std.testing.expect(try history.applyBatch(fixture.session, &.{.{ .insert_chart = try fixture.request() }}));
    const saved = try fixture.session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try std.testing.expect(try history.undo(fixture.session));
    const before = try fixture.session.save(a, .{});
    defer a.free(before.bytes);
    var bad = try fixture.request();
    const changed = try a.dupe(u8, fixture.expected);
    defer a.free(changed);
    if (expected_text) {
        changed[0] ^= 1;
        bad.expected_text_utf16le = changed;
    } else bad.rendered.source_xml_sha256[0] ^= 1;
    try std.testing.expectError(if (expected_text) error.SourceBindingMismatch else error.StaleChartCreatePreview, history.applyBatch(fixture.session, &.{.{ .insert_chart = bad }}));
    const refused = try fixture.session.save(a, .{});
    defer a.free(refused.bytes);
    try std.testing.expectEqualSlices(u8, before.bytes, refused.bytes);
    try std.testing.expect(try history.redo(fixture.session));
    const redone = try fixture.session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try std.testing.expectEqualSlices(u8, saved.bytes, redone.bytes);
    try checkChart(fixture.session);
}
test "H5 chart integrated Native stale painter payload refusal preserves valid prior redo and full saved bytes" {
    try rejectKeepsRedo(false);
}
test "H5 chart integrated Native stale source text refusal preserves valid prior redo and full saved bytes" {
    try rejectKeepsRedo(true);
}
test "H5 chart integrated Native single ordinal exact final slot and overflow refuse" {
    try std.testing.expectEqual(@as(u16, 65535), try @import("create_single_ids.zig").nextOrdinal(65534));
    try std.testing.expectError(error.LimitExceeded, @import("create_single_ids.zig").nextOrdinal(65535));
    try std.testing.expectError(error.LimitExceeded, @import("create_single_ids.zig").nextOrdinal(std.math.maxInt(usize)));
}

test "H5 chart integrated Native detached single resource exact retained cap plus one and input preservation" {
    var fixture = try Fixture.open();
    defer fixture.deinit();
    var source = try @import("../text_source.zig").Source.open(a, fixture.input);
    defer source.deinit();
    const info = try source.decodeDocInfo(a, 1048576);
    defer a.free(info);
    const before = try a.dupe(u8, info);
    defer a.free(before);
    const request = try fixture.request();
    const single = @import("create_single_asset.zig");
    var baseline = try single.prepare(a, &source.file, .{}, info, source.header.version(), request, 1048576);
    defer baseline.deinit(a);
    const exact = try baseline.values.byteSize(1048576);
    var accepted = try single.prepare(a, &source.file, .{}, info, source.header.version(), request, exact);
    defer accepted.deinit(a);
    try std.testing.expect(baseline.values.equals(accepted.values));
    try std.testing.expectError(error.LimitExceeded, single.prepare(a, &source.file, .{}, info, source.header.version(), request, exact - 1));
    try std.testing.expectEqualSlices(u8, before, info);
    try std.testing.expectEqual(@as(usize, 1), baseline.values.entries.len);
}

test "H5 chart integrated physical cell caret, history and saved OLE remain in the same LIST" {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    for ([_]usize{ 2, 1, 6 }, [_]u32{ 0, 3, 1 }) |index, unit| {
        const session = try edit.Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        const paragraph = try session.paragraph(0, index);
        const text = try session.copyText(a, 0, index);
        defer a.free(text);
        const host = paragraph.source_node.?;
        const fixture: Fixture = .{ .input = input, .expected = text, .session = session };
        var req = try fixture.request();
        req.target.anchor = .{ .host = .{ .original_node = host }, .unit = unit };
        req.box = .{ .width = 90000, .height = 2400 };
        try std.testing.expectError(error.InvalidChartCreateBox, history.applyBatch(session, &.{.{ .insert_chart = req }}));
        req.box = .{ .width = 9000, .height = 2400 };
        try std.testing.expect(try history.applyBatch(session, &.{.{ .insert_chart = req }}));
        try std.testing.expectError(error.LayoutReflowRequired, session.save(a, .{}));
        const saved = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved.bytes);
        const reopened = try edit.Session.open(a, saved.bytes);
        defer reopened.close();
        for ([_]*edit.Session{ session, reopened }) |candidate| {
            try checkChart(candidate);
            const sites = try candidate.hwp5ChartCandidatesWithLayout(a, .spec24);
            defer a.free(sites);
            const owner = sites[0].owner;
            try std.testing.expect(owner.paragraph == index and owner.paragraph_node == host and owner.current_unit == unit);
            try std.testing.expect((try candidate.paragraph(0, index)).parent_node == 9);
        }
        try std.testing.expect(try history.undo(session));
        try std.testing.expectError(error.StaleMutationEpoch, history.applyBatch(session, &.{.{ .insert_chart = req }}));
        const undo = try session.save(a, .{});
        defer a.free(undo.bytes);
        try std.testing.expectEqualSlices(u8, input, undo.bytes);
        try std.testing.expect(try history.redo(session));
        const redo = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(redo.bytes);
        try std.testing.expectEqualSlices(u8, saved.bytes, redo.bytes);
        try deleteCellRoundTrip(session, history, index, saved.bytes);
        reopened.enableHistoryDelta();
        const fresh_history = try History.create(a, reopened, .{});
        defer fresh_history.deinit();
        try editCellChart(reopened, fresh_history, saved.bytes);
        const edited = try reopened.save(a, .{ .allow_stale_layout = true });
        defer a.free(edited.bytes);
        try deleteCellRoundTrip(reopened, fresh_history, index, edited.bytes);
    }
}

test "H5 chart integrated on a pending table is one edit with the same bytes as saving and reopening" {
    const source = try @import("../../new_document/root.zig").hwp5(a);
    defer a.free(source);
    for ([_]bool{ false, true, true }, [_]u32{ 3, 3, 4 }) |grid, unit| {
        const session = try edit.Session.open(a, source);
        defer session.close();
        session.enableHistoryDelta();
        var ids = try session.planTableIdsWithAllocator(a, 4);
        defer ids.deinit(a);
        const plan = try @import("../../model/table_creation_plan.zig").create(2, 2, 20000, 5400, 4);
        var table = try @import("../../model/created_table.zig").create(a, ids.identity, ids.instance_id, plan, ids.paragraph_ids, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 0 }, 4);
        defer table.deinit(a);
        table.default_grid = grid;
        const contents: []const u8 = if (unit == 4) "앞😀\n뒤" else "앞😀뒤";
        for (0..2) |column| _ = try table.replaceText(a, 0, @intCast(column), contents, 100);
        const history = try History.create(a, session, .{});
        defer history.deinit();
        try std.testing.expect(try history.applyBatch(session, &.{.{ .stage_table = .{ .section = 0, .paragraph = 0, .unit = 16, .table = &table, .options = @import("../../new_document/hwp5_profile_test_options.zig").creationOptions() } }}));
        const pending = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(pending.bytes);

        const point = @import("../edit/created_cell_text.zig").Point{ .section = 0, .table = table.identity, .row = 0, .column = 1 };
        const text = try session.copyCurrentParagraphTextUtf16(a, 0, .{ .created_cell = point });
        defer a.free(text);
        const fixture: Fixture = .{ .input = source, .expected = text, .session = session };
        const base = try fixture.request();
        const req: @import("create_request.zig").CreatedCellRequest = .{
            .target = .{ .point = point, .unit = unit, .binding = try session.historyTicket() },
            .expected_text_utf16le = text,
            .box = .{ .width = 9000, .height = 4800 },
            .data = base.data,
            .rendered = base.rendered,
            .profile = base.profile,
        };
        var bad = req;
        bad.target.point.table += 1;
        try std.testing.expectError(error.InvalidCreatedTableIdentity, history.applyBatch(session, &.{.{ .insert_created_cell_chart = bad }}));
        bad = req;
        bad.target.unit = 2;
        try std.testing.expectError(error.SplitSurrogatePair, history.applyBatch(session, &.{.{ .insert_created_cell_chart = bad }}));
        bad = req;
        bad.box.width = 10001;
        try std.testing.expectError(error.InvalidChartCreateBox, history.applyBatch(session, &.{.{ .insert_created_cell_chart = bad }}));
        bad = req;
        bad.expected_text_utf16le = &.{};
        try std.testing.expectError(error.SourceBindingMismatch, history.applyBatch(session, &.{.{ .insert_created_cell_chart = bad }}));
        const untouched = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(untouched.bytes);
        try std.testing.expectEqualSlices(u8, pending.bytes, untouched.bytes);

        try std.testing.expect(try history.applyBatch(session, &.{.{ .insert_created_cell_chart = req }}));
        try checkChart(session);
        const saved = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved.bytes);
        const control = try edit.Session.open(a, pending.bytes);
        defer control.close();
        control.enableHistoryDelta();
        const other = try History.create(a, control, .{});
        defer other.deinit();
        const resolved = req.resolveCell(.{ .section = 0, .binding = try control.historyTicket(), .anchor = .{ .host = (try control.currentSourceParagraphReference(0, 2)).source.host, .unit = unit } });
        try std.testing.expect(try other.applyBatch(control, &.{.{ .insert_chart = resolved }}));
        const expected = try control.save(a, .{ .allow_stale_layout = true });
        defer a.free(expected.bytes);
        try std.testing.expectEqualSlices(u8, expected.bytes, saved.bytes);
        try std.testing.expectEqual(control.createdTableResources().border_count, session.createdTableResources().border_count);
        try std.testing.expect(try history.undo(session));
        const undone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(undone.bytes);
        try std.testing.expectEqualSlices(u8, pending.bytes, undone.bytes);
        const restored = try session.copyCreatedCellUtf8(a, req.target.point);
        defer a.free(restored);
        try std.testing.expectEqualStrings(contents, restored);
        try std.testing.expectError(error.StaleMutationEpoch, history.applyBatch(session, &.{.{ .insert_created_cell_chart = req }}));
        try std.testing.expect(try history.redo(session));
        const redone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(redone.bytes);
        try std.testing.expectEqualSlices(u8, saved.bytes, redone.bytes);
        try editCellChart(control, other, expected.bytes);
        try deleteCellRoundTrip(session, history, 2, saved.bytes);
    }
}

fn deleteCellRoundTrip(session: *edit.Session, history: *History, index: usize, original: []const u8) !void {
    const sites = try session.hwp5ChartCandidatesWithLayout(a, .spec24);
    defer a.free(sites);
    try std.testing.expectEqual(@as(usize, 1), sites.len);
    const control = sites[0].owner.control_node;
    const request = try session.hwp5ChartDeletionTarget(a, 0, control);
    try std.testing.expectEqual(index, request.target.owner.paragraph);
    const parent = (try session.paragraph(0, index)).parent_node.?;
    var forged = request;
    forged.target.owner.current_unit += 1;
    try std.testing.expectError(error.SourceBindingMismatch, history.applyBatch(session, &.{.{ .delete_chart = forged }}));
    try std.testing.expect(try history.applyBatch(session, &.{.{ .delete_chart = request }}));
    try std.testing.expectEqual(parent, (try session.paragraph(0, index)).parent_node.?);
    try std.testing.expectError(error.LayoutReflowRequired, session.save(a, .{}));
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try @import("delete_verify.zig").verify(a, original, saved.bytes, 0);
    const reread = try edit.Session.open(a, saved.bytes);
    defer reread.close();
    const after = try reread.hwp5ChartCandidatesWithLayout(a, .spec24);
    defer a.free(after);
    try std.testing.expectEqual(@as(usize, 0), after.len);
    try std.testing.expectEqual(parent, (try reread.paragraph(0, index)).parent_node.?);
    try std.testing.expect(try history.undo(session));
    try std.testing.expectError(error.StaleMutationEpoch, history.applyBatch(session, &.{.{ .delete_chart = request }}));
    const restored = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(restored.bytes);
    try std.testing.expectEqualSlices(u8, original, restored.bytes);
    try std.testing.expect(try history.redo(session));
    const redone = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try std.testing.expectEqualSlices(u8, saved.bytes, redone.bytes);
}

// The raster below is an explicit fixture for the Native protocol. Actual
// data-dependent painting is exercised by the browser path.
fn editCellChart(session: *edit.Session, history: *History, original: []const u8) !void {
    const literal = @import("literal_edit_request.zig");
    const sites = try session.hwp5ChartCandidatesWithLayout(a, .spec24);
    defer a.free(sites);
    try std.testing.expectEqual(@as(usize, 1), sites.len);
    const control = sites[0].owner.control_node;
    var lease = try session.hwp5ChartLiteralEditLease(a, 0, control);
    defer lease.deinit(a);
    const edits = [_]literal.Edit{
        .{ .value = .{ .series = 0, .category = 1, .expected = "20", .value = "45" } },
        .{ .category = .{ .category = 1, .expected = "Two", .value = "둘<&" } },
    };
    const plan: literal.Plan = .{ .profile = lease.context.patch.profile, .binding = lease.binding, .owners = &.{lease.target}, .source_xml_sha256 = lease.source_xml_sha256, .edits = &edits };
    try std.testing.expectError(error.UnsupportedChartPointStructure, session.hwp5ChartPointStructureCapture(a, 0, control));
    var other = plan;
    other.edits = &.{.{ .chart_kind = .{ .expected = .lineChart, .value = .areaChart } }};
    try std.testing.expectError(error.UnsupportedChartHost, session.hwp5ChartLiteralEditPreview(a, other));
    const bytes = try session.hwp5ChartLiteralEditPreview(a, plan);
    defer a.free(bytes);
    const preview = try std.json.parseFromSlice(struct { changed: bool, xml_sha256: [32]u8 }, a, bytes, .{ .ignore_unknown_fields = true });
    defer preview.deinit();
    try std.testing.expect(preview.value.changed);
    const req: literal.Request = .{ .plan = plan, .rendered = .{ .source_xml_sha256 = preview.value.xml_sha256, .pixel_width = 64, .pixel_height = 64, .bytes = png } };
    try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_literals = req }}));
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    const reopened = try edit.Session.open(a, saved.bytes);
    defer reopened.close();
    reopened.enableHistoryDelta();
    for ([_]*edit.Session{ session, reopened }) |current| {
        var next = try current.hwp5ChartLiteralEditLease(a, 0, control);
        defer next.deinit(a);
        // Copy-on-write appends a resource and rebinds only this OLE ordinal.
        var expected_owner = lease.target.owner;
        expected_owner.ordinal += 1;
        try std.testing.expect(next.target.physical_id != lease.target.physical_id);
        try std.testing.expect(!std.meta.eql(expected_owner.section_source_sha256, next.target.owner.section_source_sha256));
        expected_owner.section_source_sha256 = next.target.owner.section_source_sha256;
        try std.testing.expectEqualDeep(expected_owner, next.target.owner);
        const updated = next.context.patch.data.data;
        try std.testing.expectEqualStrings("45", updated.series[0].values[1]);
        try std.testing.expectEqualStrings("둘<&", updated.categories[1]);
        try std.testing.expectEqualStrings("Own", updated.series[0].name);
    }
    try std.testing.expect(try history.undo(session));
    try std.testing.expectError(error.StaleMutationEpoch, history.applyBatch(session, &.{.{ .edit_chart_literals = req }}));
    const undone = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(undone.bytes);
    try std.testing.expectEqualSlices(u8, original, undone.bytes);
    try std.testing.expect(try history.redo(session));
    const renewed = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(renewed.bytes);
    try std.testing.expectEqualSlices(u8, saved.bytes, renewed.bytes);
    try editCellChartPresentation(session, history, control, &.{
        .{ .chart_title = .{ .expected = null, .value = "자료 <&>" } },
        .{ .chart_title = .{ .expected = "자료 <&>", .value = "총계 😀" } },
        .{ .bar_direction = .{ .expected = .col, .value = .bar } },
        .{ .bar_grouping = .{ .expected = .clustered, .value = .stacked } },
        .{ .bar_grouping = .{ .expected = .stacked, .value = .percentStacked } },
        .{ .bar_direction = .{ .expected = .bar, .value = .col } },
        .{ .bar_grouping = .{ .expected = .percentStacked, .value = .clustered } },
        .{ .chart_title = .{ .expected = "총계 😀", .value = null } },
    });
}

test "H5 chart integrated line and area edits in a cell keep ownership, axes dimension and grouping" {
    try editCellFixture(.spec24_registered_png_presentation_line_v1, data, &.{
        .{ .chart_title = .{ .expected = null, .value = "분기 😀" } },
        .{ .line_area_grouping = .{ .expected = .standard, .value = .stacked } },
        .{ .chart_kind = .{ .expected = .lineChart, .value = .areaChart } },
        .{ .line_area_grouping = .{ .expected = .stacked, .value = .percentStacked } },
        .{ .chart_kind = .{ .expected = .areaChart, .value = .lineChart } },
        .{ .line_area_grouping = .{ .expected = .percentStacked, .value = .standard } },
    });
}

test "H5 chart integrated explicit right axis in a cell preserves both plots" {
    try editCellFixture(.native_spec24_registered_png_column_line_combo, .{
        .categories = &.{ "A", "B", "C" },
        .series = &.{
            .{ .name = "Column", .family = .column, .value_axis = .primary, .values = &.{ "10", "-2", "20" } },
            .{ .name = "Line", .family = .line, .value_axis = .secondary, .values = &.{ "1000", "1500", "1300" } },
        },
        .combo = .{ .secondary_axis = .{ .minimum = "900", .maximum = "1700" } },
    }, &.{
        .{ .right_value_axis_bounds = .{
            .expected = .{ .min = "900", .max = "1700" },
            .value = .{ .min = "8e2", .max = "1800.00" },
        } },
    });
}

fn editCellFixture(profile: @import("create_profile.zig").Profile, chart_data: @TypeOf(data), changes: []const @import("literal_edit_request.zig").Edit) !void {
    try withCellFixture(profile, chart_data, changes, editCellChartPresentation);
}

fn withCellFixture(profile: @import("create_profile.zig").Profile, chart_data: @TypeOf(data), args: anytype, comptime check: anytype) !void {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try History.create(a, session, .{});
    defer history.deinit();
    const text = try session.copyText(a, 0, 2);
    defer a.free(text);
    const fixture: Fixture = .{ .input = input, .expected = text, .session = session };
    var req = try fixture.request();
    req.target.anchor = .{ .host = .{ .original_node = (try session.paragraph(0, 2)).source_node.? }, .unit = 0 };
    req.box = .{ .width = 9000, .height = 2400 };
    req.profile = profile;
    req.data = chart_data;
    const xml = try @import("create_profile.zig").create(a, chart_data, req.profile);
    defer a.free(xml);
    std.crypto.hash.sha2.Sha256.hash(xml, &req.rendered.source_xml_sha256, .{});
    try std.testing.expect(try history.applyBatch(session, &.{.{ .insert_chart = req }}));
    const sites = try session.hwp5ChartCandidatesWithLayout(a, .spec24);
    defer a.free(sites);
    try std.testing.expectEqual(@as(usize, 1), sites.len);
    try check(session, history, sites[0].owner.control_node, args);
}

fn editCellChartPresentation(session: *edit.Session, history: *History, control: usize, changes: []const @import("literal_edit_request.zig").Edit) !void {
    const literal = @import("literal_edit_request.zig");
    const title = @import("literal_edit_xml.zig").authoredTitle;
    for (changes) |change| {
        var lease = try session.hwp5ChartLiteralEditLease(a, 0, control);
        defer lease.deinit(a);
        const plan: literal.Plan = .{ .profile = lease.context.patch.profile, .binding = lease.binding, .owners = &.{lease.target}, .source_xml_sha256 = lease.source_xml_sha256, .edits = &.{change} };
        var bad = plan;
        switch (change) {
            .right_value_axis_bounds => |bounds| {
                bad.edits = &.{.{ .right_value_axis_bounds = .{ .expected = bounds.value, .value = bounds.expected } }};
                try std.testing.expectError(error.SourceBindingMismatch, session.hwp5ChartLiteralEditPreview(a, bad));
                bad.edits = &.{.{ .right_value_axis_bounds = .{ .expected = bounds.expected, .value = .{ .min = "900", .max = "1499" } } }};
                try std.testing.expectError(error.InvalidChartCombinationBounds, session.hwp5ChartLiteralEditPreview(a, bad));
                bad.edits = &.{ change, change };
                try std.testing.expectError(error.InvalidChartRightValueAxisBoundsBatch, session.hwp5ChartLiteralEditPreview(a, bad));
            },
            .line_area_grouping => |grouping| {
                bad.edits = &.{.{ .line_area_grouping = .{ .expected = grouping.value, .value = grouping.expected } }};
                try std.testing.expectError(error.SourceBindingMismatch, session.hwp5ChartLiteralEditPreview(a, bad));
                bad.edits = &.{ change, change };
                try std.testing.expectError(error.InvalidChartLineAreaGroupingBatch, session.hwp5ChartLiteralEditPreview(a, bad));
            },
            .chart_kind => |kind| {
                bad.edits = &.{.{ .chart_kind = .{ .expected = kind.expected, .value = .area3DChart } }};
                try std.testing.expectError(error.InvalidChartKindDimension, session.hwp5ChartLiteralEditPreview(a, bad));
                bad.edits = &.{.{ .chart_kind = .{ .expected = kind.value, .value = kind.expected } }};
                try std.testing.expectError(error.SourceBindingMismatch, session.hwp5ChartLiteralEditPreview(a, bad));
            },
            .bar_grouping => |grouping| {
                bad.edits = &.{.{ .bar_grouping = .{ .expected = grouping.value, .value = grouping.expected } }};
                try std.testing.expectError(error.SourceBindingMismatch, session.hwp5ChartLiteralEditPreview(a, bad));
                bad.edits = &.{ change, .{ .bar_direction = .{ .expected = .col, .value = .bar } } };
                try std.testing.expectError(error.InvalidChartBarGroupingBatch, session.hwp5ChartLiteralEditPreview(a, bad));
            },
            .bar_direction => |direction| {
                bad.profile = .spec24_standard_line_literals_v1;
                try std.testing.expectError(error.UnsupportedChartHost, session.hwp5ChartLiteralEditPreview(a, bad));
                bad = plan;
                bad.edits = &.{.{ .bar_direction = .{ .expected = direction.value, .value = direction.expected } }};
                try std.testing.expectError(error.SourceBindingMismatch, session.hwp5ChartLiteralEditPreview(a, bad));
            },
            .chart_title => {
                bad.edits = &.{.{ .chart_title = .{ .expected = "다른 제목", .value = "오류" } }};
                try std.testing.expectError(error.SourceBindingMismatch, session.hwp5ChartLiteralEditPreview(a, bad));
            },
            else => unreachable,
        }
        const before = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(before.bytes);
        const bytes = try session.hwp5ChartLiteralEditPreview(a, plan);
        defer a.free(bytes);
        const preview = try std.json.parseFromSlice(struct { changed: bool, xml_sha256: [32]u8 }, a, bytes, .{ .ignore_unknown_fields = true });
        defer preview.deinit();
        try std.testing.expect(preview.value.changed);
        const req: literal.Request = .{ .plan = plan, .rendered = .{ .source_xml_sha256 = preview.value.xml_sha256, .pixel_width = 64, .pixel_height = 64, .bytes = png } };
        try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_literals = req }}));
        try std.testing.expectError(error.StaleMutationEpoch, session.hwp5ChartLiteralEditPreview(a, plan));
        const saved = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved.bytes);
        const reopened = try edit.Session.open(a, saved.bytes);
        defer reopened.close();
        reopened.enableHistoryDelta();
        for ([_]*edit.Session{ session, reopened }) |current| {
            var next = try current.hwp5ChartLiteralEditLease(a, 0, control);
            defer next.deinit(a);
            const expected_title = if (change == .chart_title) change.chart_title.value else try title(&lease.context.patch.values);
            try std.testing.expectEqualDeep(expected_title, try title(&next.context.patch.values));
            const profiles = @import("literal_edit_profile.zig");
            const pair = profiles.barDirectionProfiles(plan.profile);
            const source_profile = @import("create_profile.zig").chartProfile(profiles.createProfile(plan.profile));
            const expected_profile = switch (change) {
                .bar_direction => |direction| if (direction.value == .bar) pair.?.bar else pair.?.col,
                .bar_grouping => |grouping| grouping.value.profile(if (plan.profile == pair.?.bar) .bar else .col, false),
                .line_area_grouping => |grouping| try grouping.value.profileFor(source_profile.?.kind),
                .chart_kind => |kind| switch (source_profile.?.grouping.?) {
                    .standard => kind.value.profile(),
                    .stacked => try literal.LineAreaGrouping.stacked.profileFor(kind.value.plotKind()),
                    .percentStacked => try literal.LineAreaGrouping.percentStacked.profileFor(kind.value.plotKind()),
                    .clustered => unreachable,
                },
                else => plan.profile,
            };
            try std.testing.expectEqual(expected_profile, next.context.patch.profile);
            var expected_data = lease.context.patch.data.data;
            if (change == .right_value_axis_bounds) {
                const edited = change.right_value_axis_bounds.value;
                expected_data.combo.?.secondary_axis = .{ .minimum = edited.min, .maximum = edited.max };
            }
            try std.testing.expectEqualDeep(expected_data, next.context.patch.data.data);
            var owner = lease.target.owner;
            owner.ordinal += 1;
            owner.section_source_sha256 = next.target.owner.section_source_sha256;
            try std.testing.expectEqualDeep(owner, next.target.owner);
        }
        try std.testing.expect(try history.undo(session));
        const undone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(undone.bytes);
        try std.testing.expectEqualSlices(u8, before.bytes, undone.bytes);
        try std.testing.expect(try history.redo(session));
        const redone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(redone.bytes);
        try std.testing.expectEqualSlices(u8, saved.bytes, redone.bytes);
    }
}

fn structureRaster(preview: []const u8) !@import("create_rendered_resources.zig").Payload {
    const parsed = try std.json.parseFromSlice(struct { xml_sha256: [32]u8 }, a, preview, .{ .ignore_unknown_fields = true });
    defer parsed.deinit();
    return .{ .source_xml_sha256 = parsed.value.xml_sha256, .pixel_width = 64, .pixel_height = 64, .bytes = png };
}

test "H5 chart integrated cell series and categories recheck the same table and binding" {
    try withCellFixture(.spec24_registered_png_presentation_v1, data, {}, checkCellSeries);
}

fn checkCellSeries(session: *edit.Session, history: *History, control: usize, _: void) !void {
    var inventory = try session.hwp5ChartSeriesStructureDiscover(a, 0, control);
    defer inventory.deinit();
    const binding = try session.hwp5ChartSeriesStructureCapture(a, 0, control, inventory.plots[0].plotNode);
    const append: @import("series_structure.zig").Change = .{ .append = .{ .name = "둘", .values = &.{ "3", "-2", "0" } } };
    var foreign = binding;
    foreign.target.owner.paragraph += 1;
    try std.testing.expectError(error.SourceBindingMismatch, session.hwp5ChartSeriesStructurePreview(a, foreign, append, 1048576));
    const preview = try session.hwp5ChartSeriesStructurePreview(a, binding, append, 1048576);
    defer a.free(preview);
    const add: @import("series_structure.zig").Request = .{ .binding = binding, .change = append, .rendered = try structureRaster(preview) };
    try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_series_structure = add }}));
    try std.testing.expectError(error.StaleMutationEpoch, history.applyBatch(session, &.{.{ .edit_chart_series_structure = add }}));
    var categories = try session.hwp5ChartCategoryStructureCapture(a, 0, control);
    defer categories.deinit();
    const remove: @import("category_structure.zig").Change = .{ .remove_category = .{ .categoryIndex = 1, .expectedLabel = "Two" } };
    const next = try session.hwp5ChartCategoryStructurePreview(a, categories.binding, remove, 1048576);
    defer a.free(next);
    try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_category_structure = .{
        .binding = categories.binding,
        .change = remove,
        .rendered = try structureRaster(next),
    } }}));
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    const reopened = try edit.Session.open(a, saved.bytes);
    defer reopened.close();
    reopened.enableHistoryDelta();
    var lease = try reopened.hwp5ChartLiteralEditLease(a, 0, control);
    defer lease.deinit(a);
    try std.testing.expectEqual(binding.target.owner.paragraph_node, lease.target.owner.paragraph_node);
    const after = lease.context.patch.data.data;
    try std.testing.expectEqualDeep(@as([]const []const u8, &.{ "One", "Three" }), after.categories);
    try std.testing.expectEqual(@as(usize, 2), after.series.len);
    try std.testing.expectEqualDeep(@as([]const []const u8, &.{ "10", "30" }), after.series[0].values);
    try std.testing.expectEqualDeep(@as([]const []const u8, &.{ "3", "0" }), after.series[1].values);
}

test "H5 chart integrated cell scatter appends one XY point and undoes exactly" {
    try withCellFixture(.spec24_registered_png_presentation_scatter_v1, .{
        .categories = &.{},
        .series = &.{.{ .name = "XY", .x_values = &.{ "-3", "0" }, .values = &.{ "8", "-2" } }},
    }, {}, checkCellPoints);
}

fn checkCellPoints(session: *edit.Session, history: *History, control: usize, _: void) !void {
    const before = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(before.bytes);
    var points = try session.hwp5ChartPointStructureCapture(a, 0, control);
    defer points.deinit();
    const point: @import("point_structure.zig").Point = .{ .x = "4.25", .y = "6" };
    const change: @import("point_structure.zig").Change = .{ .append_point = .{ .seriesNode = points.series[0].seriesNode, .point = point } };
    const preview = try session.hwp5ChartPointStructurePreview(a, points.binding, change, 1048576);
    defer a.free(preview);
    try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_chart_point_structure = .{
        .binding = points.binding,
        .change = change,
        .rendered = try structureRaster(preview),
    } }}));
    var after = try session.hwp5ChartPointStructureCapture(a, 0, control);
    defer after.deinit();
    try std.testing.expectEqual(@as(usize, 3), after.series[0].points.len);
    try std.testing.expectEqualDeep(point, after.series[0].points[2]);
    try std.testing.expect(try history.undo(session));
    const restored = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(restored.bytes);
    try std.testing.expectEqualSlices(u8, before.bytes, restored.bytes);
}

test "H5 chart integrated cell size keeps OLE coordinates, allows data and deletion, and refuses overflow" {
    try withCellFixture(.spec24_registered_png_presentation_v1, data, {}, checkCellSize);
}

fn checkCellSize(session: *edit.Session, history: *History, control: usize, _: void) !void {
    const t = @import("../../model/object_geometry.zig");
    const selector = t.Selector{ .kind = .chart, .section = 0, .node = @intCast(control + 1) };
    const binding = t.Binding{ .session = "cell-chart-size", .serial = "0" };
    const original = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(original.bytes);
    var view = try session.objectGeometry(a, selector, history.stack.current.revision, binding);
    defer view.deinit(a);
    try std.testing.expect(view.frame.treatAsCharacter and view.editable.size and !view.editable.position and view.editable.inlinePlacement == false);
    var change: t.Request = .{ .selector = selector, .owner = view.owner, .expected = view.frame, .historyRevision = view.historyRevision, .binding = binding, .patch = .{ .width = 7200, .treatAsCharacter = false } };
    try std.testing.expectError(error.ObjectGeometryReadOnly, history.applyBatch(session, &.{.{ .edit_object_geometry = &change }}));
    change.patch = .{ .horizontalOffset = 1 };
    try std.testing.expectError(error.ObjectGeometryReadOnly, history.applyBatch(session, &.{.{ .edit_object_geometry = &change }}));
    change.patch = .{ .width = 100000 };
    try std.testing.expectError(error.InvalidPictureInsertionSize, history.applyBatch(session, &.{.{ .edit_object_geometry = &change }}));
    change.patch = .{ .width = 7123 };
    try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_object_geometry = &change }}));
    try std.testing.expectError(error.StaleObjectGeometryBinding, history.applyBatch(session, &.{.{ .edit_object_geometry = &change }}));
    var resized = try session.objectGeometry(a, selector, history.stack.current.revision, binding);
    defer resized.deinit(a);
    try std.testing.expectEqual(@as(u32, 7123), resized.frame.width);
    try std.testing.expectEqual(view.frame.height, resized.frame.height);
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try std.testing.expect(try history.undo(session));
    const restored = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(restored.bytes);
    try std.testing.expectEqualSlices(u8, original.bytes, restored.bytes);
    try std.testing.expect(try history.redo(session));
    const redone = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try std.testing.expectEqualSlices(u8, saved.bytes, redone.bytes);
    const reopened = try edit.Session.open(a, saved.bytes);
    defer reopened.close();
    const rows = try reopened.hwp5ChartCandidates(a);
    defer a.free(rows);
    try std.testing.expectEqual(@as(usize, 1), rows.len);
    try std.testing.expect(rows[0].owner.extent_x == 9000 and rows[0].owner.extent_y == 2400);
    try std.testing.expect(rows[0].owner.geometry.width == 7123 and rows[0].owner.geometry.height == 2400);
    var inventory = try session.hwp5ChartSeriesStructureDiscover(a, 0, control);
    defer inventory.deinit();
    try std.testing.expectEqual(@as(usize, 1), inventory.plots.len);
    try deleteCellRoundTrip(session, history, 2, saved.bytes);
}

test "H5 chart integrated merged cell uses one LIST for the entire chart lifecycle" {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try History.create(a, session, .{});
    defer history.deinit();
    const text = try session.copyText(a, 0, 1);
    defer a.free(text);
    const fixture: Fixture = .{ .input = input, .expected = text, .session = session };
    var req = try fixture.request();
    req.target.anchor = .{ .host = .{ .original_node = (try session.paragraph(0, 1)).source_node.? }, .unit = 3 };
    req.box = .{ .width = 18000, .height = 2400 };
    try std.testing.expectError(error.InvalidChartCreateBox, history.applyBatch(session, &.{.{ .insert_chart = req }}));
    try std.testing.expect(try history.applyBatch(session, &.{.{ .edit_source_table_grid = .{
        .section = 0,
        .table_node = 10,
        .expected_rows = 2,
        .expected_columns = 3,
        .layout = .observed8,
        .merge = .{ .row = 0, .last_row = 0, .first_column = 0, .last_column = 1 },
    } }}));
    const merged = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(merged.bytes);
    try std.testing.expectError(error.StaleMutationEpoch, history.applyBatch(session, &.{.{ .insert_chart = req }}));
    req.target.binding = try session.historyTicket();
    req.box.width = 24001;
    try std.testing.expectError(error.InvalidChartCreateBox, history.applyBatch(session, &.{.{ .insert_chart = req }}));
    req.box.width = 18000;
    try std.testing.expect(try history.applyBatch(session, &.{.{ .insert_chart = req }}));
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    const reopened = try edit.Session.open(a, saved.bytes);
    defer reopened.close();
    for ([_]*edit.Session{ session, reopened }) |current| {
        try checkChart(current);
        const sites = try current.hwp5ChartCandidatesWithLayout(a, .spec24);
        defer a.free(sites);
        const owner = sites[0].owner;
        try std.testing.expect(owner.paragraph == 1 and owner.paragraph_node == 12 and owner.current_unit == 3);
        try std.testing.expectEqual(@as(u32, 18000), owner.geometry.width);
    }
    try std.testing.expect(try history.undo(session));
    const undo = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(undo.bytes);
    try std.testing.expectEqualSlices(u8, merged.bytes, undo.bytes);
    try std.testing.expect(try history.redo(session));
    try deleteCellRoundTrip(session, history, 1, saved.bytes);
    reopened.enableHistoryDelta();
    const fresh_history = try History.create(a, reopened, .{});
    defer fresh_history.deinit();
    try editCellChart(reopened, fresh_history, saved.bytes);
    const edited = try reopened.save(a, .{ .allow_stale_layout = true });
    defer a.free(edited.bytes);
    try deleteCellRoundTrip(reopened, fresh_history, 1, edited.bytes);
}

fn insertPeerChart(input: []u8, session: *edit.Session, history: *History, index: usize) !void {
    const text = try session.copyText(a, 0, index);
    defer a.free(text);
    const fixture: Fixture = .{ .input = input, .expected = text, .session = session };
    var req = try fixture.request();
    req.target.anchor = .{ .host = .{ .original_node = (try session.paragraph(0, index)).source_node.? }, .unit = 0 };
    req.box = .{ .width = 7100, .height = 2100 };
    try std.testing.expect(try history.applyBatch(session, &.{.{ .insert_chart = req }}));
}

test "H5 chart integrated mixed table cells bind both chart resources and the equation across renumbering" {
    const t = std.testing;
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try History.create(a, session, .{});
    defer history.deinit();
    try insertPeerChart(input, session, history, 6);
    const eq: @import("../edit/equation_create_request.zig").Request = .{
        .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = (try session.currentSourceParagraphReference(0, 3)).source.host, .unit = 0 } },
        .script = "x over y",
        .font_size = 1000,
        .box = .{ .width = 6000, .height = 2000 },
        .color_rgb = 0x12a4c8,
        .baseline = 85,
        .line_mode = false,
        .profile = .observed_eq60_hyhwpEQ_zero_word,
    };
    try t.expect(try history.applyBatch(session, &.{.{ .insert_equation = eq }}));
    const pair = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(pair.bytes);
    try insertPeerChart(input, session, history, 1);
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try t.expect(try history.undo(session));
    const undone = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(undone.bytes);
    try t.expectEqualSlices(u8, pair.bytes, undone.bytes);
    try t.expect(try history.redo(session));
    const fresh = try edit.Session.open(a, saved.bytes);
    defer fresh.close();
    for ([_]*edit.Session{ session, fresh }) |current| {
        const sites = try current.hwp5ChartCandidatesWithLayout(a, .spec24);
        defer a.free(sites);
        try t.expectEqual(@as(usize, 2), sites.len);
        try t.expect(sites[0].owner.paragraph == 1 and sites[1].owner.paragraph == 6);
        try t.expect(sites[0].owner.ordinal != sites[1].owner.ordinal);
        const rows = try current.equationCellSources(a, 0);
        defer a.free(rows);
        try t.expect(rows.len == 1 and rows[0].paragraph_node == (try current.paragraph(0, 3)).source_node.?);
        const bytes = try current.save(a, .{ .allow_stale_layout = true });
        defer a.free(bytes.bytes);
        try t.expectEqualSlices(u8, saved.bytes, bytes.bytes);
    }
    const charts = try session.hwp5ChartCandidatesWithLayout(a, .spec24);
    defer a.free(charts);
    try verifyMissingCellChart(saved.bytes, charts[1].owner, charts[0].owner.control_node);
    const target = try session.hwp5ChartDeletionTarget(a, 0, charts[0].owner.control_node);
    try t.expect(try history.applyBatch(session, &.{.{ .delete_chart = target }}));
    const remaining = try session.hwp5ChartCandidatesWithLayout(a, .spec24);
    defer a.free(remaining);
    try t.expect(remaining.len == 1 and remaining[0].owner.ordinal == charts[1].owner.ordinal and remaining[0].owner.paragraph == 6);
    const cells = try session.equationCellSources(a, 0);
    defer a.free(cells);
    try t.expect(cells.len == 1 and cells[0].paragraph_node == (try session.paragraph(0, 3)).source_node.?);
}

const SettledAction = enum { insert_chart, insert_equation, resize_chart, edit_data, delete_chart, delete_equation, insert_row, insert_column, merge_object_cells };

fn cellEquation(session: *edit.Session, index: usize) !edit.Command {
    return .{ .insert_equation = .{
        .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = (try session.currentSourceParagraphReference(0, index)).source.host, .unit = 0 } },
        .script = "x over y",
        .font_size = 1000,
        .box = .{ .width = 6000, .height = 2000 },
        .color_rgb = 0x12a4c8,
        .baseline = 85,
        .line_mode = false,
        .profile = .observed_eq60_hyhwpEQ_zero_word,
    } };
}

fn applySettledAction(input: []u8, session: *edit.Session, history: *History, action: SettledAction) !void {
    const t = std.testing;
    const charts = try session.hwp5ChartCandidatesWithLayout(a, .spec24);
    defer a.free(charts);
    try t.expectEqual(@as(usize, 1), charts.len);
    const control = charts[0].owner.control_node;
    switch (action) {
        .insert_chart => try insertPeerChart(input, session, history, 4),
        .insert_equation => try t.expect(try history.applyBatch(session, &.{try cellEquation(session, 5)})),
        .resize_chart => {
            const geometry = @import("../../model/object_geometry.zig");
            const binding = geometry.Binding{ .session = "settled-cell-chart", .serial = "0" };
            const selector = geometry.Selector{ .kind = .chart, .section = 0, .node = @intCast(control + 1) };
            var view = try session.objectGeometry(a, selector, history.stack.current.revision, binding);
            defer view.deinit(a);
            var change: geometry.Request = .{ .selector = selector, .owner = view.owner, .expected = view.frame, .historyRevision = view.historyRevision, .binding = binding, .patch = .{ .width = 100000 } };
            try t.expectError(error.InvalidPictureInsertionSize, history.applyBatch(session, &.{.{ .edit_object_geometry = &change }}));
            change.patch = .{ .width = 6400, .height = 1800 };
            try t.expect(try history.applyBatch(session, &.{.{ .edit_object_geometry = &change }}));
        },
        .edit_data => {
            const literal = @import("literal_edit_request.zig");
            var lease = try session.hwp5ChartLiteralEditLease(a, 0, control);
            defer lease.deinit(a);
            const edits = [_]literal.Edit{.{ .value = .{ .series = 0, .category = 1, .expected = "20", .value = "45" } }};
            const plan: literal.Plan = .{ .profile = lease.context.patch.profile, .binding = lease.binding, .owners = &.{lease.target}, .source_xml_sha256 = lease.source_xml_sha256, .edits = &edits };
            const bytes = try session.hwp5ChartLiteralEditPreview(a, plan);
            defer a.free(bytes);
            const preview = try std.json.parseFromSlice(struct { xml_sha256: [32]u8 }, a, bytes, .{ .ignore_unknown_fields = true });
            defer preview.deinit();
            try t.expect(try history.applyBatch(session, &.{.{ .edit_chart_literals = .{ .plan = plan, .rendered = .{ .source_xml_sha256 = preview.value.xml_sha256, .pixel_width = 64, .pixel_height = 64, .bytes = png } } }}));
        },
        .delete_chart => try t.expect(try history.applyBatch(session, &.{.{ .delete_chart = try session.hwp5ChartDeletionTarget(a, 0, control) }})),
        .delete_equation => {
            const rows = try session.equationCellSources(a, 0);
            defer a.free(rows);
            try t.expectEqual(@as(usize, 1), rows.len);
            try t.expect(try history.applyBatch(session, &.{.{ .delete_equation = try session.hwp5EquationDeletionTarget(a, 0, rows[0].node) }}));
        },
        .insert_row, .insert_column, .merge_object_cells => {
            try t.expect(try history.applyBatch(session, &.{.{
                .edit_source_table_grid = .{
                    .section = 0,
                    .table_node = 10,
                    .expected_rows = 2,
                    .expected_columns = 3,
                    .layout = .observed8,
                    .command = switch (action) {
                        .insert_row => .{ .insert_row = 1 },
                        .insert_column => .{ .insert_column = 1 },
                        else => null,
                    },
                    // The equation is above the chart.
                    .merge = if (action == .merge_object_cells) .{ .row = 0, .last_row = 1, .first_column = 2, .last_column = 2 } else null,
                },
            }}));
            // Both objects stay in their paragraphs and can still be changed.
            const moved = try session.hwp5ChartCandidatesWithLayout(a, .spec24);
            defer a.free(moved);
            const rows = try session.equationCellSources(a, 0);
            defer a.free(rows);
            try t.expect(moved.len == 1 and rows.len == 1);
            if (action == .merge_object_cells) {
                const upper = try session.paragraph(0, 3);
                const lower = try session.paragraph(0, 4);
                try t.expectEqual(rows[0].paragraph_node, upper.source_node.?);
                try t.expectEqual(moved[0].owner.paragraph_node, lower.source_node.?);
                try t.expectEqual(upper.parent_node, lower.parent_node);
            }
            _ = try session.hwp5EquationDeletionTarget(a, 0, rows[0].node);
            _ = try session.hwp5ChartDeletionTarget(a, 0, moved[0].owner.control_node);
        },
    }
}

test "H5 chart integrated settled cell objects equal save and reopen while other text is unsaved" {
    const t = std.testing;
    const plain = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(plain);
    const input = base: {
        const session = try edit.Session.open(a, plain);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        try insertPeerChart(plain, session, history, 6);
        try t.expect(try history.applyBatch(session, &.{try cellEquation(session, 3)}));
        break :base (try session.save(a, .{ .allow_stale_layout = true })).bytes;
    };
    defer a.free(input);
    for (std.enums.values(SettledAction)) |action| {
        const session = try edit.Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        // The empty cell gains a text record, so every later node number moves.
        for ([_]struct { usize, u32, []const u8 }{ .{ 2, 0, "새 글자" }, .{ 0, 24, "본문" }, .{ 1, 0, "앞 " } }) |row|
            try t.expect(try history.applyBatch(session, &.{.{ .splice_text = .{ .section = 0, .paragraph = row[0], .start_unit = row[1], .end_unit = row[1], .utf8 = row[2] } }}));
        const typed = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(typed.bytes);
        try applySettledAction(input, session, history, action);
        const actual = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(actual.bytes);

        const fresh = try edit.Session.open(a, typed.bytes);
        defer fresh.close();
        fresh.enableHistoryDelta();
        const other = try History.create(a, fresh, .{});
        defer other.deinit();
        try applySettledAction(typed.bytes, fresh, other, action);
        const expected = try fresh.save(a, .{ .allow_stale_layout = true });
        defer a.free(expected.bytes);
        try t.expectEqualSlices(u8, expected.bytes, actual.bytes);

        try t.expect(try history.undo(session));
        const undone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(undone.bytes);
        try t.expectEqualSlices(u8, typed.bytes, undone.bytes);
        try t.expect(try history.redo(session));
        const redone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(redone.bytes);
        try t.expectEqualSlices(u8, actual.bytes, redone.bytes);
    }
}

fn verifyMissingCellChart(saved: []const u8, site: @import("ole_sites.zig").Site, retained: usize) !void {
    const t = std.testing;
    var source = try @import("../text_source.zig").Source.open(a, saved);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var tree = try @import("../edit/source_tree.zig").parse(a, raw, source.header.version(), .{});
    defer tree.deinit(a);
    const record = tree.nodes[site.ole_node].record.framing;
    try t.expect(record.tag == 84 and record.payload.len == 24);
    const at = record.offset + record.raw.len - record.payload.len + @import("../body/ole.zig").spec24_bin_data_offset;
    std.mem.writeInt(u16, raw[at..][0..2], 4096, .little);
    const encoded = if (source.header.has(.compressed)) try @import("../../compression/raw_deflate.zig").encodeStored(a, raw, 32 * 1024 * 1024) else try a.dupe(u8, raw);
    defer a.free(encoded);
    const file = try @import("../../cfb/stream_replace.zig").rebuildExact(a, &source.file, "/BodyText/Section0", encoded, .{});
    defer a.free(file);
    const session = try edit.Session.open(a, file);
    defer session.close();
    session.enableHistoryDelta();
    const history = try History.create(a, session, .{});
    defer history.deinit();
    try t.expectError(error.UnsupportedCellChartResource, insertPeerChart(file, session, history, 2));
    try t.expectError(error.UnsupportedCellChartResource, session.hwp5ChartDeletionTarget(a, 0, retained));
    const unchanged = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(unchanged.bytes);
    try t.expectEqualSlices(u8, file, unchanged.bytes);
}

test "H5 chart integrated picture before and after a chart retains the actual raster and the other cells" {
    const t = std.testing;
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    for ([_]bool{ false, true }) |picture_first| {
        const session = try edit.Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        if (!picture_first) try insertPeerChart(input, session, history, 6);
        const text = try session.copyText(a, 0, 1);
        defer a.free(text);
        const pixels = if (picture_first) @as([]const u8, @embedFile("../../testing/fixtures/image-source-crop/own-quadrants.jpg")) else @as([]const u8, @embedFile("../../testing/fixtures/image-source-crop/own-quadrants.png"));
        const image: @import("../edit/image_create_request.zig").Request = .{
            .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = (try session.currentSourceParagraphReference(0, 1)).source.host, .unit = 3 } },
            .expected_text_utf16le = text,
            .image = pixels,
            .box = .{ .width = 2400, .height = 1200 },
        };
        try t.expect(try history.applyBatch(session, &.{.{ .insert_image = image }}));
        if (picture_first) try insertPeerChart(input, session, history, 6);
        const saved = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved.bytes);
        const fresh = try edit.Session.open(a, saved.bytes);
        defer fresh.close();
        fresh.enableHistoryDelta();
        for ([_]*edit.Session{ session, fresh }) |current| {
            const charts = try current.hwp5ChartCandidatesWithLayout(a, .spec24);
            defer a.free(charts);
            const images = try current.pictureSources(a, 0, .base73);
            defer a.free(images);
            try t.expect(charts.len == 1 and charts[0].owner.paragraph == 6 and images.len == 1);
            try t.expect(images[0].bin_data_id != charts[0].owner.ordinal);
            const actual = try current.binaryResource(a, images[0].bin_data_id, 1048576);
            defer a.free(actual);
            try t.expectEqualSlices(u8, pixels, actual);
            _ = try current.hwp5ChartDeletionTarget(a, 0, charts[0].owner.control_node);
            const target = try current.hwp5PictureDeletionTarget(a, 0, images[0].picture_node);
            try t.expect(target.paragraph == 1 and target.current_unit == 3);
            const journal = if (current == session) history else try History.create(a, current, .{});
            defer if (current != session) journal.deinit();
            try t.expect(try journal.applyBatch(current, &.{.{ .delete_picture = target }}));
            const gone = try current.pictureSources(a, 0, .base73);
            defer a.free(gone);
            try t.expectEqual(0, gone.len);
            const restored_text = try current.copyText(a, 0, 1);
            defer a.free(restored_text);
            try t.expectEqualSlices(u8, text, restored_text);
            const peers = try current.hwp5ChartCandidatesWithLayout(a, .spec24);
            defer a.free(peers);
            try t.expect(peers.len == 1 and peers[0].owner.control_node + 3 == charts[0].owner.control_node);
            const resource = try current.binaryResource(a, images[0].bin_data_id, 1048576);
            defer a.free(resource);
            try t.expectEqualSlices(u8, pixels, resource);
            try t.expect(try journal.undo(current));
            const restored = try current.save(a, .{ .allow_stale_layout = true });
            defer a.free(restored.bytes);
            try t.expectEqualSlices(u8, saved.bytes, restored.bytes);
        }
        try t.expect(try history.undo(session));
        try t.expect(try history.redo(session));
        const redo = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(redo.bytes);
        try t.expectEqualSlices(u8, saved.bytes, redo.bytes);
    }
}

test "H5 chart integrated same cell orders GSO and EQEDITs, bounds the line and removes each by physical node" {
    const t = std.testing;
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    const s = try edit.Session.open(a, input);
    defer s.close();
    s.enableHistoryDelta();
    const h = try History.create(a, s, .{});
    defer h.deinit();
    try insertPeerChart(input, s, h, 1);
    // Both GSO and EQEDIT markers occupy eight UTF-16 units. Reject
    // 12001 HWPUNIT before accepting the exact 12000-unit line.
    for ([_]u32{ 0, 16 }, 0..) |at, i| {
        if (i == 1) {
            // Insert the raster between an existing equation and a chart.
            const text = try s.copyText(a, 0, 1);
            defer a.free(text);
            const image: @import("../edit/image_create_request.zig").Request = .{
                .target = .{ .section = 0, .binding = try s.historyTicket(), .anchor = .{ .host = (try s.currentSourceParagraphReference(0, 1)).source.host, .unit = 8 } },
                .expected_text_utf16le = text,
                .image = @embedFile("../../testing/fixtures/image-source-crop/own-quadrants.png"),
                .box = .{ .width = 2400, .height = 1200 },
            };
            try t.expect(try h.applyBatch(s, &.{.{ .insert_image = image }}));
        }
        var eq: @import("../edit/equation_create_request.zig").Request = .{
            .target = .{ .section = 0, .binding = try s.historyTicket(), .anchor = .{ .host = (try s.currentSourceParagraphReference(0, 1)).source.host, .unit = at } },
            .script = if (i == 0) "x" else "y",
            .font_size = 1000,
            .box = .{ .width = 1251, .height = 1200 },
            .color_rgb = 0,
            .baseline = 85,
            .line_mode = false,
            .profile = .observed_eq60_hyhwpEQ_zero_word,
        };
        if (i == 1) try t.expectError(error.InvalidEquationBox, h.applyBatch(s, &.{.{ .insert_equation = eq }}));
        eq.box.width = 1250;
        try t.expect(try h.applyBatch(s, &.{.{ .insert_equation = eq }}));
    }
    const saved = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    const fresh = try edit.Session.open(a, saved.bytes);
    defer fresh.close();
    fresh.enableHistoryDelta();
    const history = try History.create(a, fresh, .{});
    defer history.deinit();
    const eqs = try fresh.equationCellSources(a, 0);
    defer a.free(eqs);
    const pics = try fresh.pictureSources(a, 0, .base73);
    defer a.free(pics);
    const charts = try fresh.hwp5ChartCandidatesWithLayout(a, .spec24);
    defer a.free(charts);
    try t.expect(eqs.len == 2 and pics.len == 1 and charts.len == 1);
    try t.expect(eqs[0].list_node == eqs[1].list_node and eqs[0].node + 3 == pics[0].picture_node and pics[0].picture_node + 2 == eqs[1].node);
    try t.expect(charts[0].owner.control_node == eqs[1].node + 1 and charts[0].owner.source_unit == 24);
    for (0..4) |i| {
        const changed = switch (i) {
            0, 1 => try history.applyBatch(fresh, &.{.{ .delete_equation = try fresh.hwp5EquationDeletionTarget(a, 0, eqs[i].node) }}),
            2 => try history.applyBatch(fresh, &.{.{ .delete_picture = try fresh.hwp5PictureDeletionTarget(a, 0, pics[0].picture_node) }}),
            else => try history.applyBatch(fresh, &.{.{ .delete_chart = try fresh.hwp5ChartDeletionTarget(a, 0, charts[0].owner.control_node) }}),
        };
        try t.expect(changed);
        const remaining = try fresh.equationCellSources(a, 0);
        defer a.free(remaining);
        try t.expectEqual(@as(usize, if (i < 2) 1 else 2), remaining.len);
        try t.expect(try history.undo(fresh));
        const restored = try fresh.save(a, .{ .allow_stale_layout = true });
        defer a.free(restored.bytes);
        try t.expectEqualSlices(u8, saved.bytes, restored.bytes);
    }
}

test "H5 chart integrated Native 5.1 original body keeps the table through chart and equation history" {
    for ([_][]const u8{ "page.hwp", "headerfooter.hwp", "charstyle.hwp" }) |name| {
        const path = try std.fmt.allocPrint(a, "apps/docs/docs/public/editor/fixtures/{s}", .{name});
        defer a.free(path);
        const original = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(2 * 1024 * 1024));
        defer a.free(original);
        const author = try edit.Session.open(a, original);
        defer author.close();
        author.enableHistoryDelta();
        var ids = try author.planTableIdsWithAllocator(a, 4);
        defer ids.deinit(a);
        const plan = try @import("../../model/table_creation_plan.zig").create(2, 2, 20000, 5400, 4);
        var table = try @import("../../model/created_table.zig").create(a, ids.identity, ids.instance_id, plan, ids.paragraph_ids, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 0 }, 4);
        defer table.deinit(a);
        const create = try History.create(a, author, .{});
        defer create.deinit();
        const body = try author.copyText(a, 0, 0);
        defer a.free(body);
        const end: u32 = @intCast(body.len / 2 - 1);
        try std.testing.expect(try create.applyBatch(author, &.{.{ .stage_table = .{ .section = 0, .paragraph = 0, .unit = end, .table = &table, .options = @import("../../new_document/hwp5_profile_test_options.zig").creationOptions() } }}));
        const grid = try author.save(a, .{ .allow_stale_layout = true });
        defer a.free(grid.bytes);
        for ([_]bool{ false, true }) |equation| {
            const session = try edit.Session.open(a, grid.bytes);
            defer session.close();
            session.enableHistoryDelta();
            const history = try History.create(a, session, .{});
            defer history.deinit();
            const text = try session.copyText(a, 0, 2);
            defer a.free(text);
            const host = (try session.currentSourceParagraphReference(0, 2)).source.host;
            if (equation) {
                const req: @import("../edit/equation_create_request.zig").Request = .{
                    .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = host, .unit = 0 } },
                    .script = "x over y",
                    .font_size = 1000,
                    .box = .{ .width = 6000, .height = 2000 },
                    .color_rgb = 0,
                    .baseline = 85,
                    .line_mode = false,
                    .profile = .observed_eq60_hyhwpEQ_zero_word,
                };
                try std.testing.expect(try history.applyBatch(session, &.{.{ .insert_equation = req }}));
            } else {
                const fixture: Fixture = .{ .input = grid.bytes, .expected = text, .session = session };
                var req = try fixture.request();
                req.target.anchor = .{ .host = host, .unit = 0 };
                req.box = .{ .width = 9000, .height = 2400 };
                try std.testing.expect(try history.applyBatch(session, &.{.{ .insert_chart = req }}));
            }
            try std.testing.expectError(error.LayoutReflowRequired, session.save(a, .{}));
            const saved = try session.save(a, .{ .allow_stale_layout = true });
            defer a.free(saved.bytes);
            try std.testing.expect(try history.undo(session));
            const undo = try session.save(a, .{});
            defer a.free(undo.bytes);
            try std.testing.expectEqualSlices(u8, grid.bytes, undo.bytes);
            const fresh = try edit.Session.open(a, saved.bytes);
            defer fresh.close();
            fresh.enableHistoryDelta();
            const next = try History.create(a, fresh, .{});
            defer next.deinit();
            if (!equation) {
                // Changing the display size must retain the other paragraphs'
                // line segments and keep the physical cell editable on reopen.
                const sites = try fresh.hwp5ChartCandidates(a);
                defer a.free(sites);
                try std.testing.expectEqual(@as(usize, 1), sites.len);
                try checkCellSize(fresh, next, sites[0].owner.control_node, {});
                continue;
            }
            const proof = try fresh.equationCellSources(a, 0);
            defer a.free(proof);
            try std.testing.expectEqual(@as(usize, 1), proof.len);
            try std.testing.expect(proof[0].paragraph_node == host.original_node);
            const deletion = try fresh.hwp5EquationDeletionTarget(a, 0, proof[0].node);
            try std.testing.expect(try next.applyBatch(fresh, &.{.{ .delete_equation = deletion }}));
            try std.testing.expect(try next.undo(fresh));
            const restored = try fresh.save(a, .{});
            defer a.free(restored.bytes);
            try std.testing.expectEqualSlices(u8, saved.bytes, restored.bytes);
        }
    }
}
