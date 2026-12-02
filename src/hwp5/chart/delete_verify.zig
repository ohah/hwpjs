//! A chart detachment can change exactly one BodyText stream.
const std = @import("std");
const Source = @import("../text_source.zig").Source;

pub fn verify(a: std.mem.Allocator, before_bytes: []const u8, after_bytes: []const u8, section: usize) !void {
    var before = try Source.open(a, before_bytes);
    defer before.deinit();
    var after = try Source.open(a, after_bytes);
    defer after.deinit();
    const selected = try std.fmt.allocPrint(a, "/BodyText/Section{d}", .{section});
    defer a.free(selected);
    var count: usize = 0;
    var changed = false;
    for (before.file.entries, 0..) |entry, i| {
        if (entry.kind == 0) continue;
        count += 1;
        const path = try before.file.rootRelativePath(i);
        const index = try after.file.findExact(path) orelse return error.ChartDeletionVerificationFailed;
        const next = after.file.entries[index];
        if (entry.kind != next.kind or entry.state != next.state or entry.created != next.created or entry.modified != next.modified or
            !std.mem.eql(u8, &entry.clsid, &next.clsid)) return error.ChartDeletionVerificationFailed;
        if (entry.kind != 2 or std.mem.eql(u8, entry.content, next.content)) continue;
        if (!std.mem.eql(u8, selected, path)) return error.ChartDeletionVerificationFailed;
        changed = true;
    }
    var after_count: usize = 0;
    for (after.file.entries) |entry| after_count += @intFromBool(entry.kind != 0);
    if (!changed or count != after_count) return error.ChartDeletionVerificationFailed;
}
