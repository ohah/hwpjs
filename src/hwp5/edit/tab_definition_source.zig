//! The document's TAB_DEF table as stored. It cannot be edited; paragraph shapes name its rows.
const std = @import("std");
const info = @import("../docinfo/reader.zig");
const Allocator = std.mem.Allocator;

pub const Item = struct { position: u32, kind: u8, fill: u8 };
pub const Definition = struct { id: u32, attributes: u32, items: []const Item };

const max_definitions = 4096;
const max_items = 100_000;

/// Rows stay in `a`, which the caller frees as a whole.
pub fn read(a: Allocator, bytes: []const u8, version: @import("../version.zig").Version) ![]Definition {
    var out: std.ArrayList(Definition) = .empty;
    var iter = try info.Iterator.init(bytes, version, .{});
    var total: usize = 0;
    while (try iter.next()) |record| {
        if (record.value != .tab_def) continue;
        const entry = record.value.tab_def;
        total += entry.count();
        if (out.items.len == max_definitions or total > max_items) return error.LimitExceeded;
        const items = try a.alloc(Item, entry.count());
        for (items, 0..) |*item, i| {
            const tab = entry.get(i).?;
            item.* = .{ .position = tab.position, .kind = tab.kind, .fill = tab.fill };
        }
        try out.append(a, .{ .id = @intCast(out.items.len), .attributes = entry.attributes, .items = items });
    }
    return out.toOwnedSlice(a);
}

fn fixtureCase(a: Allocator, bytes: []const u8, version: @import("../version.zig").Version) !void {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const rows = try read(arena.allocator(), bytes, version);
    try std.testing.expectEqual(@as(usize, 10), rows.len);
    for (rows, 0..) |row, id| try std.testing.expectEqual(@as(u32, @intCast(id)), row.id);
    try std.testing.expectEqual(@as(usize, 0), rows[0].items.len);
    // The same document as HWPX calls these RIGHT, LEFT, CENTER and DECIMAL, and fill 3 DASH.
    try std.testing.expectEqualSlices(Item, &.{
        .{ .position = 6000, .kind = 1, .fill = 0 },
        .{ .position = 12000, .kind = 1, .fill = 0 },
        .{ .position = 18000, .kind = 1, .fill = 0 },
    }, rows[3].items);
    try std.testing.expectEqual(@as(u8, 0), rows[4].items[0].kind);
    try std.testing.expectEqual(@as(u8, 2), rows[5].items[0].kind);
    try std.testing.expectEqual(@as(u8, 3), rows[6].items[0].kind);
    try std.testing.expectEqual(Item{ .position = 8000, .kind = 0, .fill = 3 }, rows[7].items[0]);
    // Bit 0 adds a tab at the left margin, bit 1 one at the right end of the paragraph.
    try std.testing.expectEqual(@as(u32, 1), rows[8].attributes);
    try std.testing.expectEqual(@as(u32, 3), rows[9].attributes);
}

test "HWP5 tab definitions keep positions, kinds, fills and automatic tabs with allocation failures" {
    const a = std.testing.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/tabdef.hwp", a, .limited(4_000_000));
    defer a.free(input);
    var source = try @import("../text_source.zig").Source.open(a, input);
    defer source.deinit();
    const bytes = try source.decodeDocInfo(a, 4_000_000);
    defer a.free(bytes);
    try @import("../../testing/allocation_failures.zig").check(fixtureCase, .{ bytes, source.header.version() });
}
