//! A serialized section retains its layout when only certified chart OLE links change.
const std = @import("std");
const record = @import("../record.zig");
const ole = @import("../body/ole.zig");
const resources = @import("created_resources.zig");

pub const Ordinals = std.StaticBitSet(1 << 16);

pub fn pendingOrdinals(entries: []const resources.Entry) ?Ordinals {
    if (entries.len == 0) return null;
    var ordinals: Ordinals = .empty;
    for (entries) |entry| {
        if (!entry.raster_replacement or entry.ordinal == 0 or ordinals.isSet(entry.ordinal)) return null;
        ordinals.set(entry.ordinal);
    }
    return ordinals;
}

pub fn preservesSection(before: []const u8, after: []const u8, ordinals: *const Ordinals) !bool {
    if (before.len != after.len) return false;
    var original = record.Iterator.init(before, .{});
    var current = record.Iterator.init(after, .{});
    while (try original.next()) |left| {
        const right = (try current.next()) orelse return false;
        if (std.mem.eql(u8, left.raw, right.raw)) continue;
        if (left.tag != ole.tag or right.tag != ole.tag or left.raw.len != right.raw.len) return false;
        const left_payload = ole.Properties.parseKnown(left.payload) catch return false;
        const right_payload = ole.Properties.parseKnown(right.payload) catch return false;
        if (left_payload.layout != right_payload.layout or left_payload.extra.len != 0 or right_payload.extra.len != 0 or
            left_payload.attributes != 1 or left_payload.bin_data_id == 0 or
            !ordinals.isSet(right_payload.bin_data_id)) return false;
        const link_offset = left.raw.len - left.payload.len + left_payload.layout.binDataOffset();
        if (!std.mem.eql(u8, left.raw[0..link_offset], right.raw[0..link_offset]) or
            !std.mem.eql(u8, left.raw[link_offset + 2 ..], right.raw[link_offset + 2 ..])) return false;
    }
    return (try current.next()) == null;
}

test "H5 chart literal edit layout proof rejects mixed section edits and unknown resources" {
    const size: usize = 24;
    const framing = @as(u32, ole.tag) | size << 20;
    var original: [4 + size]u8 = @splat(0);
    std.mem.writeInt(u32, original[0..4], framing, .little);
    original[4] = 1;
    const link = 4 + ole.spec24_bin_data_offset;
    original[link] = 1;
    var replacement = original;
    replacement[link] = 2;
    var ordinals: Ordinals = .empty;
    ordinals.set(2);
    try std.testing.expect(try preservesSection(&original, &replacement, &ordinals));
    replacement[link] = 3;
    try std.testing.expect(!try preservesSection(&original, &replacement, &ordinals));
    replacement[link] = 2;
    replacement[6] = 9;
    try std.testing.expect(!try preservesSection(&original, &replacement, &ordinals));
    try std.testing.expect(!try preservesSection(&original, original[0..15], &ordinals));
}
