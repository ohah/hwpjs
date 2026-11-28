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
};
pub const capability_version: u32 = 9;
pub fn isXY(profile: Profile) bool {
    return profile == .spec24_marker_scatter_literals_v1 or hasSize(profile);
}
pub fn hasSize(profile: Profile) bool {
    return profile == .spec24_standard_bubble_literals_v1;
}
pub fn createProfile(profile: Profile) @import("create_profile.zig").Profile {
    return switch (profile) {
        .spec24_clustered_column_literals_v1 => .spec24_registered_png_presentation_v1,
        .spec24_standard_line_literals_v1 => .spec24_registered_png_presentation_line_v1,
        .spec24_standard_pie_literals_v1 => .spec24_registered_png_presentation_pie_v1,
        .spec24_standard_doughnut_literals_v1 => .spec24_registered_png_presentation_doughnut_v1,
        .spec24_standard_area_literals_v1 => .spec24_registered_png_presentation_area_v1,
        .spec24_marker_scatter_literals_v1 => .spec24_registered_png_presentation_scatter_v1,
        .spec24_standard_bubble_literals_v1 => .spec24_registered_png_presentation_bubble_v1,
        .spec24_stock_hlc_literals_v1 => .spec24_registered_png_presentation_stock_hlc_v1,
        .spec24_stock_ohlc_literals_v1 => .spec24_registered_png_presentation_stock_ohlc_v1,
        .spec24_clustered_horizontal_bar_literals_v1 => .spec24_registered_png_presentation_horizontal_bar_v1,
    };
}
