//! Only exact own serializer output is admitted. Display support is not edit authority.
pub const Profile = enum {
    spec24_clustered_column_literals_v1,
    spec24_standard_line_literals_v1,
    spec24_clustered_horizontal_bar_literals_v1,
    spec24_standard_pie_literals_v1,
    spec24_standard_doughnut_literals_v1,
    spec24_standard_area_literals_v1,
    spec24_marker_scatter_literals_v1,
    spec24_standard_bubble_literals_v1,
    spec24_stock_hlc_literals_v1,
    spec24_stock_ohlc_literals_v1,
    spec24_line_scatter_literals_v1,
    spec24_line_marker_scatter_literals_v1,
    spec24_smooth_scatter_literals_v1,
    spec24_smooth_marker_scatter_literals_v1,
    spec24_standard_radar_literals_v1,
    spec24_marker_radar_literals_v1,
    spec24_filled_radar_literals_v1,
    spec24_clustered_column_3d_literals_v1,
    spec24_clustered_bar_3d_literals_v1,
    spec24_standard_pie_3d_literals_v1,
    spec24_pie_of_pie_literals_v1,
    spec24_bar_of_pie_literals_v1,
    spec24_standard_line_3d_literals_v1,
    spec24_standard_area_3d_literals_v1,
    spec24_filled_surface_literals_v1,
    spec24_filled_surface_3d_literals_v1,
    spec24_wireframe_surface_3d_literals_v1,
    spec24_wireframe_surface_literals_v1,
    spec24_stacked_column_literals_v1,
    spec24_stacked_bar_literals_v1,
    spec24_percent_stacked_column_literals_v1,
    spec24_percent_stacked_bar_literals_v1,
    spec24_stacked_line_literals_v1,
    spec24_stacked_area_literals_v1,
    spec24_stacked_line_3d_literals_v1,
    spec24_stacked_area_3d_literals_v1,
    spec24_percent_stacked_line_literals_v1,
    spec24_percent_stacked_area_literals_v1,
    spec24_percent_stacked_line_3d_literals_v1,
    spec24_percent_stacked_area_3d_literals_v1,
    spec24_stacked_column_3d_literals_v1,
    spec24_stacked_bar_3d_literals_v1,
    spec24_percent_stacked_column_3d_literals_v1,
    spec24_percent_stacked_bar_3d_literals_v1,
    spec24_column_line_combo_literals_v1,
};
pub const BarDirectionProfiles = struct {
    col: Profile,
    bar: Profile,
};

pub fn barDirectionProfiles(profile: Profile) ?BarDirectionProfiles {
    return switch (profile) {
        .spec24_clustered_column_literals_v1, .spec24_clustered_horizontal_bar_literals_v1 => .{
            .col = .spec24_clustered_column_literals_v1,
            .bar = .spec24_clustered_horizontal_bar_literals_v1,
        },
        .spec24_stacked_column_literals_v1, .spec24_stacked_bar_literals_v1 => .{
            .col = .spec24_stacked_column_literals_v1,
            .bar = .spec24_stacked_bar_literals_v1,
        },
        .spec24_percent_stacked_column_literals_v1, .spec24_percent_stacked_bar_literals_v1 => .{
            .col = .spec24_percent_stacked_column_literals_v1,
            .bar = .spec24_percent_stacked_bar_literals_v1,
        },
        .spec24_clustered_column_3d_literals_v1, .spec24_clustered_bar_3d_literals_v1 => .{
            .col = .spec24_clustered_column_3d_literals_v1,
            .bar = .spec24_clustered_bar_3d_literals_v1,
        },
        .spec24_stacked_column_3d_literals_v1, .spec24_stacked_bar_3d_literals_v1 => .{
            .col = .spec24_stacked_column_3d_literals_v1,
            .bar = .spec24_stacked_bar_3d_literals_v1,
        },
        .spec24_percent_stacked_column_3d_literals_v1, .spec24_percent_stacked_bar_3d_literals_v1 => .{
            .col = .spec24_percent_stacked_column_3d_literals_v1,
            .bar = .spec24_percent_stacked_bar_3d_literals_v1,
        },
        else => null,
    };
}

pub const LineAreaGrouping = enum {
    standard,
    stacked,
    percentStacked,

    pub fn profileFor(self: LineAreaGrouping, kind: @import("../../hwpx/chart_plot_values.zig").Kind) !Profile {
        return switch (kind) {
            .lineChart => switch (self) {
                .standard => .spec24_standard_line_literals_v1,
                .stacked => .spec24_stacked_line_literals_v1,
                .percentStacked => .spec24_percent_stacked_line_literals_v1,
            },
            .areaChart => switch (self) {
                .standard => .spec24_standard_area_literals_v1,
                .stacked => .spec24_stacked_area_literals_v1,
                .percentStacked => .spec24_percent_stacked_area_literals_v1,
            },
            .line3DChart => switch (self) {
                .standard => .spec24_standard_line_3d_literals_v1,
                .stacked => .spec24_stacked_line_3d_literals_v1,
                .percentStacked => .spec24_percent_stacked_line_3d_literals_v1,
            },
            .area3DChart => switch (self) {
                .standard => .spec24_standard_area_3d_literals_v1,
                .stacked => .spec24_stacked_area_3d_literals_v1,
                .percentStacked => .spec24_percent_stacked_area_3d_literals_v1,
            },
            else => error.UnsupportedChartLiteralEditProfile,
        };
    }
};

pub const capability_version: u32 = 31;
pub fn isXY(profile: Profile) bool {
    const chart = @import("create_profile.zig").chartProfile(createProfile(profile)) orelse return false;
    return @import("../../hwpx/chart_create_profile.zig").isXY(chart.kind);
}
pub fn hasSize(profile: Profile) bool {
    return profile == .spec24_standard_bubble_literals_v1;
}
pub fn fromScatterStyle(style: @import("../../hwpx/chart_plot_settings.zig").ScatterStyle) ?Profile {
    return switch (style) {
        .none => null,
        .marker => .spec24_marker_scatter_literals_v1,
        .line => .spec24_line_scatter_literals_v1,
        .lineMarker => .spec24_line_marker_scatter_literals_v1,
        .smooth => .spec24_smooth_scatter_literals_v1,
        .smoothMarker => .spec24_smooth_marker_scatter_literals_v1,
    };
}
pub fn fromRadarStyle(style: @import("../../hwpx/chart_family_settings.zig").RadarStyle) Profile {
    return switch (style) {
        .standard => .spec24_standard_radar_literals_v1,
        .marker => .spec24_marker_radar_literals_v1,
        .filled => .spec24_filled_radar_literals_v1,
    };
}
pub fn createProfile(profile: Profile) @import("create_profile.zig").Profile {
    return switch (profile) {
        .spec24_column_line_combo_literals_v1 => .native_spec24_registered_png_column_line_combo,
        .spec24_wireframe_surface_literals_v1 => .spec24_registered_png_presentation_surface_wireframe_v1,
        .spec24_filled_surface_literals_v1 => .spec24_registered_png_presentation_surface_v1,
        .spec24_filled_surface_3d_literals_v1 => .spec24_registered_png_presentation_surface_3d_v1,
        .spec24_wireframe_surface_3d_literals_v1 => .spec24_registered_png_presentation_surface_3d_wireframe_v1,
        .spec24_stacked_column_literals_v1 => .spec24_registered_png_presentation_stacked_column_v1,
        .spec24_stacked_bar_literals_v1 => .spec24_registered_png_presentation_stacked_bar_v1,
        .spec24_percent_stacked_column_literals_v1 => .spec24_registered_png_presentation_percent_stacked_column_v1,
        .spec24_percent_stacked_bar_literals_v1 => .spec24_registered_png_presentation_percent_stacked_bar_v1,
        .spec24_clustered_column_literals_v1 => .spec24_registered_png_presentation_v1,
        .spec24_stacked_line_literals_v1 => .spec24_registered_png_presentation_stacked_line_v1,
        .spec24_stacked_area_literals_v1 => .spec24_registered_png_presentation_stacked_area_v1,
        .spec24_stacked_line_3d_literals_v1 => .spec24_registered_png_presentation_stacked_line_3d_v1,
        .spec24_stacked_area_3d_literals_v1 => .spec24_registered_png_presentation_stacked_area_3d_v1,
        .spec24_percent_stacked_line_literals_v1 => .spec24_registered_png_presentation_percent_stacked_line_v1,
        .spec24_percent_stacked_area_literals_v1 => .spec24_registered_png_presentation_percent_stacked_area_v1,
        .spec24_percent_stacked_line_3d_literals_v1 => .spec24_registered_png_presentation_percent_stacked_line_3d_v1,
        .spec24_percent_stacked_area_3d_literals_v1 => .spec24_registered_png_presentation_percent_stacked_area_3d_v1,
        .spec24_stacked_column_3d_literals_v1 => .spec24_registered_png_presentation_stacked_column_3d_v1,
        .spec24_stacked_bar_3d_literals_v1 => .spec24_registered_png_presentation_stacked_bar_3d_v1,
        .spec24_percent_stacked_column_3d_literals_v1 => .spec24_registered_png_presentation_percent_stacked_column_3d_v1,
        .spec24_percent_stacked_bar_3d_literals_v1 => .spec24_registered_png_presentation_percent_stacked_bar_3d_v1,
        .spec24_standard_line_3d_literals_v1 => .spec24_registered_png_presentation_line_3d_v1,
        .spec24_standard_line_literals_v1 => .spec24_registered_png_presentation_line_v1,
        .spec24_standard_pie_literals_v1 => .spec24_registered_png_presentation_pie_v1,
        .spec24_standard_pie_3d_literals_v1 => .spec24_registered_png_presentation_pie_3d_v1,
        .spec24_pie_of_pie_literals_v1 => .spec24_registered_png_presentation_pie_of_pie_v1,
        .spec24_bar_of_pie_literals_v1 => .spec24_registered_png_presentation_bar_of_pie_v1,
        .spec24_standard_doughnut_literals_v1 => .spec24_registered_png_presentation_doughnut_v1,
        .spec24_standard_area_3d_literals_v1 => .spec24_registered_png_presentation_area_3d_v1,
        .spec24_standard_area_literals_v1 => .spec24_registered_png_presentation_area_v1,
        .spec24_marker_scatter_literals_v1 => .spec24_registered_png_presentation_scatter_v1,
        .spec24_line_scatter_literals_v1 => .spec24_registered_png_presentation_scatter_line_v1,
        .spec24_line_marker_scatter_literals_v1 => .spec24_registered_png_presentation_scatter_line_marker_v1,
        .spec24_smooth_scatter_literals_v1 => .spec24_registered_png_presentation_scatter_smooth_v1,
        .spec24_smooth_marker_scatter_literals_v1 => .spec24_registered_png_presentation_scatter_smooth_marker_v1,
        .spec24_standard_bubble_literals_v1 => .spec24_registered_png_presentation_bubble_v1,
        .spec24_stock_hlc_literals_v1 => .spec24_registered_png_presentation_stock_hlc_v1,
        .spec24_stock_ohlc_literals_v1 => .spec24_registered_png_presentation_stock_ohlc_v1,
        .spec24_standard_radar_literals_v1 => .spec24_registered_png_presentation_radar_standard_v1,
        .spec24_marker_radar_literals_v1 => .spec24_registered_png_presentation_radar_marker_v1,
        .spec24_filled_radar_literals_v1 => .spec24_registered_png_presentation_radar_filled_v1,
        .spec24_clustered_column_3d_literals_v1 => .spec24_registered_png_presentation_column_3d_v1,
        .spec24_clustered_bar_3d_literals_v1 => .spec24_registered_png_presentation_bar_3d_v1,
        .spec24_clustered_horizontal_bar_literals_v1 => .spec24_registered_png_presentation_horizontal_bar_v1,
    };
}
