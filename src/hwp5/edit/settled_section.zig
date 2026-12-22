//! Cell splices and table removal need physical records that already equal the
//! current section. Pending text, formatting and size values are first written
//! into a private basis, so record numbers must be carried over exactly.
const std = @import("std");
const wire = @import("../record.zig");
const mismatch = error.SourceBindingMismatch;

/// Follow one record into the rewritten section. The writer keeps the order of
/// object records. A changed count or payload means the owner is not provable.
pub fn follow(before: []const u8, after: []const u8, node: usize) !usize {
    var old = wire.Iterator.init(before, .{});
    var index: usize = 0;
    const selected = while (try old.next()) |record| : (index += 1) {
        if (index == node) break record;
    } else return mismatch;
    var ordinal: usize = 0;
    var total: usize = 0;
    old = wire.Iterator.init(before, .{});
    index = 0;
    while (try old.next()) |record| : (index += 1) {
        if (record.tag != selected.tag) continue;
        if (index < node) ordinal += 1;
        total += 1;
    }
    var new = wire.Iterator.init(after, .{});
    index = 0;
    var seen: usize = 0;
    var found: ?usize = null;
    while (try new.next()) |record| : (index += 1) {
        if (record.tag != selected.tag) continue;
        if (seen == ordinal and record.level == selected.level and std.mem.eql(u8, record.payload, selected.payload)) found = index;
        seen += 1;
    }
    if (seen != total) return mismatch;
    return found orelse mismatch;
}

/// Repeat fixed-length payload changes of the same records on the rewritten section.
pub fn transfer(a: std.mem.Allocator, before: []const u8, changed: []const u8, after: []const u8) ![]u8 {
    if (before.len != changed.len) return mismatch;
    const output = try a.dupe(u8, after);
    errdefer a.free(output);
    var old = wire.Iterator.init(before, .{});
    var new = wire.Iterator.init(changed, .{});
    var node: usize = 0;
    while (try old.next()) |record| : (node += 1) {
        const other = try new.next() orelse return mismatch;
        if (record.tag != other.tag or record.level != other.level or record.payload.len != other.payload.len) return mismatch;
        if (std.mem.eql(u8, record.payload, other.payload)) continue;
        const target = try follow(before, after, node);
        var rows = wire.Iterator.init(after, .{});
        for (0..target) |_| _ = try rows.next();
        const host = (try rows.next()).?;
        const offset = @intFromPtr(host.payload.ptr) - @intFromPtr(after.ptr);
        @memcpy(output[offset..][0..other.payload.len], other.payload);
    }
    if (try new.next() != null) return mismatch;
    return output;
}

/// A paragraph inside a table cell, caption or text box owns this record.
pub fn nested(tree: @import("../body/tree.zig").Tree, node: usize) bool {
    if (node >= tree.nodes.len) return false;
    var owners: usize = 0;
    var parent = tree.nodes[node].parent;
    while (parent) |index| : (parent = tree.nodes[index].parent) {
        if (tree.nodes[index].record.value == .header) owners += 1;
    }
    return owners > 1;
}

fn sample(comptime tag: u10, comptime level: u10, comptime payload: []const u8) [4 + payload.len]u8 {
    var out: [4 + payload.len]u8 = undefined;
    std.mem.writeInt(u32, out[0..4], @as(u32, tag) | (@as(u32, level) << 10) | (@as(u32, payload.len) << 20), .little);
    @memcpy(out[4..], payload);
    return out;
}

test "settled section follows the same object and refuses changed owners" {
    const before = sample(66, 0, "p") ++ sample(85, 2, "one") ++ sample(66, 0, "q") ++ sample(85, 2, "one") ++ sample(85, 2, "two");
    const after = sample(66, 0, "p") ++ sample(67, 1, "text") ++ sample(85, 2, "one") ++ sample(66, 0, "qq") ++ sample(85, 2, "one") ++ sample(85, 2, "two");
    try std.testing.expectEqual(@as(usize, 2), try follow(&before, &after, 1));
    try std.testing.expectEqual(@as(usize, 4), try follow(&before, &after, 3));
    try std.testing.expectEqual(@as(usize, 5), try follow(&before, &after, 4));
    try std.testing.expectEqual(@as(usize, 0), try follow(&before, &after, 0));
    // A rewritten payload, a removed peer and a missing node are not the same owner.
    try std.testing.expectError(mismatch, follow(&before, &after, 2));
    try std.testing.expectError(mismatch, follow(&before, &after, 5));
    try std.testing.expectError(mismatch, follow(&before, after[0 .. after.len - 7], 1));
    const resized = sample(66, 0, "p") ++ sample(85, 2, "ONE") ++ sample(66, 0, "q") ++ sample(85, 2, "one") ++ sample(85, 2, "TWO");
    const expected = sample(66, 0, "p") ++ sample(67, 1, "text") ++ sample(85, 2, "ONE") ++ sample(66, 0, "qq") ++ sample(85, 2, "one") ++ sample(85, 2, "TWO");
    const copied = try transfer(std.testing.allocator, &before, &resized, &after);
    defer std.testing.allocator.free(copied);
    try std.testing.expectEqualSlices(u8, &expected, copied);
    const relabelled = sample(66, 0, "p") ++ sample(86, 2, "one") ++ sample(66, 0, "q") ++ sample(85, 2, "one") ++ sample(85, 2, "two");
    try std.testing.expectError(mismatch, transfer(std.testing.allocator, &before, &relabelled, &after));
    try std.testing.expectError(mismatch, transfer(std.testing.allocator, &before, before[0 .. before.len - 7], &after));
    // The host text itself changed in both versions, so it has no single owner.
    const text = sample(66, 0, "p") ++ sample(85, 2, "one") ++ sample(66, 0, "r") ++ sample(85, 2, "one") ++ sample(85, 2, "two");
    try std.testing.expectError(mismatch, transfer(std.testing.allocator, &before, &text, &after));
    const moved = sample(66, 0, "p") ++ sample(85, 3, "one") ++ sample(66, 0, "q") ++ sample(85, 2, "one") ++ sample(85, 2, "two");
    try std.testing.expectError(mismatch, follow(&before, &moved, 1));
}
