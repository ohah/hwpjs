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
};
pub const version = 9;

pub fn decode(name: []const u8) !Profile {
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-v1"))
        return .spec24_registered_png_presentation_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-line-v1"))
        return .spec24_registered_png_presentation_line_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-horizontal-bar-v1"))
        return .spec24_registered_png_presentation_horizontal_bar_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-pie-v1"))
        return .spec24_registered_png_presentation_pie_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-doughnut-v1"))
        return .spec24_registered_png_presentation_doughnut_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-area-v1"))
        return .spec24_registered_png_presentation_area_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-scatter-v1"))
        return .spec24_registered_png_presentation_scatter_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-bubble-v1"))
        return .spec24_registered_png_presentation_bubble_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-stock-hlc-v1"))
        return .spec24_registered_png_presentation_stock_hlc_v1;
    if (std.mem.eql(u8, name, "spec24-registered-png-presentation-stock-ohlc-v1"))
        return .spec24_registered_png_presentation_stock_ohlc_v1;
    return error.UnsupportedChartCreateProfile;
}

pub fn chartProfile(profile: Profile) ?chart_profiles.Profile {
    return switch (profile) {
        .spec24_registered_png_presentation_v1 => null,
        .spec24_registered_png_presentation_pie_v1 => .{ .kind = .pieChart },
        .spec24_registered_png_presentation_doughnut_v1 => .{ .kind = .doughnutChart },
        .spec24_registered_png_presentation_bubble_v1 => .{ .kind = .bubbleChart },
        .spec24_registered_png_presentation_stock_hlc_v1 => .{ .kind = .stockChart, .stock_layout = .highLowClose },
        .spec24_registered_png_presentation_stock_ohlc_v1 => .{ .kind = .stockChart, .stock_layout = .openHighLowClose },
        .spec24_registered_png_presentation_scatter_v1 => .{ .kind = .scatterChart, .scatter_style = .marker },
        .spec24_registered_png_presentation_area_v1 => .{ .kind = .areaChart, .grouping = .standard },
        .spec24_registered_png_presentation_horizontal_bar_v1 => .{ .kind = .barChart, .bar_direction = .bar, .grouping = .clustered },
        .spec24_registered_png_presentation_line_v1 => .{ .kind = .lineChart, .grouping = .standard },
    };
}
pub fn validate(data: data_module.Data, profile: Profile) !void {
    try data_module.validateFor(data, chartProfile(profile));
    if (profile == .spec24_registered_png_presentation_pie_v1 or profile == .spec24_registered_png_presentation_doughnut_v1) {
        if (data.series.len != 1) return error.InvalidChartCreateShape;
        try @import("create_pie_admission.zig").validate(data.series[0].values);
    }
    // Line segments and filled areas require two category positions.
    if ((profile == .spec24_registered_png_presentation_line_v1 or profile == .spec24_registered_png_presentation_area_v1) and data.categories.len < 2)
        return error.InvalidChartCreateShape;
}
pub fn create(a: std.mem.Allocator, data: data_module.Data, profile: Profile) ![]u8 {
    try validate(data, profile);
    return @import("../../hwpx/chart_create_xml.zig").createFor(a, data, chartProfile(profile));
}
