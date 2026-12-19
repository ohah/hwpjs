const std = @import("std");
const writer = @import("chart_series_structure.zig");
const transaction = @import("chart_series_structure_package.zig");
const create = @import("chart_create_xml.zig");
const model = @import("chart_create_data.zig");
const Profile = @import("chart_create_profile.zig").Profile;
const Sha256 = std.crypto.hash.sha2.Sha256;
const a = std.testing.allocator;

fn hash(bytes: []const u8) [32]u8 {
    var result: [32]u8 = undefined;
    Sha256.hash(bytes, &result, .{});
    return result;
}

fn replace(source: []const u8, from: []const u8, to: []const u8) ![]u8 {
    const at = std.mem.indexOf(u8, source, from) orelse return error.TestMarkerMissing;
    return @import("xml_source_writer.zig").write(a, source, &.{
        .{ .start = at, .end = at + from.len, .text = "", .serialized_xml = to },
    }, model.max_xml_bytes);
}

test "series structure keeps styled XML and stable idx while compacting zero-based order" {
    const p: Profile = .{ .kind = .lineChart, .grouping = .standard };
    const rows = [_]model.Series{
        .{ .name = "A", .values = &.{"1.50"} },
        .{ .name = "B", .values = &.{"-0"} },
    };
    const current: model.Data = .{ .categories = &.{"😀"}, .series = &rows };
    const xml = try create.createFor(a, current, p);
    defer a.free(xml);
    const before = "<c:idx val=\"1\"/><c:order val=\"1\"/><c:tx><c:v>B</c:v></c:tx>";
    const after = "<c:idx val=\"9\"/><c:order val=\"1\"/><c:tx><c:v>B</c:v></c:tx>" ++
        "<c:spPr xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\"><a:ln><a:solidFill><a:srgbClr val=\"ff0000\"/></a:solidFill></a:ln></c:spPr>";
    const styled = try replace(xml, before, after);
    defer a.free(styled);
    const removed = try writer.write(a, styled, current, .{ .expected_xml_sha256 = hash(styled), .profile = p, .change = .{ .remove = 0 } });
    defer a.free(removed.xml);
    try std.testing.expectEqual(@as(u32, 0), removed.identity.index);
    const start = std.mem.indexOf(u8, styled, "<c:ser>") orelse unreachable;
    const end = (std.mem.indexOf(u8, styled, "</c:ser>") orelse unreachable) + "</c:ser>".len;
    const exact = try std.mem.concat(a, u8, &.{ styled[0..start], styled[end..] });
    defer a.free(exact);
    const compact = try replace(exact, "<c:order val=\"1\"/>", "<c:order val=\"0\"/>");
    defer a.free(compact);
    try std.testing.expectEqualStrings(compact, removed.xml);
    const one: model.Data = .{ .categories = current.categories, .series = rows[1..] };
    try std.testing.expectError(error.LastChartSeries, writer.write(a, removed.xml, one, .{ .expected_xml_sha256 = hash(removed.xml), .profile = p, .change = .{ .remove = 9 } }));
    try std.testing.expectError(error.SourceBindingMismatch, writer.write(a, removed.xml, one, .{ .expected_xml_sha256 = hash(styled), .profile = p, .change = .{ .remove = 9 } }));
    const appended = try writer.write(a, removed.xml, one, .{ .expected_xml_sha256 = hash(removed.xml), .profile = p, .change = .{ .append = rows[0] } });
    defer a.free(appended.xml);
    try std.testing.expectEqual(writer.Identity{ .index = 10, .order = 1 }, appended.identity);
    const restored = try writer.write(a, appended.xml, .{ .categories = current.categories, .series = &.{ rows[1], rows[0] } }, .{
        .expected_xml_sha256 = hash(appended.xml),
        .profile = p,
        .change = .{ .remove = 10 },
    });
    defer a.free(restored.xml);
    try std.testing.expectEqualStrings(compact, restored.xml);
}

const source_rows = [_]model.Series{
    .{ .name = "S<&_x0041_😀", .values = &.{ "1.50", "2e1", "0" } },
    .{ .name = "T<&", .values = &.{ "3", "4", "5" } },
};

fn exerciseFixture(name: []const u8, p: Profile, change: writer.Change) !void {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, name, a, .limited(1024 * 1024));
    defer a.free(input);
    var doc = try @import("package.zig").inspectDocument(a, input, .{});
    defer doc.deinit(a);
    var section = try doc.readSectionTree(a, 0, .{});
    defer section.deinit(a);
    const wrapper = for (section.elements, 0..) |_, index| {
        if (@import("run_switch_anchor.zig").supported(&section, index)) break index;
    } else return error.TestMissingOwner;
    var pair = try @import("chart_pair_target.zig").resolve(a, &doc, &section, wrapper);
    defer pair.deinit(a);
    const chart_entry = doc.archive.find(pair.chart_path) orelse return error.TestMissingChart;
    const ole_entry = doc.archive.find(pair.ole_path) orelse return error.TestMissingOle;
    const xml = try doc.archive.decode(chart_entry, 64 * 1024);
    defer a.free(xml);
    const current: model.Data = .{
        .categories = &.{ "한<&", "😀", "_x0041_" },
        .series = source_rows[0..if (p.kind == .doughnutChart) 2 else 1],
    };
    const req: writer.Request = .{ .expected_xml_sha256 = hash(xml), .profile = p, .change = change };
    var target: transaction.Target = .{ .section = 0, .wrapper = wrapper, .expected_package_sha256 = hash(input) };
    const candidate = try transaction.prepare(a, input, target, current, req, 1024 * 1024);
    defer a.free(candidate.bytes);
    try std.testing.expectEqual(@as(u32, 1), candidate.identity.index);
    var reopened = try @import("package.zig").inspectDocument(a, candidate.bytes, .{});
    defer reopened.deinit(a);
    try std.testing.expectEqual(doc.archive.entries.len, reopened.archive.entries.len);
    for (doc.archive.entries, reopened.archive.entries) |left, right| {
        try std.testing.expectEqualStrings(left.name, right.name);
        if (std.mem.eql(u8, left.name, pair.chart_path) or std.mem.eql(u8, left.name, pair.ole_path)) continue;
        const original = try doc.archive.decode(left, 1024 * 1024);
        defer a.free(original);
        const saved = try reopened.archive.decode(right, 1024 * 1024);
        defer a.free(saved);
        try std.testing.expectEqualSlices(u8, original, saved);
    }
    const new_xml = try reopened.archive.decode(reopened.archive.find(pair.chart_path).?, 64 * 1024);
    defer a.free(new_xml);
    try std.testing.expectEqual(@as(usize, if (change == .append) 2 else 1), std.mem.count(u8, new_xml, "<c:ser>"));
    const saved_fallback = try reopened.archive.decode(reopened.archive.find(pair.ole_path).?, 128 * 1024);
    defer a.free(saved_fallback);
    try std.testing.expectEqual(saved_fallback.len - 4, @as(usize, std.mem.readInt(u32, saved_fallback[0..4], .little)));
    var cfb = try @import("../cfb/reader.zig").File.open(a, saved_fallback[4..], .{ .strict = true });
    defer cfb.deinit();
    var stream_count: usize = 0;
    for (cfb.entries) |entry| if (entry.kind == 2) {
        stream_count += 1;
    };
    try std.testing.expectEqual(@as(usize, 1), stream_count);
    const stream = (try cfb.findExact("/OOXMLChartContents")).?;
    try std.testing.expectEqualStrings(new_xml, cfb.entries[stream].content);
    // Appending or deleting the final series is reversible by a single byte
    // splice. Observe independently that no axis, metadata or survivor changed.
    const longer = if (change == .append) new_xml else xml;
    const shorter = if (change == .append) xml else new_xml;
    const start = std.mem.lastIndexOf(u8, longer, "<c:ser>") orelse unreachable;
    const end = (std.mem.lastIndexOf(u8, longer, "</c:ser>") orelse unreachable) + "</c:ser>".len;
    const expected_shorter = try std.mem.concat(a, u8, &.{ longer[0..start], longer[end..] });
    defer a.free(expected_shorter);
    try std.testing.expectEqualStrings(expected_shorter, shorter);

    const stale_ole = try @import("chart_create_ole.zig").create(a, new_xml);
    defer a.free(stale_ole);
    const ole_index = for (doc.archive.entries, 0..) |entry, i| {
        if (entry.local_offset == ole_entry.local_offset) break i;
    } else unreachable;
    const mismatch = try @import("../zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = ole_index, .bytes = stale_ole }}, .{});
    defer a.free(mismatch);
    target.expected_package_sha256 = hash(mismatch);
    try std.testing.expectError(error.ChartRepresentationMismatch, transaction.prepare(a, mismatch, target, current, req, 1024 * 1024));
    const wrapper_span = section.elements[wrapper];
    const duplicate = try std.mem.concat(a, u8, &.{ section.sourceOf(wrapper), section.sourceOf(wrapper) });
    defer a.free(duplicate);
    const aliased_section = try @import("xml_source_writer.zig").write(a, section.source, &.{
        .{ .start = wrapper_span.start_tag.start, .end = wrapper_span.end, .text = "", .serialized_xml = duplicate },
    }, model.max_xml_bytes);
    defer a.free(aliased_section);
    const section_index = doc.manifest.items[section.item_index].entry_index.?;
    const aliased = try @import("../zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = section_index, .bytes = aliased_section }}, .{});
    defer a.free(aliased);
    target.expected_package_sha256 = hash(aliased);
    try std.testing.expectError(error.AmbiguousChartPair, transaction.prepare(a, aliased, target, current, req, 1024 * 1024));
    if (p.kind == .barChart) {
        for ([_]bool{ false, true }) |on_spine| {
            const hidden_owner = try aliasInDeclaredXml(&doc, section.source, on_spine);
            defer a.free(hidden_owner);
            target.expected_package_sha256 = hash(hidden_owner);
            try std.testing.expectError(error.AmbiguousChartPair, transaction.prepare(a, hidden_owner, target, current, req, 1024 * 1024));
        }
        const duplicate_binding = try aliasOnSpine(&doc, input, doc.manifest.items[section.item_index].href);
        defer a.free(duplicate_binding);
        var logical = try @import("package.zig").inspectDocument(a, duplicate_binding, .{});
        defer logical.deinit(a);
        var parsed = try logical.inspectStructure(a, .{});
        defer parsed.deinit(a);
        try std.testing.expectEqual(@as(usize, 2), parsed.sections.len);
        const first = logical.manifest.items[parsed.sections[0].item_index];
        const second = logical.manifest.items[parsed.sections[1].item_index];
        try std.testing.expect(!std.mem.eql(u8, first.id, second.id));
        try std.testing.expectEqual(first.entry_index, second.entry_index);
        target.expected_package_sha256 = hash(duplicate_binding);
        try std.testing.expectError(error.AmbiguousChartPair, transaction.prepare(a, duplicate_binding, target, current, req, 1024 * 1024));
    }
}

fn aliasOnSpine(doc: *const @import("package.zig").Document, input: []const u8, path: []const u8) ![]u8 {
    const index = for (doc.archive.entries, 0..) |entry, i| {
        if (std.mem.eql(u8, entry.name, doc.container.path)) break i;
    } else return error.TestMissingManifest;
    const original = try doc.archive.decode(doc.archive.entries[index], 1024 * 1024);
    defer a.free(original);
    const marker = try std.fmt.allocPrint(a, "<opf:item id=\"second-owner\" href=\"{s}\" media-type=\"application/xml\"/></opf:manifest>", .{path});
    defer a.free(marker);
    const manifest = try replace(original, "</opf:manifest>", marker);
    defer a.free(manifest);
    const spined = try replace(manifest, "</opf:spine>", "<opf:itemref idref=\"second-owner\"/></opf:spine>");
    defer a.free(spined);
    return @import("../zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = index, .bytes = spined }}, .{});
}

fn aliasInDeclaredXml(doc: *const @import("package.zig").Document, owner_xml: []const u8, on_spine: bool) ![]u8 {
    const store = @import("../zip/store_writer.zig");
    const path = "Contents/second-owner.data";
    const sources = try a.alloc(store.Source, doc.archive.entries.len + 1);
    defer a.free(sources);
    var initialized: usize = 0;
    defer for (sources[0..initialized]) |source| a.free(source.bytes);
    for (doc.archive.entries, sources[0..doc.archive.entries.len]) |entry, *source| {
        const original = try doc.archive.decode(entry, 1024 * 1024);
        const bytes = if (!std.mem.eql(u8, entry.name, doc.container.path)) original else blk: {
            defer a.free(original);
            const manifest = try replace(original, "</opf:manifest>", "<opf:item id=\"second-owner\" href=\"" ++ path ++ "\" media-type=\"application/xml\"/></opf:manifest>");
            if (!on_spine) break :blk manifest;
            defer a.free(manifest);
            break :blk try replace(manifest, "</opf:spine>", "<opf:itemref idref=\"second-owner\"/></opf:spine>");
        };
        source.* = .{ .name = entry.name, .bytes = bytes };
        initialized += 1;
    }
    sources[initialized] = .{ .name = path, .bytes = owner_xml };
    return store.write(a, sources, .{});
}

test "series structure roundtrips actual bar line and doughnut packages with strict OLE binding" {
    try exerciseFixture("fixtures/newcharts/chart-create-barChart.hwpx", .{ .kind = .barChart, .bar_direction = .bar, .grouping = .percentStacked }, .{ .append = source_rows[1] });
    try exerciseFixture("fixtures/newcharts/chart-create-lineChart.hwpx", .{ .kind = .lineChart, .grouping = .stacked }, .{ .append = source_rows[1] });
    try exerciseFixture("fixtures/newcharts/chart-create-doughnutChart.hwpx", .{ .kind = .doughnutChart }, .{ .remove = 1 });
}

test "series structure refuses duplicate identity foreign shell and invalid series shape" {
    const p: Profile = .{ .kind = .barChart, .bar_direction = .col, .grouping = .clustered };
    const data: model.Data = .{ .categories = &.{ "a", "b" }, .series = &.{
        .{ .name = "one", .values = &.{ "1", "2" } },
        .{ .name = "two", .values = &.{ "3", "4" } },
    } };
    const xml = try create.createFor(a, data, p);
    defer a.free(xml);
    var req: writer.Request = .{ .expected_xml_sha256 = hash(xml), .profile = p, .change = .{ .append = .{ .name = "incomplete", .values = &.{"1"} } } };
    try std.testing.expectError(error.InvalidChartCreateShape, writer.write(a, xml, data, req));
    const duplicate = try replace(xml, "<c:idx val=\"1\"/>", "<c:idx val=\"0\"/>");
    defer a.free(duplicate);
    req.expected_xml_sha256 = hash(duplicate);
    try std.testing.expectError(error.UnsupportedChartSeriesStructure, writer.write(a, duplicate, data, req));
    const sparse_order = try replace(xml, "<c:order val=\"1\"/>", "<c:order val=\"4\"/>");
    defer a.free(sparse_order);
    req.expected_xml_sha256 = hash(sparse_order);
    try std.testing.expectError(error.UnsupportedChartSeriesOrder, writer.write(a, sparse_order, data, req));
    const foreign = try replace(xml, "<c:layout/>", "<c:layout/><!-- foreign shell -->");
    defer a.free(foreign);
    req.expected_xml_sha256 = hash(foreign);
    try std.testing.expectError(error.UnsupportedChartSeriesStructure, writer.write(a, foreign, data, req));
}

test "series structure reconstructs legacy and typed bar witnesses without caller data" {
    const categories = &.{ "한<&", "_x0041_" };
    const series: []const model.Series = &.{.{ .name = "😀<&", .values = &.{ "-0", "1.50e1" } }};
    const data: model.Data = .{ .categories = categories, .series = series };
    const typed: Profile = .{ .kind = .barChart, .bar_direction = .col, .grouping = .clustered };
    for ([_]?Profile{ null, typed }) |profile| {
        const xml = try create.createFor(a, data, profile);
        defer a.free(xml);
        var arena = std.heap.ArenaAllocator.init(a);
        defer arena.deinit();
        const actual = try writer.readCurrent(arena.allocator(), xml);
        try std.testing.expectEqualDeep(profile, actual.profile);
        try std.testing.expectEqualStrings(data.categories[0], actual.data.categories[0]);
        try std.testing.expectEqualStrings(data.categories[1], actual.data.categories[1]);
        try std.testing.expectEqualStrings(data.series[0].name, actual.data.series[0].name);
        try std.testing.expectEqualStrings("-0", actual.data.series[0].values[0]);
        try std.testing.expectEqualStrings("1.50e1", actual.data.series[0].values[1]);
    }
}

test "series structure one canonical 2D area preserves authored title and stable series identities across all groupings" {
    const rows = [_]model.Series{
        .{ .name = "첫 계열", .values = &.{ "1", "2", "3" } },
        .{ .name = "남는 계열 😀", .values = &.{ "-4", "5.25", "6" } },
    };
    const categories: []const []const u8 = &.{ "A<&", "B", "C" };
    const current: model.Data = .{ .categories = categories, .series = rows[0..1] };
    const extended: model.Data = .{ .categories = categories, .series = &rows };
    for ([_]@import("chart_create_profile.zig").Grouping{ .standard, .stacked, .percentStacked }) |grouping| {
        var arena = std.heap.ArenaAllocator.init(a);
        defer arena.deinit();
        const temporary = arena.allocator();
        const p: Profile = .{ .kind = .areaChart, .grouping = grouping };
        const plain = try create.createFor(temporary, current, p);
        const authored = try @import("chart_create_title.zig").insert(temporary, plain, "  영역 제목 😀 <&>  ");
        const captured = try writer.readCurrent(temporary, authored);
        try std.testing.expectEqualDeep(@as(?Profile, p), captured.profile);
        try std.testing.expectEqualDeep(current, captured.data);
        try std.testing.expectError(error.LastChartSeries, writer.write(temporary, authored, captured.data, .{
            .profile = p,
            .expected_xml_sha256 = hash(authored),
            .change = .{ .remove = 0 },
        }));
        const appended = try writer.write(temporary, authored, captured.data, .{
            .profile = p,
            .expected_xml_sha256 = hash(authored),
            .change = .{ .append = rows[1] },
        });
        try std.testing.expectEqual(writer.Identity{ .index = 1, .order = 1 }, appended.identity);

        const restored = try writer.write(temporary, appended.xml, extended, .{
            .profile = p,
            .expected_xml_sha256 = hash(appended.xml),
            .change = .{ .remove = appended.identity.index },
        });
        try std.testing.expectEqualStrings(authored, restored.xml);
        const removed = try writer.write(temporary, appended.xml, extended, .{
            .profile = p,
            .expected_xml_sha256 = hash(appended.xml),
            .change = .{ .remove = 0 },
        });
        const without_first = try writer.readCurrent(temporary, removed.xml);
        try std.testing.expectEqualDeep(@as(?Profile, p), without_first.profile);
        try std.testing.expectEqual(writer.Identity{ .index = 1, .order = 0 }, without_first.identities[0]);
        try std.testing.expectEqualDeep(rows[1], without_first.data.series[0]);
        const start = std.mem.indexOf(u8, authored, "<c:ser>").?;
        const end = std.mem.indexOf(u8, authored, "</c:ser>").? + "</c:ser>".len;
        try std.testing.expect(std.mem.startsWith(u8, removed.xml, authored[0..start]));
        try std.testing.expect(std.mem.endsWith(u8, removed.xml, authored[end..]));
    }
}

test "series structure rejects foreign area envelopes in both 2D and 3D" {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const temporary = arena.allocator();
    const current: model.Data = .{ .categories = &.{ "A", "B" }, .series = &.{.{ .name = "S", .values = &.{ "1", "2" } }} };
    const profile: Profile = .{ .kind = .areaChart, .grouping = .standard };
    const xml = try create.createFor(temporary, current, profile);
    const foreign = try std.mem.replaceOwned(u8, temporary, xml, "<c:plotArea>", "<c:plotArea><!-- foreign -->");
    try std.testing.expectError(error.UnsupportedChartSeriesStructure, writer.readCurrent(temporary, foreign));
    const three_d = try create.createFor(temporary, current, .{ .kind = .area3DChart, .grouping = .standard });
    const observed = try writer.readCurrent(temporary, three_d);
    try std.testing.expectEqualDeep(@as(?Profile, .{ .kind = .area3DChart, .grouping = .standard }), observed.profile);
    try std.testing.expectEqualDeep(current, observed.data);
    const altered = try std.mem.replaceOwned(u8, temporary, three_d, "<c:plotArea>", "<c:plotArea><!-- foreign -->");
    try std.testing.expectError(error.UnsupportedChartSeriesStructure, writer.readCurrent(temporary, altered));
}

test "series structure owned XY profiles preserve title, axes, exact peers and stable identity" {
    const rows: []const model.Series = &.{
        .{ .name = "A", .x_values = &.{ "1.50", "2", "-0" }, .values = &.{ "3", "-4", "5" } },
        .{ .name = "B 😀", .x_values = &.{"-2"}, .values = &.{"4.50"} },
    };
    for ([_]Profile{
        .{ .kind = .scatterChart, .scatter_style = .none },
        .{ .kind = .scatterChart, .scatter_style = .marker },
        .{ .kind = .scatterChart, .scatter_style = .line },
        .{ .kind = .scatterChart, .scatter_style = .lineMarker },
        .{ .kind = .scatterChart, .scatter_style = .smooth },
        .{ .kind = .scatterChart, .scatter_style = .smoothMarker },
        .{ .kind = .bubbleChart },
    }) |profile| {
        var arena = std.heap.ArenaAllocator.init(a);
        defer arena.deinit();
        const scratch = arena.allocator();
        var first = rows[0];
        var second = rows[1];
        if (profile.kind == .bubbleChart) {
            first.bubble_sizes = &.{ "0", "-0", "2" };
            second.bubble_sizes = &.{"5"};
        }
        const data: model.Data = .{ .categories = &.{}, .series = &.{first} };
        const plain = try create.createFor(scratch, data, profile);
        const xml = try @import("chart_create_title.zig").insert(scratch, plain, "  XY 😀 <&>  ");
        try std.testing.expectError(error.UnsupportedChartSeriesStructure, writer.readCurrent(scratch, xml));
        const captured = try writer.readXY(scratch, xml);
        try std.testing.expectEqualDeep(@as(?Profile, profile), captured.profile);
        try std.testing.expectEqualDeep(data, captured.data);
        try std.testing.expectError(error.LastChartSeries, writer.write(scratch, xml, captured.data, .{ .expected_xml_sha256 = hash(xml), .profile = profile, .change = .{ .remove = 0 } }));
        const appended = try writer.write(scratch, xml, captured.data, .{ .expected_xml_sha256 = hash(xml), .profile = profile, .change = .{ .append = second } });
        try std.testing.expectEqual(writer.Identity{ .index = 1, .order = 1 }, appended.identity);
        const expanded = try writer.readXY(scratch, appended.xml);
        try std.testing.expectEqualDeep(second, expanded.data.series[1]);
        const restored = try writer.write(scratch, appended.xml, expanded.data, .{ .expected_xml_sha256 = hash(appended.xml), .profile = profile, .change = .{ .remove = 1 } });
        try std.testing.expectEqualStrings(xml, restored.xml);
        const shifted = try writer.write(scratch, appended.xml, expanded.data, .{ .expected_xml_sha256 = hash(appended.xml), .profile = profile, .change = .{ .remove = 0 } });
        const survived = try writer.readXY(scratch, shifted.xml);
        try std.testing.expectEqual(writer.Identity{ .index = 1, .order = 0 }, survived.identities[0]);
        try std.testing.expectEqualDeep(second, survived.data.series[0]);

        const wrong_axis = try replace(xml, "<c:axId val=\"2\"/>", "<c:axId val=\"9\"/>");
        defer a.free(wrong_axis);
        try std.testing.expectError(error.UnsupportedChartSeriesStructure, writer.readXY(scratch, wrong_axis));
        const disguised = try replace(xml, "<c:xVal>", "<c:xVal><!-- semantic peer -->");
        defer a.free(disguised);
        try std.testing.expectError(error.SourceBindingMismatch, writer.readXY(scratch, disguised));
    }
}

test "series structure categorical parity matches exact authored synthetic profiles" {
    const category = [_][]const u8{ "A", "B", "C" };
    const peers = [_]model.Series{
        .{ .name = "A", .values = &.{ "1", "-2", "3" } },
        .{ .name = "B", .values = &.{ "4", "5", "6" } },
        .{ .name = "C😀", .values = &.{ "7", "8", "-9" } },
    };
    for ([_]Profile{
        .{ .kind = .radarChart, .radar_style = .standard },
        .{ .kind = .radarChart, .radar_style = .marker },
        .{ .kind = .radarChart, .radar_style = .filled },
        .{ .kind = .surfaceChart, .wireframe = false },
        .{ .kind = .surfaceChart, .wireframe = true },
        .{ .kind = .surface3DChart, .wireframe = false },
        .{ .kind = .surface3DChart, .wireframe = true },
        .{ .kind = .bar3DChart, .bar_direction = .col, .grouping = .clustered },
        .{ .kind = .bar3DChart, .bar_direction = .bar, .grouping = .stacked },
        .{ .kind = .line3DChart, .grouping = .stacked },
        .{ .kind = .area3DChart, .grouping = .percentStacked },
    }) |profile| {
        var arena = std.heap.ArenaAllocator.init(a);
        defer arena.deinit();
        const base = try create.createFor(a, .{ .categories = &category, .series = peers[0..2] }, profile);
        defer a.free(base);
        const xml = try @import("chart_create_title.zig").insert(a, base, " 좌표 😀 <&> ");
        defer a.free(xml);
        const current = try writer.readCurrent(arena.allocator(), xml);
        try std.testing.expectEqualDeep(@as(?Profile, profile), current.profile);
        const added = try writer.write(a, xml, current.data, .{
            .expected_xml_sha256 = hash(xml),
            .profile = profile,
            .change = .{ .append = peers[2] },
        });
        defer a.free(added.xml);
        const added_base = try create.createFor(a, .{ .categories = &category, .series = &peers }, profile);
        defer a.free(added_base);
        const expected = try @import("chart_create_title.zig").insert(a, added_base, " 좌표 😀 <&> ");
        defer a.free(expected);
        try std.testing.expectEqualStrings(expected, added.xml);
        const more = try writer.readCurrent(arena.allocator(), added.xml);
        const removed = try writer.write(a, added.xml, more.data, .{
            .expected_xml_sha256 = hash(added.xml),
            .profile = profile,
            .change = .{ .remove = 0 },
        });
        defer a.free(removed.xml);
        const less = try writer.readCurrent(arena.allocator(), removed.xml);
        try std.testing.expectEqualSlices(writer.Identity, &.{ .{ .index = 1, .order = 0 }, .{ .index = 2, .order = 1 } }, less.identities);
        if (profile.kind == .surfaceChart or profile.kind == .surface3DChart) {
            try std.testing.expectError(error.CannotRemoveBelowChartSurfaceSeriesMinimum, writer.write(a, removed.xml, less.data, .{
                .expected_xml_sha256 = hash(removed.xml),
                .profile = profile,
                .change = .{ .remove = 1 },
            }));
        }
        if (profile.kind == .radarChart and profile.radar_style == .marker) {
            const styled = try replace(xml, "<c:symbol val=\"circle\"/>", "<c:symbol val=\"square\"/>");
            defer a.free(styled);
            try std.testing.expectError(error.SourceBindingMismatch, writer.readCurrent(arena.allocator(), styled));
        }
        if (profile.kind == .bar3DChart) {
            const tilted = try replace(xml, "<c:rotX val=\"15\"/>", "<c:rotX val=\"16\"/>");
            defer a.free(tilted);
            try std.testing.expectError(error.UnsupportedChartSeriesStructure, writer.readCurrent(arena.allocator(), tilted));
        }
    }
}
