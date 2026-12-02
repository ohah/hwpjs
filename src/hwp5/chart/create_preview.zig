//! Values for the actual shared preview painter, derived from authored chart XML.
//! No document owner, save capability, synthetic raster, or preview cache is read.
const std = @import("std");
pub fn write(a: std.mem.Allocator, data: @import("../../hwpx/chart_create_data.zig").Data, limit: usize) ![]u8 {
    return writeFor(a, data, .spec24_registered_png_presentation_v1, limit);
}
pub fn writeFor(a: std.mem.Allocator, data: @import("../../hwpx/chart_create_data.zig").Data, profile: @import("create_profile.zig").Profile, limit: usize) ![]u8 {
    const xml = try @import("create_profile.zig").create(a, data, profile);
    defer a.free(xml);
    var tree = try @import("../../hwpx/chart_tree.zig").parse(a, xml, 0, .{});
    defer tree.deinit(a);
    const common = @import("../../chart/display_values.zig");
    var values = try common.collectBody(a, &tree, try common.readHeaders(a, &tree), .{});
    defer values.deinit(a);
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(xml, &digest, .{});
    const payload = .{
        .view_3d = values.view_3d,
        .blank_policy = values.blank_policy,
        .plots = values.plots.plots,
        .plot_settings = values.plot_settings,
        .series_settings = values.series_settings.items,
        .point_settings = values.point_settings.items,
        .axes = values.axes.items,
        .axis_links = values.axis_links,
        .points = values.points.points,
        .bindings = values.bindings,
        .series_text = values.series_text.items,
        .rich_text = values.rich_text.items,
    };
    if (data.combo == null) return encode(a, digest, payload, limit);
    const placement = try @import("../../hwpx/chart_combo_axis_placement.zig").read(a, &tree, values.axes.items) orelse return error.InvalidChartCombination;
    const Combo = struct {
        base: @TypeOf(payload),
        axis: @TypeOf(placement),

        pub fn jsonStringify(self: @This(), writer: anytype) !void {
            try writer.beginObject();
            inline for (@typeInfo(@TypeOf(payload)).@"struct".field_names) |name| {
                try writer.objectField(name);
                try writer.write(@field(self.base, name));
            }
            try writer.objectField(switch (self.axis) {
                .shared => "combo_between_category_axes",
                .distinct => "combo_distinct_value_axes",
            });
            try writer.write(true);
            try writer.endObject();
        }
    };
    return encode(a, digest, Combo{ .base = payload, .axis = placement }, limit);
}

fn encode(a: std.mem.Allocator, digest: [32]u8, payload: anytype, limit: usize) ![]u8 {
    return @import("../../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = @as(u32, 1),
        .scope = "hwp5-chart-create-preview",
        .executionAuthority = false,
        .xml_sha256 = digest,
        .data = payload,
    }, limit);
}
