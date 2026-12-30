//! Read the official root OOXMLChartContents representation only.
//! Contents and presentation caches are reported, never treated as current or rewritten.
const std = @import("std");
const chart = @import("../../hwpx/chart_tree.zig");
pub const Snapshot = struct {
    tree: chart.Tree,
    stream_entry: usize,
    resource_sha256: [32]u8,
    legacy_backup_present: bool,
    presentation_streams: usize,
    pub fn deinit(self: *Snapshot, a: std.mem.Allocator) void {
        self.tree.deinit(a);
        self.* = undefined;
    }
};
pub fn read(a: std.mem.Allocator, decoded: []const u8, layout: @import("../../ole/envelope.zig").Layout) !Snapshot {
    return readForDisplay(a, decoded, layout, false);
}

pub fn readForDisplay(a: std.mem.Allocator, decoded: []const u8, layout: @import("../../ole/envelope.zig").Layout, normalized: bool) !Snapshot {
    const ole = @import("../../ole/container.zig");
    const bounds = @import("../../cfb/reader.zig").Options{
        .strict = true,
        .max_input_bytes = 32 * 1024 * 1024,
        .max_stream_bytes = 16 * 1024 * 1024,
        .max_total_stream_bytes = 32 * 1024 * 1024,
    };
    const inner = try ole.envelope.payload(decoded, layout, bounds.max_input_bytes);
    var container = if (normalized)
        try ole.openObservedChartCopy(a, inner, bounds)
    else
        try ole.open(a, inner, .raw_cfb, bounds);
    defer container.deinit();
    if (normalized and !std.mem.eql(u8, inner, container.bytes)) {
        if (!std.mem.eql(u8, &container.entries[0].clsid, &@import("../body/ole.zig").chart_clsid)) return error.UnsupportedChart;
        for (container.entries[1..]) |entry| {
            if (entry.kind == 0) continue;
            if (entry.kind != 2 or entry.parent != 0) return error.UnsupportedChart;
            if (!std.mem.eql(u8, entry.name, "OOXMLChartContents") and !std.mem.eql(u8, entry.name, "Contents") and
                !std.mem.eql(u8, entry.name, "\x02OlePres000")) return error.UnsupportedChart;
        }
    }
    const index = try container.findExact("/OOXMLChartContents") orelse return error.ChartOOXMLUnavailable;
    if (container.entries[index].kind != 2) return error.InvalidChartOOXMLStream;
    const backup = try container.findExact("/Contents");
    if (backup) |entry| if (container.entries[entry].kind != 2) return error.InvalidChartBackupStream;
    var presentations: usize = 0;
    for (container.entries) |entry| {
        if (entry.kind != 2 or entry.parent != 0) continue;
        // Use the CFB entry ownership, not its root-prefixed display path.
        // Presentation bytes remain uninterpreted and unchanged.
        if (std.mem.startsWith(u8, entry.name, "\x02OlePres")) presentations += 1;
    }
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(decoded, &digest, .{});
    return .{
        .tree = try chart.parse(a, container.entries[index].content, index, .{}),
        .stream_entry = index,
        .resource_sha256 = digest,
        .legacy_backup_present = backup != null,
        .presentation_streams = presentations,
    };
}
