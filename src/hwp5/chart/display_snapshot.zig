//! Actual HWP5 owner + generic chart values; never a synthetic HWPX pair or host.
const std = @import("std");
const common = @import("../../chart/display_values.zig");
const Combo = @import("../../hwpx/chart_combo_axis_placement.zig");
const title_source = @import("../../chart/title_source.zig");
pub const Snapshot = struct {
    print_title_source: ?title_source.Source = null,
    combo_axis_placement: ?Combo.Placement = null,
    section: u32,
    owner: @import("ole_sites.zig").Site,
    resource_sha256: [32]u8,
    physical_id: ?u16 = null,
    stream_entry: usize,
    legacy_backup_present: bool,
    presentation_streams: usize,
    values: common.Values,
    pub fn deinit(self: *Snapshot, a: std.mem.Allocator) void {
        self.values.deinit(a);
        self.* = undefined;
    }
};

/// Callers obtain owner and resource bytes from the same current HWP5 session.
/// Backups are read-only evidence; this does not authorize a synchronized edit.
pub fn read(a: std.mem.Allocator, section: u32, owner: @import("ole_sites.zig").Site, decoded: []const u8, layout: @import("../../ole/envelope.zig").Layout) !Snapshot {
    return readForDisplay(a, section, owner, decoded, layout, false);
}

pub fn readForDisplay(a: std.mem.Allocator, section: u32, owner: @import("ole_sites.zig").Site, decoded: []const u8, layout: @import("../../ole/envelope.zig").Layout, normalized: bool) !Snapshot {
    var resource = try @import("ooxml_resource.zig").readForDisplay(a, decoded, layout, normalized);
    defer resource.deinit(a);
    const headers = try common.readHeaders(a, &resource.tree);
    var values = try common.collectBody(a, &resource.tree, headers, .{});
    errdefer values.deinit(a);
    const plots = values.plots.plots;
    const placement = if (plots.len == 2 and plots[0].kind == .barChart and plots[1].kind == .lineChart)
        try Combo.read(a, &resource.tree, values.axes.items)
    else
        null;
    return .{
        .print_title_source = title_source.read(&resource.tree, &values),
        .combo_axis_placement = placement,
        .section = section,
        .owner = owner,
        .resource_sha256 = resource.resource_sha256,
        .stream_entry = resource.stream_entry,
        .legacy_backup_present = resource.legacy_backup_present,
        .presentation_streams = resource.presentation_streams,
        .values = values,
    };
}
