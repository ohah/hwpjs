//! Orientation edits for exact authored 2D and 3D bar plots.
const std = @import("std");
const Tree = @import("chart_tree.zig").Tree;
const Span = @import("xml_part_tree.zig").Span;
const profiles = @import("chart_create_profile.zig");
const structure = @import("chart_series_structure.zig");
const uri = @import("chart_namespace.zig").uri;
const unsupported = error.UnsupportedChartBarDirection;

pub const Direction = profiles.Direction;
pub const Grouping = enum { clustered, stacked, percentStacked };
pub const Kind = enum { barChart, bar3DChart };
pub const Change = struct { expected: Direction, value: Direction };
pub const Observation = struct { direction: Direction, grouping: Grouping, plot_kind: Kind };

pub const Site = struct {
    observation: Observation,
    direction: Span,
    category: Span,
    value: Span,
    grouping: Span,
    overlap: ?Span,
    after_gap: usize,
    observed: bool,
    data: @import("chart_create_data.zig").Data,
};

fn child(tree: *const Tree, node: usize, name: []const u8) !usize {
    var next = tree.elements[node].first_child;
    while (next) |i| : (next = tree.elements[i].next_sibling) {
        if (tree.elements[i].is(uri, name)) return i;
    }
    return unsupported;
}

fn leaf(tree: *const Tree, node: usize, comptime tag: []const u8) !Span {
    const prefix = "<c:" ++ tag ++ " val=\"";
    const raw = tree.sourceOf(node);
    if (!std.mem.startsWith(u8, raw, prefix) or !std.mem.endsWith(u8, raw, "\"/>")) return unsupported;
    const offset = tree.elements[node].start_tag.start;
    return .{ .start = offset + prefix.len, .end = tree.elements[node].end - "\"/>".len };
}

pub fn read(a: std.mem.Allocator, tree: *const Tree) !Site {
    const plot = for (tree.elements, 0..) |_, node| {
        const candidate = @import("chart_plot_kind.zig").selected(tree, node) orelse continue;
        if (candidate != .barChart and candidate != .bar3DChart) return unsupported;
        break node;
    } else return unsupported;
    const grouping_span = try leaf(tree, try child(tree, plot, "grouping"), "grouping");
    const grouping = std.meta.stringToEnum(Grouping, tree.source[grouping_span.start..grouping_span.end]) orelse return unsupported;
    const observed = std.mem.startsWith(u8, tree.source, observed_prefix);
    const current = if (observed) try observedProof(a, tree, plot, grouping) else blk: {
        var plot_child = tree.elements[plot].first_child;
        while (plot_child) |row| : (plot_child = tree.elements[row].next_sibling) {
            if (!tree.elements[row].is(uri, "ser")) continue;
            var series_child = tree.elements[row].first_child;
            while (series_child) |i| : (series_child = tree.elements[i].next_sibling) {
                if (tree.elements[i].is(uri, "spPr")) return unsupported;
            }
        }
        break :blk try structure.readCurrent(a, tree.source);
    };
    const plot_kind: Kind = if (tree.elements[plot].is(uri, "bar3DChart")) .bar3DChart else .barChart;
    const direction_span = try leaf(tree, try child(tree, plot, "barDir"), "barDir");
    const direction = std.meta.stringToEnum(Direction, tree.source[direction_span.start..direction_span.end]) orelse return unsupported;

    // The canonical single-plot shell binds axis IDs 1 and 2 and their
    // reciprocal links. Never rewrite the independent 3D depth axis.
    const area = tree.elements[plot].parent orelse return unsupported;
    const category = try leaf(tree, try child(tree, try child(tree, area, "catAx"), "axPos"), "axPos");
    const value = try leaf(tree, try child(tree, try child(tree, area, "valAx"), "axPos"), "axPos");
    const overlap = if (plot_kind == .barChart and (!observed or grouping != .clustered))
        try leaf(tree, try child(tree, plot, "overlap"), "overlap")
    else
        null;
    return .{
        .observation = .{ .direction = direction, .grouping = grouping, .plot_kind = plot_kind },
        .direction = direction_span,
        .category = category,
        .value = value,
        .grouping = grouping_span,
        .overlap = overlap,
        .after_gap = tree.elements[try child(tree, plot, "gapWidth")].end,
        .observed = observed,
        .data = current.data,
    };
}

pub fn observe(a: std.mem.Allocator, tree: *const Tree) !Observation {
    return (try read(a, tree)).observation;
}

pub fn write(a: std.mem.Allocator, tree: *const Tree, change: Change, limit: usize) ![]u8 {
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const arena = scratch.allocator();
    const site = try read(arena, tree);
    if (site.observation.direction != change.expected) return error.StaleChartBarDirection;
    const column = change.value == .col;
    const output = try @import("xml_source_writer.zig").write(a, tree.source, &.{
        .{ .start = site.direction.start, .end = site.direction.end, .text = @tagName(change.value) },
        .{ .start = site.category.start, .end = site.category.end, .text = if (column) "b" else "l" },
        .{ .start = site.value.start, .end = site.value.end, .text = if (column) "l" else "b" },
    }, limit);
    errdefer a.free(output);
    const parsed = try @import("chart_tree.zig").parse(arena, output, 0, .{ .max_xml_bytes = limit });
    const after = try observe(arena, &parsed);
    if (after.direction != change.value or after.grouping != site.observation.grouping or after.plot_kind != site.observation.plot_kind)
        return error.ChartRepresentationMismatch;
    return output;
}

// The observed authored package carries its own fixed Korean chart envelope.
// Normalize a copy for proof only. The original three orientation spans are
// still the only source bytes modified during publication.
const observed_prefix = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>" ++
    "<c:chartSpace xmlns:c=\"http://schemas.openxmlformats.org/drawingml/2006/chart\" xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\">" ++
    "<c:lang val=\"ko-KR\"/><c:chart>";
const canonical_prefix = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>" ++
    "<c:chartSpace xmlns:c=\"http://schemas.openxmlformats.org/drawingml/2006/chart\"><c:chart>";
const title_prefix = "<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang=\"ko-KR\"/><a:t>";
const title_suffix = "</a:t></a:r></a:p></c:rich></c:tx><c:overlay val=\"0\"/></c:title>";
const fill_prefix = "<c:spPr><a:solidFill><a:srgbClr val=\"";
const fill_suffix = "\"/></a:solidFill></c:spPr>";

fn observedProof(a: std.mem.Allocator, tree: *const Tree, plot: usize, grouping: Grouping) !structure.Current {
    const edits_module = @import("xml_source_writer.zig");
    const limits = @import("chart_create_data.zig");
    if (!tree.elements[plot].is(uri, "barChart")) return unsupported;
    const area = tree.elements[plot].parent orelse return unsupported;
    const chart = tree.elements[area].parent orelse return unsupported;
    const title = try child(tree, chart, "title");
    const raw_title = tree.sourceOf(title);
    if (raw_title.len <= title_prefix.len + title_suffix.len or
        !std.mem.startsWith(u8, raw_title, title_prefix) or !std.mem.endsWith(u8, raw_title, title_suffix)) return unsupported;
    const title_text = raw_title[title_prefix.len .. raw_title.len - title_suffix.len];
    if (title_text.len > limits.max_text_bytes) return unsupported;
    var titles = try @import("chart_rich_text_values.zig").collect(a, tree, .{ .max_values = 1 });
    defer titles.deinit(a);
    if (titles.items.len != 1 or titles.items[0].owner_node != title or
        titles.items[0].owner_role != .chart_title or !titles.items[0].plain_text_complete) return unsupported;
    const text = titles.items[0].text;
    @import("chart_create_title.zig").validate(text) catch return unsupported;
    const encoded = try @import("../xml/text_writer.zig").encode(a, text, limits.max_text_bytes);
    defer a.free(encoded);
    if (!std.mem.eql(u8, title_text, encoded)) return unsupported;
    const auto_title = try child(tree, chart, "autoTitleDeleted");
    const prefix_end = tree.elements[auto_title].end;
    if (tree.elements[title].start_tag.start != observed_prefix.len or tree.elements[auto_title].start_tag.start != tree.elements[title].end or
        !std.mem.eql(u8, tree.sourceOf(auto_title), "<c:autoTitleDeleted val=\"0\"/>")) return unsupported;

    var edits: std.ArrayList(edits_module.Change) = .empty;
    defer edits.deinit(a);
    try edits.append(a, .{ .start = 0, .end = prefix_end, .text = "", .serialized_xml = canonical_prefix });
    var plot_child = tree.elements[plot].first_child;
    while (plot_child) |row| : (plot_child = tree.elements[row].next_sibling) {
        if (!tree.elements[row].is(uri, "ser")) continue;
        const style = try child(tree, row, "spPr");
        const tx = try child(tree, row, "tx");
        const cat = try child(tree, row, "cat");
        if (tree.elements[tx].end != tree.elements[style].start_tag.start or
            tree.elements[style].end != tree.elements[cat].start_tag.start) return unsupported;
        const raw = tree.sourceOf(style);
        if (raw.len != fill_prefix.len + 6 + fill_suffix.len or
            !std.mem.startsWith(u8, raw, fill_prefix) or !std.mem.endsWith(u8, raw, fill_suffix)) return unsupported;
        for (raw[fill_prefix.len..][0..6]) |digit|
            if (!std.ascii.isDigit(digit) and !(digit >= 'A' and digit <= 'F')) return unsupported;
        try edits.append(a, .{ .start = tree.elements[style].start_tag.start, .end = tree.elements[style].end, .text = "", .serialized_xml = "" });
    }
    const gap = try child(tree, plot, "gapWidth");
    const after_gap = tree.elements[gap].end;
    if (grouping == .clustered)
        try edits.append(a, .{ .start = after_gap, .end = after_gap, .text = "", .serialized_xml = "<c:overlap val=\"0\"/>" });
    for ([_][]const u8{ "catAx", "valAx" }) |axis_name| {
        const axis = try child(tree, area, axis_name);
        const deletion = try child(tree, axis, "delete");
        const scaling = try child(tree, axis, "scaling");
        const position = try child(tree, axis, "axPos");
        if (tree.elements[scaling].end != tree.elements[deletion].start_tag.start or
            tree.elements[deletion].end != tree.elements[position].start_tag.start or
            !std.mem.eql(u8, tree.sourceOf(deletion), "<c:delete val=\"0\"/>")) return unsupported;
        try edits.append(a, .{ .start = tree.elements[deletion].start_tag.start, .end = tree.elements[deletion].end, .text = "", .serialized_xml = "" });
    }
    const before_visibility = tree.elements[try child(tree, chart, "plotVisOnly")].start_tag.start;
    try edits.append(a, .{ .start = before_visibility, .end = before_visibility, .text = "", .serialized_xml = "<c:legend><c:legendPos val=\"r\"/><c:layout/></c:legend>" });

    const proof = try edits_module.write(a, tree.source, edits.items, limits.max_xml_bytes);
    defer a.free(proof);
    const current = try structure.readCurrent(a, proof);
    if (current.profile != null) return unsupported;
    return current;
}

test "HWPX bar direction exactly transposes typed and legacy authoring shells" {
    const t = std.testing;
    var scratch = std.heap.ArenaAllocator.init(t.allocator);
    defer scratch.deinit();
    const a = scratch.allocator();
    const data: @import("chart_create_data.zig").Data = .{
        .categories = &.{ "A", "B", "C" },
        .series = &.{
            .{ .name = "One", .values = &.{ "4", "-4", "-0" } },
            .{ .name = "Two", .values = &.{ "-2", "2", "0" } },
        },
    };
    const create = @import("chart_create_xml.zig");
    const titles = @import("chart_create_title.zig");
    const parse = @import("chart_tree.zig").parse;
    const limit = @import("chart_create_data.zig").max_xml_bytes;
    for ([_]@import("chart_plot_kind.zig").Kind{ .barChart, .bar3DChart }) |kind| {
        for ([_]profiles.Grouping{ .clustered, .stacked, .percentStacked }) |grouping| {
            const col = try titles.insert(a, try create.createFor(a, data, .{ .kind = kind, .grouping = grouping, .bar_direction = .col }), "  방향 😀 &  ");
            const bar = try titles.insert(a, try create.createFor(a, data, .{ .kind = kind, .grouping = grouping, .bar_direction = .bar }), "  방향 😀 &  ");
            const old = try parse(a, col, 0, .{});
            const next = try parse(a, bar, 0, .{});
            try t.expectEqualStrings(bar, try write(a, &old, .{ .expected = .col, .value = .bar }, limit));
            try t.expectEqualStrings(col, try write(a, &next, .{ .expected = .bar, .value = .col }, limit));
        }
        const unsupported_xml = try create.createFor(a, data, .{ .kind = kind, .grouping = .standard, .bar_direction = .col });
        const tree = try parse(a, unsupported_xml, 0, .{});
        try t.expectError(unsupported, observe(a, &tree));
    }
    const legacy_col = try create.create(a, data);
    const legacy_bar = try create.legacyBar(a, data, .bar, .clustered);
    const old = try parse(a, legacy_col, 0, .{});
    const next = try parse(a, legacy_bar, 0, .{});
    try t.expectEqualStrings(legacy_bar, try write(a, &old, .{ .expected = .col, .value = .bar }, limit));
    try t.expectEqualStrings(legacy_col, try write(a, &next, .{ .expected = .bar, .value = .col }, limit));
    try t.expectEqual(@as(?profiles.Profile, null), (try structure.readCurrent(a, legacy_bar)).profile);
    try t.expectError(error.StaleChartBarDirection, write(a, &old, .{ .expected = .bar, .value = .col }, limit));
}

test "HWPX bar direction observed proof refuses unknown title style linked values and duplicate axis" {
    const t = std.testing;
    var scratch = std.heap.ArenaAllocator.init(t.allocator);
    defer scratch.deinit();
    const a = scratch.allocator();
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/chart-data-edit.hwpx", a, .limited(1024 * 1024));
    var session = try @import("editor_session.zig").open(a, input, .{});
    defer session.deinit();
    const wrappers = try @import("chart_current_snapshot.zig").nodes(a, &session, 0);
    try t.expectEqual(@as(usize, 1), wrappers.len);
    const chart = try @import("chart_source_context.zig").load(a, &session, 0, wrappers[0]);
    try t.expectEqual(Direction.col, (try observe(a, &chart.tree)).direction);
    for ([_]struct { before: []const u8, after: []const u8 }{
        .{ .before = "<a:rPr lang=\"ko-KR\"/>", .after = "<a:rPr lang=\"en-US\"/>" },
        .{ .before = "<a:srgbClr val=\"2563EB\"/>", .after = "<a:schemeClr val=\"accent1\"/>" },
        .{ .before = "<c:cat><c:strLit>", .after = "<c:cat><c:strRef><c:f>Sheet1!A1:A3</c:f></c:strRef><c:strLit>" },
        .{ .before = "<c:catAx><c:axId val=\"1\"/>", .after = "<c:catAx><c:axId val=\"1\"/><c:axId val=\"1\"/>" },
    }) |variant| {
        const xml = try std.mem.replaceOwned(u8, a, chart.tree.source, variant.before, variant.after);
        try t.expect(!std.mem.eql(u8, xml, chart.tree.source));
        const tree = try @import("chart_tree.zig").parse(a, xml, 0, .{});
        if (observe(a, &tree)) |_| return error.ExpectedChartBarDirectionRefusal else |_| {}
    }
}
