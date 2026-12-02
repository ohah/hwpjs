//! Current canonical authored profile proof + exact leaf-span edits. No raster defaults.
const std = @import("std");
const common = @import("../../chart/display_values.zig");
const chart = @import("../../hwpx/chart_create_data.zig");
const Tree = @import("../../hwpx/chart_tree.zig").Tree;
const profiles = @import("literal_edit_profile.zig");
const AxisPlacement = @import("../../hwpx/chart_combo_axis_placement.zig");
const Role = enum { category, value, x, y, size };
fn supportsRole(profile: profiles.Profile, role: Role) bool {
    return switch (role) {
        .category, .value => !profiles.isXY(profile),
        .x, .y => profiles.isXY(profile),
        .size => profiles.hasSize(profile),
    };
}
const Key = struct { series: usize, point: u32, role: Role };
fn freeSeries(a: std.mem.Allocator, series: []const chart.Series) void {
    for (series) |row| {
        a.free(row.values);
        if (row.x_values) |xs| a.free(xs);
        if (row.bubble_sizes) |sizes| a.free(sizes);
    }
}
pub const OwnedData = struct {
    data: chart.Data,
    pub fn deinit(self: *OwnedData, a: std.mem.Allocator) void {
        freeSeries(a, self.data.series);
        a.free(self.data.series);
        a.free(self.data.categories);
        if (self.data.combo) |combo| if (combo.secondary_axis) |bounds| {
            a.free(bounds.minimum);
            a.free(bounds.maximum);
        };
        self.* = undefined;
    }
};
pub const Prepared = struct {
    source_profile: profiles.Profile,
    profile: @import("literal_edit_profile.zig").Profile,
    xml: []u8,
    values: common.Values,
    data: OwnedData,
    changed: bool,
    combo_placement: ?AxisPlacement.Placement = null,
    sha256: [32]u8,
    pub fn deinit(self: *Prepared, a: std.mem.Allocator) void {
        self.data.deinit(a);
        self.values.deinit(a);
        a.free(self.xml);
        self.* = undefined;
    }
};
const Index = struct {
    points: std.AutoHashMapUnmanaged(Key, usize) = .empty,
    series_nodes: []const usize,
    categories: usize,
    owned_series_nodes: ?[]usize = null,
    combo_placement: ?AxisPlacement.Placement = null,
    bar_count: usize = 0,
    x_counts: [chart.max_series]usize = @splat(0),
    profile: @import("literal_edit_profile.zig").Profile,
    fn isXY(self: *const Index) bool {
        return profiles.isXY(self.profile);
    }
    fn deinit(self: *Index, a: std.mem.Allocator) void {
        self.points.deinit(a);
        if (self.owned_series_nodes) |owned| a.free(owned);
    }
};
fn index(a: std.mem.Allocator, tree: *const Tree, values: *const common.Values) !Index {
    if (values.bindings.len != values.points.points.len)
        return error.UnsupportedChartLiteralEditProfile;
    const plots = values.plots.plots;
    var placement: ?AxisPlacement.Placement = null;
    var owned: ?[]usize = null;
    errdefer if (owned) |nodes| a.free(nodes);
    if (plots.len == 2) {
        if (plots[0].kind != .barChart or plots[1].kind != .lineChart or
            plots[0].area_node != plots[1].area_node or plots[0].series_nodes.len == 0 or plots[1].series_nodes.len == 0 or
            plots[0].series_nodes.len + plots[1].series_nodes.len > chart.max_series)
            return error.UnsupportedChartLiteralEditProfile;
        placement = try AxisPlacement.read(a, tree, values.axes.items) orelse return error.UnsupportedChartLiteralEditProfile;
        owned = try std.mem.concat(a, usize, &.{ plots[0].series_nodes, plots[1].series_nodes });
    } else if (plots.len != 1) return error.UnsupportedChartLiteralEditProfile;
    const series: []const usize = if (owned) |nodes| nodes else plots[0].series_nodes;
    if (series.len == 0 or series.len > chart.max_series or values.series_text.items.len != series.len) return error.UnsupportedChartLiteralEditProfile;
    const kind = values.plots.plots[0].kind;
    const profile: @import("literal_edit_profile.zig").Profile = if (placement != null) .spec24_column_line_combo_literals_v1 else switch (kind) {
        .barChart, .bar3DChart => blk: {
            if (values.plot_settings.len != 1) return error.UnsupportedChartLiteralEditProfile;
            const settings = values.plot_settings[0];
            const direction = settings.direction orelse return error.UnsupportedChartLiteralEditProfile;
            const grouping = settings.grouping orelse return error.UnsupportedChartLiteralEditProfile;
            const axis = direction.value orelse return error.UnsupportedChartLiteralEditProfile;
            if (kind == .barChart and grouping.value == .stacked) break :blk switch (axis) {
                .col => .spec24_stacked_column_literals_v1,
                .bar => .spec24_stacked_bar_literals_v1,
            };
            if (kind == .barChart and grouping.value == .percentStacked) break :blk switch (axis) {
                .col => .spec24_percent_stacked_column_literals_v1,
                .bar => .spec24_percent_stacked_bar_literals_v1,
            };
            if (grouping.value != .clustered) return error.UnsupportedChartLiteralEditProfile;
            break :blk switch (axis) {
                .col => if (kind == .bar3DChart) .spec24_clustered_column_3d_literals_v1 else .spec24_clustered_column_literals_v1,
                .bar => if (kind == .bar3DChart) .spec24_clustered_bar_3d_literals_v1 else .spec24_clustered_horizontal_bar_literals_v1,
            };
        },
        .lineChart, .areaChart, .line3DChart, .area3DChart => blk: {
            if (values.plot_settings.len != 1) return error.UnsupportedChartLiteralEditProfile;
            const field = values.plot_settings[0].grouping orelse return error.UnsupportedChartLiteralEditProfile;
            const grouping: profiles.LineAreaGrouping = switch (field.value orelse return error.UnsupportedChartLiteralEditProfile) {
                .standard => .standard,
                .stacked => .stacked,
                .percentStacked => .percentStacked,
                .clustered => return error.UnsupportedChartLiteralEditProfile,
            };
            break :blk try grouping.profileFor(kind);
        },
        .scatterChart => blk: {
            if (values.plot_settings.len != 1) return error.UnsupportedChartLiteralEditProfile;
            const style = values.plot_settings[0].scatter_style orelse return error.UnsupportedChartLiteralEditProfile;
            break :blk profiles.fromScatterStyle(style.value orelse return error.UnsupportedChartLiteralEditProfile) orelse
                return error.UnsupportedChartLiteralEditProfile;
        },
        .radarChart => blk: {
            if (values.plot_settings.len != 1) return error.UnsupportedChartLiteralEditProfile;
            const style = values.plot_settings[0].radar_style orelse return error.UnsupportedChartLiteralEditProfile;
            break :blk profiles.fromRadarStyle(style.value orelse return error.UnsupportedChartLiteralEditProfile);
        },
        .bubbleChart => .spec24_standard_bubble_literals_v1,
        .stockChart => switch (series.len) {
            3 => .spec24_stock_hlc_literals_v1,
            4 => .spec24_stock_ohlc_literals_v1,
            else => return error.UnsupportedChartLiteralEditProfile,
        },
        .surfaceChart, .surface3DChart => blk: {
            if (values.plot_settings.len != 1) return error.UnsupportedChartLiteralEditProfile;
            const settings = values.plot_settings[0].wireframe orelse return error.UnsupportedChartLiteralEditProfile;
            const wireframe = settings.value orelse return error.UnsupportedChartLiteralEditProfile;
            if (kind == .surfaceChart)
                break :blk if (wireframe) .spec24_wireframe_surface_literals_v1 else .spec24_filled_surface_literals_v1;
            break :blk if (wireframe) .spec24_wireframe_surface_3d_literals_v1 else .spec24_filled_surface_3d_literals_v1;
        },
        .pieChart => .spec24_standard_pie_literals_v1,
        .ofPieChart => blk: {
            if (values.plot_settings.len != 1) return error.UnsupportedChartLiteralEditProfile;
            const plot_type = values.plot_settings[0].of_pie_type orelse return error.UnsupportedChartLiteralEditProfile;
            break :blk switch (plot_type.value orelse return error.UnsupportedChartLiteralEditProfile) {
                .pie => .spec24_pie_of_pie_literals_v1,
                .bar => .spec24_bar_of_pie_literals_v1,
            };
        },
        .pie3DChart => .spec24_standard_pie_3d_literals_v1,
        .doughnutChart => .spec24_standard_doughnut_literals_v1,
    };
    var out: Index = .{
        .series_nodes = series,
        .categories = 0,
        .profile = profile,
        .owned_series_nodes = owned,
        .combo_placement = placement,
        .bar_count = if (placement != null) plots[0].series_nodes.len else 0,
    };
    owned = null; // out owns the flattened list on all subsequent paths.
    errdefer out.deinit(a);
    for (values.bindings) |binding| {
        if (binding.point >= values.points.points.len) return error.UnsupportedChartLiteralEditProfile;
        const point = values.points.points[binding.point];
        if (point.level_node != null) return error.UnsupportedChartLiteralEditProfile;
        const role: Role = switch (binding.role) {
            .category => .category,
            .value => .value,
            .x => .x,
            .y => .y,
            .bubble_size => .size,
            else => return error.UnsupportedChartLiteralEditProfile,
        };
        if (!supportsRole(out.profile, role)) return error.UnsupportedChartLiteralEditProfile;
        const point_kind: @TypeOf(point.kind) = if (role == .category) .string_literal else .numeric_literal;
        if (point.kind != point_kind) return error.UnsupportedChartLiteralEditProfile;
        const source = binding.series_node orelse return error.UnsupportedChartLiteralEditProfile;
        const ordinal = std.mem.indexOfScalar(usize, series, source) orelse return error.UnsupportedChartLiteralEditProfile;
        const plot_index: usize = if (placement != null and ordinal >= out.bar_count) 1 else 0;
        if (binding.plot_node != plots[plot_index].node) return error.UnsupportedChartLiteralEditProfile;
        const entry = try out.points.getOrPut(a, .{ .series = ordinal, .point = point.index, .role = role });
        if (entry.found_existing) return error.UnsupportedChartLiteralEditProfile;
        entry.value_ptr.* = binding.point;
        if (ordinal == 0 and role == .category) out.categories += 1;
        if (role == .x) out.x_counts[ordinal] += 1;
    }
    if (out.isXY()) {
        const fields: usize = if (profiles.hasSize(profile)) 3 else 2;
        var total: usize = 0;
        for (out.x_counts[0..series.len]) |count| {
            if (count == 0 or count > chart.max_categories) return error.UnsupportedChartLiteralEditProfile;
            total += count * fields;
        }
        if (values.points.points.len != total) return error.UnsupportedChartLiteralEditProfile;
    } else if (out.categories == 0 or out.categories > chart.max_categories or values.points.points.len != series.len * out.categories * 2) return error.UnsupportedChartLiteralEditProfile;
    return out;
}
fn boundText(a: std.mem.Allocator, tree: *const Tree, node: usize) ![]const u8 {
    const raw = try tree.attributeValue(a, node, "", "val") orelse return error.UnsupportedChartLiteralEditProfile;
    return raw.toUtf8(a, 128);
}

fn secondaryBoundNodes(values: *const common.Values) !struct { min: usize, max: usize } {
    for (values.axes.items) |axis| {
        if (axis.kind != .valAx or axis.position == null or axis.position.?.value != .r) continue;
        const scaling = axis.scaling orelse return error.UnsupportedChartLiteralEditProfile;
        return .{
            .min = (scaling.minimum orelse return error.UnsupportedChartLiteralEditProfile).node,
            .max = (scaling.maximum orelse return error.UnsupportedChartLiteralEditProfile).node,
        };
    }
    return error.UnsupportedChartLiteralEditProfile;
}

fn secondaryBounds(a: std.mem.Allocator, tree: *const Tree, values: *const common.Values) !chart.AxisBounds {
    const nodes = try secondaryBoundNodes(values);
    const minimum = try boundText(a, tree, nodes.min);
    errdefer a.free(minimum);
    return .{ .minimum = minimum, .maximum = try boundText(a, tree, nodes.max) };
}

fn axisValueSpan(tree: *const Tree, node: usize, comptime role: []const u8, expected: []const u8, value: []const u8) !@import("../../hwpx/xml_source_writer.zig").Change {
    const prefix = "<c:" ++ role ++ " val=\"";
    const suffix = "\"/>";
    const raw = tree.sourceOf(node);
    if (!std.mem.startsWith(u8, raw, prefix) or !std.mem.endsWith(u8, raw, suffix) or raw.len < prefix.len + suffix.len)
        return error.SourceBindingMismatch;
    if (!std.mem.eql(u8, raw[prefix.len .. raw.len - suffix.len], expected)) return error.SourceBindingMismatch;
    const element = tree.elements[node];
    return .{ .start = element.start_tag.start + prefix.len, .end = element.end - suffix.len, .text = value };
}

fn writeRightValueAxisBounds(
    a: std.mem.Allocator,
    tree: *const Tree,
    values: *const common.Values,
    placement: ?AxisPlacement.Placement,
    edit: @import("literal_edit_request.zig").RightValueAxisBoundsEdit,
    limit: usize,
) ![]u8 {
    if (placement != .distinct) return error.UnsupportedChartRightValueAxisBounds;
    try @import("literal_edit_request.zig").validateAxisRange(edit.value);
    const nodes = try secondaryBoundNodes(values);
    const high = try axisValueSpan(tree, nodes.max, "max", edit.expected.max, edit.value.max);
    const low = try axisValueSpan(tree, nodes.min, "min", edit.expected.min, edit.value.min);
    // Exact authored XML places max before min. The writer checks span order.
    return @import("../../hwpx/xml_source_writer.zig").write(a, tree.source, &.{ high, low }, limit);
}

/// The full canonical comparison in ownedData proves the title's direct
/// placement, exact encoding and envelope along with the rest of the XML.
pub fn authoredTitle(values: *const common.Values) !?[]const u8 {
    const rich = values.rich_text.items;
    if (rich.len == 0) return null;
    if (rich.len != 1 or rich[0].owner_role != .chart_title or !rich[0].plain_text_complete)
        return error.UnsupportedChartLiteralEditProfile;
    @import("../../hwpx/chart_create_title.zig").validate(rich[0].text) catch
        return error.UnsupportedChartLiteralEditProfile;
    return rich[0].text;
}

fn ownedData(a: std.mem.Allocator, tree: *const Tree, values: *const common.Values, lookup: Index) !OwnedData {
    const cats = try a.alloc([]const u8, lookup.categories);
    errdefer a.free(cats);
    const series = try a.alloc(chart.Series, lookup.series_nodes.len);
    var initialized: usize = 0;
    errdefer {
        freeSeries(a, series[0..initialized]);
        a.free(series);
    }
    const create_profile = @import("create_profile.zig");
    const carrier = profiles.createProfile(lookup.profile);
    // Stock OOXML stores the role by series order, proven by canonical serialization below.
    const stock_roles = if (create_profile.chartProfile(carrier)) |typed|
        if (typed.stock_layout) |layout| chart.stockRoles(layout) else null
    else
        null;
    for (lookup.series_nodes, 0..) |node, si| {
        var name: ?[]const u8 = null;
        for (values.series_text.items) |row| if (row.series_node == node) {
            if (name != null) return error.UnsupportedChartLiteralEditProfile;
            name = row.text;
        };
        const series_name = name orelse return error.UnsupportedChartLiteralEditProfile;
        const count = if (lookup.isXY()) lookup.x_counts[si] else cats.len;
        const nums = try a.alloc([]const u8, count);
        series[si] = .{ .name = series_name, .values = nums, .stock_role = if (stock_roles) |roles| roles[si] else null };
        initialized += 1;
        if (lookup.combo_placement) |placement| {
            series[si].family = if (si < lookup.bar_count) .column else .line;
            series[si].value_axis = if (placement == .distinct and si >= lookup.bar_count) .secondary else .primary;
        }
        if (lookup.isXY()) {
            const xs = try a.alloc([]const u8, count);
            series[si].x_values = xs;
            const sizes = if (profiles.hasSize(lookup.profile)) try a.alloc([]const u8, count) else null;
            series[si].bubble_sizes = sizes;
            for (xs, nums, 0..) |*x, *y, point| {
                const k: u32 = @intCast(point);
                const xi = lookup.points.get(.{ .series = si, .point = k, .role = .x }) orelse return error.UnsupportedChartLiteralEditProfile;
                const yi = lookup.points.get(.{ .series = si, .point = k, .role = .y }) orelse return error.UnsupportedChartLiteralEditProfile;
                x.* = values.points.points[xi].value;
                y.* = values.points.points[yi].value;
                if (sizes) |out| {
                    const size = lookup.points.get(.{ .series = si, .point = k, .role = .size }) orelse return error.UnsupportedChartLiteralEditProfile;
                    out[point] = values.points.points[size].value;
                }
            }
        } else for (cats, nums, 0..) |*cat, *number, ci| {
            const k: u32 = @intCast(ci);
            const c = lookup.points.get(.{ .series = si, .point = k, .role = .category }) orelse return error.UnsupportedChartLiteralEditProfile;
            const n = lookup.points.get(.{ .series = si, .point = k, .role = .value }) orelse return error.UnsupportedChartLiteralEditProfile;
            const text = values.points.points[c].value;
            if (si == 0) cat.* = text else if (!std.mem.eql(u8, cat.*, text)) return error.UnsupportedChartLiteralEditProfile;
            number.* = values.points.points[n].value;
        }
    }
    const bounds = if (lookup.combo_placement == .distinct) try secondaryBounds(a, tree, values) else null;
    errdefer if (bounds) |axis| {
        a.free(axis.minimum);
        a.free(axis.maximum);
    };
    const data: chart.Data = .{
        .categories = cats,
        .series = series,
        .combo = if (lookup.combo_placement != null) .{ .secondary_axis = bounds } else null,
    };
    if (data.combo == null and !lookup.isXY() and stock_roles == null) try chart.validate(data);
    const title = try authoredTitle(values);
    const canonical = try create_profile.createWithTitle(a, data, carrier, title);
    defer a.free(canonical);
    // This rejects unknown styles/schema/streams rather than regenerating them.
    if (!std.mem.eql(u8, canonical, tree.source)) return error.UnsupportedChartLiteralEditProfile;
    return .{ .data = data };
}
fn writeChartTitle(
    a: std.mem.Allocator,
    tree: *const Tree,
    values: *const common.Values,
    edit: @import("literal_edit_request.zig").ChartTitle,
    limit: usize,
) ![]u8 {
    const current = try authoredTitle(values);
    const title_writer = @import("../../hwpx/chart_create_title.zig");
    const source_writer = @import("../../hwpx/xml_source_writer.zig");
    if (current) |text| {
        if (!std.mem.eql(u8, text, edit.expected orelse return error.SourceBindingMismatch))
            return error.SourceBindingMismatch;
        if (edit.value) |replacement| {
            try title_writer.validate(replacement);
            return @import("../../hwpx/chart_rich_text_write.zig").write(a, tree, &values.rich_text, 0, replacement, limit);
        }
        // ownedData proved the exact directly owned canonical title envelope.
        const owner = tree.elements[values.rich_text.items[0].owner_node];
        return source_writer.write(a, tree.source, &.{.{ .start = owner.start_tag.start, .end = owner.end, .text = "" }}, limit);
    }
    if (edit.expected != null) return error.SourceBindingMismatch;
    const replacement = edit.value orelse return source_writer.write(a, tree.source, &.{}, limit);
    const output = try title_writer.insert(a, tree.source, replacement);
    errdefer a.free(output);
    if (output.len > limit) return error.LimitExceeded;
    return output;
}

fn writeSeriesName(
    a: std.mem.Allocator,
    tree: *const Tree,
    values: *const @import("../../hwpx/chart_series_text_values.zig").Values,
    lookup: *const Index,
    edit: @import("literal_edit_request.zig").SeriesName,
    limit: usize,
) ![]u8 {
    if (edit.series >= lookup.series_nodes.len) return error.InvalidChartSeriesTextIndex;
    if (edit.expected.len > chart.max_text_bytes or edit.value.len > chart.max_text_bytes) return error.LimitExceeded;
    const node = lookup.series_nodes[edit.series];
    for (values.items, 0..) |row, ordinal| {
        if (row.series_node != node) continue;
        if (!std.mem.eql(u8, row.text, edit.expected)) return error.SourceBindingMismatch;
        // The canonical proof above ensures this is the unique direct text
        // leaf. The shared writer changes only that leaf and rechecks it.
        return @import("../../hwpx/chart_series_text_write.zig").write(a, tree, values, ordinal, edit.value, limit);
    }
    return error.UnsupportedChartLiteralEditProfile;
}

fn writeChartKind(
    a: std.mem.Allocator,
    tree: *const Tree,
    plot: @import("../../hwpx/chart_plot_values.zig").Plot,
    edit: @import("literal_edit_request.zig").ChartKindEdit,
    limit: usize,
) ![]u8 {
    const old = @tagName(edit.expected);
    const new = @tagName(edit.value);
    const element = tree.elements[plot.node];
    const raw = tree.sourceOf(plot.node);
    // The authoring profiles share all bytes except the two plot names.
    const exact_tags = switch (edit.expected) {
        inline else => |kind| std.mem.startsWith(u8, raw, "<c:" ++ @tagName(kind) ++ ">") and
            std.mem.endsWith(u8, raw, "</c:" ++ @tagName(kind) ++ ">"),
    };
    if (!exact_tags)
        return error.SourceBindingMismatch;
    const start = element.start_tag.start + "<c:".len;
    const end = element.end - 1;
    return @import("../../hwpx/xml_source_writer.zig").write(a, tree.source, &.{
        .{ .start = start, .end = start + old.len, .text = new },
        .{ .start = end - old.len, .end = end, .text = new },
    }, limit);
}

fn writeBarDirection(
    a: std.mem.Allocator,
    tree: *const Tree,
    values: *const common.Values,
    edit: @import("literal_edit_request.zig").BarDirectionEdit,
    legacy_pair: bool,
    limit: usize,
) ![]u8 {
    const writer = @import("../../hwpx/xml_source_writer.zig");
    if (edit.expected == edit.value) return writer.write(a, tree.source, &.{}, limit);
    const direction = values.plot_settings[0].direction orelse return error.SourceBindingMismatch;
    const cat = values.axes.items[0].position orelse return error.SourceBindingMismatch;
    const val = values.axes.items[1].position orelse return error.SourceBindingMismatch;
    const horizontal = edit.value == .bar;
    const cat_tag = "<c:axPos val=\"l\"/>";
    const val_tag = "<c:axPos val=\"b\"/>";
    const defaults = @import("../../hwpx/chart_create_xml.zig").legacy_column_value_axis_defaults;
    const val_end = tree.elements[val.node].end;
    if (legacy_pair and horizontal and !std.mem.startsWith(u8, tree.source[val_end..], defaults))
        return error.SourceBindingMismatch;
    // The source profile proof fixes direct axis order and the legacy value-axis slot.
    return writer.write(a, tree.source, &.{
        .{
            .start = tree.elements[direction.node].start_tag.start,
            .end = tree.elements[direction.node].end,
            .text = "",
            .serialized_xml = if (horizontal) "<c:barDir val=\"bar\"/>" else "<c:barDir val=\"col\"/>",
        },
        .{
            .start = tree.elements[cat.node].start_tag.start,
            .end = tree.elements[cat.node].end,
            .text = "",
            .serialized_xml = if (horizontal) cat_tag else val_tag,
        },
        .{
            .start = tree.elements[val.node].start_tag.start,
            .end = val_end + if (legacy_pair and horizontal) defaults.len else @as(usize, 0),
            .text = "",
            .serialized_xml = if (horizontal) val_tag else if (legacy_pair) cat_tag ++ defaults else cat_tag,
        },
    }, limit);
}

fn writeBarGrouping(
    a: std.mem.Allocator,
    tree: *const Tree,
    values: *const common.Values,
    source_profile: profiles.Profile,
    target_profile: profiles.Profile,
    edit: @import("literal_edit_request.zig").BarGroupingEdit,
    limit: usize,
) ![]u8 {
    const writer = @import("../../hwpx/xml_source_writer.zig");
    if (edit.expected == edit.value) return writer.write(a, tree.source, &.{}, limit);
    const settings = values.plot_settings[0];
    const grouping = settings.grouping orelse return error.SourceBindingMismatch;
    const group_start = tree.elements[grouping.node].start_tag.start + "<c:grouping val=\"".len;
    const group_end = tree.elements[grouping.node].end - "\"/>".len;
    var changes: [3]writer.Change = undefined;
    changes[0] = .{ .start = group_start, .end = group_end, .text = @tagName(edit.value) };
    var count: usize = 1;
    if ((edit.expected == .clustered) != (edit.value == .clustered)) {
        const overlap = settings.overlap orelse return error.SourceBindingMismatch;
        changes[count] = .{
            .start = tree.elements[overlap.node].start_tag.start + "<c:overlap val=\"".len,
            .end = tree.elements[overlap.node].end - "\"/>".len,
            .text = if (edit.value == .clustered) "0" else "100",
        };
        count += 1;
    }
    const legacy = profiles.Profile.spec24_clustered_column_literals_v1;
    if (source_profile == legacy or target_profile == legacy) {
        const position = values.axes.items[1].position orelse return error.SourceBindingMismatch;
        const start = tree.elements[position.node].end;
        const defaults = @import("../../hwpx/chart_create_xml.zig").legacy_column_value_axis_defaults;
        if (source_profile == legacy and !std.mem.startsWith(u8, tree.source[start..], defaults))
            return error.SourceBindingMismatch;
        changes[count] = .{
            .start = start,
            .end = if (source_profile == legacy) start + defaults.len else start,
            .text = "",
            .serialized_xml = if (target_profile == legacy) defaults else null,
        };
        count += 1;
    }
    return writer.write(a, tree.source, changes[0..count], limit);
}

fn writeLineAreaGrouping(
    a: std.mem.Allocator,
    tree: *const Tree,
    settings: @import("../../hwpx/chart_plot_settings.zig").Settings,
    edit: @import("literal_edit_request.zig").LineAreaGroupingEdit,
    limit: usize,
) ![]u8 {
    const field = settings.grouping orelse return error.SourceBindingMismatch;
    const element = tree.elements[field.node];
    return @import("../../hwpx/xml_source_writer.zig").write(a, tree.source, &.{.{
        .start = element.start_tag.start + "<c:grouping val=\"".len,
        .end = element.end - "\"/>".len,
        .text = @tagName(edit.value),
    }}, limit);
}

fn writePoints(a: std.mem.Allocator, tree: *const Tree, values: *const common.Values, lookup: *const Index, edits: []const @import("literal_edit_request.zig").Edit, limit: usize) ![]u8 {
    var expanded: std.ArrayList(@import("../../hwpx/chart_point_write.zig").Edit) = .empty;
    defer expanded.deinit(a);
    var seen: std.AutoHashMapUnmanaged(Key, void) = .empty;
    defer seen.deinit(a);
    for (edits) |edit| {
        const series, const ci, const expected, const value, const role: Role = switch (edit) {
            .line_area_grouping => return error.InvalidChartLineAreaGroupingBatch,
            .bar_grouping => return error.InvalidChartBarGroupingBatch,
            .bar_direction => return error.InvalidChartBarDirectionBatch,
            .chart_kind => return error.InvalidChartKindBatch,
            .chart_title => return error.InvalidChartTitleBatch,
            .right_value_axis_bounds => return error.InvalidChartRightValueAxisBoundsBatch,
            .series_name => return error.InvalidChartSeriesNameBatch,
            .category => |v| .{ @as(usize, 0), v.category, v.expected, v.value, .category },
            .value => |v| .{ @as(usize, v.series), v.category, v.expected, v.value, .value },
            .coordinate => |v| .{ @as(usize, v.series), v.point, v.expected, v.value, switch (v.axis) {
                .x => .x,
                .y => .y,
                .size => .size,
            } },
        };
        if (!supportsRole(lookup.profile, role) or series >= lookup.series_nodes.len) return error.InvalidChartPointIndex;
        if (ci >= (if (lookup.isXY()) lookup.x_counts[series] else lookup.categories)) return error.InvalidChartPointIndex;
        if ((try seen.getOrPut(a, .{ .series = series, .point = ci, .role = role })).found_existing) return error.DuplicateChartPointEdit;
        const end = if (role == .category) lookup.series_nodes.len else series + 1;
        var si = series;
        while (si < end) : (si += 1) {
            const point = lookup.points.get(.{ .series = si, .point = ci, .role = role }) orelse return error.UnsupportedChartLiteralEditProfile;
            if (!std.mem.eql(u8, values.points.points[point].value, expected)) return error.SourceBindingMismatch;
            try expanded.append(a, .{ .point = point, .value = value });
        }
    }
    return @import("../../hwpx/chart_point_write.zig").write(a, tree, &values.points, expanded.items, limit);
}
pub fn prepare(a: std.mem.Allocator, source: []const u8, expected_sha256: [32]u8, edits: []const @import("literal_edit_request.zig").Edit, limit: usize) !Prepared {
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(source, &digest, .{});
    if (!std.mem.eql(u8, &digest, &expected_sha256)) return error.SourceBindingMismatch;
    var tree = try @import("../../hwpx/chart_tree.zig").parse(a, source, 0, .{ .max_xml_bytes = chart.max_xml_bytes });
    defer tree.deinit(a);
    var values = try common.collectBody(a, &tree, try common.readHeaders(a, &tree), .{});
    defer values.deinit(a);
    var lookup = try index(a, &tree, &values);
    defer lookup.deinit(a);
    var before = try ownedData(a, &tree, &values, lookup);
    defer before.deinit(a);
    const bound = @min(limit, chart.max_xml_bytes);
    var target_profile = lookup.profile;
    const xml = if (edits.len == 1) switch (edits[0]) {
        .line_area_grouping => |edit| blk: {
            if (values.plots.plots.len != 1) return error.UnsupportedChartLiteralEditProfile;
            const kind = values.plots.plots[0].kind;
            if (lookup.profile != try edit.expected.profileFor(kind)) return error.SourceBindingMismatch;
            target_profile = try edit.value.profileFor(kind);
            break :blk try writeLineAreaGrouping(a, &tree, values.plot_settings[0], edit, bound);
        },
        .bar_grouping => |edit| blk: {
            if (values.plots.plots.len != 1 or values.plots.plots[0].kind != .barChart)
                return error.UnsupportedChartLiteralEditProfile;
            const direction = (values.plot_settings[0].direction orelse return error.SourceBindingMismatch).value orelse return error.SourceBindingMismatch;
            if (lookup.profile != edit.expected.profile(direction)) return error.SourceBindingMismatch;
            target_profile = edit.value.profile(direction);
            break :blk try writeBarGrouping(a, &tree, &values, lookup.profile, target_profile, edit, bound);
        },
        .bar_direction => |edit| blk: {
            const pair = profiles.barDirectionProfiles(lookup.profile) orelse return error.UnsupportedChartLiteralEditProfile;
            const expected = if (edit.expected == .col) pair.col else pair.bar;
            if (lookup.profile != expected) return error.SourceBindingMismatch;
            target_profile = if (edit.value == .col) pair.col else pair.bar;
            break :blk try writeBarDirection(a, &tree, &values, edit, pair.col == .spec24_clustered_column_literals_v1, bound);
        },
        .chart_kind => |edit| blk: {
            switch (lookup.profile) {
                .spec24_standard_line_literals_v1,
                .spec24_standard_area_literals_v1,
                .spec24_standard_line_3d_literals_v1,
                .spec24_standard_area_3d_literals_v1,
                => {},
                else => return error.UnsupportedChartLiteralEditProfile,
            }
            if (lookup.profile != edit.expected.profile()) return error.SourceBindingMismatch;
            if (edit.expected.is3D() != edit.value.is3D()) return error.InvalidChartKindDimension;
            target_profile = edit.value.profile();
            break :blk try writeChartKind(a, &tree, values.plots.plots[0], edit, bound);
        },
        .chart_title => |edit| try writeChartTitle(a, &tree, &values, edit, bound),
        .right_value_axis_bounds => |edit| try writeRightValueAxisBounds(a, &tree, &values, lookup.combo_placement, edit, bound),
        .series_name => |edit| try writeSeriesName(a, &tree, &values.series_text, &lookup, edit, bound),
        else => try writePoints(a, &tree, &values, &lookup, edits, bound),
    } else try writePoints(a, &tree, &values, &lookup, edits, bound);
    errdefer a.free(xml);
    var after_tree = try @import("../../hwpx/chart_tree.zig").parse(a, xml, 0, .{});
    defer after_tree.deinit(a);
    var after = try common.collectBody(a, &after_tree, try common.readHeaders(a, &after_tree), .{});
    errdefer after.deinit(a);
    var after_lookup = try index(a, &after_tree, &after);
    defer after_lookup.deinit(a);
    if (after_lookup.profile != target_profile) return error.UnsupportedChartLiteralEditProfile;
    var data = try ownedData(a, &after_tree, &after, after_lookup);
    errdefer data.deinit(a);
    std.crypto.hash.sha2.Sha256.hash(xml, &digest, .{});
    return .{ .source_profile = lookup.profile, .profile = target_profile, .xml = xml, .values = after, .data = data, .changed = !std.mem.eql(u8, source, xml), .combo_placement = after_lookup.combo_placement, .sha256 = digest };
}
