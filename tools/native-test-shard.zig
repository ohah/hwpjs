const std = @import("std");

/// Each index belongs to exactly one residue class. Keep the original order
/// within each process, even when the last round is incomplete.
pub fn select(comptime T: type, a: std.mem.Allocator, all: []const T, spec: []const u8) ![]T {
    var fields = std.mem.splitScalar(u8, spec, '/');
    const index = try std.fmt.parseInt(u8, fields.first(), 10);
    const count = try std.fmt.parseInt(u8, fields.next() orelse return error.InvalidShard, 10);
    if (fields.next() != null or count == 0 or count > 64 or count > all.len or index >= count) return error.InvalidShard;
    const n = 1 + (all.len - 1 - index) / count;
    const items = try a.alloc(T, n);
    for (items, 0..) |*item, i| item.* = all[i * count + index];
    return items;
}

test "each test index executes once including an uneven final round" {
    const a = std.testing.allocator;
    var ids: [137]usize = undefined;
    for (&ids, 0..) |*id, i| id.* = i;
    for ([_]usize{ 1, 2, 3, 10, 64 }) |count| {
        var seen: [ids.len]bool = @splat(false);
        for (0..count) |index| {
            var buf: [10]u8 = undefined;
            const items = try select(usize, a, &ids, try std.fmt.bufPrint(&buf, "{d}/{d}", .{ index, count }));
            defer a.free(items);
            for (items) |id| {
                try std.testing.expectEqual(index, id % count);
                try std.testing.expect(!seen[id]);
                seen[id] = true;
            }
        }
        for (seen) |hit| try std.testing.expect(hit);
    }
}

test "malformed or incomplete partitions fail closed" {
    for ([_][]const u8{ "0/0", "2/2", "0/4", "1", "0/2/3" }) |spec| {
        try std.testing.expectError(error.InvalidShard, select(u8, std.testing.allocator, "abc", spec));
    }
}
