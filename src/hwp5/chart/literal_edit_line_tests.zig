//! Own source-only cohort. PNG is transport evidence, never browser painter proof.
const std = @import("std");
const a = std.testing.allocator;
const Session = @import("../edit/style_preservation.zig").Session;
const History = @import("../edit/history_v2.zig").History;
const types = @import("literal_edit_request.zig");
const wire = @import("../../wasm/hwp5_chart_literal_edit_wire.zig");
const profile = @import("literal_edit_profile.zig");
const area = profile.Profile.spec24_standard_area_literals_v1;
const line = profile.Profile.spec24_standard_line_literals_v1;
const data = @import("create_test_fixture.zig").data;
const scatter = profile.Profile.spec24_marker_scatter_literals_v1;
const bubble = profile.Profile.spec24_standard_bubble_literals_v1;
const stock_hlc = profile.Profile.spec24_stock_hlc_literals_v1;
const stock_ohlc = profile.Profile.spec24_stock_ohlc_literals_v1;
const ChartData = @import("../../hwpx/chart_create_data.zig").Data;
const stock_series = [_]@import("../../hwpx/chart_create_data.zig").Series{
    .{ .name = "O", .values = &.{ "2.25", "8.5" }, .stock_role = .open },
    .{ .name = "H", .values = &.{ "4.5", "9" }, .stock_role = .high },
    .{ .name = "L", .values = &.{ "1.5", "7" }, .stock_role = .low },
    .{ .name = "C", .values = &.{ "3.75", "7.25" }, .stock_role = .close },
};
const stock_hlc_data: ChartData = .{ .categories = &.{ "Day 1", "Day 2" }, .series = stock_series[1..] };
const stock_ohlc_data: ChartData = .{ .categories = stock_hlc_data.categories, .series = &stock_series };
const bubble_data: @import("../../hwpx/chart_create_data.zig").Data = .{
    .categories = &.{},
    .series = &.{
        .{ .name = "First", .values = &.{ "1", "4" }, .x_values = &.{ "-2", "3" }, .bubble_sizes = &.{ "2", "5" } },
        .{ .name = "Second", .values = &.{"5"}, .x_values = &.{"-6"}, .bubble_sizes = &.{"1"} },
    },
};
const scatter_data: @import("../../hwpx/chart_create_data.zig").Data = .{
    .categories = &.{},
    .series = &.{
        .{ .name = "First", .values = &.{ "1", "4" }, .x_values = &.{ "-2", "3" } },
        .{ .name = "Second", .values = &.{"5"}, .x_values = &.{"-6"} },
    },
};
const connected_scatter_data: @import("../../hwpx/chart_create_data.zig").Data = .{
    .categories = &.{},
    .series = &.{
        scatter_data.series[0],
        .{ .name = "Second", .values = &.{ "5", "8" }, .x_values = &.{ "-6", "-5" } },
    },
};
const area_data: @import("../../hwpx/chart_create_data.zig").Data = .{
    .categories = data.categories,
    .series = &.{ data.series[0], .{ .name = "Second", .values = &.{ "-3", "2", "6" } } },
};
const area_changes: []const types.Edit = &.{
    .{ .value = .{ .series = 1, .category = 0, .expected = "-3", .value = "7" } },
    .{ .value = .{ .series = 0, .category = 0, .expected = "10", .value = "-99" } },
    .{ .category = .{ .category = 1, .expected = "Two", .value = "둘 & <새>" } },
};
const png = @embedFile("test_fixtures/create-own-lines-64.png");
const changes: []const types.Edit = &.{
    .{ .value = .{ .series = 0, .category = 0, .expected = "10", .value = "-99" } },
    .{ .category = .{ .category = 1, .expected = "Two", .value = "둘 & <새>" } },
};
fn digest(bytes: []const u8) [32]u8 {
    var out: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &out, .{});
    return out;
}
fn authored() ![]u8 {
    return @import("create_profile.zig").create(a, data, profile.createProfile(line));
}
fn fixture(kind: profile.Profile) !*Session {
    const fixture_data = switch (kind) {
        bubble => bubble_data,
        area => area_data,
        stock_hlc => stock_hlc_data,
        stock_ohlc => stock_ohlc_data,
        scatter => scatter_data,
        else => if (profile.isXY(kind)) connected_scatter_data else data,
    };
    return fixtureWithData(kind, fixture_data);
}
fn fixtureWithData(kind: profile.Profile, fixture_data: ChartData) !*Session {
    const blank = try @import("../../new_document/hwp5.zig").create(a);
    defer a.free(blank);
    const s = try Session.open(a, blank);
    errdefer s.close();
    s.enableHistoryDelta();
    const reference = try s.currentSourceParagraphReference(0, 0);
    const text = try s.copyCurrentParagraphTextUtf16(a, 0, reference);
    defer a.free(text);
    const xml = try @import("create_profile.zig").create(a, fixture_data, profile.createProfile(kind));
    defer a.free(xml);
    try s.apply(.{ .insert_chart = .{
        .target = .{ .section = 0, .binding = try s.historyTicket(), .anchor = .{ .host = reference.source.host, .unit = 16 } },
        .expected_text_utf16le = text,
        .box = .{ .width = 20000, .height = 12000 },
        .data = fixture_data,
        .profile = profile.createProfile(kind),
        .rendered = .{ .source_xml_sha256 = digest(xml), .pixel_width = 64, .pixel_height = 64, .bytes = png },
    } });
    return s;
}
fn lease(s: *Session) !@import("literal_edit_lease.zig").Lease {
    const rows = try s.hwp5ChartCandidates(a);
    defer a.free(rows);
    try std.testing.expectEqual(@as(usize, 1), rows.len);
    return s.hwp5ChartLiteralEditLease(a, rows[0].section, rows[0].owner.control_node);
}
fn saved(s: *Session) ![]u8 {
    // Explicit test option for edited H5 only; default save policy is unchanged.
    return (try s.save(a, .{ .allow_stale_layout = true })).bytes;
}
fn plan(l: *const @import("literal_edit_lease.zig").Lease, edits: []const types.Edit) types.Plan {
    return .{ .profile = l.context.patch.profile, .binding = l.binding, .owners = @as([*]const types.Target, @ptrCast(&l.target))[0..1], .source_xml_sha256 = l.source_xml_sha256, .edits = edits };
}
fn request(s: *Session, p: types.Plan) !types.Request {
    const bytes = try s.hwp5ChartLiteralEditPreview(a, p);
    defer a.free(bytes);
    const parsed = try std.json.parseFromSlice(struct { profile: profile.Profile, changed: bool, xml_sha256: [32]u8 }, a, bytes, .{ .ignore_unknown_fields = true });
    defer parsed.deinit();
    try std.testing.expectEqual(p.profile, parsed.value.profile);
    return .{ .plan = p, .rendered = if (!parsed.value.changed) null else .{ .source_xml_sha256 = parsed.value.xml_sha256, .pixel_width = 64, .pixel_height = 64, .bytes = png } };
}
fn replaceOnce(source: []const u8, needle: []const u8, value: []const u8) ![]u8 {
    const at = std.mem.indexOf(u8, source, needle) orelse return error.MissingTestNeedle;
    return std.mem.concat(a, u8, &.{ source[0..at], value, source[at + needle.len ..] });
}
test "H5 chart literal edit line typed standard serializer keeps bar exact witness and line leaf spans" {
    const xml = try authored();
    defer a.free(xml);
    var p = try @import("literal_edit_xml.zig").prepare(a, xml, digest(xml), changes, 1048576);
    defer p.deinit(a);
    try std.testing.expectEqual(line, p.profile);
    try std.testing.expect(p.changed);
    try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, p.xml, "<c:lineChart>"));
    try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, p.xml, "<c:barChart>"));
    try std.testing.expect(std.mem.indexOf(u8, p.xml, "<c:grouping val=\"standard\"/>") != null);
    try std.testing.expectEqualStrings("둘 & <새>", p.data.data.categories[1]);
    try std.testing.expectEqualStrings("-99", p.data.data.series[0].values[0]);
    const legacy = try @import("../../hwpx/chart_create_xml.zig").create(a, data);
    defer a.free(legacy);
    var bar = try @import("literal_edit_xml.zig").prepare(a, legacy, digest(legacy), &.{}, 1048576);
    defer bar.deinit(a);
    try std.testing.expectEqual(profile.Profile.spec24_clustered_column_literals_v1, bar.profile);
    try std.testing.expectEqualSlices(u8, legacy, bar.xml);
}
test "H5 chart literal edit line admits stacked and rejects style marker mixed plots and external workbook" {
    const xml = try authored();
    defer a.free(xml);
    const stacked = try replaceOnce(xml, "<c:grouping val=\"standard\"/>", "<c:grouping val=\"stacked\"/>");
    defer a.free(stacked);
    var prepared = try @import("literal_edit_xml.zig").prepare(a, stacked, digest(stacked), changes, 1048576);
    defer prepared.deinit(a);
    try std.testing.expectEqual(profile.Profile.spec24_stacked_line_literals_v1, prepared.source_profile);
    try std.testing.expectEqual(prepared.source_profile, prepared.profile);
    try std.testing.expect(prepared.changed);
    try std.testing.expect(std.mem.indexOf(u8, prepared.xml, "<c:grouping val=\"stacked\"/>") != null);
    try std.testing.expectEqualStrings("둘 & <새>", prepared.data.data.categories[1]);
    try std.testing.expectEqualStrings("-99", prepared.data.data.series[0].values[0]);
    const bad_values = [_][]const u8{
        "<c:grouping val=\"standard\"/><c:marker val=\"1\"/>",
        "<c:grouping val=\"standard\"/><c:spPr/>",
    };
    for (bad_values) |value| {
        const bad = try replaceOnce(xml, "<c:grouping val=\"standard\"/>", value);
        defer a.free(bad);
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, @import("literal_edit_xml.zig").prepare(a, bad, digest(bad), changes, 1048576));
    }
    const mixed = try replaceOnce(xml, "</c:plotArea>", "<c:barChart/></c:plotArea>");
    defer a.free(mixed);
    try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, @import("literal_edit_xml.zig").prepare(a, mixed, digest(mixed), changes, 1048576));
    const external = try replaceOnce(xml, "</c:chartSpace>", "<c:externalData/></c:chartSpace>");
    defer a.free(external);
    try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, @import("literal_edit_xml.zig").prepare(a, external, digest(external), changes, 1048576));
}
test "H5 chart literal edit line lease carries actual profile while wire schema stays one" {
    const s = try fixture(line);
    defer s.close();
    var l = try lease(s);
    defer l.deinit(a);
    try std.testing.expectEqual(line, l.context.patch.profile);
    const bytes = try wire.lease(a, &l, 9007199254740993, 7);
    defer a.free(bytes);
    const parsed = try std.json.parseFromSlice(struct { schemaVersion: u32, witness: wire.Witness }, a, bytes, .{ .ignore_unknown_fields = true });
    defer parsed.deinit();
    try std.testing.expectEqual(@as(u32, 1), parsed.value.schemaVersion);
    try std.testing.expectEqual(line, parsed.value.witness.profile);
    try std.testing.expectEqual(@as(u32, 31), profile.capability_version);
    try wire.validateFence(parsed.value.witness, l.binding, 9007199254740993, 7);
    const request_bytes = try std.json.Stringify.valueAlloc(a, wire.Preview{ .schemaVersion = 1, .witness = parsed.value.witness, .edits = changes }, .{});
    defer a.free(request_bytes);
    var decoded = try wire.parse(wire.Preview, a, request_bytes);
    defer decoded.deinit();
    try std.testing.expectEqual(line, decoded.value.witness.plan(decoded.value.edits).profile);
}
fn checkHistory(kind: profile.Profile) !void {
    const s = try fixture(kind);
    defer s.close();
    const history = try History.create(a, s, .{});
    defer history.deinit();
    const before = try saved(s);
    defer a.free(before);
    var l = try lease(s);
    defer l.deinit(a);
    const req = try request(s, plan(&l, if (kind == area) area_changes else changes));
    try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = req }}));
    const after = try saved(s);
    defer a.free(after);
    var tmp = std.testing.tmpDir(.{});
    defer tmp.cleanup();
    try tmp.dir.writeFile(std.testing.io, .{ .sub_path = "line-edited.hwp", .data = after });
    const disk = try tmp.dir.readFileAlloc(std.testing.io, "line-edited.hwp", a, .limited(64 * 1024 * 1024));
    defer a.free(disk);
    try std.testing.expectEqualSlices(u8, after, disk);
    const fresh = try Session.open(a, disk);
    defer fresh.close();
    fresh.enableHistoryDelta();
    var reopened = try lease(fresh);
    defer reopened.deinit(a);
    try std.testing.expectEqual(kind, reopened.context.patch.profile);
    try std.testing.expectEqualStrings("-99", reopened.context.patch.data.data.series[0].values[0]);
    try std.testing.expectEqualStrings("둘 & <새>", reopened.context.patch.data.data.categories[1]);
    try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, reopened.context.input.xml(), if (kind == area) "<c:areaChart>" else "<c:lineChart>"));
    try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, reopened.context.input.xml(), "<c:barChart>"));
    if (kind == area) {
        try std.testing.expectEqualStrings("7", reopened.context.patch.data.data.series[1].values[0]);
        try std.testing.expectEqualStrings("2", reopened.context.patch.data.data.series[1].values[1]);
    }
    const old_resource = try fresh.binaryResource(a, l.target.owner.ordinal, 1048576);
    defer a.free(old_resource);
    try std.testing.expectEqualSlices(u8, l.context.input.file.bytes, old_resource[4..]);
    const presentation = reopened.context.input.file.entries[reopened.context.input.presentation_entry].content;
    try std.testing.expectEqualSlices(u8, png, presentation[40..]);
    try std.testing.expectEqual(l.target.owner.geometry.width, reopened.target.owner.geometry.width);
    try std.testing.expectEqual(l.target.owner.geometry.height, reopened.target.owner.geometry.height);
    try std.testing.expect(try history.undo(s));
    const undo = try saved(s);
    defer a.free(undo);
    try std.testing.expectEqualSlices(u8, before, undo);
    try std.testing.expectError(error.StaleMutationEpoch, history.applyBatch(s, &.{.{ .edit_chart_literals = req }}));
    try std.testing.expect(try history.redo(s));
    const redo = try saved(s);
    defer a.free(redo);
    try std.testing.expectEqualSlices(u8, after, redo);
}
fn checkMismatch(kind: profile.Profile) !void {
    const s = try fixture(kind);
    defer s.close();
    var l = try lease(s);
    defer l.deinit(a);
    const before = try saved(s);
    defer a.free(before);
    const ticket = try s.historyTicket();
    var wrong = plan(&l, if (kind == area) area_changes else changes);
    wrong.profile = .spec24_clustered_column_literals_v1;
    try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, s.hwp5ChartLiteralEditPreview(a, wrong));
    const same: []const types.Edit = &.{.{ .value = .{ .series = 0, .category = 0, .expected = "10", .value = "10" } }};
    try s.apply(.{ .edit_chart_literals = try request(s, plan(&l, same)) });
    const after = try saved(s);
    defer a.free(after);
    try std.testing.expectEqualSlices(u8, before, after);
    try std.testing.expectEqualDeep(ticket, try s.historyTicket());
}

test "H5 chart literal edit line and area refuse profile mismatch and preserve no-op bytes" {
    try checkMismatch(line);
    try checkMismatch(area);
}

test "H5 chart literal edit line and area retain History and original resources" {
    try checkHistory(line);
    try checkHistory(area);
    const xml = try @import("create_profile.zig").create(a, area_data, profile.createProfile(area));
    defer a.free(xml);
    const stacked = try replaceOnce(xml, "<c:grouping val=\"standard\"/>", "<c:grouping val=\"stacked\"/>");
    defer a.free(stacked);
    var prepared = try @import("literal_edit_xml.zig").prepare(a, stacked, digest(stacked), area_changes, 1048576);
    defer prepared.deinit(a);
    try std.testing.expectEqual(profile.Profile.spec24_stacked_area_literals_v1, prepared.source_profile);
    try std.testing.expectEqual(prepared.source_profile, prepared.profile);
    try std.testing.expect(prepared.changed);
    try std.testing.expect(std.mem.indexOf(u8, prepared.xml, "<c:grouping val=\"stacked\"/>") != null);
    try std.testing.expectEqualStrings("둘 & <새>", prepared.data.data.categories[1]);
    try std.testing.expectEqualStrings("-99", prepared.data.data.series[0].values[0]);
    try std.testing.expectEqualStrings("7", prepared.data.data.series[1].values[0]);
}

const scatter_changes: []const types.Edit = &.{
    .{ .coordinate = .{ .axis = .x, .series = 0, .point = 1, .expected = "3", .value = "2.50" } },
    .{ .coordinate = .{ .axis = .y, .series = 0, .point = 1, .expected = "4", .value = "-7" } },
    .{ .coordinate = .{ .axis = .y, .series = 1, .point = 0, .expected = "5", .value = "8" } },
};
const bubble_size_change: types.Edit = .{ .coordinate = .{ .axis = .size, .series = 0, .point = 1, .expected = "5", .value = "12.50" } };

test "H5 chart literal edit scatter resolves separate axes and per-series point counts" {
    const xml = try @import("create_profile.zig").create(a, scatter_data, profile.createProfile(scatter));
    defer a.free(xml);
    const prepare = @import("literal_edit_xml.zig").prepare;
    var changed = try prepare(a, xml, digest(xml), scatter_changes, 1048576);
    defer changed.deinit(a);
    try std.testing.expectEqual(scatter, changed.profile);
    try std.testing.expectEqual(@as(usize, 0), changed.data.data.categories.len);
    try std.testing.expectEqualStrings("2.50", changed.data.data.series[0].x_values.?[1]);
    try std.testing.expectEqualStrings("-7", changed.data.data.series[0].values[1]);
    try std.testing.expectEqualStrings("8", changed.data.data.series[1].values[0]);
    try std.testing.expectEqualStrings("-6", changed.data.data.series[1].x_values.?[0]);
    try std.testing.expectError(error.DuplicateChartPointEdit, prepare(a, xml, digest(xml), &.{ scatter_changes[0], scatter_changes[0] }, 1048576));
    try std.testing.expectError(error.InvalidChartPointIndex, prepare(a, xml, digest(xml), &.{.{ .coordinate = .{ .axis = .x, .series = 1, .point = 1, .expected = "3", .value = "0" } }}, 1048576));
    try std.testing.expectError(error.InvalidChartPointIndex, prepare(a, xml, digest(xml), changes, 1048576));
    try std.testing.expectError(error.InvalidChartPointIndex, prepare(a, xml, digest(xml), &.{bubble_size_change}, 1048576));
    try checkXYHistory(scatter, scatter_changes);
}

test "H5 chart literal edit bubble keeps size separate from both coordinate fields" {
    const xml = try @import("create_profile.zig").create(a, bubble_data, profile.createProfile(bubble));
    defer a.free(xml);
    const prepare = @import("literal_edit_xml.zig").prepare;
    var negative = bubble_size_change;
    negative.coordinate.value = "-1";
    try std.testing.expectError(error.InvalidChartNumericValue, prepare(a, xml, digest(xml), &.{negative}, 1048576));
    try std.testing.expectError(error.DuplicateChartPointEdit, prepare(a, xml, digest(xml), &.{ bubble_size_change, bubble_size_change }, 1048576));
    const edits = scatter_changes[0..3].* ++ [_]types.Edit{bubble_size_change};
    try checkXYHistory(bubble, &edits);
}

fn checkXYHistory(kind: profile.Profile, edits: []const types.Edit) !void {
    const s = try fixture(kind);
    defer s.close();
    const history = try History.create(a, s, .{});
    defer history.deinit();
    const before = try saved(s);
    defer a.free(before);
    var base = try lease(s);
    defer base.deinit(a);
    try std.testing.expectEqual(kind, base.context.patch.profile);
    if (kind != scatter and kind != bubble) {
        var wrong = plan(&base, edits);
        wrong.profile = scatter;
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, s.hwp5ChartLiteralEditPreview(a, wrong));
    }
    const req = try request(s, plan(&base, edits));
    try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = req }}));
    const after = try saved(s);
    defer a.free(after);
    const fresh = try Session.open(a, after);
    defer fresh.close();
    fresh.enableHistoryDelta();
    var reopened = try lease(fresh);
    defer reopened.deinit(a);
    try std.testing.expectEqual(kind, reopened.context.patch.profile);
    try std.testing.expectEqualStrings("2.50", reopened.context.patch.data.data.series[0].x_values.?[1]);
    try std.testing.expectEqualStrings("-7", reopened.context.patch.data.data.series[0].values[1]);
    try std.testing.expectEqualStrings("8", reopened.context.patch.data.data.series[1].values[0]);
    if (kind == bubble) {
        try std.testing.expectEqualStrings("12.50", reopened.context.patch.data.data.series[0].bubble_sizes.?[1]);
        try std.testing.expectEqualStrings("1", reopened.context.patch.data.data.series[1].bubble_sizes.?[0]);
    }
    try std.testing.expectEqualDeep(base.target.owner.geometry, reopened.target.owner.geometry);
    const old_resource = try fresh.binaryResource(a, base.target.owner.ordinal, 1048576);
    defer a.free(old_resource);
    try std.testing.expectEqualSlices(u8, base.context.input.file.bytes, old_resource[4..]);
    try std.testing.expect(try history.undo(s));
    const undone = try saved(s);
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, before, undone);
    try std.testing.expect(try history.redo(s));
    const redone = try saved(s);
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, after, redone);
}

test "H5 chart literal edit HLC and OHLC carry explicit wire roles and apply the final batch atomically" {
    for ([_]profile.Profile{ stock_hlc, stock_ohlc }) |kind| {
        const offset: u32 = if (kind == stock_ohlc) 1 else 0;
        const s = try fixture(kind);
        defer s.close();
        const history = try History.create(a, s, .{});
        defer history.deinit();
        const before = try saved(s);
        defer a.free(before);
        var base = try lease(s);
        defer base.deinit(a);
        const lease_bytes = try wire.lease(a, &base, 5, 0);
        defer a.free(lease_bytes);
        const decoded = try std.json.parseFromSlice(struct { witness: wire.Witness, literals: ChartData }, a, lease_bytes, .{ .ignore_unknown_fields = true });
        defer decoded.deinit();
        try std.testing.expectEqual(kind, decoded.value.witness.profile);
        const expected_series = if (kind == stock_hlc) stock_hlc_data.series else stock_ohlc_data.series;
        try std.testing.expectEqualDeep(expected_series, decoded.value.literals.series);

        const batch = [_]types.Edit{
            .{ .value = .{ .series = offset, .category = 0, .expected = "4.5", .value = "2.50" } },
            .{ .value = .{ .series = offset + 2, .category = 0, .expected = "3.75", .value = "2.00" } },
            .{ .category = .{ .category = 1, .expected = "Day 2", .value = "2027 & 미래" } },
        };
        try std.testing.expectError(error.InvalidChartStockValues, s.hwp5ChartLiteralEditPreview(a, plan(&base, batch[0..1])));
        const preview_bytes = try std.json.Stringify.valueAlloc(a, wire.Preview{ .schemaVersion = 1, .witness = decoded.value.witness, .edits = &batch }, .{});
        defer a.free(preview_bytes);
        const preview = try wire.parse(wire.Preview, a, preview_bytes);
        defer preview.deinit();
        const req = try request(s, preview.value.witness.plan(preview.value.edits));
        try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = req }}));
        const after = try saved(s);
        defer a.free(after);

        const fresh = try Session.open(a, after);
        defer fresh.close();
        fresh.enableHistoryDelta();
        var reopened = try lease(fresh);
        defer reopened.deinit(a);
        try std.testing.expectEqual(kind, reopened.context.patch.profile);
        const stock = reopened.context.patch.data.data;
        try std.testing.expectEqualStrings("2027 & 미래", stock.categories[1]);
        try std.testing.expectEqualStrings("2.50", stock.series[offset].values[0]);
        try std.testing.expectEqualStrings("2.00", stock.series[offset + 2].values[0]);
        for (expected_series, stock.series) |expected, row| try std.testing.expectEqual(expected.stock_role, row.stock_role);
        const xml = reopened.context.input.xml();
        try std.testing.expectEqual(@as(usize, @intFromBool(kind == stock_hlc)), std.mem.count(u8, xml, "<c:symbol val=\"dash\"/>"));
        try std.testing.expectEqual(@as(usize, @intFromBool(kind == stock_ohlc)), std.mem.count(u8, xml, "<c:upDownBars>"));
        try std.testing.expect(try history.undo(s));
        const undone = try saved(s);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);

        // Rejected stock ranges must not drop the existing redo or advance the ticket.
        var current = try lease(s);
        defer current.deinit(a);
        const ticket = try s.historyTicket();
        const invalid_edits = [_]types.Edit{.{ .value = .{
            .series = offset + 2,
            .category = 0,
            .expected = "3.75",
            .value = "4.50000000000000000001",
        } }};
        try std.testing.expectError(error.InvalidChartStockValues, history.applyBatch(s, &.{.{ .edit_chart_literals = .{
            .plan = plan(&current, &invalid_edits),
            .rendered = req.rendered,
        } }}));
        try std.testing.expectEqualDeep(ticket, try s.historyTicket());
        const refused = try saved(s);
        defer a.free(refused);
        try std.testing.expectEqualSlices(u8, before, refused);
        try std.testing.expect(try history.redo(s));
        const redone = try saved(s);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, after, redone);
    }
}

test "H5 chart literal edit stock rejects noncanonical markers and decimal low and open violations" {
    const prepare = @import("literal_edit_xml.zig").prepare;
    const create = @import("create_profile.zig").create;
    const hlc = try create(a, stock_hlc_data, profile.createProfile(stock_hlc));
    defer a.free(hlc);
    const marker = try replaceOnce(hlc, "<c:symbol val=\"dash\"/>", "<c:symbol val=\"none\"/>");
    defer a.free(marker);
    try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, prepare(a, marker, digest(marker), &.{}, 1048576));
    const low = [_]types.Edit{.{ .value = .{ .series = 1, .category = 0, .expected = "1.5", .value = "4.50000000000000000001" } }};
    try std.testing.expectError(error.InvalidChartStockValues, prepare(a, hlc, digest(hlc), &low, 1048576));
    const ohlc = try create(a, stock_ohlc_data, profile.createProfile(stock_ohlc));
    defer a.free(ohlc);
    const open = [_]types.Edit{.{ .value = .{ .series = 0, .category = 0, .expected = "2.25", .value = "1.49999999999999999999" } }};
    try std.testing.expectError(error.InvalidChartStockValues, prepare(a, ohlc, digest(ohlc), &open, 1048576));
}

test "H5 chart literal edit styled scatter witnesses preserve X Y and reject altered XML" {
    const create = @import("create_profile.zig").create;
    const prepare = @import("literal_edit_xml.zig").prepare;
    const styles = [_]@import("../../hwpx/chart_plot_settings.zig").ScatterStyle{ .line, .lineMarker, .smooth, .smoothMarker };
    const witnesses = [_]profile.Profile{
        .spec24_line_scatter_literals_v1,
        .spec24_line_marker_scatter_literals_v1,
        .spec24_smooth_scatter_literals_v1,
        .spec24_smooth_marker_scatter_literals_v1,
    };
    for (styles, witnesses) |style, kind| {
        try std.testing.expectEqual(kind, profile.fromScatterStyle(style).?);
        const xml = try create(a, connected_scatter_data, profile.createProfile(kind));
        defer a.free(xml);
        const marker = if (style == .lineMarker or style == .smoothMarker) "circle" else "none";
        const original = try std.fmt.allocPrint(a, "<c:symbol val=\"{s}\"/>", .{marker});
        defer a.free(original);
        const changed = try replaceOnce(xml, original, "<c:symbol val=\"square\"/>");
        defer a.free(changed);
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, prepare(a, changed, digest(changed), scatter_changes, 1048576));
        try checkXYHistory(kind, scatter_changes);
    }
    const invisible = try @import("../../hwpx/chart_create_xml.zig").createFor(a, scatter_data, .{ .kind = .scatterChart, .scatter_style = .none });
    defer a.free(invisible);
    try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, prepare(a, invisible, digest(invisible), &.{}, 1048576));
}

test "H5 chart literal edit radar preserves all styles and history at 3 12 and 13 categories" {
    const radar = @import("create_test_fixture.zig");
    const styles = [_]@import("../../hwpx/chart_family_settings.zig").RadarStyle{ .standard, .marker, .filled };
    const witnesses = [_]profile.Profile{ .spec24_standard_radar_literals_v1, .spec24_marker_radar_literals_v1, .spec24_filled_radar_literals_v1 };
    for (styles, witnesses) |style, kind| {
        try std.testing.expectEqual(kind, profile.fromRadarStyle(style));
        for ([_]usize{ 3, 12, 13 }) |count| {
            const series = radar.radarSeries(count);
            const payload: ChartData = .{ .categories = radar.radar_categories[0..count], .series = &series };
            const s = try fixtureWithData(kind, payload);
            defer s.close();
            const history = try History.create(a, s, .{});
            defer history.deinit();
            const before = try saved(s);
            defer a.free(before);
            var base = try lease(s);
            defer base.deinit(a);
            try std.testing.expectEqual(kind, base.context.patch.profile);
            const last = count - 1;
            const batch: []const types.Edit = &.{
                .{ .category = .{ .category = @intCast(last), .expected = payload.categories[last], .value = "새 & <범주>" } },
                .{ .value = .{ .series = 1, .category = @intCast(last), .expected = series[1].values[last], .value = "-9.5" } },
            };
            var wrong = plan(&base, batch);
            wrong.profile = if (kind == .spec24_marker_radar_literals_v1) .spec24_filled_radar_literals_v1 else .spec24_marker_radar_literals_v1;
            try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, s.hwp5ChartLiteralEditPreview(a, wrong));
            const req = try request(s, plan(&base, batch));
            try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = req }}));
            const after = try saved(s);
            defer a.free(after);
            const fresh = try Session.open(a, after);
            defer fresh.close();
            fresh.enableHistoryDelta();
            var reopened = try lease(fresh);
            defer reopened.deinit(a);
            try std.testing.expectEqual(kind, reopened.context.patch.profile);
            const actual = reopened.context.patch.data.data;
            try std.testing.expectEqual(count, actual.categories.len);
            try std.testing.expectEqualStrings("새 & <범주>", actual.categories[last]);
            try std.testing.expectEqualStrings("-9.5", actual.series[1].values[last]);
            try std.testing.expectEqualStrings(series[0].values[last], actual.series[0].values[last]);
            try std.testing.expect(try history.undo(s));
            const undone = try saved(s);
            defer a.free(undone);
            try std.testing.expectEqualSlices(u8, before, undone);
            try std.testing.expect(try history.redo(s));
            const redone = try saved(s);
            defer a.free(redone);
            try std.testing.expectEqualSlices(u8, after, redone);
        }
    }
}

test "H5 chart literal edit radar rejects altered markers and canonical short HWPX charts" {
    const radar = @import("create_test_fixture.zig");
    const prepare = @import("literal_edit_xml.zig").prepare;
    const series = radar.radarSeries(3);
    const xml = try @import("create_profile.zig").create(a, .{ .categories = radar.radar_categories[0..3], .series = &series }, profile.createProfile(.spec24_marker_radar_literals_v1));
    defer a.free(xml);
    const altered = try replaceOnce(xml, "<c:symbol val=\"circle\"/>", "<c:symbol val=\"square\"/>");
    defer a.free(altered);
    try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, prepare(a, altered, digest(altered), &.{}, 1048576));
    const short = radar.radarSeries(2);
    const short_xml = try @import("../../hwpx/chart_create_xml.zig").createFor(a, .{ .categories = radar.radar_categories[0..2], .series = &short }, .{ .kind = .radarChart, .radar_style = .filled });
    defer a.free(short_xml);
    try std.testing.expectError(error.InvalidChartCreateShape, prepare(a, short_xml, digest(short_xml), &.{}, 1048576));
}

test "H5 chart literal edit clustered 3D column and horizontal bar preserve zero data and history" {
    const payload: ChartData = .{ .categories = &.{ "One", "Two" }, .series = &.{.{ .name = "Mixed", .values = &.{ "-3.5", "9" } }} };
    const column = profile.Profile.spec24_clustered_column_3d_literals_v1;
    const bar = profile.Profile.spec24_clustered_bar_3d_literals_v1;
    for ([_]profile.Profile{ column, bar }) |kind| {
        const s = try fixtureWithData(kind, payload);
        defer s.close();
        const history = try History.create(a, s, .{});
        defer history.deinit();
        const before = try saved(s);
        defer a.free(before);
        var base = try lease(s);
        defer base.deinit(a);
        try std.testing.expectEqual(kind, base.context.patch.profile);
        const edits: []const types.Edit = &.{
            .{ .category = .{ .category = 0, .expected = "One", .value = "새 범주" } },
            .{ .value = .{ .series = 0, .category = 0, .expected = "-3.5", .value = "0" } },
            .{ .value = .{ .series = 0, .category = 1, .expected = "9", .value = "0" } },
        };
        var wrong = plan(&base, edits);
        wrong.profile = if (kind == column) bar else column;
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, s.hwp5ChartLiteralEditPreview(a, wrong));
        wrong.profile = .spec24_clustered_column_literals_v1;
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, s.hwp5ChartLiteralEditPreview(a, wrong));
        const req = try request(s, plan(&base, edits));
        try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = req }}));
        const after = try saved(s);
        defer a.free(after);

        const fresh = try Session.open(a, after);
        defer fresh.close();
        fresh.enableHistoryDelta();
        var reopened = try lease(fresh);
        defer reopened.deinit(a);
        try std.testing.expectEqual(kind, reopened.context.patch.profile);
        try std.testing.expectEqualStrings("새 범주", reopened.context.patch.data.data.categories[0]);
        try std.testing.expectEqualStrings("0", reopened.context.patch.data.data.series[0].values[0]);
        try std.testing.expectEqualStrings("0", reopened.context.patch.data.data.series[0].values[1]);
        try std.testing.expectEqualDeep(base.target.owner.geometry, reopened.target.owner.geometry);
        try std.testing.expect(try history.undo(s));
        const undone = try saved(s);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);
        try std.testing.expect(try history.redo(s));
        const redone = try saved(s);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, after, redone);
    }
}

fn checkStackedNoOp(xml: []const u8, expected: profile.Profile) !void {
    var prepared = try @import("literal_edit_xml.zig").prepare(a, xml, digest(xml), &.{}, 1048576);
    defer prepared.deinit(a);
    try std.testing.expectEqual(expected, prepared.source_profile);
    try std.testing.expectEqual(expected, prepared.profile);
    try std.testing.expect(!prepared.changed);
    try std.testing.expectEqualSlices(u8, xml, prepared.xml);
}

test "H5 chart literal edit clustered 3D retains stacked grouping and rejects noncanonical shape and camera" {
    const prepare = @import("literal_edit_xml.zig").prepare;
    const kind = profile.Profile.spec24_clustered_bar_3d_literals_v1;
    const xml = try @import("create_profile.zig").create(a, data, profile.createProfile(kind));
    defer a.free(xml);
    const stacked = try replaceOnce(xml, "<c:grouping val=\"clustered\"/>", "<c:grouping val=\"stacked\"/>");
    defer a.free(stacked);
    try checkStackedNoOp(stacked, .spec24_stacked_bar_3d_literals_v1);
    const pairs = [_][2][]const u8{
        .{ "<c:shape val=\"box\"/>", "<c:shape val=\"cone\"/>" },
        .{ "<c:rotX val=\"15\"/>", "<c:rotX val=\"30\"/>" },
        .{ "<c:gapDepth val=\"150\"/>", "<c:gapDepth val=\"200\"/>" },
    };
    for (pairs) |pair| {
        const altered = try replaceOnce(xml, pair[0], pair[1]);
        defer a.free(altered);
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, prepare(a, altered, digest(altered), &.{}, 1048576));
    }
}

test "H5 chart literal edit standard 3D line and area preserve category value and exact history" {
    const line_3d: profile.Profile = .spec24_standard_line_3d_literals_v1;
    const area_3d: profile.Profile = .spec24_standard_area_3d_literals_v1;
    const payload: ChartData = .{
        .categories = &.{ "One", "Two" },
        .series = &.{
            .{ .name = "Mixed", .values = &.{ "-3.5", "9" } },
            .{ .name = "Zeros", .values = &.{ "0", "-0" } },
        },
    };
    const edits: []const types.Edit = &.{
        .{ .category = .{ .category = 0, .expected = "One", .value = "새 & 범주" } },
        .{ .value = .{ .series = 0, .category = 0, .expected = "-3.5", .value = "-0" } },
        .{ .value = .{ .series = 0, .category = 1, .expected = "9", .value = "-7.25" } },
    };
    for ([_]profile.Profile{ line_3d, area_3d }) |kind| {
        const s = try fixtureWithData(kind, payload);
        defer s.close();
        const history = try History.create(a, s, .{});
        defer history.deinit();
        const before = try saved(s);
        defer a.free(before);
        var base = try lease(s);
        defer base.deinit(a);
        try std.testing.expectEqual(kind, base.context.patch.profile);
        var wrong = plan(&base, edits);
        wrong.profile = if (kind == line_3d) area_3d else line_3d;
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, s.hwp5ChartLiteralEditPreview(a, wrong));

        const xml = base.context.patch.xml;
        const stacked = try replaceOnce(xml, "<c:grouping val=\"standard\"/>", "<c:grouping val=\"stacked\"/>");
        defer a.free(stacked);
        try checkStackedNoOp(stacked, if (kind == line_3d) .spec24_stacked_line_3d_literals_v1 else .spec24_stacked_area_3d_literals_v1);
        const pairs = [_][2][]const u8{
            .{ "<c:rotX val=\"15\"/>", "<c:rotX val=\"30\"/>" },
            .{ "<c:gapDepth val=\"150\"/>", "<c:gapDepth val=\"200\"/>" },
            .{ "<c:crossAx val=\"2\"/>", "<c:crossAx val=\"3\"/>" },
        };
        for (pairs) |pair| {
            const altered = try replaceOnce(xml, pair[0], pair[1]);
            defer a.free(altered);
            try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, @import("literal_edit_xml.zig").prepare(a, altered, digest(altered), &.{}, 1048576));
        }

        try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = try request(s, plan(&base, edits)) }}));
        const after = try saved(s);
        defer a.free(after);
        const fresh = try Session.open(a, after);
        defer fresh.close();
        fresh.enableHistoryDelta();
        var reopened = try lease(fresh);
        defer reopened.deinit(a);
        try std.testing.expectEqual(kind, reopened.context.patch.profile);
        const result = reopened.context.patch.data.data;
        try std.testing.expectEqualStrings("새 & 범주", result.categories[0]);
        try std.testing.expectEqualStrings("-0", result.series[0].values[0]);
        try std.testing.expectEqualStrings("-7.25", result.series[0].values[1]);
        try std.testing.expectEqualDeep(payload.series[1], result.series[1]);
        try std.testing.expectEqualDeep(base.target.owner.geometry, reopened.target.owner.geometry);
        try std.testing.expect(try history.undo(s));
        const undone = try saved(s);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);
        try std.testing.expect(try history.redo(s));
        const redone = try saved(s);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, after, redone);
    }
}

test "H5 chart literal edit surface witnesses preserve the mode and update a global category" {
    const matrix: ChartData = .{
        .categories = &.{ "A", "B", "C" },
        .series = &.{
            .{ .name = "Front", .values = &.{ "-3", "-0", "0" } },
            .{ .name = "Back", .values = &.{ "1", "3", "5" } },
        },
    };
    const edits: []const types.Edit = &.{
        .{ .category = .{ .category = 1, .expected = "B", .value = "새 & 범주" } },
        .{ .value = .{ .series = 1, .category = 1, .expected = "3", .value = "-7.25" } },
    };
    const flat: profile.Profile = .spec24_filled_surface_literals_v1;
    const wireframe_flat: profile.Profile = .spec24_wireframe_surface_literals_v1;
    const filled_3d: profile.Profile = .spec24_filled_surface_3d_literals_v1;
    const wireframe_3d: profile.Profile = .spec24_wireframe_surface_3d_literals_v1;
    const prepare = @import("literal_edit_xml.zig").prepare;
    for ([_]profile.Profile{ flat, wireframe_flat, filled_3d, wireframe_3d }) |kind| {
        const s = try fixtureWithData(kind, matrix);
        defer s.close();
        const history = try History.create(a, s, .{});
        defer history.deinit();
        var base = try lease(s);
        defer base.deinit(a);
        const lease_bytes = try wire.lease(a, &base, 5, 0);
        defer a.free(lease_bytes);
        const decoded = try std.json.parseFromSlice(struct { witness: wire.Witness }, a, lease_bytes, .{ .ignore_unknown_fields = true });
        defer decoded.deinit();
        try std.testing.expectEqual(kind, decoded.value.witness.profile);
        var wrong = plan(&base, edits);
        wrong.profile = switch (kind) {
            flat => wireframe_flat,
            wireframe_flat => flat,
            filled_3d => wireframe_3d,
            else => filled_3d,
        };
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, s.hwp5ChartLiteralEditPreview(a, wrong));

        const xml = base.context.patch.xml;
        const foreign = switch (kind) {
            flat => try replaceOnce(xml, "<c:wireframe val=\"0\"/>", "<c:wireframe val=\"false\"/>"),
            wireframe_flat => try replaceOnce(xml, "<c:wireframe val=\"1\"/>", "<c:wireframe val=\"true\"/>"),
            else => try replaceOnce(xml, "<c:rotY val=\"20\"/>", "<c:rotY val=\"21\"/>"),
        };
        defer a.free(foreign);
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, prepare(a, foreign, digest(foreign), &.{}, 1048576));

        if (kind == wireframe_flat) {
            for ([_][2][]const u8{
                .{ "<c:wireframe val=\"1\"/>", "" },
                .{ "</c:surfaceChart>", "<c:bandFmts/></c:surfaceChart>" },
                .{ "<c:v>B</c:v>", "<c:v>Different</c:v>" },
            }) |replacement| {
                const donor = try replaceOnce(xml, replacement[0], replacement[1]);
                defer a.free(donor);
                try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, prepare(a, donor, digest(donor), edits, 1048576));
            }
        }
        const before = try saved(s);
        defer a.free(before);
        try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = try request(s, plan(&base, edits)) }}));
        const after = try saved(s);
        defer a.free(after);
        const fresh = try Session.open(a, after);
        defer fresh.close();
        fresh.enableHistoryDelta();
        var reopened = try lease(fresh);
        defer reopened.deinit(a);
        try std.testing.expectEqual(kind, reopened.context.patch.profile);
        try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, reopened.context.patch.xml, "<c:v>새 &amp; 범주</c:v>"));
        const edited: ChartData = .{
            .categories = &.{ "A", "새 & 범주", "C" },
            .series = &.{ matrix.series[0], .{ .name = "Back", .values = &.{ "1", "-7.25", "5" } } },
        };
        try std.testing.expectEqualDeep(edited, reopened.context.patch.data.data);
        const expected_xml = try @import("create_profile.zig").create(a, edited, profile.createProfile(kind));
        defer a.free(expected_xml);
        try std.testing.expectEqualStrings(expected_xml, reopened.context.patch.xml);
        try std.testing.expectEqualDeep(base.target.owner.geometry, reopened.target.owner.geometry);

        try std.testing.expect(try history.undo(s));
        const undone = try saved(s);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);
        try std.testing.expect(try history.redo(s));
        const redone = try saved(s);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, after, redone);
    }
}

test "H5 chart literal edit stacked columns and bars preserve signed values and history" {
    const column: profile.Profile = .spec24_stacked_column_literals_v1;
    const horizontal: profile.Profile = .spec24_stacked_bar_literals_v1;
    const payload: ChartData = .{
        .categories = &.{ "A", "B" },
        .series = &.{
            .{ .name = "First", .values = &.{ "1e308", "-0" } },
            .{ .name = "Second", .values = &.{ "-1e308", "-5" } },
        },
    };
    const changes_to_stack: []const types.Edit = &.{
        .{ .category = .{ .category = 1, .expected = "B", .value = "새 범주" } },
        .{ .value = .{ .series = 1, .category = 1, .expected = "-5", .value = "7" } },
    };
    for ([_]profile.Profile{ column, horizontal }) |kind| {
        const s = try fixtureWithData(kind, payload);
        defer s.close();
        const history = try History.create(a, s, .{});
        defer history.deinit();
        var base = try lease(s);
        defer base.deinit(a);
        const lease_bytes = try wire.lease(a, &base, 5, 0);
        defer a.free(lease_bytes);
        const decoded = try std.json.parseFromSlice(struct { witness: wire.Witness }, a, lease_bytes, .{ .ignore_unknown_fields = true });
        defer decoded.deinit();
        try std.testing.expectEqual(kind, decoded.value.witness.profile);

        var wrong = plan(&base, changes_to_stack);
        wrong.profile = if (kind == column) horizontal else column;
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, s.hwp5ChartLiteralEditPreview(a, wrong));
        const xml = base.context.patch.xml;
        for ([_][2][]const u8{
            .{ "<c:grouping val=\"stacked\"/>", "<c:grouping val=\"standard\"/>" },
            .{ "<c:overlap val=\"100\"/>", "<c:overlap val=\"99\"/>" },
        }) |replacement| {
            const donor = try replaceOnce(xml, replacement[0], replacement[1]);
            defer a.free(donor);
            try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, @import("literal_edit_xml.zig").prepare(a, donor, digest(donor), &.{}, 1048576));
        }

        const before = try saved(s);
        defer a.free(before);
        const valid = try request(s, plan(&base, changes_to_stack));
        try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = valid }}));
        const after = try saved(s);
        defer a.free(after);
        const fresh = try Session.open(a, after);
        defer fresh.close();
        fresh.enableHistoryDelta();
        var reopened = try lease(fresh);
        defer reopened.deinit(a);
        try std.testing.expectEqual(kind, reopened.context.patch.profile);
        const result = reopened.context.patch.data.data;
        try std.testing.expectEqualStrings("새 범주", result.categories[1]);
        try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, reopened.context.patch.xml, "<c:v>새 범주</c:v>"));
        try std.testing.expectEqualDeep(payload.series[0], result.series[0]);
        try std.testing.expectEqualStrings("7", result.series[1].values[1]);

        try std.testing.expect(try history.undo(s));
        const undone = try saved(s);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);
        var current = try lease(s);
        defer current.deinit(a);
        const overflow: []const types.Edit = &.{.{ .value = .{ .series = 1, .category = 0, .expected = "-1e308", .value = "1e308" } }};
        const ticket = try s.historyTicket();
        try std.testing.expectError(error.ChartStackOverflow, history.applyBatch(s, &.{.{ .edit_chart_literals = .{
            .plan = plan(&current, overflow),
            .rendered = valid.rendered,
        } }}));
        try std.testing.expectEqualDeep(ticket, try s.historyTicket());
        try std.testing.expect(try history.redo(s));
        const redone = try saved(s);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, after, redone);
    }
}

test "H5 chart literal edit percent stacks retain original finite amounts and exact history" {
    const payload: ChartData = .{
        .categories = &.{ "Mixed", "Zero" },
        .series = &.{
            .{ .name = "First", .values = &.{ "1e308", "-0" } },
            .{ .name = "Second", .values = &.{ "-1e308", "0" } },
        },
    };
    const edits: []const types.Edit = &.{.{ .value = .{ .series = 1, .category = 0, .expected = "-1e308", .value = "1e308" } }};
    for ([_]profile.Profile{
        .spec24_percent_stacked_column_literals_v1,
        .spec24_percent_stacked_bar_literals_v1,
    }, [_]profile.Profile{ .spec24_stacked_column_literals_v1, .spec24_stacked_bar_literals_v1 }) |kind, ordinary| {
        const s = try fixtureWithData(kind, payload);
        defer s.close();
        const history = try History.create(a, s, .{});
        defer history.deinit();
        var base = try lease(s);
        defer base.deinit(a);
        const lease_bytes = try wire.lease(a, &base, 5, 0);
        defer a.free(lease_bytes);
        const decoded = try std.json.parseFromSlice(struct { witness: wire.Witness }, a, lease_bytes, .{ .ignore_unknown_fields = true });
        defer decoded.deinit();
        try std.testing.expectEqual(kind, decoded.value.witness.profile);
        var wrong = plan(&base, edits);
        wrong.profile = ordinary;
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, s.hwp5ChartLiteralEditPreview(a, wrong));
        const xml = base.context.patch.xml;
        const donor = try replaceOnce(xml, "<c:overlap val=\"100\"/>", "<c:overlap val=\"99\"/>");
        defer a.free(donor);
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, @import("literal_edit_xml.zig").prepare(a, donor, digest(donor), &.{}, 1048576));

        const before = try saved(s);
        defer a.free(before);
        const valid = try request(s, plan(&base, edits));
        try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = valid }}));
        const after = try saved(s);
        defer a.free(after);
        const fresh = try Session.open(a, after);
        defer fresh.close();
        fresh.enableHistoryDelta();
        var reopened = try lease(fresh);
        defer reopened.deinit(a);
        try std.testing.expectEqual(kind, reopened.context.patch.profile);
        const result = reopened.context.patch.data.data;
        try std.testing.expectEqualDeep(payload.series[0], result.series[0]);
        try std.testing.expectEqualStrings("1e308", result.series[1].values[0]);
        try std.testing.expectEqualStrings("0", result.series[1].values[1]);
        try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, reopened.context.patch.xml, "<c:v>1e308</c:v>"));

        try std.testing.expect(try history.undo(s));
        const undone = try saved(s);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);
        var current = try lease(s);
        defer current.deinit(a);
        const invalid: []const types.Edit = &.{.{ .value = .{ .series = 1, .category = 0, .expected = "-1e308", .value = "1e309" } }};
        const ticket = try s.historyTicket();
        try std.testing.expectError(error.InvalidChartNumericValue, history.applyBatch(s, &.{.{ .edit_chart_literals = .{
            .plan = plan(&current, invalid),
            .rendered = valid.rendered,
        } }}));
        try std.testing.expectEqualDeep(ticket, try s.historyTicket());
        try std.testing.expect(try history.redo(s));
        const redone = try saved(s);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, after, redone);
    }
}

test "H5 own combo literals retain both plots and axes through managed save and undo" {
    const kind = profile.Profile.spec24_column_line_combo_literals_v1;
    for ([_]bool{ false, true }) |dual| {
        const combo: ChartData = .{
            .categories = &.{ "A", "B", "C" },
            .series = &.{
                .{ .name = "Column", .family = .column, .value_axis = .primary, .values = &.{ "10", "-2", "20" } },
                .{ .name = "Line", .family = .line, .value_axis = if (dual) .secondary else .primary, .values = if (dual) &.{ "1000", "1500", "1300" } else &.{ "11", "40", "5" } },
            },
            .combo = .{ .secondary_axis = if (dual) .{ .minimum = "900", .maximum = "1700" } else null },
        };
        const s = try fixtureWithData(kind, combo);
        defer s.close();
        const history = try History.create(a, s, .{});
        defer history.deinit();
        const before = try saved(s);
        defer a.free(before);
        var current = try lease(s);
        defer current.deinit(a);
        try std.testing.expectEqual(kind, current.context.patch.profile);
        try std.testing.expectEqual(@as(usize, 2), current.context.patch.data.data.series.len);
        const edits = [_]types.Edit{
            .{ .value = .{ .series = 0, .category = 0, .expected = "10", .value = "7.50" } },
            .{ .value = .{ .series = 1, .category = 1, .expected = if (dual) "1500" else "40", .value = if (dual) "1490" else "41" } },
            .{ .category = .{ .category = 2, .expected = "C", .value = "Next" } },
        };
        if (dual) {
            const invalid: []const types.Edit = &.{.{ .value = .{ .series = 1, .category = 1, .expected = "1500", .value = "1701" } }};
            try std.testing.expectError(error.InvalidChartCombinationBounds, s.hwp5ChartLiteralEditPreview(a, plan(&current, invalid)));
            const unchanged = try saved(s);
            defer a.free(unchanged);
            try std.testing.expectEqualSlices(u8, before, unchanged);
        }
        const edit_plan = plan(&current, &edits);
        const preview = try s.hwp5ChartLiteralEditPreview(a, edit_plan);
        defer a.free(preview);
        const observed = try std.json.parseFromSlice(std.json.Value, a, preview, .{});
        defer observed.deinit();
        const display = observed.value.object.get("data").?.object;
        try std.testing.expect(display.get(if (dual) "combo_distinct_value_axes" else "combo_between_category_axes").?.bool);
        try std.testing.expectEqual(@as(usize, 2), display.get("plots").?.array.items.len);
        try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = try request(s, edit_plan) }}));
        const after = try saved(s);
        defer a.free(after);
        const fresh = try Session.open(a, after);
        defer fresh.close();
        fresh.enableHistoryDelta();
        var reopened = try lease(fresh);
        defer reopened.deinit(a);
        try std.testing.expectEqual(kind, reopened.context.patch.profile);
        const source = current.context.patch.xml;
        const column = try replaceOnce(source, "<c:v>10</c:v>", "<c:v>7.50</c:v>");
        defer a.free(column);
        const trend = try replaceOnce(column, if (dual) "<c:v>1500</c:v>" else "<c:v>40</c:v>", if (dual) "<c:v>1490</c:v>" else "<c:v>41</c:v>");
        defer a.free(trend);
        const edited_xml = try std.mem.replaceOwned(u8, a, trend, "<c:v>C</c:v>", "<c:v>Next</c:v>");
        defer a.free(edited_xml);
        try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, edited_xml, "<c:v>Next</c:v>"));
        try std.testing.expectEqualStrings(edited_xml, reopened.context.patch.xml);
        try std.testing.expect(try history.undo(s));
        const undone = try saved(s);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);
        try std.testing.expect(try history.redo(s));
        const redone = try saved(s);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, after, redone);
    }
}

test "H5 chart literal edit series name changes exactly one leaf in shared and right combos" {
    const kind = profile.Profile.spec24_column_line_combo_literals_v1;
    for ([_]bool{ false, true }, 0..) |dual, variant| {
        const model: ChartData = .{
            .categories = &.{ "A", "B" },
            .series = &.{
                .{ .name = "Same", .family = .column, .value_axis = .primary, .values = &.{ "10", "-2" } },
                .{ .name = "Same", .family = .line, .value_axis = if (dual) .secondary else .primary, .values = if (dual) &.{ "1000", "1500" } else &.{ "11", "40" } },
            },
            .combo = .{ .secondary_axis = if (dual) .{ .minimum = "900", .maximum = "1700" } else null },
        };
        const s = try fixtureWithData(kind, model);
        defer s.close();
        const history = try History.create(a, s, .{});
        defer history.deinit();
        var current = try lease(s);
        defer current.deinit(a);
        const before = try saved(s);
        defer a.free(before);

        const name = "새 <&> _x0041_ 😀";
        const edits: []const types.Edit = &.{.{ .series_name = .{ .series = 1, .expected = "Same", .value = name } }};
        const bad_name: []const types.Edit = &.{.{ .series_name = .{ .series = 1, .expected = "Wrong", .value = name } }};
        try std.testing.expectError(error.SourceBindingMismatch, s.hwp5ChartLiteralEditPreview(a, plan(&current, bad_name)));
        const wrong_series: []const types.Edit = &.{.{ .series_name = .{ .series = 2, .expected = "Same", .value = name } }};
        try std.testing.expectError(error.InvalidChartSeriesTextIndex, s.hwp5ChartLiteralEditPreview(a, plan(&current, wrong_series)));
        const mixed = [_]types.Edit{ edits[0], .{ .category = .{ .category = 0, .expected = "A", .value = "A" } } };
        try std.testing.expectError(error.InvalidChartSeriesNameBatch, s.hwp5ChartLiteralEditPreview(a, plan(&current, &mixed)));
        const unsupported = try replaceOnce(current.context.input.xml(), "<c:layout/>", "<c:layout />");
        defer a.free(unsupported);
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, @import("literal_edit_xml.zig").prepare(a, unsupported, digest(unsupported), edits, 8 * 1024 * 1024));

        const unchanged = try saved(s);
        defer a.free(unchanged);
        try std.testing.expectEqualSlices(u8, before, unchanged);
        const edit_plan = plan(&current, edits);
        const apply = try request(s, edit_plan);
        try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = apply }}));
        try std.testing.expectError(error.StaleMutationEpoch, s.hwp5ChartLiteralEditPreview(a, edit_plan));
        const after = try saved(s);
        defer a.free(after);
        const fresh = try Session.open(a, after);
        defer fresh.close();
        fresh.enableHistoryDelta();
        var reopened = try lease(fresh);
        defer reopened.deinit(a);
        const old_xml = current.context.input.xml();
        const leaf = "<c:tx><c:v>Same</c:v></c:tx>";
        const first = std.mem.indexOf(u8, old_xml, leaf) orelse return error.MissingTestNeedle;
        const second = std.mem.indexOfPos(u8, old_xml, first + leaf.len, leaf) orelse return error.MissingTestNeedle;
        const expected = try std.mem.concat(a, u8, &.{ old_xml[0..second], "<c:tx><c:v>새 &lt;&amp;&gt; _x005F_x0041_ 😀</c:v></c:tx>", old_xml[second + leaf.len ..] });
        defer a.free(expected);
        try std.testing.expectEqualStrings(expected, reopened.context.input.xml());
        try std.testing.expectEqualStrings("Same", reopened.context.patch.data.data.series[0].name);
        try std.testing.expectEqualStrings(name, reopened.context.patch.data.data.series[1].name);
        const old_resource = try currentResourceDigest(fresh, current.target.owner.ordinal);
        try std.testing.expectEqualSlices(u8, &current.target.resource_sha256, &old_resource);

        try std.testing.expect(try history.undo(s));
        const undone = try saved(s);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);
        try std.testing.expect(try history.redo(s));
        const redone = try saved(s);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, after, redone);

        if (try @import("../../testing/evidence_output.zig").Sink.fromEnviron(a, std.testing.io, std.testing.environ, "HWPJS_H5_SERIES_RENAME_OUTPUT")) |value| {
            var sink = value;
            defer sink.deinit();
            try sink.writeFile(if (variant == 0) "shared-axis-renamed.hwp" else "right-axis-renamed.hwp", after);
        }
    }
}

fn currentResourceDigest(s: *Session, ordinal: u16) ![32]u8 {
    const resource = try s.binaryResource(a, ordinal, 8 * 1024 * 1024);
    defer a.free(resource);
    return digest(resource);
}

test "H5 chart literal edit right axis bounds preserve raw chart and managed history" {
    const xml_edit = @import("literal_edit_xml.zig");
    const expected: types.RightValueAxisBounds = .{ .min = "900", .max = "1700" };
    const replacement: types.RightValueAxisBounds = .{ .min = "8e2", .max = "1800.00" };
    const change: types.Edit = .{ .right_value_axis_bounds = .{ .expected = expected, .value = replacement } };
    for ([_][]const u8{ "shared", "dual" }) |mode| {
        const path = try std.fmt.allocPrint(a, "tools/pages-demo/fixtures/hwp5-editable-{s}-axis-combo.hwp", .{mode});
        defer a.free(path);
        const raw = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(8 * 1024 * 1024));
        defer a.free(raw);
        const s = try Session.open(a, raw);
        defer s.close();
        s.enableHistoryDelta();
        const history = try History.create(a, s, .{});
        defer history.deinit();
        const before = try saved(s);
        defer a.free(before);
        var current = try lease(s);
        defer current.deinit(a);
        const edit_plan = plan(&current, &.{change});
        const capture = try wire.lease(a, &current, 1, 0);
        defer a.free(capture);
        const parsed_capture = try std.json.parseFromSlice(struct { rightValueAxisBounds: ?types.RightValueAxisBounds }, a, capture, .{ .ignore_unknown_fields = true });
        defer parsed_capture.deinit();
        if (std.mem.eql(u8, mode, "shared")) {
            try std.testing.expectEqual(@as(?types.RightValueAxisBounds, null), parsed_capture.value.rightValueAxisBounds);
            try std.testing.expectError(error.UnsupportedChartRightValueAxisBounds, s.hwp5ChartLiteralEditPreview(a, edit_plan));
            continue;
        }
        try std.testing.expectEqualDeep(expected, parsed_capture.value.rightValueAxisBounds.?);
        var bad = change;
        bad.right_value_axis_bounds.expected.min = "900.0";
        try std.testing.expectError(error.SourceBindingMismatch, s.hwp5ChartLiteralEditPreview(a, plan(&current, &.{bad})));
        for ([_]types.RightValueAxisBounds{
            .{ .min = "1600", .max = "1400" },
            .{ .min = "1001", .max = "1800" },
            .{ .min = "800", .max = "1499" },
            .{ .min = "-1e308", .max = "1e308" },
        }) |bounds| {
            bad = change;
            bad.right_value_axis_bounds.value = bounds;
            try std.testing.expectError(error.InvalidChartCombinationBounds, s.hwp5ChartLiteralEditPreview(a, plan(&current, &.{bad})));
        }
        try std.testing.expectError(error.InvalidChartRightValueAxisBoundsBatch, s.hwp5ChartLiteralEditPreview(a, plan(&current, &.{ change, change })));

        const original = current.context.input.xml();
        const titled = try @import("../../hwpx/chart_create_title.zig").insert(a, original, "  범위 😀 &  ");
        defer a.free(titled);
        var titled_edit = try xml_edit.prepare(a, titled, digest(titled), &.{change}, 8 * 1024 * 1024);
        defer titled_edit.deinit(a);
        try std.testing.expectEqualStrings("  범위 😀 &  ", (try xml_edit.authoredTitle(&titled_edit.values)).?);

        const noop: types.Edit = .{ .right_value_axis_bounds = .{ .expected = expected, .value = expected } };
        try std.testing.expect(!try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = plan(&current, &.{noop}) } }}));
        const output = try s.hwp5ChartLiteralEditPreview(a, edit_plan);
        defer a.free(output);
        const reply = try std.json.parseFromSlice(struct { xml_sha256: [32]u8, changed: bool }, a, output, .{ .ignore_unknown_fields = true });
        defer reply.deinit();
        try std.testing.expect(reply.value.changed);
        const input = current.context.input;
        const raster = @import("create_rendered_resources.zig").Payload{
            .source_xml_sha256 = reply.value.xml_sha256,
            .pixel_width = input.width,
            .pixel_height = input.height,
            .bytes = input.file.entries[input.presentation_entry].content[40..],
        };
        try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = edit_plan, .rendered = raster } }}));
        try std.testing.expectError(error.StaleMutationEpoch, s.hwp5ChartLiteralEditPreview(a, edit_plan));
        const changed = try saved(s);
        defer a.free(changed);
        const reopened = try Session.open(a, changed);
        defer reopened.close();
        reopened.enableHistoryDelta();
        var fresh = try lease(reopened);
        defer fresh.deinit(a);
        const high = try replaceOnce(original, "<c:max val=\"1700\"/>", "<c:max val=\"1800.00\"/>");
        defer a.free(high);
        const exact = try replaceOnce(high, "<c:min val=\"900\"/>", "<c:min val=\"8e2\"/>");
        defer a.free(exact);
        try std.testing.expectEqualStrings(exact, fresh.context.input.xml());
        try std.testing.expectEqual(current.target.resource_sha256, try currentResourceDigest(reopened, current.target.owner.ordinal));
        try std.testing.expect(try history.undo(s));
        const undone = try saved(s);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);
        try std.testing.expect(try history.redo(s));
        const redone = try saved(s);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, changed, redone);
    }
}

test "H5 chart literal edit line area conversion preserves source bytes and history" {
    const xml_edit = @import("literal_edit_xml.zig");
    const title = @import("../../hwpx/chart_create_title.zig");
    const kinds: [3]types.ChartKind = .{ .lineChart, .areaChart, .area3DChart };
    const targets: [3]types.ChartKind = .{ .areaChart, .lineChart, .line3DChart };
    for ([_][]const u8{ "line", "area", "area-3d" }, kinds, targets) |label, kind, target| {
        const path = try std.fmt.allocPrint(a, "tools/pages-demo/fixtures/hwp5-chart-create-{s}.hwp", .{label});
        defer a.free(path);
        const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(8 * 1024 * 1024));
        defer a.free(bytes);
        const s = try Session.open(a, bytes);
        defer s.close();
        s.enableHistoryDelta();
        const history = try History.create(a, s, .{});
        defer history.deinit();
        const before = try saved(s);
        defer a.free(before);
        var current = try lease(s);
        defer current.deinit(a);
        try std.testing.expectEqual(kind.profile(), current.context.patch.profile);
        const change: types.Edit = .{ .chart_kind = .{ .expected = kind, .value = target } };
        const convert = plan(&current, &.{change});
        const noop: types.Edit = .{ .chart_kind = .{ .expected = kind, .value = kind } };
        try std.testing.expect(!try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = plan(&current, &.{noop}) } }}));
        const wrong: types.Edit = .{ .chart_kind = .{ .expected = target, .value = kind } };
        try std.testing.expectError(error.SourceBindingMismatch, s.hwp5ChartLiteralEditPreview(a, plan(&current, &.{wrong})));
        try std.testing.expectError(error.InvalidChartKindBatch, s.hwp5ChartLiteralEditPreview(a, plan(&current, &.{ change, noop })));
        var wrong_profile = convert;
        wrong_profile.profile = target.profile();
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, s.hwp5ChartLiteralEditPreview(a, wrong_profile));

        const cross_dimension: types.Edit = .{ .chart_kind = .{
            .expected = kind,
            .value = if (kind.is3D()) .lineChart else .line3DChart,
        } };
        try std.testing.expectError(error.InvalidChartKindDimension, s.hwp5ChartLiteralEditPreview(a, plan(&current, &.{cross_dimension})));

        const xml = current.context.input.xml();
        const old_open = switch (kind) {
            inline else => |tag| "<c:" ++ @tagName(tag) ++ ">",
        };
        const new_open = switch (target) {
            inline else => |tag| "<c:" ++ @tagName(tag) ++ ">",
        };
        const old_close = switch (kind) {
            inline else => |tag| "</c:" ++ @tagName(tag) ++ ">",
        };
        const new_close = switch (target) {
            inline else => |tag| "</c:" ++ @tagName(tag) ++ ">",
        };
        const open_replaced = try replaceOnce(xml, old_open, new_open);
        defer a.free(open_replaced);
        const exact = try replaceOnce(open_replaced, old_close, new_close);
        defer a.free(exact);
        const title_text = "  변환 😀 & _x0041_  ";
        const titled = try title.insert(a, xml, title_text);
        defer a.free(titled);
        const exact_titled = try title.insert(a, exact, title_text);
        defer a.free(exact_titled);
        var converted_title = try xml_edit.prepare(a, titled, digest(titled), &.{change}, 8 * 1024 * 1024);
        defer converted_title.deinit(a);
        try std.testing.expectEqualStrings(exact_titled, converted_title.xml);
        try std.testing.expectEqualStrings(title_text, (try xml_edit.authoredTitle(&converted_title.values)).?);

        const output = try s.hwp5ChartLiteralEditPreview(a, convert);
        defer a.free(output);
        const preview = try std.json.parseFromSlice(struct { profile: profile.Profile, xml_sha256: [32]u8, changed: bool }, a, output, .{ .ignore_unknown_fields = true });
        defer preview.deinit();
        try std.testing.expect(preview.value.changed);
        try std.testing.expectEqual(target.profile(), preview.value.profile);
        try std.testing.expectEqual(digest(exact), preview.value.xml_sha256);
        const input = current.context.input;
        var raster = @import("create_rendered_resources.zig").Payload{
            .source_xml_sha256 = digest(xml),
            .pixel_width = input.width,
            .pixel_height = input.height,
            .bytes = input.file.entries[input.presentation_entry].content[40..],
        };
        try std.testing.expectError(error.StaleChartCreatePreview, history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = convert, .rendered = raster } }}));
        raster.source_xml_sha256 = preview.value.xml_sha256;
        try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = convert, .rendered = raster } }}));
        const after = try saved(s);
        defer a.free(after);
        const reopened = try Session.open(a, after);
        defer reopened.close();
        reopened.enableHistoryDelta();
        var fresh = try lease(reopened);
        defer fresh.deinit(a);
        try std.testing.expectEqual(target.profile(), fresh.context.patch.profile);
        try std.testing.expectEqualStrings(exact, fresh.context.input.xml());
        if (kind.is3D()) {
            const reverse: types.Edit = .{ .chart_kind = .{ .expected = target, .value = kind } };
            const reopened_history = try History.create(a, reopened, .{});
            defer reopened_history.deinit();
            const reverse_plan = plan(&fresh, &.{reverse});
            const reverse_output = try reopened.hwp5ChartLiteralEditPreview(a, reverse_plan);
            defer a.free(reverse_output);
            const reverse_preview = try std.json.parseFromSlice(
                struct { profile: profile.Profile, xml_sha256: [32]u8, changed: bool },
                a,
                reverse_output,
                .{ .ignore_unknown_fields = true },
            );
            defer reverse_preview.deinit();
            try std.testing.expectEqual(kind.profile(), reverse_preview.value.profile);
            try std.testing.expectEqual(digest(xml), reverse_preview.value.xml_sha256);
            var reverse_png = raster;
            reverse_png.source_xml_sha256 = reverse_preview.value.xml_sha256;
            try std.testing.expect(try reopened_history.applyBatch(reopened, &.{.{
                .edit_chart_literals = .{ .plan = reverse_plan, .rendered = reverse_png },
            }}));
            const reversed = try saved(reopened);
            defer a.free(reversed);
            const restored = try Session.open(a, reversed);
            defer restored.close();
            restored.enableHistoryDelta();
            var restored_lease = try lease(restored);
            defer restored_lease.deinit(a);
            try std.testing.expectEqualStrings(xml, restored_lease.context.input.xml());
        }

        try std.testing.expectEqual(current.target.resource_sha256, try currentResourceDigest(reopened, current.target.owner.ordinal));
        try std.testing.expectError(error.StaleMutationEpoch, s.hwp5ChartLiteralEditPreview(a, convert));
        try std.testing.expect(try history.undo(s));
        const undone = try saved(s);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);
        try std.testing.expect(try history.redo(s));
        const redone = try saved(s);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, after, redone);
    }
}

test "H5 line area grouping preserves exact XML and validates algebraic stacks" {
    const xml_edit = @import("literal_edit_xml.zig");
    const writer = @import("create_profile.zig");
    const title = "  누적 😀 & _x0041_  ";
    const Kind = @import("../../hwpx/chart_plot_values.zig").Kind;
    for ([_]Kind{ .lineChart, .areaChart, .line3DChart, .area3DChart }) |kind| {
        for (std.enums.values(types.LineAreaGrouping)) |source| {
            const source_profile = try source.profileFor(kind);
            const before = try writer.createWithTitle(a, area_data, profile.createProfile(source_profile), title);
            defer a.free(before);
            for (std.enums.values(types.LineAreaGrouping)) |target| {
                const change: types.Edit = .{ .line_area_grouping = .{ .expected = source, .value = target } };
                var converted = try xml_edit.prepare(a, before, digest(before), &.{change}, 1048576);
                defer converted.deinit(a);
                const old = try std.fmt.allocPrint(a, "<c:grouping val=\"{s}\"/>", .{@tagName(source)});
                defer a.free(old);
                const new = try std.fmt.allocPrint(a, "<c:grouping val=\"{s}\"/>", .{@tagName(target)});
                defer a.free(new);
                const exact = try replaceOnce(before, old, new);
                defer a.free(exact);
                try std.testing.expectEqualStrings(exact, converted.xml);
                try std.testing.expectEqual(source_profile, converted.source_profile);
                try std.testing.expectEqual(try target.profileFor(kind), converted.profile);
                try std.testing.expectEqual(source != target, converted.changed);
                try std.testing.expectEqualStrings(title, (try xml_edit.authoredTitle(&converted.values)).?);
            }
        }
    }

    const positive: @import("../../hwpx/chart_create_data.zig").Series = .{ .name = "Positive", .values = &.{ "1e308", "0" } };
    const negative: @import("../../hwpx/chart_create_data.zig").Series = .{ .name = "Negative", .values = &.{ "-1e308", "0" } };
    const stack: types.Edit = .{ .line_area_grouping = .{ .expected = .standard, .value = .stacked } };
    const percent: types.Edit = .{ .line_area_grouping = .{ .expected = .standard, .value = .percentStacked } };
    for ([_]bool{ false, true }) |overflow| {
        const extremes: @import("../../hwpx/chart_create_data.zig").Data = .{
            .categories = &.{ "One", "Zero" },
            .series = if (overflow) &.{ positive, positive, negative } else &.{ positive, negative, positive },
        };
        const standard = try writer.create(a, extremes, profile.createProfile(line));
        defer a.free(standard);
        if (overflow) {
            try std.testing.expectError(error.ChartLineStackOverflow, xml_edit.prepare(a, standard, digest(standard), &.{stack}, 1048576));
        } else {
            var stacked = try xml_edit.prepare(a, standard, digest(standard), &.{stack}, 1048576);
            stacked.deinit(a);
        }
        var normalized = try xml_edit.prepare(a, standard, digest(standard), &.{percent}, 1048576);
        normalized.deinit(a);
    }
}

fn groupingRaster(bytes: []const u8, width: u32, height: u32, image: []const u8) !@import("create_rendered_resources.zig").Payload {
    const parsed = try std.json.parseFromSlice(struct { xml_sha256: [32]u8 }, a, bytes, .{ .ignore_unknown_fields = true });
    defer parsed.deinit();
    return .{ .source_xml_sha256 = parsed.value.xml_sha256, .pixel_width = width, .pixel_height = height, .bytes = image };
}

test "H5 line area grouping retains literal and structure edits after save and reopen" {
    const s = try fixture(area);
    defer s.close();
    const history = try History.create(a, s, .{});
    defer history.deinit();
    const original = try saved(s);
    defer a.free(original);
    var current = try lease(s);
    defer current.deinit(a);
    const edit: types.Edit = .{ .line_area_grouping = .{ .expected = .standard, .value = .percentStacked } };
    const wrong: types.Edit = .{ .line_area_grouping = .{ .expected = .stacked, .value = .standard } };
    const noop: types.Edit = .{ .line_area_grouping = .{ .expected = .standard, .value = .standard } };
    try std.testing.expectError(error.SourceBindingMismatch, s.hwp5ChartLiteralEditPreview(a, plan(&current, &.{wrong})));
    try std.testing.expectError(error.InvalidChartLineAreaGroupingBatch, s.hwp5ChartLiteralEditPreview(a, plan(&current, &.{ edit, noop })));
    try std.testing.expect(!try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = plan(&current, &.{noop}) } }}));
    const conversion = plan(&current, &.{edit});
    const preview = try s.hwp5ChartLiteralEditPreview(a, conversion);
    defer a.free(preview);
    const raster = try groupingRaster(preview, 64, 64, png);
    try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = conversion, .rendered = raster } }}));
    try std.testing.expectError(error.StaleMutationEpoch, s.hwp5ChartLiteralEditPreview(a, conversion));
    const grouped = try saved(s);
    defer a.free(grouped);
    try std.testing.expect(try history.undo(s));
    const undone = try saved(s);
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, original, undone);
    try std.testing.expect(try history.redo(s));
    const redone = try saved(s);
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, grouped, redone);

    const reopened = try Session.open(a, grouped);
    defer reopened.close();
    reopened.enableHistoryDelta();
    const history2 = try History.create(a, reopened, .{});
    defer history2.deinit();
    var fresh = try lease(reopened);
    defer fresh.deinit(a);
    const target = profile.Profile.spec24_percent_stacked_area_literals_v1;
    try std.testing.expectEqual(target, fresh.context.patch.profile);
    const cross_dimension: types.Edit = .{ .chart_kind = .{ .expected = .areaChart, .value = .line3DChart } };
    try std.testing.expectError(error.InvalidChartKindDimension, reopened.hwp5ChartLiteralEditPreview(a, plan(&fresh, &.{cross_dimension})));
    try std.testing.expect(try history2.applyBatch(reopened, &.{.{ .edit_chart_literals = try request(reopened, plan(&fresh, area_changes)) }}));

    const section = fresh.target.section;
    const control = fresh.target.owner.control_node;
    var series = try reopened.hwp5ChartSeriesStructureDiscover(a, section, control);
    defer series.deinit();
    try std.testing.expectEqual(target, series.single_profile.?);
    const binding = try reopened.hwp5ChartSeriesStructureCapture(a, section, control, series.plots[0].plotNode);
    const append: @import("series_structure.zig").Change = .{ .append = .{ .name = "Third", .values = &.{ "8", "-2", "0" } } };
    const series_preview = try reopened.hwp5ChartSeriesStructurePreview(a, binding, append, 1048576);
    defer a.free(series_preview);
    try std.testing.expect(try history2.applyBatch(reopened, &.{.{ .edit_chart_series_structure = .{
        .binding = binding,
        .change = append,
        .rendered = try groupingRaster(series_preview, 64, 64, png),
    } }}));

    var categories = try reopened.hwp5ChartCategoryStructureCapture(a, section, control);
    defer categories.deinit();
    try std.testing.expectEqual(target, categories.profile);
    try std.testing.expectEqual(@as(usize, 2), categories.min_categories);
    const remove: @import("category_structure.zig").Change = .{ .remove_category = .{ .categoryIndex = 0, .expectedLabel = categories.categories[0] } };
    const category_preview = try reopened.hwp5ChartCategoryStructurePreview(a, categories.binding, remove, 1048576);
    defer a.free(category_preview);
    try std.testing.expect(try history2.applyBatch(reopened, &.{.{ .edit_chart_category_structure = .{
        .binding = categories.binding,
        .change = remove,
        .rendered = try groupingRaster(category_preview, 64, 64, png),
    } }}));
    var latest = try lease(reopened);
    defer latest.deinit(a);
    try std.testing.expectEqual(target, latest.context.patch.profile);
    try std.testing.expectEqual(@as(usize, 2), latest.context.patch.data.data.categories.len);
    try std.testing.expectEqual(@as(usize, 3), latest.context.patch.data.data.series.len);
}

test "H5 grouped chart kind preserves exact source group and scoped History across dimensions" {
    const xml_edit = @import("literal_edit_xml.zig");
    const title_writer = @import("../../hwpx/chart_create_title.zig");
    const title = "  형식 😀 & _x0041_  ";
    const kinds = [_]types.ChartKind{ .lineChart, .areaChart, .line3DChart, .area3DChart };
    const targets = [_]types.ChartKind{ .areaChart, .lineChart, .area3DChart, .line3DChart };
    for (kinds, targets) |kind, target| {
        for (std.enums.values(types.LineAreaGrouping)) |group| {
            const source_profile = try group.profileFor(kind.plotKind());
            const target_profile = try group.profileFor(target.plotKind());
            const s = try fixtureWithData(source_profile, area_data);
            defer s.close();
            const history = try History.create(a, s, .{});
            defer history.deinit();
            const before = try saved(s);
            defer a.free(before);
            var current = try lease(s);
            defer current.deinit(a);
            const change: types.Edit = .{ .chart_kind = .{ .expected = kind, .value = target } };
            const noop: types.Edit = .{ .chart_kind = .{ .expected = kind, .value = kind } };
            const wrong: types.Edit = .{ .chart_kind = .{ .expected = target, .value = kind } };
            const cross: types.Edit = .{ .chart_kind = .{ .expected = kind, .value = if (kind.is3D()) .lineChart else .line3DChart } };
            try std.testing.expectError(error.SourceBindingMismatch, s.hwp5ChartLiteralEditPreview(a, plan(&current, &.{wrong})));
            try std.testing.expectError(error.InvalidChartKindDimension, s.hwp5ChartLiteralEditPreview(a, plan(&current, &.{cross})));
            try std.testing.expect(!try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = plan(&current, &.{noop}) } }}));

            const xml = current.context.input.xml();
            const old_open = switch (kind) {
                inline else => |tag| "<c:" ++ @tagName(tag) ++ ">",
            };
            const new_open = switch (target) {
                inline else => |tag| "<c:" ++ @tagName(tag) ++ ">",
            };
            const old_close = switch (kind) {
                inline else => |tag| "</c:" ++ @tagName(tag) ++ ">",
            };
            const new_close = switch (target) {
                inline else => |tag| "</c:" ++ @tagName(tag) ++ ">",
            };
            const open_replaced = try replaceOnce(xml, old_open, new_open);
            defer a.free(open_replaced);
            const exact = try replaceOnce(open_replaced, old_close, new_close);
            defer a.free(exact);
            const titled = try title_writer.insert(a, xml, title);
            defer a.free(titled);
            const exact_titled = try title_writer.insert(a, exact, title);
            defer a.free(exact_titled);
            var converted = try xml_edit.prepare(a, titled, digest(titled), &.{change}, 1048576);
            defer converted.deinit(a);
            try std.testing.expectEqual(source_profile, converted.source_profile);
            try std.testing.expectEqual(target_profile, converted.profile);
            try std.testing.expectEqualStrings(exact_titled, converted.xml);
            const custom = try replaceOnce(titled, "<c:varyColors val=\"0\"/>", "<c:varyColors val=\"1\"/>");
            defer a.free(custom);
            try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, xml_edit.prepare(a, custom, digest(custom), &.{change}, 1048576));

            const conversion = plan(&current, &.{change});
            const output = try s.hwp5ChartLiteralEditPreview(a, conversion);
            defer a.free(output);
            var raster = try groupingRaster(output, 64, 64, png);
            try std.testing.expectEqual(digest(exact), raster.source_xml_sha256);
            raster.source_xml_sha256 = digest(xml);
            try std.testing.expectError(error.StaleChartCreatePreview, history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = conversion, .rendered = raster } }}));
            raster.source_xml_sha256 = digest(exact);
            try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = conversion, .rendered = raster } }}));
            try std.testing.expectError(error.StaleMutationEpoch, s.hwp5ChartLiteralEditPreview(a, conversion));
            const after = try saved(s);
            defer a.free(after);
            const reopened = try Session.open(a, after);
            defer reopened.close();
            reopened.enableHistoryDelta();
            var fresh = try lease(reopened);
            defer fresh.deinit(a);
            try std.testing.expectEqual(target_profile, fresh.context.patch.profile);
            try std.testing.expectEqualStrings(exact, fresh.context.input.xml());
            try std.testing.expectEqual(current.target.resource_sha256, try currentResourceDigest(reopened, current.target.owner.ordinal));
            try std.testing.expect(try history.undo(s));
            const undone = try saved(s);
            defer a.free(undone);
            try std.testing.expectEqualSlices(u8, before, undone);
            try std.testing.expect(try history.redo(s));
            const redone = try saved(s);
            defer a.free(redone);
            try std.testing.expectEqualSlices(u8, after, redone);
        }
    }
}
