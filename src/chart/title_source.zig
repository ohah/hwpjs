//! Physical chart title binding shared by display and title edits.
const std = @import("std");
const Tree = @import("../hwpx/chart_tree.zig").Tree;
const model = @import("../hwpx/chart_rich_text_values.zig");
const chart_uri = @import("../hwpx/chart_namespace.zig").uri;
const drawing_uri = "http://schemas.openxmlformats.org/drawingml/2006/main";
const unsupported = error.UnsupportedChartTitle;

/// No source means unsupported. A source with no owner proves title absence.
/// A field or reference can have a title element but no collected text runs.
/// A title element without c:tx is an owner whose text the chart supplies.
/// A single-series radar chart can itself own a display-only title.
pub const Source = struct { owner_node: ?usize };

pub fn read(tree: *const Tree, values: *const @import("display_values.zig").Values) ?Source {
    const plots = values.plots.plots;
    if (plots.len != 1) return null;
    const source = inspect(tree, plots[0].area_node, values.rich_text) orelse return null;
    if (source.owner_node == null and plots[0].kind == .radarChart and plots[0].series_nodes.len == 1) {
        const chart = tree.elements[plots[0].area_node].parent orelse return null;
        if (values.appearance.auto_title == chart) return .{ .owner_node = chart };
    }
    return source;
}

fn inspect(tree: *const Tree, area: usize, rich: model.Values) ?Source {
    const chart = uniqueChild(tree, 0, chart_uri, "chart", null) catch return null;
    if (tree.elements[area].parent != chart or !tree.elements[area].is(chart_uri, "plotArea")) return null;
    var owner: ?usize = null;
    for (tree.elements, 0..) |element, node| {
        if (!element.name.local.equals("title", false)) continue;
        if (owner != null or element.parent != chart or !element.is(chart_uri, "title")) return null;
        owner = node;
    }
    if (owner) |title| {
        if (automatic(tree, title)) {
            for (rich.items) |row| if (row.owner_role == .chart_title) return null;
            return .{ .owner_node = title };
        }
        const ordinal = site(tree, rich) catch return null;
        if (rich.items[ordinal].owner_node != title) return null;
    } else {
        for (rich.items) |row| if (row.owner_role == .chart_title) return null;
    }
    return .{ .owner_node = owner };
}

/// A title without c:tx is named by the chart itself.
fn automatic(tree: *const Tree, title: usize) bool {
    var child = tree.elements[title].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling)
        if (tree.elements[node].is(chart_uri, "tx")) return false;
    return true;
}

fn uniqueChild(tree: *const Tree, parent: usize, ns: []const u8, name: []const u8, allowed: ?[]const []const u8) !usize {
    var found: ?usize = null;
    var cursor = tree.elements[parent].start_tag.end;
    var child = tree.elements[parent].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling) {
        const element = tree.elements[node];
        if (allowed != null and std.mem.trim(u8, tree.source[cursor..element.start_tag.start], " \t\r\n").len != 0) return unsupported;
        cursor = element.end;
        if (element.is(ns, name)) {
            if (found != null) return unsupported;
            found = node;
        } else if (allowed) |peers| {
            for (peers) |other| {
                if (element.is(ns, other)) break;
            } else return unsupported;
        }
    }
    if (allowed != null) {
        const end_tag = tree.elements[parent].end_tag orelse return unsupported;
        if (std.mem.trim(u8, tree.source[cursor..end_tag.start], " \t\r\n").len != 0) return unsupported;
    }
    return found orelse unsupported;
}

pub fn site(tree: *const Tree, values: model.Values) !usize {
    if ((try @import("../xml/encoding.zig").select(tree.source, null)).encoding != .utf8) return unsupported;
    const chart = try uniqueChild(tree, 0, chart_uri, "chart", null);
    const title = try uniqueChild(tree, chart, chart_uri, "title", null);
    const tx = try uniqueChild(tree, title, chart_uri, "tx", &.{ "layout", "overlay", "spPr", "txPr" });
    // Only direct rich text is allowed inside c:tx.
    const rich = try uniqueChild(tree, tx, chart_uri, "rich", &.{});
    const paragraph = try uniqueChild(tree, rich, drawing_uri, "p", &.{ "bodyPr", "lstStyle" });
    const run = try uniqueChild(tree, paragraph, drawing_uri, "r", &.{ "pPr", "endParaRPr" });
    const leaf = try uniqueChild(tree, run, drawing_uri, "t", &.{"rPr"});
    const element = tree.elements[leaf];
    const end_tag = element.end_tag orelse return unsupported;
    if (element.first_child != null) return unsupported;
    if (std.mem.indexOfScalar(u8, tree.source[element.start_tag.end..end_tag.start], '<') != null) return unsupported;
    for (values.items, 0..) |value, ordinal| {
        if (value.owner_node == title and value.text_node == tx and value.rich_node == rich and
            value.paragraph_node == paragraph and value.run_node == run and value.value_node == leaf and
            value.owner_role == .chart_title and value.plain_text_complete) return ordinal;
    }
    return unsupported;
}

test "chart print distinguishes no title from uncollected title fields" {
    const a = std.testing.allocator;
    const opening = "<c:chartSpace xmlns:c='http://schemas.openxmlformats.org/drawingml/2006/chart' xmlns:a='http://schemas.openxmlformats.org/drawingml/2006/main'><c:chart>";
    const end = "</c:chart></c:chartSpace>";
    const title = "<c:title><c:tx><c:rich><a:p><a:r><a:t>title</a:t></a:r></a:p></c:rich></c:tx></c:title>";
    const field = "<c:title><c:tx><c:rich><a:p><a:fld><a:t>field</a:t></a:fld></a:p></c:rich></c:tx></c:title>";
    const area = "<c:plotArea/>";
    for ([_][]const u8{
        opening ++ area ++ end,
        opening ++ title ++ area ++ end,
        opening ++ field ++ area ++ end,
        opening ++ area ++ field ++ end,
        opening ++ title ++ title ++ area ++ end,
        opening ++ "<a:title/>" ++ area ++ end,
        opening ++ "<c:title/>" ++ area ++ end,
    }, 0..) |bytes, i| {
        var tree = try @import("../hwpx/chart_tree.zig").parse(a, bytes, 0, .{});
        defer tree.deinit(a);
        var values = try model.collect(a, &tree, .{});
        defer values.deinit(a);
        const at = try uniqueChild(&tree, 1, chart_uri, "plotArea", null);
        const result = inspect(&tree, at, values);
        switch (i) {
            0 => try std.testing.expect(result.?.owner_node == null),
            1, 6 => try std.testing.expect(result.?.owner_node == 2),
            else => try std.testing.expect(result == null),
        }
    }
}

test "chart print title ownership follows the chart, independent of the single plot kind" {
    const a = std.testing.allocator;
    const display = @import("display_values.zig");
    const prefix = "<c:chartSpace xmlns:c='http://schemas.openxmlformats.org/drawingml/2006/chart' xmlns:a='http://schemas.openxmlformats.org/drawingml/2006/main'><c:chart>";
    const suffix = "</c:chart></c:chartSpace>";
    const title = "<c:title><c:tx><c:rich><a:p><a:r><a:t>T</a:t></a:r></a:p></c:rich></c:tx></c:title>";
    const field = "<c:title><c:tx><c:rich><a:p><a:fld><a:t>F</a:t></a:fld></a:p></c:rich></c:tx></c:title>";
    for (std.meta.tags(@import("../hwpx/chart_plot_kind.zig").Kind)) |kind| {
        for ([_][]const u8{ "", title, field }, 0..) |xml, i| {
            const bytes = try std.fmt.allocPrint(a, prefix ++ "{s}<c:plotArea><c:{s}/></c:plotArea>" ++ suffix, .{ xml, @tagName(kind) });
            defer a.free(bytes);
            var tree = try @import("../hwpx/chart_tree.zig").parse(a, bytes, 0, .{});
            defer tree.deinit(a);
            var values = try display.collectBody(a, &tree, try display.readHeaders(a, &tree), .{});
            defer values.deinit(a);
            try std.testing.expectEqual(@as(usize, 1), values.plots.plots.len);
            try std.testing.expectEqual(kind, values.plots.plots[0].kind);
            const source = read(&tree, &values);
            switch (i) {
                0 => try std.testing.expect(source != null and source.?.owner_node == null),
                1 => try std.testing.expect(source != null and source.?.owner_node == 2),
                else => try std.testing.expect(source == null),
            }
        }
    }
}

test "single series radar has a display title without creating an editable text run" {
    const a = std.testing.allocator;
    const display = @import("display_values.zig");
    const prefix = "<c:chartSpace xmlns:c='http://schemas.openxmlformats.org/drawingml/2006/chart'><c:chart>";
    const plot = "<c:plotArea><c:radarChart><c:ser><c:tx><c:v>speed</c:v></c:tx></c:ser></c:radarChart></c:plotArea>";
    for ([_][]const u8{ "", "<c:autoTitleDeleted val='0'/>", "<c:autoTitleDeleted val='1'/>", "<c:autoTitleDeleted/>", "<c:autoTitleDeleted val='true'/>", "<c:autoTitleDeleted val='0'/><c:autoTitleDeleted val='1'/>" }, 0..) |flags, i| {
        const xml = try std.fmt.allocPrint(a, prefix ++ "{s}" ++ plot ++ "</c:chart></c:chartSpace>", .{flags});
        defer a.free(xml);
        var tree = try @import("../hwpx/chart_tree.zig").parse(a, xml, 0, .{});
        defer tree.deinit(a);
        var values = try display.collectBody(a, &tree, try display.readHeaders(a, &tree), .{});
        defer values.deinit(a);
        const owner: ?usize = if (i < 2) 1 else null;
        try std.testing.expectEqual(owner, values.appearance.auto_title);
        try std.testing.expectEqual(owner, read(&tree, &values).?.owner_node);
        try std.testing.expectError(error.UnsupportedChartTitle, site(&tree, values.rich_text));
    }
}
