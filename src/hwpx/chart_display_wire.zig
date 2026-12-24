//! One bounded wire projection; no raw source/cache/checkpoint ownership.
const std = @import("std");
pub fn encode(a: std.mem.Allocator, snapshot: *const @import("chart_display_snapshot.zig").Snapshot, max_bytes: usize) ![]u8 {
    const payload = .{
        .kind = "chart_display",
        .pair = snapshot.pair,
        .host = snapshot.host,
        .view_3d = snapshot.view_3d,
        .blank_policy = snapshot.blank_policy,
        .plots = snapshot.plots.plots,
        // Settings contains the additive family Fields + audited coverage.
        // Serialize the typed owner atomically, retaining null/raw node identity.
        .plot_settings = snapshot.plot_settings,
        .series_settings = snapshot.series_settings.items,
        .point_settings = snapshot.point_settings.items,
        .axes = snapshot.axes.items,
        .axis_links = snapshot.axis_links,
        .points = snapshot.points.points,
        .bindings = snapshot.bindings,
        .series_text = snapshot.series_text.items,
        .rich_text = snapshot.rich_text.items,
        .appearance = snapshot.appearance,
        .print_title_source = snapshot.print_title_source,
    };
    const json = @import("../json/bounded_stringify.zig");
    const placement = snapshot.combo_axis_placement orelse return json.encode(a, payload, max_bytes);
    const ComboPacket = struct {
        base: @TypeOf(payload),
        placement: @TypeOf(placement),
        pub fn jsonStringify(self: @This(), writer: anytype) !void {
            try writer.beginObject();
            inline for (@typeInfo(@TypeOf(payload)).@"struct".field_names) |name| {
                try writer.objectField(name);
                try writer.write(@field(self.base, name));
            }
            try writer.objectField(switch (self.placement) {
                .shared => "combo_between_category_axes",
                .distinct => "combo_distinct_value_axes",
            });
            try writer.write(true);
            try writer.endObject();
        }
    };
    return json.encode(a, ComboPacket{ .base = payload, .placement = placement }, max_bytes);
}
