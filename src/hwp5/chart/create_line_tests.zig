//! Own generated data and raster. Transport/record tests, never GUI paint evidence.
const std = @import("std");
const a = std.testing.allocator;
const edit = @import("../edit/style_preservation.zig");
const History = @import("../edit/history_v2.zig").History;
const Request = @import("create_request.zig").Request;
const profile = @import("create_profile.zig");
const line = profile.Profile.spec24_registered_png_presentation_line_v1;
const bubble = profile.Profile.spec24_registered_png_presentation_bubble_v1;
const stock_hlc = profile.Profile.spec24_registered_png_presentation_stock_hlc_v1;
const stock_ohlc = profile.Profile.spec24_registered_png_presentation_stock_ohlc_v1;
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
const radar_fixture = @import("create_test_fixture.zig");
const ChartData = @import("../../hwpx/chart_create_data.zig").Data;
const stock_series = [_]@import("../../hwpx/chart_create_data.zig").Series{
    .{ .name = "Open", .values = &.{ "2.25", "8.5" }, .stock_role = .open },
    .{ .name = "High", .values = &.{ "4.5", "9" }, .stock_role = .high },
    .{ .name = "Low", .values = &.{ "1.5", "7" }, .stock_role = .low },
    .{ .name = "Close", .values = &.{ "3.75", "7.25" }, .stock_role = .close },
};
const stock_hlc_data: ChartData = .{ .categories = &.{ "Day 1", "Day 2" }, .series = stock_series[1..] };
const stock_ohlc_data: ChartData = .{ .categories = stock_hlc_data.categories, .series = &stock_series };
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
        const chart_kind = if (profile.chartProfile(kind)) |typed| typed.kind else .barChart;
        const payload = switch (kind) {
            bubble => bubble_data,
            stock_hlc => stock_hlc_data,
            stock_ohlc => stock_ohlc_data,
            else => if (chart_kind == .scatterChart) scatter_data else data,
        };
        return f.requestWithData(kind, payload);
    }
    fn requestWithData(f: Fixture, kind: profile.Profile, payload: ChartData) !Request {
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
    const typed = profile.chartProfile(kind).?;
    const grouping = switch (typed.grouping orelse .standard) {
        .standard => "<c:grouping val=\"standard\"/>",
        .clustered => "<c:grouping val=\"clustered\"/>",
        .stacked => "<c:grouping val=\"stacked\"/>",
        .percentStacked => "<c:grouping val=\"percentStacked\"/>",
    };
    if (typed.kind == .barChart and (typed.grouping == .stacked or typed.grouping == .percentStacked)) {
        const vertical = typed.bar_direction == .col;
        for ([_][]const u8{
            "<c:barChart>",
            if (vertical) "<c:barDir val=\"col\"/>" else "<c:barDir val=\"bar\"/>",
            grouping,
            "<c:gapWidth val=\"150\"/>",
            "<c:overlap val=\"100\"/>",
            if (vertical) "<c:axPos val=\"b\"/>" else "<c:axPos val=\"l\"/>",
            "<c:catAx>",
            "<c:valAx>",
            "<c:v>-0</c:v>",
        }) |token| try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, token));
        for ([_][]const u8{ "<c:view3D", "<c:serAx" }) |token|
            try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, xml, token));
        return;
    }
    if (typed.wireframe) |wireframe| {
        for ([_][]const u8{
            if (typed.kind == .surfaceChart) "<c:surfaceChart>" else "<c:surface3DChart>",
            if (wireframe) "<c:wireframe val=\"1\"/>" else "<c:wireframe val=\"0\"/>",
            "<c:catAx>",
            "<c:valAx>",
            "<c:serAx>",
            "<c:v>-0</c:v>",
        }) |token| try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, token));
        const camera = "<c:view3D><c:rotX val=\"15\"/><c:hPercent val=\"100\"/><c:rotY val=\"20\"/><c:depthPercent val=\"100\"/><c:rAngAx val=\"1\"/></c:view3D>";
        try std.testing.expectEqual(@as(usize, @intFromBool(typed.kind == .surface3DChart)), std.mem.count(u8, xml, camera));
        try std.testing.expectEqual(@as(usize, @intFromBool(typed.kind == .surface3DChart)), std.mem.count(u8, xml, "<c:view3D>"));
        for ([_][]const u8{ "<c:gapDepth", "<c:bandFmts", "<c:shape" }) |token|
            try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, xml, token));
        for ([_][]const u8{ "<c:axId val=\"1\"/>", "<c:axId val=\"2\"/>", "<c:axId val=\"3\"/>" }) |token|
            try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, xml, token));
        return;
    }
    if (typed.kind == .line3DChart or typed.kind == .area3DChart) {
        for ([_][]const u8{
            if (typed.kind == .line3DChart) "<c:line3DChart>" else "<c:area3DChart>",
            grouping,
            "<c:gapDepth val=\"150\"/>",
            "<c:view3D><c:rotX val=\"15\"/><c:hPercent val=\"100\"/><c:rotY val=\"20\"/><c:depthPercent val=\"100\"/><c:rAngAx val=\"1\"/></c:view3D>",
            "<c:catAx>",
            "<c:valAx>",
            "<c:serAx>",
        }) |token| try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, token));
        for ([_][]const u8{ "<c:axId val=\"1\"/>", "<c:axId val=\"2\"/>", "<c:axId val=\"3\"/>" }) |token|
            try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, xml, token));
        for ([_][]const u8{ "<c:shape", "<c:barDir", "<c:marker", "<c:smooth" }) |token|
            try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, xml, token));
        return;
    }
    if (typed.kind == .bar3DChart) {
        const horizontal = typed.bar_direction == .bar;
        for ([_][]const u8{
            "<c:bar3DChart>",                                                         grouping,                    "<c:shape val=\"box\"/>",        "<c:gapDepth val=\"150\"/>",
            "<c:catAx>",                                                              "<c:valAx>",                 "<c:serAx>",                     "<c:rotX val=\"15\"/>",
            "<c:rotY val=\"20\"/>",                                                   "<c:hPercent val=\"100\"/>", "<c:depthPercent val=\"100\"/>", "<c:rAngAx val=\"1\"/>",
            if (horizontal) "<c:barDir val=\"bar\"/>" else "<c:barDir val=\"col\"/>",
        }) |token| try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, token));
        try std.testing.expect(std.mem.indexOf(u8, xml, "<c:overlap") == null);
        try std.testing.expect(std.mem.indexOf(u8, xml, "<c:perspective") == null);
        return;
    }
    if (profile.chartProfile(kind).?.radar_style) |style| {
        const token = try std.fmt.allocPrint(a, "<c:radarStyle val=\"{s}\"/>", .{@tagName(style)});
        defer a.free(token);
        for ([_][]const u8{ "<c:radarChart>", token, "<c:catAx>", "<c:valAx>" }) |tag|
            try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, tag));
        try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, xml, "<c:ser>"));
        try std.testing.expectEqual(@as(usize, if (style == .marker) 2 else 0), std.mem.count(u8, xml, "<c:symbol val=\"circle\"/>"));
        return;
    }
    if (kind == stock_hlc or kind == stock_ohlc) {
        const series = if (kind == stock_hlc) stock_hlc_data.series else stock_ohlc_data.series;
        try std.testing.expectEqual(series.len, std.mem.count(u8, xml, "<c:ser>"));
        for ([_][]const u8{ "<c:stockChart>", "<c:hiLowLines/>", "<c:catAx>", "<c:valAx>" }) |token|
            try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, token));
        try std.testing.expectEqual(@as(usize, @intFromBool(kind == stock_ohlc)), std.mem.count(u8, xml, "<c:upDownBars>"));
        var offset: usize = 0;
        for (series) |row| {
            const title = try std.fmt.allocPrint(a, "<c:v>{s}</c:v>", .{row.name});
            defer a.free(title);
            const start = std.mem.indexOfPos(u8, xml, offset, "<c:ser>") orelse return error.MissingStockSeries;
            const end = std.mem.indexOfPos(u8, xml, start, "</c:ser>") orelse return error.MissingStockSeries;
            const body = xml[start..end];
            try std.testing.expect(std.mem.indexOf(u8, body, title) != null);
            for (row.values) |literal| {
                const token = try std.fmt.allocPrint(a, "<c:v>{s}</c:v>", .{literal});
                defer a.free(token);
                try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, body, token));
            }
            offset = end;
        }
        return;
    }
    if (kind == bubble) {
        for ([_][]const u8{ "<c:bubbleChart>", "<c:bubble3D val=\"0\"/>", "<c:bubbleScale val=\"100\"/>", "<c:showNegBubbles val=\"0\"/>", "<c:sizeRepresents val=\"area\"/>", "<c:v>12.5</c:v>", "<c:crossAx val=\"1\"/>", "<c:crossAx val=\"2\"/>" }) |token|
            try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, token));
        for ([_][]const u8{ "<c:ser>", "<c:xVal>", "<c:yVal>", "<c:bubbleSize>", "<c:valAx>" }) |token|
            try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, xml, token));
        try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, xml, "<c:catAx>"));
        return;
    }
    if (profile.chartProfile(kind).?.scatter_style) |style| {
        const scatter_style = try std.fmt.allocPrint(a, "<c:scatterStyle val=\"{s}\"/>", .{@tagName(style)});
        defer a.free(scatter_style);
        try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, scatter_style));
        for ([_][]const u8{ "<c:scatterChart>", "<c:v>-3</c:v>", "<c:v>4.25</c:v>", "<c:v>-10</c:v>", "<c:crossAx val=\"1\"/>", "<c:crossAx val=\"2\"/>" }) |token|
            try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, token));
        const marker = if (style == .marker or style == .lineMarker or style == .smoothMarker) "<c:symbol val=\"circle\"/>" else "<c:symbol val=\"none\"/>";
        const smooth = if (style == .smooth or style == .smoothMarker) "<c:smooth val=\"1\"/>" else "<c:smooth val=\"0\"/>";
        for ([_][]const u8{ "<c:ser>", "<c:xVal>", "<c:yVal>", "<c:valAx>", marker, smooth }) |token|
            try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, xml, token));
        try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, xml, "<c:catAx>"));
        return;
    }
    try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, if (typed.kind == .areaChart) "<c:areaChart>" else "<c:lineChart>"));
    try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, xml, "<c:barChart>"));
    try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, xml, "<c:view3D>"));
    try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, grouping));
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
    const grouping = profile.chartProfile(kind).?.grouping;
    if (grouping == .stacked or grouping == .percentStacked) {
        const typed = profile.chartProfile(kind).?;
        const vertical = typed.bar_direction != .bar;
        const Position = @import("../../hwpx/chart_axis_values.zig").Position;
        try std.testing.expectEqual(if (vertical) Position.b else Position.l, display.values.axes.items[0].position.?.value.?);
        try std.testing.expectEqual(if (vertical) Position.l else Position.b, display.values.axes.items[1].position.?.value.?);
    }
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
    // SHA-256 of the 2D fixture XML on a567281d7.
    if (kind == line or kind == area) {
        const expected = if (kind == line)
            "bd22e3c514c96e433e4d3c16778ba2bba3f1dd0e0133c388d95aac28e227cea8"
        else
            "a64eb2e16bbae7a80bdcbe0793371583683614936b0e4fc7092a13ef9b4b9c30";
        try std.testing.expectEqualStrings(expected, &std.fmt.bytesToHex(digest(xml), .lower));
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
    try checkRoundTripWithData(kind, null);
}
fn checkRoundTripWithData(kind: profile.Profile, payload: ?ChartData) !void {
    var f = try Fixture.open();
    defer f.deinit();
    const history = try History.create(a, f.session, .{});
    defer history.deinit();
    const request = if (payload) |provided| try f.requestWithData(kind, provided) else try f.request(kind);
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

test "H5 line chart probe verifies HLC and OHLC native stock preview and saved history" {
    try std.testing.expectEqual(@as(u32, 21), profile.version);
    for ([_]profile.Profile{ stock_hlc, stock_ohlc }, [_][]const u8{
        "spec24-registered-png-presentation-stock-hlc-v1",
        "spec24-registered-png-presentation-stock-ohlc-v1",
    }) |kind, wire_profile| {
        try std.testing.expectEqual(kind, try profile.decode(wire_profile));
        var f = try Fixture.open();
        defer f.deinit();
        const request = try f.request(kind);
        const preview = try @import("create_preview.zig").writeFor(a, request.data, kind, 1048576);
        defer a.free(preview);
        const parsed = try std.json.parseFromSlice(std.json.Value, a, preview, .{});
        defer parsed.deinit();
        const root = parsed.value.object;
        try std.testing.expect(!root.get("executionAuthority").?.bool);
        const values = root.get("data").?.object;
        const plot = values.get("plots").?.array.items[0].object;
        try std.testing.expectEqualStrings("stockChart", plot.get("kind").?.string);
        try std.testing.expectEqual(request.data.series.len, plot.get("series_nodes").?.array.items.len);
        for (request.rendered.source_xml_sha256, root.get("xml_sha256").?.array.items) |byte, value|
            try std.testing.expectEqual(@as(i64, byte), value.integer);
        try checkRoundTrip(kind);
    }
}

test "H5 line chart probe verifies Native stock wire roles, shapes and exact decimal bounds" {
    // The caret ABI decodes the same shared Data type for preview and commit.
    const parsed = try std.json.parseFromSlice(ChartData, a,
        \\{"categories":["Day"],"series":[
        \\{"name":"High","values":["9.0000000000000000001"],"stock_role":"high"},
        \\{"name":"Low","values":["8"],"stock_role":"low"},
        \\{"name":"Close","values":["9.0000000000000000001"],"stock_role":"close"}]}
    , .{ .ignore_unknown_fields = false, .duplicate_field_behavior = .@"error" });
    defer parsed.deinit();
    try profile.validate(parsed.value, stock_hlc);
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(parsed.value, stock_ohlc));
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(stock_ohlc_data, stock_hlc));
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(stock_hlc_data, bar));
    const ValidSeries = @import("../../hwpx/chart_create_data.zig").Series;
    var rows: [3]ValidSeries = parsed.value.series[0..3].*;
    rows[2].values = &.{"9.0000000000000000002"};
    try std.testing.expectError(error.InvalidChartStockValues, profile.validate(.{ .categories = parsed.value.categories, .series = &rows }, stock_hlc));
    rows[2].values = parsed.value.series[2].values;
    rows[2].stock_role = null;
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(.{ .categories = parsed.value.categories, .series = &rows }, stock_hlc));
    rows = parsed.value.series[0..3].*;
    std.mem.swap(ValidSeries, &rows[0], &rows[1]);
    try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(.{ .categories = parsed.value.categories, .series = &rows }, stock_hlc));
    var ohlc = stock_series;
    ohlc[0].values = &.{ "2.25", "6.99" };
    try std.testing.expectError(error.InvalidChartStockValues, profile.validate(.{ .categories = stock_ohlc_data.categories, .series = &ohlc }, stock_ohlc));
}

test "H5 line chart probe creates and saves the four explicit scatter styles" {
    const singleton: ChartData = .{ .categories = &.{}, .series = &.{ scatter_data.series[0], .{
        .name = "Single",
        .x_values = &.{"4"},
        .values = &.{"2"},
    } } };
    try profile.validate(singleton, scatter);
    const names = [_][]const u8{
        "spec24-registered-png-presentation-scatter-line-v1",
        "spec24-registered-png-presentation-scatter-line-marker-v1",
        "spec24-registered-png-presentation-scatter-smooth-v1",
        "spec24-registered-png-presentation-scatter-smooth-marker-v1",
    };
    const Style = @import("../../hwpx/chart_create_profile.zig").ScatterStyle;
    for (names, [_]Style{ .line, .lineMarker, .smooth, .smoothMarker }) |wire_name, style| {
        const kind = try profile.decode(wire_name);
        try std.testing.expectEqual(style, profile.chartProfile(kind).?.scatter_style.?);
        if (style == .line or style == .smooth) {
            try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(singleton, kind));
        } else {
            try profile.validate(singleton, kind);
        }
        const preview = try @import("create_preview.zig").writeFor(a, scatter_data, kind, 1048576);
        defer a.free(preview);
        const parsed = try std.json.parseFromSlice(std.json.Value, a, preview, .{});
        defer parsed.deinit();
        const plot = parsed.value.object.get("data").?.object.get("plot_settings").?.array.items[0].object;
        try std.testing.expectEqualStrings(@tagName(style), plot.get("scatter_style").?.object.get("value").?.string);
        try checkRoundTrip(kind);
    }
}

test "H5 line chart probe creates radar styles at 3 12 and 13 categories and refuses two" {
    const styles = [_]@import("../../hwpx/chart_create_profile.zig").RadarStyle{ .standard, .marker, .filled };
    for (styles) |style| {
        const wire_name = try std.fmt.allocPrint(a, "spec24-registered-png-presentation-radar-{s}-v1", .{@tagName(style)});
        defer a.free(wire_name);
        const kind = try profile.decode(wire_name);
        try std.testing.expectEqual(style, profile.chartProfile(kind).?.radar_style.?);
        const short = radar_fixture.radarSeries(2);
        try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(.{ .categories = radar_fixture.radar_categories[0..2], .series = &short }, kind));
        for ([_]usize{ 3, 12, 13 }) |count| {
            const series = radar_fixture.radarSeries(count);
            const payload: ChartData = .{ .categories = radar_fixture.radar_categories[0..count], .series = &series };
            const preview = try @import("create_preview.zig").writeFor(a, payload, kind, 1048576);
            defer a.free(preview);
            const parsed = try std.json.parseFromSlice(std.json.Value, a, preview, .{});
            defer parsed.deinit();
            const values = parsed.value.object.get("data").?.object;
            const settings = values.get("plot_settings").?.array.items[0].object;
            try std.testing.expectEqualStrings(@tagName(style), settings.get("radar_style").?.object.get("value").?.string);
            try std.testing.expect(!settings.get("family_unparsed_children").?.bool);
            try std.testing.expectEqual(count * 4, values.get("bindings").?.array.items.len);
            try checkRoundTripWithData(kind, payload);
        }
    }
}

test "H5 line chart probe creates clustered 3D columns and bars including all-zero data" {
    const names = [_][]const u8{ "spec24-registered-png-presentation-column-3d-v1", "spec24-registered-png-presentation-bar-3d-v1" };
    const directions = [_]@import("../../hwpx/chart_create_profile.zig").Direction{ .col, .bar };
    const zeros: ChartData = .{ .categories = &.{"Zero"}, .series = &.{.{ .name = "Only", .values = &.{"0"} }} };
    for (names, directions) |name, direction| {
        const kind = try profile.decode(name);
        try std.testing.expectEqual(direction, profile.chartProfile(kind).?.bar_direction.?);
        const preview = try @import("create_preview.zig").writeFor(a, zeros, kind, 1048576);
        defer a.free(preview);
        const parsed = try std.json.parseFromSlice(std.json.Value, a, preview, .{});
        defer parsed.deinit();
        const values = parsed.value.object.get("data").?.object;
        const settings = values.get("plot_settings").?.array.items[0].object;
        const camera = values.get("view_3d").?.object;
        try std.testing.expect(camera.get("right_angle_axes").?.object.get("value").?.bool);
        try std.testing.expectEqualStrings(@tagName(direction), settings.get("direction").?.object.get("value").?.string);
        const axes = values.get("axes").?.array.items;
        try std.testing.expectEqual(@as(usize, 3), axes.len);
        try std.testing.expectEqualStrings(if (direction == .bar) "l" else "b", axes[0].object.get("position").?.object.get("value").?.string);
        try std.testing.expectEqualStrings(if (direction == .bar) "b" else "l", axes[1].object.get("position").?.object.get("value").?.string);
        try checkRoundTripWithData(kind, zeros);
        try checkRoundTrip(kind);
    }
}

test "H5 line chart standard 3D line and area require two categories and preserve signed and zero charts" {
    const short: ChartData = .{ .categories = &.{"One"}, .series = &.{.{ .name = "Only", .values = &.{"1"} }} };
    const zeros: ChartData = .{ .categories = &.{ "One", "Two" }, .series = &.{.{ .name = "Only", .values = &.{ "-0", "0" } }} };
    for ([_]profile.Profile{ .spec24_registered_png_presentation_line_3d_v1, .spec24_registered_png_presentation_area_3d_v1 }, [_][]const u8{
        "spec24-registered-png-presentation-line-3d-v1",
        "spec24-registered-png-presentation-area-3d-v1",
    }) |kind, name| {
        try std.testing.expectEqual(kind, try profile.decode(name));
        try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(short, kind));
        try checkRoundTripWithData(kind, zeros);
        try checkRoundTrip(kind);
    }
}

test "H5 line chart probe creates four surface profiles with exact saved XML and matrix bounds" {
    const matrix: ChartData = .{
        .categories = &.{ "A", "B", "C" },
        .series = &.{
            .{ .name = "Front", .values = &.{ "-3", "-0", "0" } },
            .{ .name = "Back", .values = &.{ "1", "3", "5" } },
        },
    };
    const square: ChartData = .{
        .categories = matrix.categories[0..2],
        .series = &.{
            .{ .name = "Front", .values = &.{ "-0", "0" } },
            .{ .name = "Back", .values = &.{ "0", "0" } },
        },
    };
    for ([_][]const u8{
        "spec24-registered-png-presentation-surface-v1",
        "spec24-registered-png-presentation-surface-wireframe-v1",
        "spec24-registered-png-presentation-surface-3d-v1",
        "spec24-registered-png-presentation-surface-3d-wireframe-v1",
    }, [_]profile.Profile{
        .spec24_registered_png_presentation_surface_v1,
        .spec24_registered_png_presentation_surface_wireframe_v1,
        .spec24_registered_png_presentation_surface_3d_v1,
        .spec24_registered_png_presentation_surface_3d_wireframe_v1,
    }) |name, kind| {
        try std.testing.expectEqual(kind, try profile.decode(name));
        try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(.{ .categories = matrix.categories, .series = matrix.series[0..1] }, kind));
        try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(.{
            .categories = &.{"A"},
            .series = &.{ .{ .name = "Front", .values = &.{"0"} }, .{ .name = "Back", .values = &.{"1"} } },
        }, kind));
        try std.testing.expectError(error.InvalidChartCreateShape, profile.validate(.{
            .categories = matrix.categories,
            .series = &.{ matrix.series[0], square.series[1] },
        }, kind));
        try checkRoundTripWithData(kind, square);
        try checkRoundTripWithData(kind, matrix);
    }
    var f = try Fixture.open();
    defer f.deinit();
    const history = try History.create(a, f.session, .{});
    defer history.deinit();
    var wrong = try f.requestWithData(.spec24_registered_png_presentation_surface_v1, matrix);
    wrong.profile = .spec24_registered_png_presentation_surface_wireframe_v1;
    try std.testing.expectError(error.StaleChartCreatePreview, history.applyBatch(f.session, &.{.{ .insert_chart = wrong }}));
    const refused = try f.session.save(a, .{});
    defer a.free(refused.bytes);
    try std.testing.expectEqualSlices(u8, f.input, refused.bytes);
}

test "H5 line chart probe creates signed stacked columns and bars with exact saved XML" {
    const signed: ChartData = .{
        .categories = &.{ "A", "B", "C" },
        .series = &.{
            .{ .name = "First", .values = &.{ "1e308", "-10", "-0" } },
            .{ .name = "Second", .values = &.{ "-1e308", "-20", "0" } },
        },
    };
    const zeros: ChartData = .{ .categories = &.{"A"}, .series = &.{.{ .name = "Only", .values = &.{"-0"} }} };
    for ([_]profile.Profile{ .spec24_registered_png_presentation_stacked_column_v1, .spec24_registered_png_presentation_stacked_bar_v1 }, [_][]const u8{
        "spec24-registered-png-presentation-stacked-column-v1",
        "spec24-registered-png-presentation-stacked-bar-v1",
    }) |kind, name| {
        try std.testing.expectEqual(kind, try profile.decode(name));
        try checkRoundTripWithData(kind, signed);
        try checkRoundTripWithData(kind, zeros);
        for ([_][]const u8{ "1e308", "-1e308" }) |value| {
            const row: @import("../../hwpx/chart_create_data.zig").Series = .{ .name = "Large", .values = &.{value} };
            try std.testing.expectError(error.ChartStackOverflow, profile.validate(.{
                .categories = &.{"A"},
                .series = &.{ row, row },
            }, kind));
        }
    }
}

test "H5 line chart probe saves percent stacked columns and bars with original values" {
    const signed: ChartData = .{
        .categories = &.{ "Mixed", "Blank stack", "Large" },
        .series = &.{
            .{ .name = "First", .values = &.{ "2", "-0", "1e308" } },
            .{ .name = "Second", .values = &.{ "-3", "0", "1e308" } },
        },
    };
    const zeros: ChartData = .{
        .categories = &.{"A"},
        .series = &.{ .{ .name = "First", .values = &.{"-0"} }, .{ .name = "Second", .values = &.{"0"} } },
    };
    for ([_]profile.Profile{
        .spec24_registered_png_presentation_percent_stacked_column_v1,
        .spec24_registered_png_presentation_percent_stacked_bar_v1,
    }, [_][]const u8{
        "spec24-registered-png-presentation-percent-stacked-column-v1",
        "spec24-registered-png-presentation-percent-stacked-bar-v1",
    }) |kind, name| {
        try std.testing.expectEqual(kind, try profile.decode(name));
        try checkRoundTripWithData(kind, signed);
        try checkRoundTripWithData(kind, zeros);
        try std.testing.expectError(error.InvalidChartNumericValue, profile.validate(.{
            .categories = &.{"A"},
            .series = &.{.{ .name = "Nonfinite", .values = &.{"1e309"} }},
        }, kind));
    }
}

test "H5 line chart combination Native creates registered PNG and OOXML, reopens and retains history" {
    const combo = profile.Profile.native_spec24_registered_png_column_line_combo;
    try std.testing.expectEqual(combo, try profile.decode("spec24-registered-png-presentation-column-line-combo-v1"));
    var evidence = try @import("../../testing/evidence_output.zig").Sink.fromEnviron(a, std.testing.io, std.testing.environ, "HWPJS_H5_COMBO_EVIDENCE_DIR");
    defer if (evidence) |*sink| sink.deinit();
    for ([_]bool{ false, true }) |dual| {
        const series: []const @import("../../hwpx/chart_create_data.zig").Series = &.{
            .{ .name = "Column", .family = .column, .value_axis = .primary, .values = &.{ "10", "-2", "20" } },
            .{ .name = "Line", .family = .line, .value_axis = if (dual) .secondary else .primary, .values = if (dual) &.{ "1000", "1500", "1300" } else &.{ "10", "40", "5" } },
        };
        const payload: ChartData = .{
            .categories = &.{ "A", "B", "C" },
            .series = series,
            .combo = .{ .secondary_axis = if (dual) .{ .minimum = "900", .maximum = "1700" } else null },
        };
        try std.testing.expectError(error.InvalidChartCombination, profile.validate(payload, bar));
        try std.testing.expectError(error.InvalidChartCombination, profile.validate(data, combo));
        const preview = try @import("create_preview.zig").writeFor(a, payload, combo, 1024 * 1024);
        defer a.free(preview);
        const parsed = try std.json.parseFromSlice(std.json.Value, a, preview, .{});
        defer parsed.deinit();
        const chart = parsed.value.object.get("data").?.object;
        try std.testing.expect(chart.get(if (dual) "combo_distinct_value_axes" else "combo_between_category_axes").?.bool);

        var fixture = try Fixture.open();
        defer fixture.deinit();
        const history = try History.create(a, fixture.session, .{});
        defer history.deinit();
        const request = try fixture.requestWithData(combo, payload);
        var bad = request;
        bad.rendered.source_xml_sha256[0] ^= 1;
        try std.testing.expectError(error.StaleChartCreatePreview, history.applyBatch(fixture.session, &.{.{ .insert_chart = bad }}));
        try std.testing.expect(try history.applyBatch(fixture.session, &.{.{ .insert_chart = request }}));
        const saved = try fixture.session.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved.bytes);
        var tmp = std.testing.tmpDir(.{});
        defer tmp.cleanup();
        try tmp.dir.writeFile(std.testing.io, .{ .sub_path = "combo.hwp", .data = saved.bytes });
        const disk = try tmp.dir.readFileAlloc(std.testing.io, "combo.hwp", a, .limited(64 * 1024 * 1024));
        defer a.free(disk);
        const fresh = try edit.Session.open(a, disk);
        defer fresh.close();
        const rows = try fresh.hwp5ChartCandidatesWithLayout(a, .spec24);
        defer a.free(rows);
        try std.testing.expectEqual(@as(usize, 1), rows.len);
        const owner = rows[0].owner;
        var display = try fresh.hwp5ChartDisplayWithLayout(a, rows[0].section, owner.control_node, .spec24);
        defer display.deinit(a);
        try std.testing.expectEqual(@as(usize, 2), display.values.plots.plots.len);
        try std.testing.expectEqual(.barChart, display.values.plots.plots[0].kind);
        try std.testing.expectEqual(.lineChart, display.values.plots.plots[1].kind);
        try std.testing.expectEqual(@as(usize, if (dual) 3 else 2), display.values.axes.items.len);
        const ids = [_]u32{ 1, 2, 1, if (dual) 3 else 2 };
        try std.testing.expectEqual(ids.len, display.values.axis_links.len);
        for (display.values.axis_links, ids) |link, id| try std.testing.expectEqual(@as(?u32, id), link.id);
        var point: usize = 0;
        for (display.values.bindings, display.values.points.points) |binding, item| {
            if (binding.role != .value) continue;
            try std.testing.expect(point < 6);
            try std.testing.expectEqualStrings(series[point / 3].values[point % 3], item.value);
            point += 1;
        }
        try std.testing.expectEqual(@as(usize, 6), point);
        const resource = try fresh.binaryResource(a, owner.ordinal, 1024 * 1024);
        defer a.free(resource);
        var ole = try @import("../../ole/container.zig").open(a, resource, .observed_size_prefix, .{ .strict = true });
        defer ole.deinit();
        const xml = try ole.findExact("/OOXMLChartContents") orelse return error.MissingChartXml;
        try std.testing.expectEqual(request.rendered.source_xml_sha256, digest(ole.entries[xml].content));
        const pres = try ole.findExact("/\x02OlePres000") orelse return error.MissingChartPresentation;
        try @import("create_png_presentation.zig").verify(ole.entries[pres].content, png, 64, 64);
        try std.testing.expectEqual(@as(?usize, null), try ole.findExact("/Contents"));
        try std.testing.expect(try history.undo(fixture.session));
        const undone = try fixture.session.save(a, .{});
        defer a.free(undone.bytes);
        try std.testing.expectEqualSlices(u8, fixture.input, undone.bytes);
        try std.testing.expect(try history.redo(fixture.session));
        const redone = try fixture.session.save(a, .{ .allow_stale_layout = true });
        defer a.free(redone.bytes);
        try std.testing.expectEqualSlices(u8, disk, redone.bytes);
        if (evidence) |*sink| {
            try sink.writeFile(if (dual) "dual.hwp" else "shared.hwp", disk);
            try sink.writeFile(if (dual) "dual-preview.json" else "shared-preview.json", preview);
            try sink.writeFile(if (dual) "dual-chart.xml" else "shared-chart.xml", ole.entries[xml].content);
        }
    }
}

const title_text = "  실적 😀 _x0041_ & <끝>  ";
const title_leaf = "<a:t>  실적 😀 _x0041_ &amp; &lt;끝&gt;  </a:t>";
const TitlePreview = struct {
    xml_sha256: [32]u8,
    data: struct {
        rich_text: []const struct {
            owner_role: []const u8,
            plain_text_complete: bool,
            text: []const u8,
        },
    },
};

fn checkedTitleDigest(bytes: []const u8) ![32]u8 {
    const parsed = try std.json.parseFromSlice(TitlePreview, a, bytes, .{ .ignore_unknown_fields = true });
    defer parsed.deinit();
    const rows = parsed.value.data.rich_text;
    try std.testing.expectEqual(@as(usize, 1), rows.len);
    try std.testing.expectEqualStrings("chart_title", rows[0].owner_role);
    try std.testing.expect(rows[0].plain_text_complete);
    try std.testing.expectEqualStrings(title_text, rows[0].text);
    return parsed.value.xml_sha256;
}

fn titledLease(session: *edit.Session) !@import("literal_edit_lease.zig").Lease {
    const rows = try session.hwp5ChartCandidates(a);
    defer a.free(rows);
    try std.testing.expectEqual(@as(usize, 1), rows.len);
    var lease = try session.hwp5ChartLiteralEditLease(a, rows[0].section, rows[0].owner.control_node);
    errdefer lease.deinit(a);
    try std.testing.expectEqualStrings(title_text, (try @import("literal_edit_xml.zig").authoredTitle(&lease.context.patch.values)).?);
    try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, lease.context.patch.xml, title_leaf));
    return lease;
}

test "H5 chart authored title binds creation and survives literal edits and combo structure on shared and distinct axes" {
    const types = @import("literal_edit_request.zig");
    const structure = @import("series_structure.zig");
    const combo = profile.Profile.native_spec24_registered_png_column_line_combo;
    for ([_]bool{ false, true }) |dual| {
        const payload: ChartData = .{
            .categories = &.{ "A", "B" },
            .series = &.{
                .{ .name = "Column", .family = .column, .value_axis = .primary, .values = &.{ "10", "-2" } },
                .{ .name = "Line", .family = .line, .value_axis = if (dual) .secondary else .primary, .values = &.{ "10", "20" } },
            },
            .combo = .{ .secondary_axis = if (dual) .{ .minimum = "0", .maximum = "100" } else null },
        };
        var fixture = try Fixture.open();
        defer fixture.deinit();
        const s = fixture.session;
        const history = try History.create(a, s, .{});
        defer history.deinit();
        var create = try fixture.requestWithData(combo, payload);
        create.title = title_text;
        try std.testing.expectError(error.StaleChartCreatePreview, history.applyBatch(s, &.{.{ .insert_chart = create }}));
        const preview = try @import("create_preview.zig").writeForTitle(a, payload, combo, title_text, 1024 * 1024);
        defer a.free(preview);
        create.rendered.source_xml_sha256 = try checkedTitleDigest(preview);
        try std.testing.expect(try history.applyBatch(s, &.{.{ .insert_chart = create }}));
        const created = (try s.save(a, .{ .allow_stale_layout = true })).bytes;
        defer a.free(created);
        var reopened = try edit.Session.open(a, created);
        defer reopened.close();
        reopened.enableHistoryDelta();
        var base = try titledLease(reopened);
        defer base.deinit(a);
        try std.testing.expectEqual(create.rendered.source_xml_sha256, base.source_xml_sha256);
        var live = try titledLease(s);
        defer live.deinit(a);
        const owner = live.target;
        for ([_][]const types.Edit{
            &.{ .{ .category = .{ .category = 0, .expected = "A", .value = "First" } }, .{ .value = .{ .series = 1, .category = 0, .expected = "10", .value = "12" } } },
            &.{.{ .series_name = .{ .series = 0, .expected = "Column", .value = "Renamed" } }},
        }) |edits| {
            var current = try titledLease(s);
            defer current.deinit(a);
            const plan: types.Plan = .{ .profile = current.context.patch.profile, .binding = current.binding, .owners = &.{current.target}, .source_xml_sha256 = current.source_xml_sha256, .edits = edits };
            const output = try s.hwp5ChartLiteralEditPreview(a, plan);
            defer a.free(output);
            var raster = create.rendered;
            raster.source_xml_sha256 = try checkedTitleDigest(output);
            try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = plan, .rendered = raster } }}));
        }
        var before = try titledLease(s);
        defer before.deinit(a);
        try std.testing.expectEqualStrings("First", before.context.patch.data.data.categories[0]);
        try std.testing.expectEqualStrings("12", before.context.patch.data.data.series[1].values[0]);
        try std.testing.expectEqualStrings("Renamed", before.context.patch.data.data.series[0].name);
        var inventory = try s.hwp5ChartSeriesStructureDiscover(a, owner.section, owner.owner.control_node);
        defer inventory.deinit();
        const plot = inventory.plots[@intFromBool(dual)];
        const change: structure.Change = .{ .append = .{ .name = "Extra", .values = &.{ "30", "50" } } };
        const binding = try s.hwp5ChartSeriesStructureCapture(a, owner.section, owner.owner.control_node, plot.plotNode);
        const output = try s.hwp5ChartSeriesStructurePreview(a, binding, change, 1024 * 1024);
        defer a.free(output);
        var raster = create.rendered;
        raster.source_xml_sha256 = try checkedTitleDigest(output);
        try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_series_structure = .{ .binding = binding, .change = change, .rendered = raster } }}));
        const final = (try s.save(a, .{ .allow_stale_layout = true })).bytes;
        defer a.free(final);
        const fresh = try edit.Session.open(a, final);
        defer fresh.close();
        fresh.enableHistoryDelta();
        var edited = try titledLease(fresh);
        defer edited.deinit(a);
        try std.testing.expectEqual(raster.source_xml_sha256, edited.source_xml_sha256);
        try std.testing.expectEqual(before.context.patch.combo_placement, edited.context.patch.combo_placement);
        try std.testing.expectEqual(@as(usize, 3), edited.context.patch.data.data.series.len);
        try std.testing.expect(try history.undo(s));
        var undone = try titledLease(s);
        defer undone.deinit(a);
        try std.testing.expectEqual(before.source_xml_sha256, undone.source_xml_sha256);
        try std.testing.expect(try history.redo(s));
        const redone = (try s.save(a, .{ .allow_stale_layout = true })).bytes;
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, final, redone);

        if (try @import("../../testing/evidence_output.zig").Sink.fromEnviron(a, std.testing.io, std.testing.environ, "HWPJS_H5_TITLE_EVIDENCE_DIR")) |value| {
            var sink = value;
            defer sink.deinit();
            try sink.writeFile(if (dual) "titled-right-created.hwp" else "titled-shared-created.hwp", created);
            try sink.writeFile(if (dual) "titled-right-edited.hwp" else "titled-shared-edited.hwp", final);
        }
    }
}

test "H5 chart authored title preserves omission and rejects invalid input and noncanonical title bytes" {
    const base = try profile.create(a, data, line);
    defer a.free(base);
    const absent = try profile.createWithTitle(a, data, line, null);
    defer a.free(absent);
    try std.testing.expectEqualSlices(u8, base, absent);
    const over_limit: [129]u8 = @splat(65);

    for ([_][]const u8{ "", "two\nlines", &over_limit, "\xff" }) |invalid| {
        try std.testing.expectError(error.InvalidChartCreateTitle, profile.createWithTitle(a, data, line, invalid));
    }
    const titled = try profile.createWithTitle(a, data, line, title_text);
    defer a.free(titled);
    const overlay = std.mem.indexOf(u8, titled, "<c:overlay val=\"0\"/>") orelse return error.MissingTitleOverlay;
    const altered = try a.dupe(u8, titled);
    defer a.free(altered);
    altered[overlay + "<c:overlay val=\"".len] = '1';
    try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, @import("literal_edit_xml.zig").prepare(a, altered, digest(altered), &.{}, 1024 * 1024));
}

test "H5 guarded chart title replacement changes one text leaf and saves with exact history" {
    const types = @import("literal_edit_request.zig");
    const literal_xml = @import("literal_edit_xml.zig");
    const title_editor = @import("../../hwpx/chart_create_title.zig");
    const replacement = "  새 😀 _x0041_ & <값>  ";
    var fixture = try Fixture.open();
    defer fixture.deinit();
    const s = fixture.session;
    const history = try History.create(a, s, .{});
    defer history.deinit();

    const plain = try profile.create(a, data, line);
    defer a.free(plain);
    const changed_xml = try title_editor.insert(a, plain, replacement);
    defer a.free(changed_xml);
    const original_xml = try title_editor.insert(a, plain, title_text);
    defer a.free(original_xml);

    var create = try fixture.requestWithData(line, data);
    create.title = title_text;
    create.rendered.source_xml_sha256 = digest(original_xml);
    try std.testing.expect(try history.applyBatch(s, &.{.{ .insert_chart = create }}));
    var previous = try titledLease(s);
    defer previous.deinit(a);
    const original = (try s.save(a, .{ .allow_stale_layout = true })).bytes;
    defer a.free(original);

    const rename: types.Edit = .{ .chart_title = .{ .expected = title_text, .value = replacement } };
    var plan: types.Plan = .{
        .profile = previous.context.patch.profile,
        .binding = previous.binding,
        .owners = &.{previous.target},
        .source_xml_sha256 = previous.source_xml_sha256,
        .edits = &.{rename},
    };
    try std.testing.expectError(error.SourceBindingMismatch, literal_xml.prepare(a, plain, digest(plain), &.{rename}, 1024 * 1024));
    var refused = plan;
    refused.edits = &.{.{ .chart_title = .{ .expected = "stale", .value = replacement } }};
    try std.testing.expectError(error.SourceBindingMismatch, s.hwp5ChartLiteralEditPreview(a, refused));
    refused.edits = &.{.{ .chart_title = .{ .expected = title_text, .value = "" } }};
    try std.testing.expectError(error.InvalidChartCreateTitle, s.hwp5ChartLiteralEditPreview(a, refused));
    refused.edits = &.{ rename, rename };
    try std.testing.expectError(error.InvalidChartTitleBatch, s.hwp5ChartLiteralEditPreview(a, refused));

    var noop = plan;
    noop.edits = &.{.{ .chart_title = .{ .expected = title_text, .value = title_text } }};
    try std.testing.expect(!try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = noop } }}));

    const preview = try s.hwp5ChartLiteralEditPreview(a, plan);
    defer a.free(preview);
    const projected = try std.json.parseFromSlice(TitlePreview, a, preview, .{ .ignore_unknown_fields = true });
    defer projected.deinit();
    try std.testing.expectEqual(digest(changed_xml), projected.value.xml_sha256);
    try std.testing.expectEqual(@as(usize, 1), projected.value.data.rich_text.len);
    try std.testing.expectEqualStrings(replacement, projected.value.data.rich_text[0].text);

    var raster = create.rendered;
    raster.bytes = @embedFile("test_fixtures/create-transport-bars-64.png");
    try std.testing.expectError(error.StaleChartCreatePreview, history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = plan, .rendered = raster } }}));
    const after_refusal = (try s.save(a, .{ .allow_stale_layout = true })).bytes;
    defer a.free(after_refusal);
    try std.testing.expectEqualSlices(u8, original, after_refusal);
    plan.binding = try s.historyTicket();
    raster.source_xml_sha256 = projected.value.xml_sha256;
    try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = plan, .rendered = raster } }}));
    const saved = (try s.save(a, .{ .allow_stale_layout = true })).bytes;
    defer a.free(saved);
    const fresh = try edit.Session.open(a, saved);
    defer fresh.close();
    fresh.enableHistoryDelta();
    const rows = try fresh.hwp5ChartCandidates(a);
    defer a.free(rows);
    try std.testing.expectEqual(@as(usize, 1), rows.len);
    var current = try fresh.hwp5ChartLiteralEditLease(a, rows[0].section, rows[0].owner.control_node);
    defer current.deinit(a);
    try std.testing.expectEqualStrings(changed_xml, current.context.patch.xml);
    try std.testing.expectEqualStrings(replacement, (try literal_xml.authoredTitle(&current.context.patch.values)).?);
    const input = current.context.input;
    try @import("create_png_presentation.zig").verify(input.file.entries[input.presentation_entry].content, raster.bytes, 64, 64);
    const retained = try fresh.binaryResource(a, previous.target.owner.ordinal, 1024 * 1024);
    defer a.free(retained);
    try std.testing.expectEqual(previous.target.resource_sha256, digest(retained));
    try std.testing.expectError(error.StaleMutationEpoch, s.hwp5ChartLiteralEditPreview(a, plan));
    try std.testing.expect(try history.undo(s));
    const undone = (try s.save(a, .{ .allow_stale_layout = true })).bytes;
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, original, undone);
    try std.testing.expect(try history.redo(s));
    const redone = (try s.save(a, .{ .allow_stale_layout = true })).bytes;
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, saved, redone);
}

test "H5 authored title add and clear round-trip exact XML with explicit absent guards" {
    const Edit = @import("literal_edit_request.zig").Edit;
    const literal = @import("literal_edit_xml.zig");
    const plain = try profile.create(a, data, line);
    defer a.free(plain);
    const titled = try @import("../../hwpx/chart_create_title.zig").insert(a, plain, title_text);
    defer a.free(titled);

    const add: Edit = .{ .chart_title = .{ .expected = null, .value = title_text } };
    const clear: Edit = .{ .chart_title = .{ .expected = title_text, .value = null } };
    const absent: Edit = .{ .chart_title = .{ .expected = null, .value = null } };
    var noop = try literal.prepare(a, plain, digest(plain), &.{absent}, plain.len);
    defer noop.deinit(a);
    try std.testing.expect(!noop.changed);
    try std.testing.expectEqualStrings(plain, noop.xml);
    try std.testing.expectError(error.LimitExceeded, literal.prepare(a, plain, digest(plain), &.{add}, titled.len - 1));
    var inserted = try literal.prepare(a, plain, digest(plain), &.{add}, titled.len);
    defer inserted.deinit(a);
    try std.testing.expect(inserted.changed);
    try std.testing.expectEqualStrings(titled, inserted.xml);
    try std.testing.expectEqualStrings(title_text, (try literal.authoredTitle(&inserted.values)).?);
    try std.testing.expectError(error.SourceBindingMismatch, literal.prepare(a, titled, digest(titled), &.{add}, titled.len));
    try std.testing.expectError(error.SourceBindingMismatch, literal.prepare(a, plain, digest(plain), &.{clear}, plain.len));
    var removed = try literal.prepare(a, titled, digest(titled), &.{clear}, plain.len);
    defer removed.deinit(a);
    try std.testing.expect(removed.changed);
    try std.testing.expectEqualStrings(plain, removed.xml);
    try std.testing.expectEqual(@as(?[]const u8, null), try literal.authoredTitle(&removed.values));

    const altered = try a.dupe(u8, titled);
    defer a.free(altered);
    const overlay = std.mem.indexOf(u8, altered, "<c:overlay val=\"0\"/>") orelse return error.MissingTitleOverlay;
    altered[overlay + "<c:overlay val=\"".len] = '1';
    try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, literal.prepare(a, altered, digest(altered), &.{clear}, titled.len));
}

test "HWP5 grouped 3D bars and grouped lines and areas retain signed series through save and history" {
    const cases = [_]struct { []const u8, profile.Profile }{
        .{ "spec24-registered-png-presentation-stacked-column-3d-v1", .spec24_registered_png_presentation_stacked_column_3d_v1 },
        .{ "spec24-registered-png-presentation-stacked-bar-3d-v1", .spec24_registered_png_presentation_stacked_bar_3d_v1 },
        .{ "spec24-registered-png-presentation-stacked-line-v1", .spec24_registered_png_presentation_stacked_line_v1 },
        .{ "spec24-registered-png-presentation-stacked-area-v1", .spec24_registered_png_presentation_stacked_area_v1 },
        .{ "spec24-registered-png-presentation-stacked-line-3d-v1", .spec24_registered_png_presentation_stacked_line_3d_v1 },
        .{ "spec24-registered-png-presentation-stacked-area-3d-v1", .spec24_registered_png_presentation_stacked_area_3d_v1 },
        .{ "spec24-registered-png-presentation-percent-stacked-column-3d-v1", .spec24_registered_png_presentation_percent_stacked_column_3d_v1 },
        .{ "spec24-registered-png-presentation-percent-stacked-bar-3d-v1", .spec24_registered_png_presentation_percent_stacked_bar_3d_v1 },
        .{ "spec24-registered-png-presentation-percent-stacked-line-v1", .spec24_registered_png_presentation_percent_stacked_line_v1 },
        .{ "spec24-registered-png-presentation-percent-stacked-area-v1", .spec24_registered_png_presentation_percent_stacked_area_v1 },
        .{ "spec24-registered-png-presentation-percent-stacked-line-3d-v1", .spec24_registered_png_presentation_percent_stacked_line_3d_v1 },
        .{ "spec24-registered-png-presentation-percent-stacked-area-3d-v1", .spec24_registered_png_presentation_percent_stacked_area_3d_v1 },
    };
    for (cases) |case| {
        const name, const expected = case;
        const kind = try profile.decode(name);
        try std.testing.expectEqual(expected, kind);
        try checkRoundTripWithData(kind, data);
    }
}
