//! Explicit Source-only v1 contract. Not a public ABI or UI edit capability.
const std = @import("std");
pub const max_owners = 128;
pub const max_edits = @import("../../hwpx/chart_create_data.zig").max_points + @import("../../hwpx/chart_create_data.zig").max_categories;
pub const max_input_bytes = @import("../../hwpx/chart_create_data.zig").max_input_bytes;
pub const Target = struct { section: usize, owner: @import("ole_sites.zig").Site, physical_id: u16, resource_sha256: [32]u8 };
pub const Leaf = struct { category: u32, expected: []const u8, value: []const u8 };
pub const Axis = enum { x, y, size };
pub const SeriesName = struct { series: u32, expected: []const u8, value: []const u8 };
// Both fields are required on the wire. Null is an explicit absent title.
pub const ChartTitle = struct { expected: ?[]const u8, value: ?[]const u8 };
pub const RightValueAxisBounds = struct { min: []const u8, max: []const u8 };
pub const RightValueAxisBoundsEdit = struct { expected: RightValueAxisBounds, value: RightValueAxisBounds };
pub const ChartKind = enum {
    lineChart,
    areaChart,
    line3DChart,
    area3DChart,

    pub fn is3D(self: ChartKind) bool {
        return self == .line3DChart or self == .area3DChart;
    }

    pub fn plotKind(self: ChartKind) @import("../../hwpx/chart_plot_values.zig").Kind {
        return switch (self) {
            inline else => |kind| @field(@import("../../hwpx/chart_plot_values.zig").Kind, @tagName(kind)),
        };
    }

    pub fn profile(self: ChartKind) @import("literal_edit_profile.zig").Profile {
        return switch (self) {
            .lineChart => .spec24_standard_line_literals_v1,
            .areaChart => .spec24_standard_area_literals_v1,
            .line3DChart => .spec24_standard_line_3d_literals_v1,
            .area3DChart => .spec24_standard_area_3d_literals_v1,
        };
    }
};
pub const ChartKindEdit = struct { expected: ChartKind, value: ChartKind };
pub const BarDirection = @import("../../hwpx/chart_plot_settings.zig").Direction;
pub const BarDirectionEdit = struct { expected: BarDirection, value: BarDirection };
pub const BarGrouping = enum {
    clustered,
    stacked,
    percentStacked,

    pub fn profile(self: BarGrouping, direction: BarDirection, spatial: bool) @import("literal_edit_profile.zig").Profile {
        if (spatial) return switch (self) {
            .clustered => if (direction == .col) .spec24_clustered_column_3d_literals_v1 else .spec24_clustered_bar_3d_literals_v1,
            .stacked => if (direction == .col) .spec24_stacked_column_3d_literals_v1 else .spec24_stacked_bar_3d_literals_v1,
            .percentStacked => if (direction == .col) .spec24_percent_stacked_column_3d_literals_v1 else .spec24_percent_stacked_bar_3d_literals_v1,
        };
        return switch (self) {
            .clustered => if (direction == .col) .spec24_clustered_column_literals_v1 else .spec24_clustered_horizontal_bar_literals_v1,
            .stacked => if (direction == .col) .spec24_stacked_column_literals_v1 else .spec24_stacked_bar_literals_v1,
            .percentStacked => if (direction == .col) .spec24_percent_stacked_column_literals_v1 else .spec24_percent_stacked_bar_literals_v1,
        };
    }
};
pub const BarGroupingEdit = struct { expected: BarGrouping, value: BarGrouping };
pub const LineAreaGrouping = @import("literal_edit_profile.zig").LineAreaGrouping;
pub const LineAreaGroupingEdit = struct { expected: LineAreaGrouping, value: LineAreaGrouping };
pub const Edit = union(enum) {
    line_area_grouping: LineAreaGroupingEdit,
    bar_grouping: BarGroupingEdit,
    bar_direction: BarDirectionEdit,
    chart_kind: ChartKindEdit,
    right_value_axis_bounds: RightValueAxisBoundsEdit,
    chart_title: ChartTitle,
    series_name: SeriesName,
    category: Leaf,
    value: struct { series: u32, category: u32, expected: []const u8, value: []const u8 },
    coordinate: struct { axis: Axis, series: u32, point: u32, expected: []const u8, value: []const u8 },
};
pub const Plan = struct {
    profile: @import("literal_edit_profile.zig").Profile,
    binding: @import("../../model/history_mutation_epoch.zig").Ticket,
    owners: []const Target,
    source_xml_sha256: [32]u8,
    edits: []const Edit,
};
pub const Request = struct { plan: Plan, rendered: ?@import("create_rendered_resources.zig").Payload = null };
pub fn validate(plan: Plan) !void {
    if (plan.owners.len == 0 or plan.owners.len > max_owners or plan.edits.len == 0 or plan.edits.len > max_edits) return error.LimitExceeded;
    var remaining: usize = max_input_bytes;
    for (plan.owners, 0..) |target, i| {
        if (target.owner.ole_layout != .spec24 or target.owner.attributes != 1 or target.owner.opaque_tail_bytes != 0 or target.owner.ordinal == 0 or target.owner.geometry.instance_id == 0) return error.UnsupportedChartLiteralEditOwner;
        if (target.physical_id != plan.owners[0].physical_id or !std.mem.eql(u8, &target.resource_sha256, &plan.owners[0].resource_sha256)) return error.UnsupportedChartLiteralEditMixedResource;
        for (plan.owners[0..i]) |prior| if (prior.section == target.section and prior.owner.control_node == target.owner.control_node) return error.DuplicateChartLiteralEditOwner;
    }
    for (plan.edits) |edit| {
        const expected, const value, const numeric = switch (edit) {
            .line_area_grouping => {
                if (plan.edits.len != 1) return error.InvalidChartLineAreaGroupingBatch;
                continue;
            },
            .bar_grouping => {
                if (plan.edits.len != 1) return error.InvalidChartBarGroupingBatch;
                continue;
            },
            .bar_direction => {
                if (plan.edits.len != 1) return error.InvalidChartBarDirectionBatch;
                continue;
            },
            .chart_kind => {
                if (plan.edits.len != 1) return error.InvalidChartKindBatch;
                continue;
            },
            .right_value_axis_bounds => |v| {
                if (plan.edits.len != 1) return error.InvalidChartRightValueAxisBoundsBatch;
                try validateAxisNumbers(v.expected);
                try validateAxisRange(v.value);
                continue;
            },
            .chart_title => |v| blk: {
                if (plan.edits.len != 1) return error.InvalidChartTitleBatch;
                const title = @import("../../hwpx/chart_create_title.zig");
                if (v.expected) |text| try title.validate(text);
                if (v.value) |text| try title.validate(text);
                break :blk .{ v.expected orelse "", v.value orelse "", false };
            },
            .series_name => |v| blk: {
                if (plan.edits.len != 1) return error.InvalidChartSeriesNameBatch;
                break :blk .{ v.expected, v.value, false };
            },
            .category => |v| .{ v.expected, v.value, false },
            .value => |v| .{ v.expected, v.value, true },
            .coordinate => |v| .{ v.expected, v.value, true },
        };
        const limit: usize = if (numeric) 128 else @import("../../hwpx/chart_create_data.zig").max_text_bytes;
        if (expected.len > limit or value.len > limit) return error.LimitExceeded;
        if (!std.unicode.utf8ValidateSlice(expected) or !std.unicode.utf8ValidateSlice(value)) return error.InvalidUtf8;
        if (numeric) try @import("../../hwpx/chart_point_write.zig").validateNumeric(value);
        for ([2]usize{ expected.len, value.len }) |length| {
            if (length > remaining) return error.LimitExceeded;
            remaining -= length;
        }
    }
}

fn validateAxisNumbers(bounds: RightValueAxisBounds) !void {
    for ([2][]const u8{ bounds.min, bounds.max }) |text| {
        if (text.len > 128) return error.LimitExceeded;
        try @import("../../hwpx/chart_point_write.zig").validateNumeric(text);
    }
}

pub fn validateAxisRange(bounds: RightValueAxisBounds) !void {
    try validateAxisNumbers(bounds);
    const low = try std.fmt.parseFloat(f64, bounds.min);
    const high = try std.fmt.parseFloat(f64, bounds.max);
    if (low >= high or !std.math.isFinite(high - low)) return error.InvalidChartCombinationBounds;
}
