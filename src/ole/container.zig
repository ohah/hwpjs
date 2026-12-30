const std = @import("std");
const cfb = @import("../cfb/reader.zig");
pub const envelope = @import("envelope.zig");

/// Strict CFB inspection only. Never activates OLE or interprets stream names.
pub fn open(a: std.mem.Allocator, bytes: []const u8, layout: envelope.Layout, limits: cfb.Options) !cfb.File {
    const inner = try envelope.payload(bytes, layout, limits.max_input_bytes);
    var options = limits;
    options.strict = true;
    return cfb.File.open(a, inner, options);
}

/// Explicit chart conversion or display only. The caller validates the chart
/// identity and streams. Always reopen the metadata-only copy strictly.
pub fn openObservedChartCopy(a: std.mem.Allocator, inner: []const u8, limits: cfb.Options) !cfb.File {
    var bounds = limits;
    bounds.strict = true;
    return cfb.File.open(a, inner, bounds) catch |err| switch (err) {
        // Certain chart producers leave a creation date on the root and
        // zero fill unused FAT tails. Require a strict re-open of the copy.
        error.InvalidFat, error.InvalidRoot => blk: {
            var repaired = try @import("../cfb/observed_repairs.zig").open(a, inner, bounds);
            errdefer repaired.deinit();
            const d = repaired.deviations;
            if (d.off_by_one_fat_markers != 0 or d.zero_unclaimed_fat_slots != 0 or d.orphan_end_fat_slots != 0 or
                d.zero_unclaimed_mini_slots != 0 or d.zero_unused_entries != 0 or d.stale_unused_entries != 0)
                return error.UnsupportedChart;
            break :blk repaired.file;
        },
        else => return err,
    };
}
