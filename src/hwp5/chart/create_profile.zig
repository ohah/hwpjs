//! Explicit HWP5 carrier profiles; legacy bytes and sizing remain unchanged.
const std = @import("std");
const data_module = @import("../../hwpx/chart_create_data.zig");
const chart_profiles = @import("../../hwpx/chart_create_profile.zig");
pub const Profile = enum {
    spec24_registered_png_presentation_v1,
    spec24_registered_png_presentation_line_v1,
    spec24_registered_png_presentation_horizontal_bar_v1,
    spec24_registered_png_presentation_pie_v1,
    spec24_registered_png_presentation_doughnut_v1,
    spec24_registered_png_presentation_area_v1,
    spec24_registered_png_presentation_scatter_v1,
    spec24_registered_png_presentation_bubble_v1,
    spec24_registered_png_presentation_stock_hlc_v1,
    spec24_registered_png_presentation_stock_ohlc_v1,
    spec24_registered_png_presentation_scatter_line_v1,
    spec24_registered_png_presentation_scatter_line_marker_v1,
    spec24_registered_png_presentation_scatter_smooth_v1,
    spec24_registered_png_presentation_scatter_smooth_marker_v1,
    spec24_registered_png_presentation_radar_standard_v1,
    spec24_registered_png_presentation_radar_marker_v1,
    spec24_registered_png_presentation_radar_filled_v1,
    spec24_registered_png_presentation_column_3d_v1,
    spec24_registered_png_presentation_bar_3d_v1,
    spec24_registered_png_presentation_pie_3d_v1,
    spec24_registered_png_presentation_pie_of_pie_v1,
    spec24_registered_png_presentation_bar_of_pie_v1,
    spec24_registered_png_presentation_line_3d_v1,
    spec24_registered_png_presentation_area_3d_v1,
    spec24_registered_png_presentation_surface_v1,
    spec24_registered_png_presentation_surface_3d_v1,
    spec24_registered_png_presentation_surface_3d_wireframe_v1,
    spec24_registered_png_presentation_surface_wireframe_v1,
    spec24_registered_png_presentation_stacked_column_v1,
    spec24_registered_png_presentation_stacked_bar_v1,
    spec24_registered_png_presentation_percent_stacked_column_v1,
    spec24_registered_png_presentation_percent_stacked_bar_v1,
    spec24_registered_png_presentation_stacked_line_v1,
    spec24_registered_png_presentation_stacked_area_v1,
    spec24_registered_png_presentation_stacked_line_3d_v1,
    spec24_registered_png_presentation_stacked_area_3d_v1,
    spec24_registered_png_presentation_percent_stacked_line_v1,
    spec24_registered_png_presentation_percent_stacked_area_v1,
    spec24_registered_png_presentation_percent_stacked_line_3d_v1,
    spec24_registered_png_presentation_percent_stacked_area_3d_v1,
    spec24_registered_png_presentation_stacked_column_3d_v1,
    spec24_registered_png_presentation_stacked_bar_3d_v1,
    spec24_registered_png_presentation_percent_stacked_column_3d_v1,
    spec24_registered_png_presentation_percent_stacked_bar_3d_v1,
    // Native-only until the HWP5 wire and painter negotiate this profile.
    native_spec24_registered_png_column_line_combo,
};
pub const version = 21;
pub const combo_version: u32 = 1;
pub const combo_profile = Profile.native_spec24_registered_png_column_line_combo;

pub fn decode(name: []const u8) !Profile {
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-column-line-combo-v1"))
        return combo_profile;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-v1"))
        return .spec24_registered_png_presentation_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-line-v1"))
        return .spec24_registered_png_presentation_line_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-line-3d-v1"))
        return .spec24_registered_png_presentation_line_3d_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-horizontal-bar-v1"))
        return .spec24_registered_png_presentation_horizontal_bar_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-pie-v1"))
        return .spec24_registered_png_presentation_pie_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-doughnut-v1"))
        return .spec24_registered_png_presentation_doughnut_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-area-v1"))
        return .spec24_registered_png_presentation_area_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-area-3d-v1"))
        return .spec24_registered_png_presentation_area_3d_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-scatter-v1"))
        return .spec24_registered_png_presentation_scatter_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-bubble-v1"))
        return .spec24_registered_png_presentation_bubble_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-stock-hlc-v1"))
        return .spec24_registered_png_presentation_stock_hlc_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-stock-ohlc-v1"))
        return .spec24_registered_png_presentation_stock_ohlc_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-scatter-line-v1"))
        return .spec24_registered_png_presentation_scatter_line_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-scatter-line-marker-v1"))
        return .spec24_registered_png_presentation_scatter_line_marker_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-scatter-smooth-v1"))
        return .spec24_registered_png_presentation_scatter_smooth_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-scatter-smooth-marker-v1"))
        return .spec24_registered_png_presentation_scatter_smooth_marker_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-radar-standard-v1"))
        return .spec24_registered_png_presentation_radar_standard_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-radar-marker-v1"))
        return .spec24_registered_png_presentation_radar_marker_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-radar-filled-v1"))
        return .spec24_registered_png_presentation_radar_filled_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-column-3d-v1"))
        return .spec24_registered_png_presentation_column_3d_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-bar-3d-v1"))
        return .spec24_registered_png_presentation_bar_3d_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-pie-3d-v1"))
        return .spec24_registered_png_presentation_pie_3d_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-pie-of-pie-v1"))
        return .spec24_registered_png_presentation_pie_of_pie_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-bar-of-pie-v1"))
        return .spec24_registered_png_presentation_bar_of_pie_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-surface-v1"))
        return .spec24_registered_png_presentation_surface_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-surface-3d-v1"))
        return .spec24_registered_png_presentation_surface_3d_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-surface-3d-wireframe-v1"))
        return .spec24_registered_png_presentation_surface_3d_wireframe_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-surface-wireframe-v1"))
        return .spec24_registered_png_presentation_surface_wireframe_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-stacked-column-v1"))
        return .spec24_registered_png_presentation_stacked_column_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-stacked-bar-v1"))
        return .spec24_registered_png_presentation_stacked_bar_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-percent-stacked-column-v1"))
        return .spec24_registered_png_presentation_percent_stacked_column_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-percent-stacked-bar-v1"))
        return .spec24_registered_png_presentation_percent_stacked_bar_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-stacked-column-3d-v1"))
        return .spec24_registered_png_presentation_stacked_column_3d_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-stacked-bar-3d-v1"))
        return .spec24_registered_png_presentation_stacked_bar_3d_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-stacked-line-v1"))
        return .spec24_registered_png_presentation_stacked_line_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-stacked-area-v1"))
        return .spec24_registered_png_presentation_stacked_area_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-stacked-line-3d-v1"))
        return .spec24_registered_png_presentation_stacked_line_3d_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-stacked-area-3d-v1"))
        return .spec24_registered_png_presentation_stacked_area_3d_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-percent-stacked-column-3d-v1"))
        return .spec24_registered_png_presentation_percent_stacked_column_3d_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-percent-stacked-bar-3d-v1"))
        return .spec24_registered_png_presentation_percent_stacked_bar_3d_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-percent-stacked-line-v1"))
        return .spec24_registered_png_presentation_percent_stacked_line_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-percent-stacked-area-v1"))
        return .spec24_registered_png_presentation_percent_stacked_area_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-percent-stacked-line-3d-v1"))
        return .spec24_registered_png_presentation_percent_stacked_line_3d_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-percent-stacked-area-3d-v1"))
        return .spec24_registered_png_presentation_percent_stacked_area_3d_v1;
    return error.UnsupportedChartCreateProfile;
}

pub fn chartProfile(profile: Profile) ?chart_profiles.Profile {
    return switch (profile) {
        .spec24_registered_png_presentation_surface_wireframe_v1 => .{ .kind = .surfaceChart, .wireframe = true },
        .spec24_registered_png_presentation_surface_v1 => .{ .kind = .surfaceChart, .wireframe = false },
        .spec24_registered_png_presentation_surface_3d_v1 => .{ .kind = .surface3DChart, .wireframe = false },
        .spec24_registered_png_presentation_surface_3d_wireframe_v1 => .{ .kind = .surface3DChart, .wireframe = true },
        .spec24_registered_png_presentation_stacked_column_v1 => .{ .kind = .barChart, .bar_direction = .col, .grouping = .stacked },
        .spec24_registered_png_presentation_stacked_bar_v1 => .{ .kind = .barChart, .bar_direction = .bar, .grouping = .stacked },
        .spec24_registered_png_presentation_percent_stacked_column_v1 => .{ .kind = .barChart, .bar_direction = .col, .grouping = .percentStacked },
        .spec24_registered_png_presentation_percent_stacked_bar_v1 => .{ .kind = .barChart, .bar_direction = .bar, .grouping = .percentStacked },
        .spec24_registered_png_presentation_v1, .native_spec24_registered_png_column_line_combo => null,
        .spec24_registered_png_presentation_pie_v1 => .{ .kind = .pieChart },
        .spec24_registered_png_presentation_pie_3d_v1 => .{ .kind = .pie3DChart },
        .spec24_registered_png_presentation_pie_of_pie_v1 => .{ .kind = .ofPieChart, .of_pie_type = .pie },
        .spec24_registered_png_presentation_bar_of_pie_v1 => .{ .kind = .ofPieChart, .of_pie_type = .bar },
        .spec24_registered_png_presentation_doughnut_v1 => .{ .kind = .doughnutChart },
        .spec24_registered_png_presentation_bubble_v1 => .{ .kind = .bubbleChart },
        .spec24_registered_png_presentation_stock_hlc_v1 => .{ .kind = .stockChart, .stock_layout = .highLowClose },
        .spec24_registered_png_presentation_stock_ohlc_v1 => .{ .kind = .stockChart, .stock_layout = .openHighLowClose },
        .spec24_registered_png_presentation_scatter_v1 => .{ .kind = .scatterChart, .scatter_style = .marker },
        .spec24_registered_png_presentation_scatter_line_v1 => .{ .kind = .scatterChart, .scatter_style = .line },
        .spec24_registered_png_presentation_scatter_line_marker_v1 => .{ .kind = .scatterChart, .scatter_style = .lineMarker },
        .spec24_registered_png_presentation_scatter_smooth_v1 => .{ .kind = .scatterChart, .scatter_style = .smooth },
        .spec24_registered_png_presentation_scatter_smooth_marker_v1 => .{ .kind = .scatterChart, .scatter_style = .smoothMarker },
        .spec24_registered_png_presentation_radar_standard_v1 => .{ .kind = .radarChart, .radar_style = .standard },
        .spec24_registered_png_presentation_radar_marker_v1 => .{ .kind = .radarChart, .radar_style = .marker },
        .spec24_registered_png_presentation_radar_filled_v1 => .{ .kind = .radarChart, .radar_style = .filled },
        .spec24_registered_png_presentation_area_3d_v1 => .{ .kind = .area3DChart, .grouping = .standard },
        .spec24_registered_png_presentation_area_v1 => .{ .kind = .areaChart, .grouping = .standard },
        .spec24_registered_png_presentation_stacked_column_3d_v1 => .{ .kind = .bar3DChart, .bar_direction = .col, .grouping = .stacked },
        .spec24_registered_png_presentation_stacked_bar_3d_v1 => .{ .kind = .bar3DChart, .bar_direction = .bar, .grouping = .stacked },
        .spec24_registered_png_presentation_percent_stacked_column_3d_v1 => .{ .kind = .bar3DChart, .bar_direction = .col, .grouping = .percentStacked },
        .spec24_registered_png_presentation_percent_stacked_bar_3d_v1 => .{ .kind = .bar3DChart, .bar_direction = .bar, .grouping = .percentStacked },
        .spec24_registered_png_presentation_column_3d_v1 => .{ .kind = .bar3DChart, .bar_direction = .col, .grouping = .clustered },
        .spec24_registered_png_presentation_bar_3d_v1 => .{ .kind = .bar3DChart, .bar_direction = .bar, .grouping = .clustered },
        .spec24_registered_png_presentation_horizontal_bar_v1 => .{ .kind = .barChart, .bar_direction = .bar, .grouping = .clustered },
        .spec24_registered_png_presentation_stacked_line_v1 => .{ .kind = .lineChart, .grouping = .stacked },
        .spec24_registered_png_presentation_stacked_area_v1 => .{ .kind = .areaChart, .grouping = .stacked },
        .spec24_registered_png_presentation_stacked_line_3d_v1 => .{ .kind = .line3DChart, .grouping = .stacked },
        .spec24_registered_png_presentation_stacked_area_3d_v1 => .{ .kind = .area3DChart, .grouping = .stacked },
        .spec24_registered_png_presentation_percent_stacked_line_v1 => .{ .kind = .lineChart, .grouping = .percentStacked },
        .spec24_registered_png_presentation_percent_stacked_area_v1 => .{ .kind = .areaChart, .grouping = .percentStacked },
        .spec24_registered_png_presentation_percent_stacked_line_3d_v1 => .{ .kind = .line3DChart, .grouping = .percentStacked },
        .spec24_registered_png_presentation_percent_stacked_area_3d_v1 => .{ .kind = .area3DChart, .grouping = .percentStacked },
        .spec24_registered_png_presentation_line_3d_v1 => .{ .kind = .line3DChart, .grouping = .standard },
        .spec24_registered_png_presentation_line_v1 => .{ .kind = .lineChart, .grouping = .standard },
    };
}
pub fn minimumCoordinatePoints(profile: Profile) usize {
    return switch (profile) {
        .spec24_registered_png_presentation_scatter_line_v1, .spec24_registered_png_presentation_scatter_smooth_v1 => 2,
        else => 1,
    };
}

pub fn validate(data: data_module.Data, profile: Profile) !void {
    if ((data.combo != null) != (profile == .native_spec24_registered_png_column_line_combo)) return error.InvalidChartCombination;
    if (data.combo != null and data.categories.len < 2) return error.InvalidChartCreateShape;
    const typed = chartProfile(profile);
    try data_module.validateFor(data, typed);
    if (typed) |chart| {
        if (chart_profiles.isBar(chart.kind) and chart.grouping == .stacked) try validateSignedStacks(data);
        if (chart.kind == .ofPieChart) {
            if (data.series.len != 1 or data.categories.len < 2) return error.InvalidChartCreateShape;
            try @import("create_pie_admission.zig").validateAutomaticSplit(data.series[0].values);
        }
        // Line segments and filled areas require two category positions.
        switch (chart.kind) {
            .lineChart, .line3DChart, .areaChart, .area3DChart => {
                if (data.categories.len < 2) return error.InvalidChartCreateShape;
                if (chart.grouping == .stacked) try validateAlgebraicStacks(data);
            },
            else => {},
        }
        if (chart.kind == .radarChart and data.categories.len < 3) return error.InvalidChartCreateShape;
        const minimum = minimumCoordinatePoints(profile);
        if (minimum > 1) for (data.series) |series| {
            if (series.values.len < minimum) return error.InvalidChartCreateShape;
        };
    }
    if (profile == .spec24_registered_png_presentation_pie_v1 or profile == .spec24_registered_png_presentation_pie_3d_v1 or profile == .spec24_registered_png_presentation_doughnut_v1) {
        // validateFor enforces one series for pies. Each doughnut ring has its own total.
        for (data.series) |series| try @import("create_pie_admission.zig").validate(series.values);
    }
}
pub fn createWithTitle(a: std.mem.Allocator, data: data_module.Data, profile: Profile, title: ?[]const u8) ![]u8 {
    return createForAxes(a, data, profile, title, .paired_categories);
}

const combo_writer = @import("../../hwpx/chart_create_combination.zig");
pub const Axes = combo_writer.Axes;

// Older HWPJS files have one category axis and two value axes. Bind edits
// to the source arrangement so that changing a value preserves both axes.
pub fn sourceAxes(axis_count: usize) Axes {
    return if (axis_count == 3) .shared_category else .paired_categories;
}

pub fn createForAxes(a: std.mem.Allocator, data: data_module.Data, profile: Profile, title: ?[]const u8, axes: Axes) ![]u8 {
    try validate(data, profile);
    const xml = if (data.combo) |combo|
        try combo_writer.createWithAxes(a, data, combo, axes)
    else
        try @import("../../hwpx/chart_create_xml.zig").createFor(a, data, chartProfile(profile));
    const text = title orelse return xml;
    defer a.free(xml);
    return @import("../../hwpx/chart_create_title.zig").insert(a, xml, text);
}

pub fn create(a: std.mem.Allocator, data: data_module.Data, profile: Profile) ![]u8 {
    return createWithTitle(a, data, profile, null);
}

// Match Canvas accumulation in source series order, with an independent baseline per sign.
fn validateSignedStacks(data: data_module.Data) !void {
    @setFloatMode(.strict);
    for (0..data.categories.len) |category| {
        var positive: f64 = 0;
        var negative: f64 = 0;
        for (data.series) |series| {
            const value = std.fmt.parseFloat(f64, series.values[category]) catch return error.InvalidChartNumericValue;
            const total = if (value < 0) &negative else &positive;
            total.* += value;
            if (!std.math.isFinite(total.*)) return error.ChartStackOverflow;
        }
    }
}

// Match chartLineValues: each intermediate sum is visible in source order.
fn validateAlgebraicStacks(data: data_module.Data) !void {
    @setFloatMode(.strict);
    for (0..data.categories.len) |category| {
        var total: f64 = 0;
        for (data.series) |series| {
            const value = std.fmt.parseFloat(f64, series.values[category]) catch return error.InvalidChartNumericValue;
            total += value;
            if (!std.math.isFinite(total)) return error.ChartLineStackOverflow;
        }
    }
}
