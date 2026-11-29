//! Source-bound candidate writer for a single authored literal plot.
const std = @import("std");
const create = @import("chart_create_xml.zig");
const model = @import("chart_create_data.zig");
const Profile = @import("chart_create_profile.zig").Profile;
const Tree = @import("chart_tree.zig").Tree;
const uri = @import("chart_namespace.zig").uri;
const source_writer = @import("xml_source_writer.zig");
const Writer = @import("chart_create_writer.zig").Writer;
const Sha256 = std.crypto.hash.sha2.Sha256;

pub const Change = union(enum) { append: model.Series, remove: u32 };
pub const Request = struct {
    expected_xml_sha256: [32]u8,
    profile: ?Profile,
    change: Change,
};
pub const Identity = struct { index: u32, order: u32 };
pub const Result = struct { xml: []u8, identity: Identity };

const Site = struct { node: usize, order_node: usize, identity: Identity, style: ?usize };

fn seriesXml(w: *Writer, data: model.Data, series: model.Series, id: Identity) !void {
    try w.startSeriesWithIdentity(series, id.index, id.order);
    try w.categories(data, series);
    try w.close("ser");
}

fn scalar(a: std.mem.Allocator, tree: *const Tree, node: usize) !u32 {
    const view = try tree.attributeValue(a, node, "", "val") orelse return error.UnsupportedChartSeriesStructure;
    const text = try view.toUtf8(a, 10);
    defer a.free(text);
    return @import("chart_cache.zig").unsigned(text, error.UnsupportedChartSeriesStructure);
}

fn sites(a: std.mem.Allocator, tree: *const Tree, kind: []const u8, buffer: *[model.max_series]Site) ![]Site {
    var len: usize = 0;
    var plot: ?usize = null;
    for (tree.elements, 0..) |element, node| {
        if (!element.is(uri, "ser")) continue;
        const parent = element.parent orelse return error.UnsupportedChartSeriesStructure;
        if (!tree.elements[parent].is(uri, kind) or (plot != null and plot.? != parent) or len == buffer.len)
            return error.UnsupportedChartSeriesStructure;
        plot = parent;
        const index = element.first_child orelse return error.UnsupportedChartSeriesStructure;
        const order = tree.elements[index].next_sibling orelse return error.UnsupportedChartSeriesStructure;
        if (!tree.elements[index].is(uri, "idx") or !tree.elements[order].is(uri, "order"))
            return error.UnsupportedChartSeriesStructure;
        const id: Identity = .{ .index = try scalar(a, tree, index), .order = try scalar(a, tree, order) };
        if (id.order != len) return error.UnsupportedChartSeriesOrder;
        for (buffer[0..len]) |previous| if (previous.identity.index == id.index)
            return error.UnsupportedChartSeriesStructure;
        var style: ?usize = null;
        const title = tree.elements[order].next_sibling orelse return error.UnsupportedChartSeriesStructure;
        if (!tree.elements[title].is(uri, "tx")) return error.UnsupportedChartSeriesStructure;
        if (tree.elements[title].next_sibling) |next| {
            if (tree.elements[next].is(uri, "spPr")) style = next;
        }
        buffer[len] = .{ .node = node, .order_node = order, .identity = id, .style = style };
        len += 1;
    }
    if (len == 0) return error.UnsupportedChartSeriesStructure;
    return buffer[0..len];
}

fn shell(tree: *const Tree, rows: []const Site) !struct { before: []const u8, after: []const u8 } {
    const start = tree.elements[rows[0].node].start_tag.start;
    var end = start;
    for (rows) |row| {
        const element = tree.elements[row.node];
        if (element.start_tag.start != end) return error.UnsupportedChartSeriesStructure;
        end = element.end;
    }
    return .{ .before = tree.source[0..start], .after = tree.source[end..] };
}

fn same(a: []const u8, b: []const u8) bool {
    return std.mem.eql(u8, a, b);
}

// Only inline simple DrawingML fills and line styles are admitted. Other style
// trees may carry relationships or extension semantics outside this contract.
fn validateStyle(tree: *const Tree, node: usize) !void {
    const end = tree.elements[node].end;
    for (tree.elements[node + 1 ..]) |element| {
        if (element.start_tag.start >= end) break;
        const allowed = [_][]const u8{ "noFill", "solidFill", "srgbClr", "schemeClr", "alpha", "ln", "prstDash", "round" };
        for (allowed) |name| {
            if (element.is("http://schemas.openxmlformats.org/drawingml/2006/main", name)) break;
        } else return error.UnsupportedChartSeriesStructure;
    }
}

fn prove(a: std.mem.Allocator, tree: *const Tree, rows: []const Site, kind: []const u8, current: model.Data, profile: ?Profile) !void {
    if (rows.len != current.series.len) return error.SourceBindingMismatch;
    const xml = tree.source;
    const canonical = try create.createFor(a, current, profile);
    defer a.free(canonical);
    var generated = try @import("chart_tree.zig").parse(a, canonical, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    defer generated.deinit(a);
    var generated_buffer: [model.max_series]Site = undefined;
    const generated_rows = try sites(a, &generated, kind, &generated_buffer);
    const expected_shell = try shell(&generated, generated_rows);
    const actual_shell = try shell(tree, rows);
    if (!same(expected_shell.before, actual_shell.before) or !same(expected_shell.after, actual_shell.after))
        return error.UnsupportedChartSeriesStructure;

    var expected: Writer = .{ .a = a };
    defer expected.deinit();
    for (rows, current.series) |site, series| {
        expected.out.clearRetainingCapacity();
        try seriesXml(&expected, current, series, site.identity);
        const element = tree.elements[site.node];
        if (site.style) |style| {
            try validateStyle(tree, style);
            const decoration = tree.elements[style];
            const prefix = xml[element.start_tag.start..decoration.start_tag.start];
            const suffix = xml[decoration.end..element.end];
            if (!std.mem.endsWith(u8, prefix, "</c:tx>") or
                !std.mem.startsWith(u8, suffix, "<c:cat>") or
                !std.mem.startsWith(u8, expected.out.items, prefix) or !same(expected.out.items[prefix.len..], suffix))
                return error.SourceBindingMismatch;
        } else if (!same(tree.sourceOf(site.node), expected.out.items)) return error.SourceBindingMismatch;
    }
}

/// `current` is a lexical witness reconstructed from the current XML, in
/// physical series order. Every supplied field is checked against the source.
/// The stable identity is the XML-hash-scoped idx. Order is a zero-based
/// position in this single plot. Deletion shifts only later order scalars.
pub fn write(a: std.mem.Allocator, xml: []const u8, current: model.Data, request: Request) !Result {
    var hash: [32]u8 = undefined;
    Sha256.hash(xml, &hash, .{});
    if (!std.mem.eql(u8, &hash, &request.expected_xml_sha256)) return error.SourceBindingMismatch;
    const kind = if (request.profile) |p| p.kind else .barChart;
    switch (kind) {
        .barChart, .lineChart, .doughnutChart => {},
        else => return error.UnsupportedChartSeriesStructure,
    }
    var tree = try @import("chart_tree.zig").parse(a, xml, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    defer tree.deinit(a);
    var buffer: [model.max_series]Site = undefined;
    const rows = try sites(a, &tree, @tagName(kind), &buffer);
    try prove(a, &tree, rows, @tagName(kind), current, request.profile);
    var max_index: u32 = 0;
    for (rows) |site| max_index = @max(max_index, site.identity.index);
    var expected: Writer = .{ .a = a };
    defer expected.deinit();
    var next: [model.max_series]model.Series = undefined;
    @memcpy(next[0..rows.len], current.series);

    var len = rows.len;
    var id: Identity = undefined;
    var changes: [model.max_series]source_writer.Change = undefined;
    var order_tags: [model.max_series][32]u8 = undefined;
    var count: usize = 1;
    switch (request.change) {
        .append => |series| {
            if (len == next.len) return error.InvalidChartCreateShape;
            next[len] = series;
            len += 1;
            id = .{
                .index = std.math.add(u32, max_index, 1) catch return error.ChartSeriesIdentityExhausted,
                .order = @intCast(len - 1),
            };
            const at = tree.elements[rows[rows.len - 1].node].end;
            changes[0] = .{ .start = at, .end = at, .text = "" };
        },
        .remove => |index| {
            for (rows, 0..) |site, i| {
                if (site.identity.index != index) continue;
                if (len == 1) return error.LastChartSeries;
                len -= 1;
                std.mem.copyForwards(model.Series, next[i..len], next[i + 1 .. len + 1]);
                const element = tree.elements[site.node];
                id = site.identity;
                changes[0] = .{ .start = element.start_tag.start, .end = element.end, .text = "" };
                for (rows[i + 1 ..], i..) |later, ordinal| {
                    const order = tree.elements[later.order_node];
                    const tag = try std.fmt.bufPrint(&order_tags[count], "<c:order val=\"{d}\"/>", .{ordinal});
                    changes[count] = .{ .start = order.start_tag.start, .end = order.end, .text = "", .serialized_xml = tag };
                    count += 1;
                }

                break;
            } else return error.ChartSeriesNotFound;
        },
    }
    const after: model.Data = .{ .categories = current.categories, .series = next[0..len] };
    try model.validateFor(after, request.profile);
    if (request.change == .append) {
        expected.out.clearRetainingCapacity();
        try seriesXml(&expected, after, after.series[len - 1], id);
        changes[0].serialized_xml = expected.out.items;
    }
    const output = try source_writer.write(a, xml, changes[0..count], model.max_xml_bytes);
    errdefer a.free(output);
    var checked = try @import("chart_tree.zig").parse(a, output, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    defer checked.deinit(a);
    const checked_rows = try sites(a, &checked, @tagName(kind), &buffer);
    if (checked_rows.len != len) return error.SourceBindingMismatch;
    return .{ .xml = output, .identity = id };
}

pub const Current = struct {
    data: model.Data,
    profile: ?Profile,
    identities: []const Identity,
};

fn option(a: std.mem.Allocator, tree: *const Tree, plot: usize, name: []const u8, comptime T: type) !T {
    var child = tree.elements[plot].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling) {
        if (!tree.elements[node].is(uri, name)) continue;
        const raw = try tree.attributeValue(a, node, "", "val") orelse break;
        const text = try raw.toUtf8(a, 32);
        defer a.free(text);
        return std.meta.stringToEnum(T, text) orelse break;
    }
    return error.UnsupportedChartSeriesStructure;
}

/// The caller provides a scoped allocator for the returned strings and arrays.
pub fn readCurrent(a: std.mem.Allocator, xml: []const u8) !Current {
    const profiles = @import("chart_create_profile.zig");
    const plot_kind = @import("chart_plot_kind.zig");
    var tree = try @import("chart_tree.zig").parse(a, xml, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    defer tree.deinit(a);
    var plot: ?usize = null;
    var p: Profile = undefined;
    for (tree.elements, 0..) |_, node| {
        const kind = plot_kind.selected(&tree, node) orelse continue;
        if (plot != null) return error.UnsupportedChartSeriesStructure;
        plot = node;
        p = switch (kind) {
            .barChart => .{
                .kind = kind,
                .bar_direction = try option(a, &tree, node, "barDir", profiles.Direction),
                .grouping = try option(a, &tree, node, "grouping", profiles.Grouping),
            },
            .lineChart => .{ .kind = kind, .grouping = try option(a, &tree, node, "grouping", profiles.Grouping) },
            .doughnutChart => .{ .kind = kind },
            else => return error.UnsupportedChartSeriesStructure,
        };
    }
    if (plot == null) return error.UnsupportedChartSeriesStructure;

    var buffer: [model.max_series]Site = undefined;
    const rows = try sites(a, &tree, @tagName(p.kind), &buffer);
    var names = try @import("chart_series_text_values.zig").collect(a, &tree, .{ .max_values = model.max_series });
    defer names.deinit(a);
    var points = try @import("chart_point_values.zig").collect(a, &tree, .{ .max_points = 2 * model.max_points });
    defer points.deinit(a);
    const roles = try @import("chart_point_roles.zig").collect(a, &tree, &points);
    defer a.free(roles);
    if (names.items.len != rows.len) return error.UnsupportedChartSeriesStructure;
    const series = try a.alloc(model.Series, rows.len);
    const identities = try a.alloc(Identity, rows.len);
    var categories: []const []const u8 = &.{};
    var cursor: usize = 0;
    for (rows, names.items, series, identities, 0..) |row, title, *data, *identity, ordinal| {
        if (title.series_node != row.node) return error.UnsupportedChartSeriesStructure;
        const category_start = cursor;
        while (cursor < roles.len and roles[cursor].series_node == row.node and roles[cursor].role == .category) : (cursor += 1) {
            const point = points.points[cursor];
            if (point.kind != .string_literal or point.index != cursor - category_start)
                return error.UnsupportedChartSeriesStructure;
        }
        const length = cursor - category_start;
        if (length == 0 or length > model.max_categories) return error.UnsupportedChartSeriesStructure;
        if (ordinal == 0) {
            const items = try a.alloc([]const u8, length);
            for (items, points.points[category_start..cursor]) |*item, point| item.* = try a.dupe(u8, point.value);
            categories = items;
        } else {
            if (length != categories.len) return error.UnsupportedChartSeriesStructure;
            for (categories, points.points[category_start..cursor]) |category, point| {
                if (!same(category, point.value)) return error.UnsupportedChartSeriesStructure;
            }
        }
        const values = try a.alloc([]const u8, length);
        for (values, 0..) |*value, index| {
            if (cursor >= roles.len or roles[cursor].series_node != row.node or roles[cursor].role != .value)
                return error.UnsupportedChartSeriesStructure;
            const point = points.points[cursor];
            if (point.kind != .numeric_literal or point.index != index)
                return error.UnsupportedChartSeriesStructure;
            value.* = try a.dupe(u8, point.value);
            cursor += 1;
        }
        data.* = .{ .name = try a.dupe(u8, title.text), .values = values };
        identity.* = row.identity;
    }
    if (cursor != roles.len) return error.UnsupportedChartSeriesStructure;
    const data: model.Data = .{ .series = series, .categories = categories };
    // The original three-field creation wire used its own exact XML shell.
    if (p.kind == .barChart and p.bar_direction == .col and p.grouping == .clustered) {
        if (prove(a, &tree, rows, @tagName(p.kind), data, null)) |_| {
            return .{ .data = data, .profile = null, .identities = identities };
        } else |err| if (err != error.UnsupportedChartSeriesStructure) return err;
    }
    try prove(a, &tree, rows, @tagName(p.kind), data, p);
    return .{ .data = data, .profile = p, .identities = identities };
}
