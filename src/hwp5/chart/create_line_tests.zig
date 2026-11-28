//! Own generated data and raster. Transport/record tests, never GUI paint evidence.
const std = @import("std");
const a = std.testing.allocator;
const edit = @import("../edit/style_preservation.zig");
const History = @import("../edit/history_v2.zig").History;
const Request = @import("create_request.zig").Request;
const profile = @import("create_profile.zig");
const line = profile.Profile.spec24_registered_png_presentation_line_v1;
const bubble = profile.Profile.spec24_registered_png_presentation_bubble_v1;
const scatter = profile.Profile.spec24_registered_png_presentation_scatter_v1;
const area = profile.Profile.spec24_registered_png_presentation_area_v1;
const bar = profile.Profile.spec24_registered_png_presentation_v1;
const png = @embedFile("test_fixtures/create-own-lines-64.png");
const data: @import("../../hwpx/chart_create_data.zig").Data = .{
    .categories = &.{ "첫째", "둘째", "셋째" },
    .series = &.{
        .{ .name = "Own descending", .values = &.{ "10", "0", "-10" } },
        .{ .name = "Own alternating", .values = &.{ "-10", "10", "0" } },
    },
};
const scatter_data: @import("../../hwpx/chart_create_data.zig").Data = .{
    .categories = &.{},
    .series = &.{
        .{ .name = "First XY", .x_values = &.{ "-3", "0", "4.25" }, .values = &.{ "8", "-2", "6" } },
        .{ .name = "Second XY", .x_values = &.{ "1", "5" }, .values = &.{ "-10", "3" } },
    },
};
const bubble_data: @import("../../hwpx/chart_create_data.zig").Data = .{
    .categories = &.{},
    .series = &.{
        .{ .name = "First", .x_values = &.{ "-3", "0", "4.25" }, .values = &.{ "8", "-2", "6" }, .bubble_sizes = &.{ "2", "10", "25" } },
        .{ .name = "Second", .x_values = &.{ "1", "5" }, .values = &.{ "-10", "3" }, .bubble_sizes = &.{ "12.5", "16" } },
    },
};
fn digest(bytes: []const u8) [32]u8 {
    var result: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &result, .{});
    return result;
}
const Fixture = struct {
    input: []u8,
    expected: []u8,
    session: *edit.Session,
    fn open() !Fixture {
        const input = try @import("../../new_document/hwp5.zig").create(a);
        errdefer a.free(input);
        const session = try edit.Session.open(a, input);
        errdefer session.close();
        session.enableHistoryDelta();
        const expected = try session.copyCurrentParagraphTextUtf16(a, 0, try session.currentSourceParagraphReference(0, 0));
        return .{ .input = input, .expected = expected, .session = session };
    }
    fn deinit(f: *Fixture) void {
        f.session.close();
        a.free(f.expected);
        a.free(f.input);
    }
    fn request(f: Fixture, kind: profile.Profile) !Request {
        const payload = switch (kind) {
            scatter => scatter_data,
            bubble => bubble_data,
            else => data,
        };
        const xml = try profile.create(a, payload, kind);
        defer a.free(xml);
        return .{
            .target = .{ .section = 0, .binding = try f.session.historyTicket(), .anchor = .{ .host = .{ .original_node = (try f.session.paragraph(0, 0)).source_node.? }, .unit = 16 } },
            .expected_text_utf16le = f.expected,
            .box = .{ .width = 12000, .height = 12000 },
            .data = payload,
            .rendered = .{ .source_xml_sha256 = digest(xml), .pixel_width = 64, .pixel_height = 64, .bytes = png },
            .profile = kind,
        };
    }
};
// Assertions inspect actual payload tokens/literals, never writer-produced expected XML.
fn checkXML(xml: []const u8, kind: profile.Profile) !void {
    if (kind == bubble) {
        for ([_][]const u8{ "<c:bubbleChart>", "<c:bubble3D val=\"0\"/>", "<c:bubbleScale val=\"100\"/>", "<c:showNegBubbles val=\"0\"/>", "<c:sizeRepresents val=\"area\"/>", "<c:v>12.5</c:v>", "<c:crossAx val=\"1\"/>", "<c:crossAx val=\"2\"/>" }) |token|
            try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, token));
        for ([_][]const u8{ "<c:ser>", "<c:xVal>", "<c:yVal>", "<c:bubbleSize>", "<c:valAx>" }) |token|
            try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, xml, token));
        try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, xml, "<c:catAx>"));
        return;
    }
    if (kind == scatter) {
        for ([_][]const u8{ "<c:scatterChart>", "<c:scatterStyle val=\"marker\"/>", "<c:v>-3</c:v>", "<c:v>4.25</c:v>", "<c:v>-10</c:v>", "<c:crossAx val=\"1\"/>", "<c:crossAx val=\"2\"/>" }) |token|
            try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, token));
        for ([_][]const u8{ "<c:ser>", "<c:xVal>", "<c:yVal>", "<c:valAx>", "<c:symbol val=\"circle\"/>" }) |token|
            try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, xml, token));
        try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, xml, "<c:catAx>"));
        return;
    }
    try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, if (kind == area) "<c:areaChart>" else "<c:lineChart>"));
    try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, xml, "<c:barChart>"));
    try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, xml, "<c:view3D>"));
    try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, "<c:grouping val=\"standard\"/>"));
    try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, xml, "<c:ser>"));
    for ([_][]const u8{ "첫째", "둘째", "셋째", "10", "0", "-10" }) |literal| {
        const token = try std.fmt.allocPrint(a, "<c:v>{s}</c:v>", .{literal});
        defer a.free(token);
        try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, xml, token));
    }
    for ([_][]const u8{ "<c:crossAx val=\"1\"/>", "<c:crossAx val=\"2\"/>" }) |token|
        try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, token));
}
fn checkSaved(bytes: []const u8, expected_hash: [32]u8, kind: profile.Profile) !void {
    const fresh = try edit.Session.open(a, bytes);
    defer fresh.close();
    const candidates = try fresh.hwp5ChartCandidatesWithLayout(a, .spec24);
    defer a.free(candidates);
    try std.testing.expectEqual(@as(usize, 1), candidates.len);
    const row = candidates[0];
    var display = try fresh.hwp5ChartDisplayWithLayout(a, row.section, row.owner.control_node, .spec24);
    defer display.deinit(a);
    try std.testing.expectEqual(@as(usize, 1), display.values.plots.plots.len);
    try std.testing.expectEqual(profile.chartProfile(kind).?.kind, display.values.plots.plots[0].kind);
    // Resolve the saved ordinal/physical STORAGE through actual DocInfo and CFB.
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    var index = try @import("../edit/binary_resource_index.zig").Index.init(a, &source);
    defer index.deinit(a);
    const physical = try index.physicalId(row.owner.ordinal);
    const path = try @import("../container/paths.zig").binary(a, physical, &.{});
    defer a.free(path);
    const entry = try source.file.findExact(path) orelse return error.MissingChartStorage;
    var ole = try @import("../../ole/container.zig").open(a, source.file.entries[entry].content, .observed_size_prefix, .{ .strict = true });
    defer ole.deinit();
    const chart = try ole.findExact("/OOXMLChartContents") orelse return error.MissingChartXML;
    const xml = ole.entries[chart].content;
    try checkXML(xml, kind);
    try std.testing.expectEqualSlices(u8, &expected_hash, &digest(xml));
    try std.testing.expectEqual(@as(?usize, null), try ole.findExact("/Contents"));
    const presentation = try ole.findExact("/\x02OlePres000") orelse return error.MissingChartPresentation;
    const p = ole.entries[presentation].content;
    try std.testing.expectEqual(@as(usize, 40 + png.len), p.len);
    try std.testing.expectEqualStrings("PNG\x00", p[4..8]);
    try std.testing.expectEqual(@as(u32, 64), std.mem.readInt(u32, p[28..32], .little));
    try std.testing.expectEqual(@as(u32, 64), std.mem.readInt(u32, p[32..36], .little));
    try std.testing.expectEqual(@as(u32, png.len), std.mem.readInt(u32, p[36..40], .little));
    try std.testing.expectEqualSlices(u8, png, p[40..]);
}
test "H5 line chart explicit standard profile preserves legacy bar XML bytes" {
    const old = try @import("../../hwpx/chart_create_xml.zig").create(a, data);
    defer a.free(old);
    const current = try profile.create(a, data, bar);
    defer a.free(current);
    try std.testing.expectEqualSlices(u8, old, current);
    const xml = try profile.create(a, data, line);
    defer a.free(xml);
    try checkXML(xml, line);
}
test "H5 line chart per type validation rejects singleton ragged and XY auxiliary data" {
    const singleton: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = &.{"Only"}, .series = &.{.{ .name = "One", .values = &.{"1"} }} };
    try profile.validate(singleton, bar);
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(singleton, line));
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(singleton, area));
    const ragged: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = data.categories, .series = &.{.{ .name = "Ragged", .values = &.{"1"} }} };
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(ragged, line));
    const xy: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = data.categories, .series = &.{.{ .name = "XY", .values = &.{ "1", "2", "3" }, .x_values = &.{ "4", "5", "6" } }} };
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(xy, line));
}
test "H5 line chart preview hash describes same typed XML with exact output cap" {
    const wire = try @import("create_preview.zig").writeFor(a, data, line, 1048576);
    defer a.free(wire);
    var parsed = try std.json.parseFromSlice(std.json.Value, a, wire, .{});
    defer parsed.deinit();
    const xml = try profile.create(a, data, line);
    defer a.free(xml);
    const hash = digest(xml);
    const values = parsed.value.object.get("xml_sha256").?.array.items;
    try std.testing.expectEqual(@as(usize, 32), values.len);
    for (hash, values) |byte, value| try std.testing.expectEqual(@as(i64, byte), value.integer);
    const exact = try @import("create_preview.zig").writeFor(a, data, line, wire.len);
    defer a.free(exact);
    try std.testing.expectEqualSlices(u8, wire, exact);
    try std.testing.expectError(error.LimitExceeded, @import("create_preview.zig").writeFor(a, data, line, wire.len - 1));
}
fn checkRoundTrip(kind: profile.Profile) !void {
    var f = try Fixture.open();
    defer f.deinit();
    const history = try History.create(a, f.session, .{});
    defer history.deinit();
    const request = try f.request(kind);
    try std.testing.expect(try history.applyBatch(f.session, &.{.{ .insert_chart = request }}));
    const saved = try f.session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try checkSaved(saved.bytes, request.rendered.source_xml_sha256, kind);
    var tmp = std.testing.tmpDir(.{});
    defer tmp.cleanup();
    try tmp.dir.writeFile(std.testing.io, .{ .sub_path = "own-line.hwp", .data = saved.bytes });
    const disk = try tmp.dir.readFileAlloc(std.testing.io, "own-line.hwp", a, .limited(64 * 1024 * 1024));
    defer a.free(disk);
    try checkSaved(disk, request.rendered.source_xml_sha256, kind);
    try std.testing.expectEqualSlices(u8, saved.bytes, disk);
    try std.testing.expect(try history.undo(f.session));
    const undo = try f.session.save(a, .{});
    defer a.free(undo.bytes);
    try std.testing.expectEqualSlices(u8, f.input, undo.bytes);
    try std.testing.expect(try history.redo(f.session));
    const redo = try f.session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redo.bytes);
    try std.testing.expectEqualSlices(u8, saved.bytes, redo.bytes);
}
test "H5 line chart and area preserve saved OOXML, fresh reopen and exact undo redo" {
    try std.testing.expectEqual(area, try profile.decode("spec24-registered-png-presentation-area-v1"));
    try checkRoundTrip(line);
    try checkRoundTrip(area);
}
fn refusesWithRedo(comptime wrong: enum { bar_hash, bar_profile, source }) !void {
    var f = try Fixture.open();
    defer f.deinit();
    const history = try History.create(a, f.session, .{});
    defer history.deinit();
    const valid = try f.request(line);
    try std.testing.expect(try history.applyBatch(f.session, &.{.{ .insert_chart = valid }}));
    const saved = try f.session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try std.testing.expect(try history.undo(f.session));
    var bad = try f.request(line);
    const text = try a.dupe(u8, f.expected);
    defer a.free(text);
    if (wrong == .bar_hash) {
        const xml = try profile.create(a, data, bar);
        defer a.free(xml);
        bad.rendered.source_xml_sha256 = digest(xml);
    } else if (wrong == .bar_profile) {
        bad.profile = bar;
    } else {
        text[0] ^= 1;
        bad.expected_text_utf16le = text;
    }
    try std.testing.expectError(if (wrong == .source) error.SourceBindingMismatch else error.StaleChartCreatePreview, history.applyBatch(f.session, &.{.{ .insert_chart = bad }}));
    const refused = try f.session.save(a, .{});
    defer a.free(refused.bytes);
    try std.testing.expectEqualSlices(u8, f.input, refused.bytes);
    try std.testing.expect(try history.redo(f.session));
    const redo = try f.session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redo.bytes);
    try std.testing.expectEqualSlices(u8, saved.bytes, redo.bytes);
}
test "H5 line chart wrong bar preview digest preserves valid redo and original bytes" {
    try refusesWithRedo(.bar_hash);
}
test "H5 line chart line PNG binding cannot be relabeled as bar profile" {
    try refusesWithRedo(.bar_profile);
}
test "H5 line chart stale source witness preserves valid redo and original bytes" {
    try refusesWithRedo(.source);
}
test "H5 line chart rejects payload dimensions inconsistent with actual PNG" {
    var f = try Fixture.open();
    defer f.deinit();
    var request = try f.request(line);
    request.rendered.pixel_width = 65;
    try std.testing.expectError(error.InvalidChartCreatePreviewPNG, @import("create_rendered_resources.zig").validateFor(a, data, line, request.rendered, .{}));
}
test "H5 line chart detached resource allocation preserves previous chart and uses distinct IDs" {
    var f = try Fixture.open();
    defer f.deinit();
    var source = try @import("../text_source.zig").Source.open(a, f.input);
    defer source.deinit();
    const info = try source.decodeDocInfo(a, 1048576);
    defer a.free(info);
    const single = @import("create_single_asset.zig");
    const request = try f.request(line);
    var first = try single.prepare(a, &source.file, .{}, info, source.header.version(), request, 1048576);
    defer first.deinit(a);
    var next = try single.prepare(a, &source.file, first.values, first.values.docinfo.?, source.header.version(), request, 1048576);
    defer next.deinit(a);
    try std.testing.expectEqual(@as(usize, 1), first.values.entries.len);
    try std.testing.expectEqual(@as(usize, 2), next.values.entries.len);
    try std.testing.expect(first.ordinal != next.ordinal);
    try std.testing.expect(first.values.entries[0].physical != next.values.entries[1].physical);
    try std.testing.expectEqualSlices(u8, first.values.entries[0].bytes, next.values.entries[0].bytes);
}
test "H5 line chart nonfinite numbers and invalid Unicode never reach serializer" {
    for ([_][]const u8{ "NaN", "Infinity", "-Infinity" }) |value| {
        const invalid: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = data.categories, .series = &.{.{ .name = "Invalid", .values = &.{ value, "0", "1" } }} };
        try std.testing.expectError(error.InvalidChartNumericValue, profile.validate(invalid, line));
    }
    const invalid_text: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = &.{ "\xff", "Valid" }, .series = &.{.{ .name = "Invalid text", .values = &.{ "0", "1" } }} };
    try std.testing.expectError(error.InvalidUtf8, profile.validate(invalid_text, line));
}

test "H5 line chart probe verifies scatter XY admission and saved history" {
    try std.testing.expectEqual(scatter, try profile.decode("spec24-registered-png-presentation-scatter-v1"));
    const series = scatter_data.series[0];
    var incomplete = series;
    incomplete.x_values = null;
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(.{ .categories = &.{}, .series = &.{incomplete} }, scatter));
    incomplete.x_values = &.{"-3"};
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(.{ .categories = &.{}, .series = &.{incomplete} }, scatter));
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(.{ .categories = &.{"1"}, .series = &.{series} }, scatter));
    try checkRoundTrip(scatter);
}

test "H5 line chart probe verifies bubble size admission and saved history" {
    try std.testing.expectEqual(bubble, try profile.decode("spec24-registered-png-presentation-bubble-v1"));
    var incomplete = bubble_data.series[0];
    incomplete.bubble_sizes = null;
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(.{ .categories = &.{}, .series = &.{incomplete} }, bubble));
    incomplete.bubble_sizes = &.{"2"};
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(.{ .categories = &.{}, .series = &.{incomplete} }, bubble));
    incomplete.bubble_sizes = &.{ "2", "-10", "25" };
    try std.testing.expectError(error.InvalidChartNumericValue, profile.validate(.{ .categories = &.{}, .series = &.{incomplete} }, bubble));
    try checkRoundTrip(bubble);
}
