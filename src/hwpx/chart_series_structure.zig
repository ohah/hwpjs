//! Source-bound candidate writer for a single authored literal plot.
const std = @import("std");
const create = @import("chart_create_xml.zig");
const model = @import("chart_create_data.zig");
const profiles = @import("chart_create_profile.zig");
const Profile = profiles.Profile;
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

fn seriesXml(w: *Writer, data: model.Data, series: model.Series, id: Identity, profile: ?Profile) !void {
    if (profile) |p| {
        if (profiles.isXY(p.kind)) return @import("chart_create_xy.zig").writeSeries(w, series, p, id.index, id.order);
        if (p.kind == .stockChart) return @import("chart_create_stock.zig").writeSeries(w, data, series, p, id.index, id.order);
    }
    return @import("chart_create_category.zig").writeSeries(w, data, series, profile, id.index, id.order);
}

fn scalar(a: std.mem.Allocator, tree: *const Tree, node: usize) !u32 {
    const view = try tree.attributeValue(a, node, "", "val") orelse return error.UnsupportedChartSeriesStructure;
    const text = try view.toUtf8(a, 10);
    defer a.free(text);
    return @import("chart_cache.zig").unsigned(text, error.UnsupportedChartSeriesStructure);
}

fn readSite(a: std.mem.Allocator, tree: *const Tree, node: usize) !Site {
    const element = tree.elements[node];
    const index = element.first_child orelse return error.UnsupportedChartSeriesStructure;
    const order = tree.elements[index].next_sibling orelse return error.UnsupportedChartSeriesStructure;
    if (!tree.elements[index].is(uri, "idx") or !tree.elements[order].is(uri, "order"))
        return error.UnsupportedChartSeriesStructure;
    const id: Identity = .{ .index = try scalar(a, tree, index), .order = try scalar(a, tree, order) };
    var style: ?usize = null;
    const title = tree.elements[order].next_sibling orelse return error.UnsupportedChartSeriesStructure;
    if (!tree.elements[title].is(uri, "tx")) return error.UnsupportedChartSeriesStructure;
    if (tree.elements[title].next_sibling) |next| {
        if (tree.elements[next].is(uri, "spPr")) style = next;
    }
    return .{ .node = node, .order_node = order, .identity = id, .style = style };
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
        const site = try readSite(a, tree, node);
        if (site.identity.order != len) return error.UnsupportedChartSeriesOrder;
        for (buffer[0..len]) |previous| if (previous.identity.index == site.identity.index)
            return error.UnsupportedChartSeriesStructure;
        buffer[len] = site;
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
    const plot = tree.elements[rows[0].node].parent orelse return error.UnsupportedChartSeriesStructure;
    const canonical = if (profile) |p|
        try create.createFor(a, current, p)
    else
        try create.legacyBar(a, current, try option(a, tree, plot, "barDir", profiles.Direction), try option(a, tree, plot, "grouping", profiles.Grouping));
    defer a.free(canonical);
    var generated = try @import("chart_tree.zig").parse(a, canonical, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    defer generated.deinit(a);
    var generated_buffer: [model.max_series]Site = undefined;
    const generated_rows = try sites(a, &generated, kind, &generated_buffer);
    const expected_shell = try shell(&generated, generated_rows);
    const actual_shell = try shell(tree, rows);
    const area = tree.elements[plot].parent orelse return error.UnsupportedChartSeriesStructure;
    const chart = tree.elements[area].parent orelse return error.UnsupportedChartSeriesStructure;
    const title = try @import("chart_create_title.zig").canonicalNode(a, tree, chart);
    const before_matches = if (title) |node| blk: {
        const element = tree.elements[node];
        const start = element.start_tag.start;
        if (start > expected_shell.before.len or element.end > actual_shell.before.len) break :blk false;
        break :blk same(expected_shell.before[0..start], actual_shell.before[0..start]) and
            same(expected_shell.before[start..], actual_shell.before[element.end..]);
    } else same(expected_shell.before, actual_shell.before);
    if (!before_matches or !same(expected_shell.after, actual_shell.after)) return error.UnsupportedChartSeriesStructure;

    try proveSeries(a, tree, rows, current, false, profile);
}

// The canonical writer escapes text, and emits only numeric attributes in
// series markup. Accept one space before an empty tag's slash without
// normalizing source or admitting changes to attribute/text content.
pub fn matchesAuthoredSource(expected: []const u8, actual: []const u8, allow_empty_tag_space: bool) bool {
    if (!allow_empty_tag_space) return same(expected, actual);
    var offset: usize = 0;
    var in_tag = false;
    for (expected, 0..) |byte, index| {
        if (offset >= actual.len) return false;
        if (in_tag and byte == '/' and index + 1 < expected.len and expected[index + 1] == '>' and actual[offset] == ' ')
            offset += 1;
        if (offset >= actual.len or actual[offset] != byte) return false;
        offset += 1;
        if (byte == '<') in_tag = true;
        if (byte == '>') in_tag = false;
    }
    return offset == actual.len;
}

fn proveSeries(a: std.mem.Allocator, tree: *const Tree, rows: []const Site, current: model.Data, allow_empty_tag_space: bool, profile: ?Profile) !void {
    const exact_series = if (profile) |p|
        profiles.isXY(p.kind) or p.kind == .radarChart or profiles.isSurface(p.kind) or profiles.is3D(p.kind) or p.kind == .pieChart or p.kind == .ofPieChart or p.kind == .stockChart
    else
        false;
    const xml = tree.source;
    var expected: Writer = .{ .a = a };
    defer expected.deinit();
    for (rows, current.series) |site, series| {
        expected.out.clearRetainingCapacity();
        try seriesXml(&expected, current, series, site.identity, profile);
        const element = tree.elements[site.node];
        if (exact_series) {
            if (!same(expected.out.items, tree.sourceOf(site.node))) return error.SourceBindingMismatch;
        } else if (site.style) |style| {
            try validateStyle(tree, style);
            const decoration = tree.elements[style];
            const prefix = xml[element.start_tag.start..decoration.start_tag.start];
            const suffix = xml[decoration.end..element.end];
            const title_close = "</c:tx>";
            const title_end = (std.mem.indexOf(u8, expected.out.items, title_close) orelse return error.SourceBindingMismatch) + title_close.len;
            if (!std.mem.endsWith(u8, prefix, title_close) or
                !std.mem.startsWith(u8, suffix, "<c:cat>") or
                !matchesAuthoredSource(expected.out.items[0..title_end], prefix, allow_empty_tag_space) or
                !matchesAuthoredSource(expected.out.items[title_end..], suffix, allow_empty_tag_space))
                return error.SourceBindingMismatch;
        } else if (!matchesAuthoredSource(expected.out.items, tree.sourceOf(site.node), allow_empty_tag_space)) return error.SourceBindingMismatch;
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
        .barChart,
        .lineChart,
        .areaChart,
        .doughnutChart,
        .scatterChart,
        .bubbleChart,
        .radarChart,
        .surfaceChart,
        .surface3DChart,
        .bar3DChart,
        .line3DChart,
        .area3DChart,
        => {},
        else => return error.UnsupportedChartSeriesStructure,
    }
    var tree = try @import("chart_tree.zig").parse(a, xml, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    defer tree.deinit(a);
    var buffer: [model.max_series]Site = undefined;
    const rows = try sites(a, &tree, @tagName(kind), &buffer);
    try prove(a, &tree, rows, @tagName(kind), current, request.profile);
    var max_index: u32 = 0;
    for (rows) |site| max_index = @max(max_index, site.identity.index);
    const result = try editRows(a, &tree, rows, rows, current, request, max_index);
    errdefer a.free(result.xml);
    var checked = try @import("chart_tree.zig").parse(a, result.xml, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    defer checked.deinit(a);
    const checked_rows = try sites(a, &checked, @tagName(kind), &buffer);
    if (checked_rows.len != rows.len + @as(usize, @intFromBool(request.change == .append)) - @as(usize, @intFromBool(request.change == .remove)))
        return error.SourceBindingMismatch;
    return result;
}

// Orders are dense across the proved inventory. Logical suffixes may be
// physically before the selected plot, so the writer receives source-sorted spans.
fn shiftedOrder(change: Change, changed_order: u32, old: u32) u32 {
    return switch (change) {
        .append => if (old >= changed_order) old + 1 else old,
        .remove => if (old > changed_order) old - 1 else old,
    };
}

fn orderSpan(tree: *const Tree, site: Site) !@import("xml_part_tree.zig").Span {
    const order = tree.elements[site.order_node];
    const source = tree.sourceOf(site.order_node);
    const prefix = "<c:order val=\"";
    if (!std.mem.startsWith(u8, source, prefix)) return error.SourceBindingMismatch;
    const closing_quote = std.mem.indexOfScalarPos(u8, source, prefix.len, '"') orelse return error.SourceBindingMismatch;
    return .{ .start = order.start_tag.start + prefix.len, .end = order.start_tag.start + closing_quote };
}

fn editRows(a: std.mem.Allocator, tree: *const Tree, rows: []const Site, order_inventory: []const Site, current: model.Data, request: Request, max_index: u32) !Result {
    var expected: Writer = .{ .a = a };
    defer expected.deinit();
    var next: [model.max_series]model.Series = undefined;
    @memcpy(next[0..rows.len], current.series);

    var len = rows.len;
    var id: Identity = undefined;
    var changes: [2 * model.max_series]source_writer.Change = undefined;
    var order_values: [2 * model.max_series][10]u8 = undefined;
    var count: usize = 1;
    switch (request.change) {
        .append => |series| {
            if (len == next.len) return error.InvalidChartCreateShape;
            next[len] = series;
            len += 1;
            const last = rows[rows.len - 1];
            id = .{
                .index = std.math.add(u32, max_index, 1) catch return error.ChartSeriesIdentityExhausted,
                .order = last.identity.order + 1,
            };
            const at = tree.elements[last.node].end;
            changes[0] = .{ .start = at, .end = at, .text = "" };
        },
        .remove => |index| {
            for (rows, 0..) |site, i| {
                if (site.identity.index != index) continue;
                if (len == 1) return error.LastChartSeries;
                if (len == 2) {
                    if (request.profile) |profile| {
                        if (profiles.isSurface(profile.kind)) return error.CannotRemoveBelowChartSurfaceSeriesMinimum;
                    }
                }
                len -= 1;
                std.mem.copyForwards(model.Series, next[i..len], next[i + 1 .. len + 1]);
                const element = tree.elements[site.node];
                id = site.identity;
                changes[0] = .{ .start = element.start_tag.start, .end = element.end, .text = "" };
                break;
            } else return error.ChartSeriesNotFound;
        },
    }
    const after: model.Data = .{ .categories = current.categories, .series = next[0..len] };
    try model.validateFor(after, request.profile);
    if (request.change == .append) {
        try seriesXml(&expected, after, after.series[len - 1], id, request.profile);
        changes[0].serialized_xml = expected.out.items;
    }
    for (order_inventory) |site| {
        const order = shiftedOrder(request.change, id.order, site.identity.order);
        if (order == site.identity.order) continue;
        const span = try orderSpan(tree, site);
        const value = try std.fmt.bufPrint(&order_values[count], "{d}", .{order});
        changes[count] = .{ .start = span.start, .end = span.end, .text = value };
        count += 1;
    }
    std.mem.sort(source_writer.Change, changes[0..count], {}, struct {
        fn less(_: void, left: source_writer.Change, right: source_writer.Change) bool {
            return left.start < right.start;
        }
    }.less);
    const output = try source_writer.write(a, tree.source, changes[0..count], model.max_xml_bytes);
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
    return readSingle(a, xml, .series);
}

pub fn readXY(a: std.mem.Allocator, xml: []const u8) !Current {
    return readSingle(a, xml, .xy);
}

pub fn readCategories(a: std.mem.Allocator, xml: []const u8) !Current {
    return readSingle(a, xml, .categories);
}

fn readSingle(a: std.mem.Allocator, xml: []const u8, mode: enum { series, xy, categories }) !Current {
    const xy = mode == .xy;
    const plot_kind = @import("chart_plot_kind.zig");
    var tree = try @import("chart_tree.zig").parse(a, xml, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    defer tree.deinit(a);
    var plot: ?usize = null;
    var p: Profile = undefined;
    for (tree.elements, 0..) |_, node| {
        const kind = plot_kind.selected(&tree, node) orelse continue;
        if (plot != null or profiles.isXY(kind) != xy) return error.UnsupportedChartSeriesStructure;
        plot = node;
        p = switch (kind) {
            .barChart, .bar3DChart => .{
                .kind = kind,
                .bar_direction = try option(a, &tree, node, "barDir", profiles.Direction),
                .grouping = try option(a, &tree, node, "grouping", profiles.Grouping),
            },
            .lineChart, .areaChart, .line3DChart, .area3DChart => .{ .kind = kind, .grouping = try option(a, &tree, node, "grouping", profiles.Grouping) },
            .radarChart => .{ .kind = kind, .radar_style = try option(a, &tree, node, "radarStyle", profiles.RadarStyle) },
            .surfaceChart, .surface3DChart => .{ .kind = kind, .wireframe = (try option(a, &tree, node, "wireframe", enum { @"0", @"1" })) == .@"1" },
            .pieChart, .pie3DChart, .stockChart => if (mode == .categories) .{ .kind = kind } else return error.UnsupportedChartSeriesStructure,
            .ofPieChart => if (mode == .categories) .{
                .kind = kind,
                .of_pie_type = try option(a, &tree, node, "ofPieType", profiles.OfPieType),
            } else return error.UnsupportedChartSeriesStructure,
            .doughnutChart, .bubbleChart => .{ .kind = kind },
            .scatterChart => .{ .kind = kind, .scatter_style = try option(a, &tree, node, "scatterStyle", profiles.ScatterStyle) },
        };
    }
    if (plot == null) return error.UnsupportedChartSeriesStructure;

    var buffer: [model.max_series]Site = undefined;
    const rows = try sites(a, &tree, @tagName(p.kind), &buffer);
    const current = if (xy) try readXYRows(a, &tree, rows, plot.?, p.kind == .bubbleChart) else try readRows(a, &tree, rows, null);
    var data = current.data;
    const identities = current.identities;
    if (p.kind == .stockChart) {
        const layout: profiles.StockLayout = switch (rows.len) {
            3 => .highLowClose,
            4 => .openHighLowClose,
            else => return error.UnsupportedChartSeriesStructure,
        };
        p.stock_layout = layout;
        // Position supplies candidate roles only. The canonical proof below
        // verifies the matching marker envelope and plot layout, never names.
        const stock = try a.dupe(model.Series, data.series);
        for (stock, model.stockRoles(layout)) |*row, role| row.stock_role = role;
        data.series = stock;
    }
    // The original three-field creation wire used its own exact XML shell.
    if (p.kind == .barChart and p.grouping != .standard) {
        if (prove(a, &tree, rows, @tagName(p.kind), data, null)) |_| {
            return .{ .data = data, .profile = null, .identities = identities };
        } else |err| if (err != error.UnsupportedChartSeriesStructure) return err;
    }
    try prove(a, &tree, rows, @tagName(p.kind), data, p);
    return .{ .data = data, .profile = p, .identities = identities };
}

const ReadRows = struct { data: model.Data, identities: []Identity };

fn readRows(a: std.mem.Allocator, tree: *const Tree, rows: []const Site, plot: ?usize) !ReadRows {
    var names = try @import("chart_series_text_values.zig").collect(a, tree, .{ .max_values = if (plot == null) model.max_series else 2 * model.max_series });
    defer names.deinit(a);
    var points = try @import("chart_point_values.zig").collect(a, tree, .{ .max_points = if (plot == null) 2 * model.max_points else 4 * model.max_points });
    defer points.deinit(a);
    const roles = try @import("chart_point_roles.zig").collect(a, tree, &points);
    defer a.free(roles);
    const first_name = if (plot == null) 0 else for (names.items, 0..) |name, i| {
        if (name.series_node == rows[0].node) break i;
    } else return error.UnsupportedChartSeriesStructure;
    const selected_names = names.items[first_name..][0..@min(rows.len, names.items.len - first_name)];
    if (selected_names.len != rows.len or (plot == null and names.items.len != rows.len))
        return error.UnsupportedChartSeriesStructure;
    const series = try a.alloc(model.Series, rows.len);
    const identities = try a.alloc(Identity, rows.len);
    var categories: []const []const u8 = &.{};
    var cursor: usize = if (plot) |node|
        for (roles, 0..) |role, i| {
            if (role.plot_node == node) break i;
        } else return error.UnsupportedChartSeriesStructure
    else
        0;
    for (rows, selected_names, series, identities, 0..) |row, title, *data, *identity, ordinal| {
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
    if (plot) |node| {
        for (roles[cursor..]) |role| if (role.plot_node == node) return error.UnsupportedChartSeriesStructure;
    } else if (cursor != roles.len) return error.UnsupportedChartSeriesStructure;
    const data: model.Data = .{ .series = series, .categories = categories };
    return .{ .data = data, .identities = identities };
}

const point_roles = @import("chart_point_roles.zig");
const point_values = @import("chart_point_values.zig");
const xy_unsupported = error.UnsupportedChartSeriesStructure;

fn numericRole(a: std.mem.Allocator, points: []const point_values.Point, roles: []const point_roles.Binding, cursor: *usize, node: usize, plot: usize, role: point_roles.Role) ![]const []const u8 {
    const start = cursor.*;
    while (cursor.* < roles.len) : (cursor.* += 1) {
        const binding = roles[cursor.*];
        if (binding.series_node != node or binding.role != role) break;
        const point = points[binding.point];
        if (binding.plot_node != plot or point.kind != .numeric_literal or point.index != cursor.* - start or point.level_node != null) return xy_unsupported;
    }
    const length = cursor.* - start;
    if (length == 0 or length > model.max_categories) return xy_unsupported;
    const values = try a.alloc([]const u8, length);
    for (roles[start..cursor.*], values) |binding, *value| value.* = try a.dupe(u8, points[binding.point].value);
    return values;
}

fn readXYRows(a: std.mem.Allocator, tree: *const Tree, rows: []const Site, plot: usize, bubble: bool) !ReadRows {
    var names = try @import("chart_series_text_values.zig").collect(a, tree, .{ .max_values = model.max_series });
    defer names.deinit(a);
    if (names.items.len != rows.len) return xy_unsupported;
    var points = try point_values.collect(a, tree, .{ .max_points = model.max_points });
    defer points.deinit(a);
    const roles = try point_roles.collect(a, tree, &points);
    defer a.free(roles);
    const series = try a.alloc(model.Series, rows.len);
    const identities = try a.alloc(Identity, rows.len);
    var cursor: usize = 0;
    for (rows, names.items, series, identities) |row, name, *data, *identity| {
        if (name.series_node != row.node) return xy_unsupported;
        const x = try numericRole(a, points.points, roles, &cursor, row.node, plot, .x);
        const y = try numericRole(a, points.points, roles, &cursor, row.node, plot, .y);
        const sizes = if (bubble) try numericRole(a, points.points, roles, &cursor, row.node, plot, .bubble_size) else null;
        if (x.len != y.len or (sizes != null and sizes.?.len != x.len)) return xy_unsupported;
        data.* = .{ .name = try a.dupe(u8, name.text), .x_values = x, .values = y, .bubble_sizes = sizes };
        identity.* = row.identity;
    }
    if (cursor != roles.len) return xy_unsupported;
    return .{ .data = .{ .series = series, .categories = &.{} }, .identities = identities };
}

pub const PlotSelection = struct { node: usize, chart_sha256: [32]u8 };

pub const PlotOffer = struct {
    plotNode: usize,
    kind: @import("chart_plot_kind.zig").Kind,
    canAdd: bool,
    canRemove: bool,
};

pub const ComboDiscovery = struct {
    schemaVersion: u32 = 1,
    chartSha256: [32]u8,
    plots: [2]PlotOffer,
};

const Combo = struct {
    current: Current,
    rows: []Site,
    max_index: u32,
    order_inventory: []const Site,
    plot_rows: [2][]Site,
    offers: [2]PlotOffer,
    right_axis: ?@import("chart_axis_values.zig").Axis,
};

fn childrenAllowed(tree: *const Tree, parent: usize, comptime names: anytype) !void {
    var child = tree.elements[parent].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling) {
        inline for (names) |name| {
            if (tree.elements[node].is(uri, name)) break;
        } else return error.UnsupportedChartSeriesStructure;
    }
}

fn axisPair(axes: *const @import("chart_axis_values.zig").Values, area: usize, settings: @import("chart_plot_settings.zig").Settings) !struct { category: @import("chart_axis_values.zig").Axis, value: @import("chart_axis_values.zig").Axis } {
    if (settings.axis_references.len != 2) return error.UnsupportedChartSeriesStructure;
    var category: ?@import("chart_axis_values.zig").Axis = null;
    var value: ?@import("chart_axis_values.zig").Axis = null;
    for (settings.axis_references) |reference| {
        const link = axes.resolve(area, reference.value);
        const node = link.node orelse return error.UnsupportedChartSeriesStructure;
        const axis = for (axes.items) |axis| {
            if (axis.node == node) break axis;
        } else unreachable;
        switch (axis.kind) {
            .catAx => if (category == null) {
                category = axis;
            } else return error.UnsupportedChartSeriesStructure,
            .valAx => if (value == null) {
                value = axis;
            } else return error.UnsupportedChartSeriesStructure,
            else => return error.UnsupportedChartSeriesStructure,
        }
    }
    return .{ .category = category orelse return error.UnsupportedChartSeriesStructure, .value = value orelse return error.UnsupportedChartSeriesStructure };
}

fn inspectCombo(a: std.mem.Allocator, tree: *const Tree, selected: usize) !Combo {
    const unsupported = error.UnsupportedChartSeriesStructure;
    var inventory = try @import("chart_plot_values.zig").collect(a, tree, .{ .max_series = 2 * model.max_series });
    defer inventory.deinit(a);
    if (inventory.plots.len != 2) return unsupported;
    const bar, const line = .{ inventory.plots[0], inventory.plots[1] };
    if (bar.kind != .barChart or line.kind != .lineChart or bar.area_node != line.area_node) return unsupported;
    if (selected != bar.node and selected != line.node) return error.InvalidChartPlotSelection;
    const chart = tree.elements[bar.area_node].parent orelse return unsupported;
    const root = tree.elements[chart].parent orelse return unsupported;
    try childrenAllowed(tree, root, .{"chart"});
    try childrenAllowed(tree, chart, .{ "title", "plotArea", "legend", "plotVisOnly", "dispBlanksAs", "showDLblsOverMax" });
    _ = try @import("chart_create_title.zig").canonicalNode(a, tree, chart);
    try childrenAllowed(tree, bar.area_node, .{ "layout", "barChart", "lineChart", "catAx", "valAx" });
    try childrenAllowed(tree, bar.node, .{ "barDir", "grouping", "varyColors", "ser", "dLbls", "gapWidth", "overlap", "axId" });
    try childrenAllowed(tree, line.node, .{ "grouping", "varyColors", "ser", "dLbls", "axId" });
    for (tree.elements, 0..) |element, node| {
        if (element.is(uri, "legend")) try childrenAllowed(tree, node, .{ "legendPos", "layout", "overlay" });
        if (element.is(uri, "dLbls")) try childrenAllowed(tree, node, .{ "showLegendKey", "showVal", "showCatName", "showSerName", "showPercent", "showBubbleSize", "separator" });
        if (element.is(uri, "extLst") or element.is(uri, "legendEntry") or element.is(uri, "externalData") or element.is(uri, "pivotSource"))
            return unsupported;
    }
    const settings = @import("chart_plot_settings.zig");
    var bars = try settings.read(a, tree, bar.node, .{});
    defer bars.deinit(a);
    var lines = try settings.read(a, tree, line.node, .{});
    defer lines.deinit(a);
    if (bars.direction == null or bars.direction.?.value != .col or bars.grouping == null or bars.grouping.?.value != .clustered or
        lines.grouping == null or lines.grouping.?.value != .standard) return unsupported;
    var axes = try @import("chart_axis_values.zig").collect(a, tree, .{});
    defer axes.deinit(a);
    const placement = try @import("chart_combo_axis_placement.zig").read(a, tree, axes.items) orelse return unsupported;
    const left = try axisPair(&axes, bar.area_node, bars);
    const right = try axisPair(&axes, line.area_node, lines);
    if (left.category.node != right.category.node or left.category.position == null or left.category.position.?.value != .b or
        left.value.position == null or left.value.position.?.value != .l or
        left.category.cross_axis == null or left.category.cross_axis.?.value != left.value.id.?.value or
        left.value.cross_axis == null or left.value.cross_axis.?.value != left.category.id.?.value or
        right.value.cross_axis == null or right.value.cross_axis.?.value != left.category.id.?.value or
        (placement == .shared and left.value.node != right.value.node) or
        (placement == .distinct and (left.value.node == right.value.node or right.value.position == null or right.value.position.?.value != .r)))
        return unsupported;

    const total = bar.series_nodes.len + line.series_nodes.len;
    var orders: [2 * model.max_series]bool = @splat(false);
    if (bar.series_nodes.len > model.max_series or line.series_nodes.len > model.max_series) return unsupported;
    const order_inventory = try a.alloc(Site, total);
    var plot_rows: [2][]Site = undefined;
    var count: usize = 0;
    var maximum: u32 = 0;
    var result: ?Combo = null;
    var common_categories: ?[]const []const u8 = null;
    var offers: [2]PlotOffer = undefined;
    for (inventory.plots, &offers, &plot_rows) |plot, *offer, *plot_row| {
        if (plot.series_nodes.len == 0) return unsupported;
        const rows = order_inventory[count..][0..plot.series_nodes.len];
        plot_row.* = rows;
        for (plot.series_nodes, rows, 0..) |node, *row, i| {
            row.* = try readSite(a, tree, node);
            const id = row.identity;
            if (id.order >= total or orders[id.order] or (i != 0 and id.order != rows[i - 1].identity.order + 1))
                return error.UnsupportedChartSeriesOrder;
            for (order_inventory[0..count]) |previous| if (previous.identity.index == id.index) return unsupported;
            orders[id.order] = true;
            count += 1;
            maximum = @max(maximum, id.index);
        }
        _ = try shell(tree, rows);
        const data = try readRows(a, tree, rows, plot.node);
        try proveSeries(a, tree, rows, data.data, true, null);
        if (common_categories) |expected| {
            if (expected.len != data.data.categories.len) return unsupported;
            for (expected, data.data.categories) |x, y| if (!same(x, y)) return unsupported;
        } else common_categories = data.data.categories;
        const profile: Profile = if (plot.kind == .barChart)
            .{ .kind = .barChart, .bar_direction = .col, .grouping = .clustered }
        else
            .{ .kind = .lineChart, .grouping = .standard };
        try model.validateFor(data.data, profile);
        offer.* = .{
            .plotNode = plot.node,
            .kind = plot.kind,
            .canAdd = rows.len < model.max_series and
                2 * data.data.categories.len * (rows.len + 1) <= model.max_points,
            .canRemove = rows.len > 1,
        };
        if (plot.node == selected) result = .{
            .current = .{ .profile = profile, .data = data.data, .identities = data.identities },
            .rows = rows,
            .max_index = 0,
            .order_inventory = order_inventory,
            .plot_rows = undefined,
            .offers = undefined,
            .right_axis = if (placement == .distinct) right.value else null,
        };
    }
    // Nested or foreign chart series cannot acquire or hide an order slot.
    for (tree.elements) |element| if (element.is(uri, "ser") and element.parent != bar.node and element.parent != line.node)
        return unsupported;
    var combo = result.?;
    if (maximum == std.math.maxInt(u32)) {
        for (&offers) |*offer| offer.canAdd = false;
    }
    combo.max_index = maximum;
    combo.offers = offers;
    combo.plot_rows = plot_rows;
    return combo;
}

pub fn rightAxis(a: std.mem.Allocator, tree: *const Tree) !struct {
    axis: @import("chart_axis_values.zig").Axis,
    line: model.Data,
} {
    const selected = for (tree.elements, 0..) |_, node| {
        if (@import("chart_plot_kind.zig").selected(tree, node) == .lineChart) break node;
    } else return error.UnsupportedChartRightAxisBounds;
    const combo = try inspectCombo(a, tree, selected);
    return .{
        .axis = combo.right_axis orelse return error.UnsupportedChartRightAxisBounds,
        .line = combo.current.data,
    };
}

/// Read-only eligibility from the same source proof used for capture and apply.
pub fn discoverCombo(a: std.mem.Allocator, xml: []const u8) !ComboDiscovery {
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const arena = scratch.allocator();
    var tree = try @import("chart_tree.zig").parse(arena, xml, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    const first = for (tree.elements, 0..) |_, node| {
        if (@import("chart_plot_kind.zig").selected(&tree, node) != null) break node;
    } else return error.UnsupportedChartSeriesStructure;
    const combo = try inspectCombo(arena, &tree, first);
    var digest: [32]u8 = undefined;
    Sha256.hash(xml, &digest, .{});
    return .{ .chartSha256 = digest, .plots = combo.offers };
}

/// Scoped allocator owns the observation.
pub fn readCombo(a: std.mem.Allocator, xml: []const u8, selection: PlotSelection) !Current {
    var hash: [32]u8 = undefined;
    Sha256.hash(xml, &hash, .{});
    if (!std.mem.eql(u8, &hash, &selection.chart_sha256)) return error.StaleChartPlotSelection;
    var tree = try @import("chart_tree.zig").parse(a, xml, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    defer tree.deinit(a);
    const combo = try inspectCombo(a, &tree, selection.node);
    return combo.current;
}

pub fn writeCombo(a: std.mem.Allocator, xml: []const u8, selection: PlotSelection, change: Change) !Result {
    var hash: [32]u8 = undefined;
    Sha256.hash(xml, &hash, .{});
    if (!std.mem.eql(u8, &hash, &selection.chart_sha256)) return error.StaleChartPlotSelection;
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const arena = scratch.allocator();
    var tree = try @import("chart_tree.zig").parse(arena, xml, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    const combo = try inspectCombo(arena, &tree, selection.node);
    const result = try editRows(a, &tree, combo.rows, combo.order_inventory, combo.current.data, .{
        .expected_xml_sha256 = selection.chart_sha256,
        .profile = combo.current.profile,
        .change = change,
    }, combo.max_index);
    errdefer a.free(result.xml);
    var checked = try @import("chart_tree.zig").parse(arena, result.xml, 0, .{ .max_xml_bytes = model.max_xml_bytes });
    const reopened = try inspectCombo(arena, &checked, selection.node);
    try verifyComboRows(combo, reopened, selection.node, change, result.identity);
    return result;
}

fn verifyComboRows(before: Combo, after: Combo, selected: usize, change: Change, changed: Identity) !void {
    for (before.offers, before.plot_rows, after.offers, after.plot_rows) |old_plot, old, new_plot, new| {
        if (old_plot.kind != new_plot.kind) return error.SourceBindingMismatch;
        const selected_plot = old_plot.plotNode == selected;
        var cursor: usize = 0;
        for (old) |site| {
            if (selected_plot and change == .remove and site.identity.index == changed.index) continue;
            if (cursor >= new.len) return error.SourceBindingMismatch;
            const identity = new[cursor].identity;
            if (identity.index != site.identity.index or identity.order != shiftedOrder(change, changed.order, site.identity.order))
                return error.SourceBindingMismatch;
            cursor += 1;
        }
        if (selected_plot and change == .append) {
            if (cursor >= new.len or !std.meta.eql(new[cursor].identity, changed))
                return error.SourceBindingMismatch;
            cursor += 1;
        }
        if (cursor != new.len) return error.SourceBindingMismatch;
    }
}

test "combo lexical proof accepts only the observed empty-tag space" {
    const expected = "<c:idx val=\"1\"/><c:v>data /&gt;</c:v>";
    const observed = "<c:idx val=\"1\" /><c:v>data /&gt;</c:v>";
    try std.testing.expect(matchesAuthoredSource(expected, observed, true));
    try std.testing.expect(!matchesAuthoredSource(expected, observed, false));
    for ([_][]const u8{
        "<c:idx val=\"1\"  /><c:v>data /&gt;</c:v>",
        "<c:idx val=\"2\" /><c:v>data /&gt;</c:v>",
        "<c:idx val=\"1\" /><c:v>data  /&gt;</c:v>",
        "<c:idx val=\"1\" /><c:v>data /&gt;</c:v> ",
    }) |invalid| try std.testing.expect(!matchesAuthoredSource(expected, invalid, true));
}
