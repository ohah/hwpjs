//! Notes count on through the text that came in. Files store the number of each note twice.
const std = @import("std");
const note = @import("../body/note_control.zig");
const rules = @import("../body/control_rules.zig");
const Version = @import("../version.zig").Version;

/// The records from `from` to `to` came in. Notes that start again on each page keep their numbers.
pub fn renumber(a: std.mem.Allocator, raw: []u8, version: Version, from: usize, to: usize) !void {
    const profile = note.Profile.of(version) orelse return;
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    var found = [2]bool{ false, false };
    for (tree.nodes) |node| if (node.record.value == .control_header) {
        if (note.kind(node.record.value.control_header.id)) |kind| found[@backingInt(kind)] = true;
    };
    if (!found[0] and !found[1]) return;
    const policies = try @import("note_shape_sources.zig").read(a, raw, version);
    for ([_]note.Kind{ .footnote, .endnote }) |kind| {
        const policy = policies[@backingInt(kind)];
        if (@import("../body/note_shape_attributes.zig").numberingRaw(policy.flags) > 1) continue;
        var next: u32 = policy.start_number;
        var added: u32 = 0;
        for (tree.nodes, 0..) |node, index| {
            if (node.record.value != .control_header or note.kind(node.record.value.control_header.id) != kind) continue;
            const framing = node.record.framing;
            if (framing.payload.len != profile.control_size) return error.UnsupportedInsertRecord;
            const at = framing.offset + framing.raw.len - framing.payload.len;
            const wire = raw[at + 4 ..][0..4];
            const stored = std.mem.readInt(u32, wire, .little);
            const number = if (framing.offset < from) stored else if (framing.offset < to) next else stored +| added;
            if (framing.offset >= from and framing.offset < to) added += 1;
            next = number +| 1;
            if (number == stored) continue;
            std.mem.writeInt(u32, wire, number, .little);
            for (tree.nodes[index + 1 .. node.subtree_end]) |child| {
                const own = child.record.framing;
                if (child.record.value != .control_header or child.record.value.control_header.id != rules.id("atno") or own.payload.len < 10) continue;
                if (own.payload[4] & 15 != @as(u8, @backingInt(kind)) + 1) continue;
                const place = own.offset + own.raw.len - own.payload.len + 8;
                std.mem.writeInt(u16, raw[place..][0..2], std.math.cast(u16, number) orelse return error.LimitExceeded, .little);
            }
        }
    }
}

/// Notes and their lists have other lengths in earlier versions. The rest of them is zero.
pub fn fit(a: std.mem.Allocator, payload: []u8, size: usize) ![]u8 {
    if (payload.len >= size) return payload[0..size];
    const out = try a.alloc(u8, size);
    @memset(out, 0);
    @memcpy(out[0..payload.len], payload);
    return out;
}
