//! Own generated data and raster. Transport/record tests, never GUI paint evidence.
const std = @import("std");
const a = std.testing.allocator;
const edit = @import("../edit/style_preservation.zig");
const History = @import("../edit/history_v2.zig").History;
const Request = @import("create_request.zig").Request;
const profile = @import("create_profile.zig");
const pie = profile.Profile.spec24_registered_png_presentation_pie_v1;
const pie_3d = profile.Profile.spec24_registered_png_presentation_pie_3d_v1;
const pie_of_pie = profile.Profile.spec24_registered_png_presentation_pie_of_pie_v1;
const bar_of_pie = profile.Profile.spec24_registered_png_presentation_bar_of_pie_v1;
const doughnut = profile.Profile.spec24_registered_png_presentation_doughnut_v1;
const bar = profile.Profile.spec24_registered_png_presentation_v1;
const png = @embedFile("test_fixtures/create-transport-bars-64.png");
const data: @import("../../hwpx/chart_create_data.zig").Data = .{
    .categories = &.{ "A", "B", "C" },
    .series = &.{.{ .name = "Parts", .values = &.{ "1", "2", "3" } }},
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
        const xml = try profile.create(a, data, kind);
        defer a.free(xml);
        return .{
            .target = .{ .section = 0, .binding = try f.session.historyTicket(), .anchor = .{ .host = .{ .original_node = (try f.session.paragraph(0, 0)).source_node.? }, .unit = 16 } },
            .expected_text_utf16le = f.expected,
            .box = .{ .width = 12000, .height = 12000 },
            .data = data,
            .rendered = .{ .source_xml_sha256 = digest(xml), .pixel_width = 64, .pixel_height = 64, .bytes = png },
            .profile = kind,
        };
    }
};
// Assertions inspect actual payload tokens/literals, never writer-produced expected XML.
fn checkXML(xml: []const u8) !void {
    try std.testing.expectEqualStrings(@embedFile("test_fixtures/own-pie-standard.xml"), xml);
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
    try std.testing.expectEqual(@as(usize, 1), display.values.plots.plots[0].series_nodes.len);
    try std.testing.expectEqual(@as(usize, 0), display.values.axes.items.len);
    try std.testing.expectEqual(@as(usize, 0), display.values.axis_links.len);
    if (kind == pie_3d) {
        const view = display.values.view_3d orelse return error.MissingTestCamera;
        try std.testing.expectEqual(@as(i32, 30), view.rotation_x.?.value.?);
        try std.testing.expectEqual(@as(u32, 0), view.rotation_y.?.value.?);
        try std.testing.expectEqual(@as(u32, 100), view.height_percent.?.value.?);
        try std.testing.expectEqual(@as(u32, 100), view.depth_percent.?.value.?);
        try std.testing.expectEqual(false, view.right_angle_axes.?.value.?);
        try std.testing.expectEqual(@as(u32, 30), view.perspective.?.value.?);
        try std.testing.expect(!view.unparsed_children);
        try std.testing.expect(display.values.plot_settings[0].first_slice_angle == null);
    } else if (kind == pie_of_pie or kind == bar_of_pie) {
        const settings = display.values.plot_settings[0];
        try std.testing.expect(display.values.view_3d == null);
        try std.testing.expect(settings.first_slice_angle == null);
        try std.testing.expectEqualStrings(@tagName(profile.chartProfile(kind).?.of_pie_type.?), @tagName(settings.of_pie_type.?.value.?));
        try std.testing.expectEqual(.auto, settings.split_type.?.value.?);
    } else {
        try std.testing.expect(display.values.view_3d == null);
        try std.testing.expectEqual(@as(u32, 0), display.values.plot_settings[0].first_slice_angle.?.value.?);
    }
    try std.testing.expect(display.values.plot_settings[0].direction == null);
    try std.testing.expect(display.values.plot_settings[0].grouping == null);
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
    if (kind == pie) {
        try checkXML(xml);
    } else if (kind == pie_3d) {
        for ([_][]const u8{ "<c:pie3DChart>", "<c:varyColors val=\"1\"/>", "<c:ser>", "<c:rotX val=\"30\"/>", "<c:perspective val=\"30\"/>" }) |token|
            try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, token));
        for ([_][]const u8{ "<c:firstSliceAng", "<c:axId", "<c:catAx", "<c:valAx", "<c:serAx", "<c:ofPieChart" }) |token|
            try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, xml, token));
    } else if (kind == pie_of_pie or kind == bar_of_pie) {
        const expected_type = if (kind == pie_of_pie) "<c:ofPieType val=\"pie\"/>" else "<c:ofPieType val=\"bar\"/>";
        for ([_][]const u8{ "<c:ofPieChart>", expected_type, "<c:splitType val=\"auto\"/>", "<c:ser>" }) |token|
            try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, token));
        for ([_][]const u8{ "<c:axId", "<c:catAx", "<c:valAx", "<c:view3D", "<c:firstSliceAng", "<c:splitPos", "<c:custSplit", "<c:secondPieSize" }) |token|
            try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, xml, token));
    } else {
        try std.testing.expectEqualStrings(@embedFile("test_fixtures/own-doughnut-standard.xml"), xml);
    }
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
test "H5 pie chart explicit profile preserves three earlier profiles and canonical axis-free XML" {
    try std.testing.expectEqual(@as(u32, 21), profile.version);
    try std.testing.expectEqual(pie, try profile.decode("spec24-registered-png-presentation-pie-v1"));
    const earlier = [_]profile.Profile{ bar, .spec24_registered_png_presentation_line_v1, .spec24_registered_png_presentation_horizontal_bar_v1 };
    const mappings = [_]?@import("../../hwpx/chart_create_profile.zig").Profile{ null, .{ .kind = .lineChart, .grouping = .standard }, .{ .kind = .barChart, .bar_direction = .bar, .grouping = .clustered } };
    for (earlier, mappings) |p, mapping| {
        const actual = try profile.create(a, data, p);
        defer a.free(actual);
        const expected = try @import("../../hwpx/chart_create_xml.zig").createFor(a, data, mapping);
        defer a.free(expected);
        try std.testing.expectEqualSlices(u8, expected, actual);
    }
    const xml = try profile.create(a, data, pie);
    defer a.free(xml);
    try checkXML(xml);
}

test "H5 pie chart per type validation allows singleton and rejects ragged and XY auxiliary data" {
    const singleton: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = &.{"Only"}, .series = &.{.{ .name = "One", .values = &.{"1"} }} };
    try profile.validate(singleton, bar);
    try profile.validate(singleton, pie);
    try profile.validate(singleton, doughnut);
    try std.testing.expectEqual(doughnut, try profile.decode("spec24-registered-png-presentation-doughnut-v1"));
    const series = singleton.series[0];
    const rings: @TypeOf(data) = .{ .categories = singleton.categories, .series = &.{ series, series } };
    try profile.validate(rings, doughnut);
    for ([_]profile.Profile{ pie, pie_3d, pie_of_pie, bar_of_pie }) |kind|
        try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(rings, kind));
    try std.testing.expectError(error.EmptyPieMagnitude, profile.validate(.{ .categories = singleton.categories, .series = &.{ series, .{ .name = "Empty", .values = &.{"0"} } } }, doughnut));
    try std.testing.expectError(error.UnrepresentablePieShare, profile.validate(.{ .categories = data.categories, .series = &.{ data.series[0], .{ .name = "Tiny", .values = &.{ "1", "1e-100", "1" } } } }, doughnut));
    try std.testing.expectError(error.InvalidChartNumericValue, profile.validate(.{ .categories = singleton.categories, .series = &.{.{ .name = "Negative", .values = &.{"-1"} }} }, doughnut));
    const ragged: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = data.categories, .series = &.{.{ .name = "Ragged", .values = &.{"1"} }} };
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(ragged, pie));
    const xy: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = data.categories, .series = &.{.{ .name = "XY", .values = &.{ "1", "2", "3" }, .x_values = &.{ "4", "5", "6" } }} };
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(xy, pie));
}
test "H5 pie chart preview hash describes same typed XML with exact output cap" {
    const wire = try @import("create_preview.zig").writeFor(a, data, pie, 1048576);
    defer a.free(wire);
    var parsed = try std.json.parseFromSlice(std.json.Value, a, wire, .{});
    defer parsed.deinit();
    const xml = try profile.create(a, data, pie);
    defer a.free(xml);
    const native_data = parsed.value.object.get("data").?;
    try std.testing.expectEqual(@as(usize, 0), native_data.object.get("axes").?.array.items.len);
    try std.testing.expectEqual(@as(usize, 0), native_data.object.get("axis_links").?.array.items.len);
    try std.testing.expect(native_data.object.get("view_3d").? == .null);
    const hash = digest(xml);
    const values = parsed.value.object.get("xml_sha256").?.array.items;
    try std.testing.expectEqual(@as(usize, 32), values.len);
    for (hash, values) |byte, value| try std.testing.expectEqual(@as(i64, byte), value.integer);
    const exact = try @import("create_preview.zig").writeFor(a, data, pie, wire.len);
    defer a.free(exact);
    try std.testing.expectEqualSlices(u8, wire, exact);
    try std.testing.expectError(error.LimitExceeded, @import("create_preview.zig").writeFor(a, data, pie, wire.len - 1));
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
    try tmp.dir.writeFile(std.testing.io, .{ .sub_path = "own-pie.hwp", .data = saved.bytes });
    const disk = try tmp.dir.readFileAlloc(std.testing.io, "own-pie.hwp", a, .limited(64 * 1024 * 1024));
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
test "H5 pie chart and doughnut saved OOXML preserve fresh disk reopen and exact undo redo" {
    try checkRoundTrip(pie);
    try checkRoundTrip(doughnut);
}
fn refusesWithRedo(comptime wrong: enum { bar_hash, bar_profile, source }) !void {
    var f = try Fixture.open();
    defer f.deinit();
    const history = try History.create(a, f.session, .{});
    defer history.deinit();
    const valid = try f.request(pie);
    try std.testing.expect(try history.applyBatch(f.session, &.{.{ .insert_chart = valid }}));
    const saved = try f.session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try std.testing.expect(try history.undo(f.session));
    var bad = try f.request(pie);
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
test "H5 pie chart wrong bar preview digest preserves valid redo and original bytes" {
    try refusesWithRedo(.bar_hash);
}
test "H5 pie chart pie PNG binding cannot be relabeled as column profile" {
    try refusesWithRedo(.bar_profile);
}
test "H5 pie chart stale source witness preserves valid redo and original bytes" {
    try refusesWithRedo(.source);
}
test "H5 pie chart rejects payload dimensions inconsistent with actual PNG" {
    var f = try Fixture.open();
    defer f.deinit();
    var request = try f.request(pie);
    request.rendered.pixel_width = 65;
    try std.testing.expectError(error.InvalidChartCreatePreviewPNG, @import("create_rendered_resources.zig").validateFor(a, data, pie, request.rendered, .{}));
}
test "H5 pie chart detached resource allocation preserves previous chart and uses distinct IDs" {
    var f = try Fixture.open();
    defer f.deinit();
    var source = try @import("../text_source.zig").Source.open(a, f.input);
    defer source.deinit();
    const info = try source.decodeDocInfo(a, 1048576);
    defer a.free(info);
    const single = @import("create_single_asset.zig");
    const request = try f.request(pie);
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
test "H5 pie chart nonfinite numbers and invalid Unicode never reach serializer" {
    for ([_][]const u8{ "NaN", "Infinity", "-Infinity" }) |value| {
        const invalid: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = data.categories, .series = &.{.{ .name = "Invalid", .values = &.{ value, "0", "1" } }} };
        try std.testing.expectError(error.InvalidChartNumericValue, profile.validate(invalid, pie));
    }
    const invalid_text: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = &.{ "\xff", "Valid" }, .series = &.{.{ .name = "Invalid text", .values = &.{ "0", "1" } }} };
    try std.testing.expectError(error.InvalidUtf8, profile.validate(invalid_text, pie));
}

fn previewAllocationCase(allocator: std.mem.Allocator) !void {
    const small: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = &.{ "A", "B" }, .series = &.{.{ .name = "Parts", .values = &.{ "1", "2" } }} };
    const xml = try profile.create(allocator, small, pie);
    defer allocator.free(xml);
    const preview = try @import("create_preview.zig").writeFor(allocator, small, pie, 1048576);
    defer allocator.free(preview);
    try std.testing.expect(std.mem.indexOf(u8, xml, "<c:pieChart>") != null);
}
test "H5 pie chart exhaustive checked source and preview allocation failures" {
    try @import("../../testing/allocation_failures.zig").check(previewAllocationCase, .{});
}
test "H5 pie chart retained click field nested host refuses without changing source" {
    const retained = @import("../edit/click_retained_fixture.zig");
    const raw = try retained.bytes(a);
    defer a.free(raw);
    const before = try a.dupe(u8, raw);
    defer a.free(before);
    var document = try @import("../model_projection.zig").fromDecodedSections(a, retained.version, &.{raw});
    defer document.deinit(a);
    var f = try Fixture.open();
    defer f.deinit();
    var request = try f.request(pie);
    const paragraph = document.sections[0].paragraphs[1];
    request.target.anchor = .{ .host = .{ .original_node = paragraph.source_node.? }, .unit = 8 };
    const expected = try @import("../edit/plain_text_content.zig").textBytes(a, paragraph);
    defer a.free(expected);
    request.expected_text_utf16le = expected;
    const Tables = @import("../edit/created_table_values.zig").Values;
    try std.testing.expectError(error.UnsupportedChartHost, @import("create_session.zig").prepare(a, &.{raw}, &document, &[_]Tables{.{}}, .{}, retained.version, request, 1, .{
        .paragraphs = .{ .char_shapes = 1, .para_shapes = 1, .styles = 1 },
        .border_count = 1,
    }, .{ .max_cells = 16, .max_bytes = 1048576 }));
    try std.testing.expectEqualSlices(u8, before, raw);
}

// Use local Series storage in each test: never return pointers to temporary literals.
test "H5 pie chart exact negative and all-zero values refuse before serializer" {
    for ([_][]const u8{ "-1", "-1e-5000", "-5e-324" }) |negative| {
        const invalid: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = data.categories, .series = &.{.{ .name = "Parts", .values = &.{ negative, "1", "2" } }} };
        try std.testing.expectError(error.InvalidChartNumericValue, profile.validate(invalid, pie));
    }
    const zero: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = data.categories, .series = &.{.{ .name = "Parts", .values = &.{ "0", "-0", "0e-5000" } }} };
    try std.testing.expectError(error.EmptyPieMagnitude, profile.validate(zero, pie));
}
test "H5 pie chart positive decimal underflow and lost fraction or angle refuse without zero coercion" {
    for ([_][3][]const u8{ .{ "1e-5000", "1", "2" }, .{ "1e308", "1e-308", "1" }, .{ "1", "1e-20", "1" } }) |values| {
        const invalid: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = data.categories, .series = &.{.{ .name = "Parts", .values = &values }} };
        try std.testing.expectError(error.UnrepresentablePieShare, profile.validate(invalid, pie));
    }
}
test "H5 pie chart renderable fractions zero and signed zero preserve lexical source" {
    for ([_][3][]const u8{ .{ "1", "2", "3" }, .{ "1", "0", "-0e-5000" }, .{ "1e308", "1e308", "0" }, .{ "1e-300", "2e-300", "3e-300" }, .{ "0.5", "1.5", "2.0" } }) |values| {
        const valid: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = data.categories, .series = &.{.{ .name = "Parts", .values = &values }} };
        const xml = try profile.create(a, valid, pie);
        defer a.free(xml);
        for (values) |value| {
            const token = try std.fmt.allocPrint(a, "<c:v>{s}</c:v>", .{value});
            defer a.free(token);
            try std.testing.expect(std.mem.indexOf(u8, xml, token) != null);
        }
    }
}
test "H5 pie chart refuses multiple series and all irrelevant auxiliary fields" {
    const multiple: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = data.categories, .series = &.{ data.series[0], data.series[0] } };
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(multiple, pie));
    for ([_]u8{ 0, 1, 2 }) |field| {
        var series = data.series[0];
        if (field == 0) series.x_values = &.{ "1", "2", "3" };
        if (field == 1) series.bubble_sizes = &.{ "1", "2", "3" };
        if (field == 2) series.stock_role = .close;
        const invalid: @import("../../hwpx/chart_create_data.zig").Data = .{ .categories = data.categories, .series = &.{series} };
        try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(invalid, pie));
    }
}

test "H5 pie chart 3D profile preserves exact shared camera and axis-free saved history" {
    try std.testing.expectEqual(pie_3d, try profile.decode("spec24-registered-png-presentation-pie-3d-v1"));
    const preview = try @import("create_preview.zig").writeFor(a, data, pie_3d, 1048576);
    defer a.free(preview);
    const parsed = try std.json.parseFromSlice(std.json.Value, a, preview, .{});
    defer parsed.deinit();
    const values = parsed.value.object.get("data").?.object;
    try std.testing.expectEqualStrings("pie3DChart", values.get("plots").?.array.items[0].object.get("kind").?.string);
    try std.testing.expectEqual(@as(usize, 0), values.get("axes").?.array.items.len);
    try std.testing.expectEqual(@as(i64, 30), values.get("view_3d").?.object.get("perspective").?.object.get("value").?.integer);
    try checkRoundTrip(pie_3d);
}

test "H5 pie chart 3D admits exactly one positive circular series with optional zero slices" {
    const Data = @import("../../hwpx/chart_create_data.zig").Data;
    const zero: Data = .{ .categories = data.categories, .series = &.{.{ .name = "Only", .values = &.{ "0", "-0", "0" } }} };
    const negative: Data = .{ .categories = data.categories, .series = &.{.{ .name = "Only", .values = &.{ "0", "-1e-5000", "2" } }} };
    const tiny: Data = .{ .categories = data.categories, .series = &.{.{ .name = "Only", .values = &.{ "1", "1e-5000", "2" } }} };
    const mixed: Data = .{ .categories = data.categories, .series = &.{.{ .name = "Only", .values = &.{ "1", "-0", "0" } }} };
    try profile.validate(mixed, pie_3d);
    try std.testing.expectError(error.EmptyPieMagnitude, profile.validate(zero, pie_3d));
    try std.testing.expectError(error.InvalidChartNumericValue, profile.validate(negative, pie_3d));
    try std.testing.expectError(error.UnrepresentablePieShare, profile.validate(tiny, pie_3d));
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(.{ .categories = data.categories, .series = &.{ data.series[0], data.series[0] } }, pie_3d));
}

test "H5 pie chart automatic split pie and bar profiles save canonical axis-free XML and round trip history" {
    try std.testing.expectEqual(pie_of_pie, try profile.decode("spec24-registered-png-presentation-pie-of-pie-v1"));
    try std.testing.expectEqual(bar_of_pie, try profile.decode("spec24-registered-png-presentation-bar-of-pie-v1"));
    try checkRoundTrip(pie_of_pie);
    try checkRoundTrip(bar_of_pie);
}

test "H5 pie chart automatic split circular admission checks primary and secondary independently" {
    const Data = @import("../../hwpx/chart_create_data.zig").Data;
    for ([_]profile.Profile{ pie_of_pie, bar_of_pie }) |kind| {
        for ([_][]const []const u8{
            &.{ "1", "2" },
            &.{ "0", "1" },
            &.{ "1", "0", "-0" },
            &.{ "0", "1", "1" },
            &.{ "1", "1e-16", "1e-16" },
            &.{ "1e308", "1e308", "1e308" },
        }) |values| {
            const input: Data = .{ .categories = data.categories[0..values.len], .series = &.{.{ .name = "Parts", .values = values }} };
            try profile.validate(input, kind);
        }
        const cases = .{
            .{ &.{"1"}, error.InvalidChartCreateShape },
            .{ &.{ "0", "0" }, error.EmptyPieMagnitude },
            .{ &.{ "1", "-1e-5000" }, error.InvalidChartNumericValue },
            .{ &.{ "1", "1e309" }, error.InvalidChartNumericValue },
            .{ &.{ "1", "1e-5000" }, error.UnrepresentablePieShare },
            .{ &.{ "1", "1e-17", "0" }, error.UnrepresentablePieShare },
            .{ &.{ "0", "1", "1e-17" }, error.UnrepresentablePieShare },
            .{ &.{ "1e-17", "1", "0" }, error.UnrepresentablePieShare },
        };
        inline for (cases) |case| {
            const input: Data = .{ .categories = data.categories[0..case[0].len], .series = &.{.{ .name = "Parts", .values = case[0] }} };
            try std.testing.expectError(case[1], profile.validate(input, kind));
        }
        try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(.{ .categories = data.categories, .series = &.{ data.series[0], data.series[0] } }, kind));
    }
}
