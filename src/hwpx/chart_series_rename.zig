//! Prove a single direct series label for the guarded chart-data command.
const std = @import("std");
const Session = @import("editor_session.zig").Session;
const Tree = @import("chart_tree.zig").Tree;
const resources = @import("chart_resource_values.zig");
const names = @import("chart_series_text_values.zig");
const uri = @import("chart_namespace.zig").uri;
const Sha256 = std.crypto.hash.sha2.Sha256;

pub const version: u32 = 1;
pub const max_name_bytes = names.default_max_value_bytes;
pub const digest_bytes = Sha256.digest_length;
pub const Frame = struct { instance: u64, view: u64, revision: u32 };
pub const Target = struct { section: u32, wrapper: u32, plot: u32, series: u32 };

pub const Observation = struct {
    ordinal: usize,
    name: []u8,
    digest: [digest_bytes]u8,

    pub fn deinit(self: Observation, a: std.mem.Allocator) void {
        a.free(self.name);
    }

    pub fn validate(self: Observation, expected: *const [digest_bytes]u8) !void {
        if (!std.mem.eql(u8, &self.digest, expected)) return error.StaleChartSeriesRename;
    }
};

const Site = struct { text: usize, value: usize };

fn plainStart(tree: *const Tree, node: usize) bool {
    const span = tree.elements[node].start_tag;
    const source = tree.source[span.start + 1 .. span.end - 1];
    const whitespace = " \t\r\n";
    const name_end = std.mem.indexOfAny(u8, source, whitespace) orelse source.len;
    return std.mem.trim(u8, source[name_end..], whitespace).len == 0;
}

fn site(tree: *const Tree, plot: usize, series: usize) !Site {
    const unsupported = error.UnsupportedChartSeriesRenameLabel;
    if (plot >= tree.elements.len or series >= tree.elements.len) return unsupported;
    if (@import("chart_plot_kind.zig").selected(tree, plot) == null) return unsupported;
    const row = tree.elements[series];
    if (!row.is(uri, "ser") or row.parent != plot) return unsupported;

    var text: ?usize = null;
    var child = row.first_child;
    while (child) |index| : (child = tree.elements[index].next_sibling) {
        if (!tree.elements[index].is(uri, "tx")) continue;
        if (text != null) return unsupported;
        text = index;
    }
    const text_node = text orelse return unsupported;
    const tx = tree.elements[text_node];
    const value_node = tx.first_child orelse return unsupported;
    const value = tree.elements[value_node];
    if (!value.is(uri, "v") or value.next_sibling != null or value.first_child != null or
        !plainStart(tree, text_node) or !plainStart(tree, value_node)) return unsupported;
    const text_end = tx.end_tag orelse return unsupported;
    const value_end = value.end_tag orelse return unsupported;
    const whitespace = " \t\r\n";
    if (std.mem.trim(u8, tree.source[tx.start_tag.end..value.start_tag.start], whitespace).len != 0 or
        std.mem.trim(u8, tree.source[value.end..text_end.start], whitespace).len != 0 or
        std.mem.indexOfScalar(u8, tree.source[value.start_tag.end..value_end.start], '<') != null) return unsupported;
    return .{ .text = text_node, .value = value_node };
}

fn ordinalFor(values: names.Values, series: usize, label: Site) !usize {
    for (values.items, 0..) |value, ordinal| {
        if (value.series_node == series and value.text_node == label.text and value.value_node == label.value)
            return ordinal;
    }
    return error.SourceBindingMismatch;
}

fn validateOverlay(entry: *const resources.Entry, chart_path: []const u8, ole_path: []const u8) !void {
    if (!std.mem.eql(u8, entry.chart_path, chart_path) or
        !std.mem.eql(u8, entry.ole_path, ole_path)) return error.AmbiguousChartPair;
    // The resource group includes its seed. Only different path pairs imply
    // additional destinations. The archive proof checks physical owners.
    for (entry.aliases) |alias| {
        if (!std.mem.eql(u8, alias.chart_path, chart_path) or
            !std.mem.eql(u8, alias.ole_path, ole_path)) return error.AmbiguousChartPair;
    }
}

pub fn observe(a: std.mem.Allocator, session: *Session, frame: Frame, target: Target) !Observation {
    var live = try @import("chart_source_context.zig").load(a, session, target.section, target.wrapper);
    defer live.deinit(a);
    const live_tree = &session.sections[target.section].tree;
    const objects = try @import("chart_pair_target.zig").objects(live_tree, target.wrapper);
    for ([_]usize{ objects.chart, objects.ole }) |node| {
        if ((try @import("object_geometry_owner.zig").protection(a, live_tree, node)).locked)
            return error.ProtectedChartSeriesRenameOwner;
    }

    const resource = try session.chart_resources.find(live.pair.chart_path, live.pair.ole_path);
    if (resource) |entry| try validateOverlay(entry, live.pair.chart_path, live.pair.ole_path);

    const bytes = try session.save();
    defer session.allocator.free(bytes);
    const pair_source = @import("chart_series_structure_package.zig");
    if (!std.mem.eql(u8, session.source, bytes)) {
        var original_pair = try pair_source.load(a, session.source, target.section, .{ .wrapper = target.wrapper }, session.options.max_output_bytes);
        defer original_pair.deinit(a);
        if (!std.mem.eql(u8, original_pair.xml, live.tree.source)) return error.SourceBindingMismatch;
    }
    var source = try pair_source.load(a, bytes, target.section, .{ .live = &live.pair }, session.options.max_output_bytes);
    defer source.deinit(a);
    try @import("file_transform_security.zig").validate(a, &source.document, session.options.max_xml_bytes);
    if (session.original_header) |*header| try @import("file_transform_security.zig").validateTree(header);
    for (session.sections) |part| try @import("file_transform_security.zig").validateTree(&part.tree);

    var current = try @import("chart_tree.zig").parse(a, source.xml, source.chart_index, .{ .max_xml_bytes = session.options.max_xml_bytes });
    defer current.deinit(a);
    try @import("file_transform_security.zig").validateTree(&current);
    const current_site = try site(&current, target.plot, target.series);
    var values = try names.collect(a, &current, .{});
    defer values.deinit(a);
    const ordinal = try ordinalFor(values, target.series, current_site);

    // The existing history setter writes against the original chart tree.
    // Prove that its ordinal resolves to this same physical label.
    const original_site = try site(&live.tree, target.plot, target.series);
    var original = try names.collect(a, &live.tree, .{});
    defer original.deinit(a);
    if (!std.meta.eql(current_site, original_site) or
        ordinal != try ordinalFor(original, target.series, original_site)) return error.SourceBindingMismatch;

    const current_name = values.items[ordinal].text;
    const setter_values = if (resource) |entry| entry.series_text orelse original else original;
    try setter_values.validateSource(&live.tree);
    if (ordinal >= setter_values.items.len or
        ordinal != try ordinalFor(setter_values, target.series, original_site) or
        !std.mem.eql(u8, setter_values.items[ordinal].text, current_name)) return error.SourceBindingMismatch;

    const binding = [_]u64{
        frame.instance,           frame.view,        frame.revision,     session.mutation_serial,
        target.section,           target.wrapper,    target.plot,        target.series,
        source.pair.wrapper_node, current_site.text, current_site.value,
    };
    var hash = Sha256.init(.{});
    hash.update("hwpjs hwpx series rename v1");
    hash.update(std.mem.asBytes(&binding));
    hash.update(bytes);
    var digest: [digest_bytes]u8 = undefined;
    hash.final(&digest);
    return .{ .ordinal = ordinal, .name = try a.dupe(u8, current_name), .digest = digest };
}

test "guarded chart rename identifies the exact direct label in its typed plot" {
    const a = std.testing.allocator;
    const xml =
        "<c:chartSpace xmlns:c='http://schemas.openxmlformats.org/drawingml/2006/chart'>" ++
        "<c:chart><c:plotArea><c:barChart><c:ser><c:tx><c:v>Same</c:v></c:tx></c:ser></c:barChart>" ++
        "<c:lineChart><c:ser><c:tx><c:v>Same</c:v></c:tx></c:ser></c:lineChart>" ++
        "</c:plotArea></c:chart></c:chartSpace>";
    var tree = try @import("chart_tree.zig").parse(a, xml, 0, .{});
    defer tree.deinit(a);
    var labels = try names.collect(a, &tree, .{});
    defer labels.deinit(a);
    try std.testing.expectEqual(@as(usize, 0), try ordinalFor(labels, 4, try site(&tree, 3, 4)));
    try std.testing.expectEqual(@as(usize, 1), try ordinalFor(labels, 8, try site(&tree, 7, 8)));
    try std.testing.expectError(error.UnsupportedChartSeriesRenameLabel, site(&tree, 3, 8));
}

test "guarded chart rename refuses ambiguous and non-plain labels" {
    const a = std.testing.allocator;
    const variants = [_][]const u8{
        "<c:tx><c:v>A</c:v></c:tx><c:tx><c:v>B</c:v></c:tx>",
        "<c:tx><c:v>A</c:v><c:v>B</c:v></c:tx>",
        "<c:tx><c:v>A</c:v><other/></c:tx>",
        "<c:tx><c:strRef><c:f>Sheet!A1</c:f></c:strRef></c:tx>",
        "<c:tx><c:rich/></c:tx>",
        "<c:tx><c:v><![CDATA[A]]></c:v></c:tx>",
        "<c:tx><c:v>A<!--keep--></c:v></c:tx>",
        "<c:tx><c:v>A<other/></c:v></c:tx>",
        "<c:tx>text<c:v>A</c:v></c:tx>",
    };
    for (variants) |variant| {
        const xml = try std.mem.concat(a, u8, &.{
            "<c:chartSpace xmlns:c='http://schemas.openxmlformats.org/drawingml/2006/chart'>" ++
                "<c:chart><c:plotArea><c:barChart><c:ser>",
            variant,
            "</c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>",
        });
        defer a.free(xml);
        var tree = try @import("chart_tree.zig").parse(a, xml, 0, .{});
        defer tree.deinit(a);
        try std.testing.expectError(error.UnsupportedChartSeriesRenameLabel, site(&tree, 3, 4));
    }
}

test "guarded chart rename rejects a chart whose embedded OLE XML differs" {
    const a = std.testing.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(
        std.testing.io,
        "fixtures/newcharts/chart-create-barChart.hwpx",
        a,
        .limited(1024 * 1024),
    );
    defer a.free(input);
    const editor = @import("editor_session.zig");
    var original = try editor.open(a, input, .{});
    defer original.deinit();
    const wrappers = try @import("chart_current_snapshot.zig").nodes(a, &original, 0);
    defer a.free(wrappers);
    try std.testing.expectEqual(@as(usize, 1), wrappers.len);

    const pair_source = @import("chart_series_structure_package.zig");
    var paired = try pair_source.load(a, input, 0, .{ .wrapper = wrappers[0] }, 1024 * 1024);
    defer paired.deinit(a);
    var chart = try @import("chart_tree.zig").parse(a, paired.xml, paired.chart_index, .{});
    defer chart.deinit(a);
    var plots = try @import("chart_plot_values.zig").collect(a, &chart, .{});
    defer plots.deinit(a);
    const target: Target = .{
        .section = 0,
        .wrapper = @intCast(wrappers[0]),
        .plot = @intCast(plots.plots[0].node),
        .series = @intCast(plots.plots[0].series_nodes[0]),
    };
    const frame: Frame = .{ .instance = 1, .view = 0, .revision = 0 };
    const receipt = try observe(a, &original, frame, target);
    defer receipt.deinit(a);

    const unequal_xml = try std.mem.concat(a, u8, &.{ paired.xml, " " });
    defer a.free(unequal_xml);
    const ole = try @import("chart_create_ole.zig").create(a, unequal_xml);
    defer a.free(ole);
    const mismatch = try @import("../zip/replace_writer.zig").write(a, input, &.{
        .{ .entry_index = paired.ole_index, .bytes = ole },
    }, .{});
    defer a.free(mismatch);
    var broken = try editor.open(a, mismatch, .{});
    defer broken.deinit();
    try std.testing.expectError(error.ChartRepresentationMismatch, observe(a, &broken, frame, target));
    const saved = try broken.save();
    defer a.free(saved);
    try std.testing.expectEqualSlices(u8, mismatch, saved);
}

test "guarded chart rename allows the overlay seed and rejects different destinations" {
    var chart = "Chart/target.xml".*;
    var ole = "BinData/target.ole".*;
    var other_chart = "Chart/other.xml".*;
    var other_ole = "BinData/other.ole".*;
    var aliases = [_]resources.Alias{.{ .chart_path = &chart, .ole_path = &ole }};
    var entry: resources.Entry = .{ .chart_path = &chart, .ole_path = &ole, .points = undefined, .aliases = &aliases };
    try validateOverlay(&entry, &chart, &ole);

    aliases[0].chart_path = &other_chart;
    try std.testing.expectError(error.AmbiguousChartPair, validateOverlay(&entry, &chart, &ole));
    aliases[0] = .{ .chart_path = &chart, .ole_path = &other_ole };
    try std.testing.expectError(error.AmbiguousChartPair, validateOverlay(&entry, &chart, &ole));

    // Values.find can return an entry through a matching alias.
    aliases[0] = .{ .chart_path = &chart, .ole_path = &ole };
    entry.ole_path = &other_ole;
    try std.testing.expectError(error.AmbiguousChartPair, validateOverlay(&entry, &chart, &ole));
}
