//! Puts other text between the marks of cross references. The marks and their commands stay.
const std = @import("std");
const wire = @import("../record.zig");
const Header = @import("../body/paragraph_header.zig").Header;
const append = @import("../record_writer.zig").append;
const reference_id = @import("click_field_records.zig").reference_id;

/// A place in the text of the paragraph whose record is `node`, in stored units.
pub const Edit = struct { node: u32, start: u32, end: u32, text: []const u8 };
const mark_units = 8;

/// The edits of one paragraph in the order of their places.
const Moves = struct {
    edits: []const Edit,
    lengths: []const u32,

    fn total(self: Moves, units: u32) !u32 {
        var out: i64 = units;
        for (self.edits, self.lengths) |edit, length| out += @as(i64, length) - (edit.end - edit.start);
        return std.math.cast(u31, out) orelse error.LimitExceeded;
    }
    /// Where a place of the old text is in the new one. Places inside the old text of a field move to its end.
    fn place(self: Moves, at: u32) !u32 {
        var out: i64 = at;
        for (self.edits, self.lengths) |edit, length| {
            if (at <= edit.start) break;
            out += if (at >= edit.end) @as(i64, length) - (edit.end - edit.start) else @as(i64, edit.start) + length - at;
            if (at < edit.end) break;
        }
        return std.math.cast(u32, out) orelse error.LimitExceeded;
    }
};

pub fn write(a: std.mem.Allocator, raw: []const u8, edits: []const Edit, limit: usize) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    const sorted = try own.dupe(Edit, edits);
    std.mem.sort(Edit, sorted, {}, struct {
        fn before(_: void, left: Edit, right: Edit) bool {
            return if (left.node != right.node) left.node < right.node else left.start < right.start;
        }
    }.before);
    var it = wire.Iterator.init(raw, .{});
    var node: u32 = 0;
    var next: usize = 0;
    var moves: ?Moves = null;
    var level: u10 = 0;
    while (try it.next()) |record| : (node += 1) {
        if (moves != null and record.level <= level) moves = null;
        if (next < sorted.len and sorted[next].node == node) {
            if (record.tag != 66) return error.SourceBindingMismatch;
            const first = next;
            while (next < sorted.len and sorted[next].node == node) next += 1;
            const lengths = try own.alloc(u32, next - first);
            for (lengths, sorted[first..next]) |*length, edit| length.* = @intCast(try std.unicode.calcUtf16LeLen(edit.text));
            moves = .{ .edits = sorted[first..next], .lengths = lengths };
            level = record.level;
            // The runs decide the header, so they are read first.
            const parts = try children(it, record.level);
            const payload = try own.dupe(u8, record.payload);
            const header = try runs(own, parts.characters, moves.?);
            const count = std.mem.readInt(u32, payload[Header.character_count_offset..][0..4], .little) & 0x7fffffff;
            const ranges = std.mem.readInt(u16, payload[Header.range_tag_count_offset..][0..2], .little);
            Header.writeTextCounts(payload, try moves.?.total(count), @intCast(header.len / 8), ranges);
            try append(a, &out, record.tag, record.level, payload, limit);
            continue;
        }
        const active = moves orelse {
            try out.appendSlice(a, record.raw);
            continue;
        };
        if (record.level != level + 1) {
            try out.appendSlice(a, record.raw);
            continue;
        }
        switch (record.tag) {
            67 => {
                var text: std.ArrayList(u8) = .empty;
                var at: usize = 0;
                for (active.edits) |edit| {
                    try check(record.payload, at, edit);
                    try text.appendSlice(own, record.payload[at .. edit.start * 2]);
                    try text.appendSlice(own, std.mem.sliceAsBytes(try std.unicode.utf8ToUtf16LeAlloc(own, edit.text)));
                    at = edit.end * 2;
                }
                try text.appendSlice(own, record.payload[at..]);
                try append(a, &out, record.tag, record.level, text.items, limit);
            },
            68 => try append(a, &out, record.tag, record.level, try runs(own, record.payload, active), limit),
            // The lines get other places.
            69 => {},
            70 => {
                const payload = try own.dupe(u8, record.payload);
                var at: usize = 0;
                while (at + 12 <= payload.len) : (at += 12) for ([_]usize{ at, at + 4 }) |offset|
                    std.mem.writeInt(u32, payload[offset..][0..4], try active.place(std.mem.readInt(u32, payload[offset..][0..4], .little)), .little);
                try append(a, &out, record.tag, record.level, payload, limit);
            },
            else => try out.appendSlice(a, record.raw),
        }
    }
    if (next != sorted.len) return error.SourceBindingMismatch;
    if (out.items.len > limit) return error.LimitExceeded;
    return out.toOwnedSlice(a);
}

fn children(from: wire.Iterator, level: u10) !struct { characters: []const u8 } {
    var it = from;
    while (try it.next()) |record| {
        if (record.level <= level) break;
        if (record.level == level + 1 and record.tag == 68) return .{ .characters = record.payload };
    }
    return error.InvalidCharacterRuns;
}

/// The look at the end of the old text goes on behind the new one.
fn runs(own: std.mem.Allocator, payload: []const u8, moves: Moves) ![]u8 {
    var out: std.ArrayList(u8) = .empty;
    var at: usize = 0;
    while (at + 8 <= payload.len) : (at += 8) {
        var run: [8]u8 = payload[at..][0..8].*;
        const start = try moves.place(std.mem.readInt(u32, run[0..4], .little));
        std.mem.writeInt(u32, run[0..4], start, .little);
        if (out.items.len != 0 and std.mem.readInt(u32, out.items[out.items.len - 8 ..][0..4], .little) == start) out.items.len -= 8;
        try out.appendSlice(own, &run);
    }
    return out.toOwnedSlice(own);
}

/// The field has to begin right before the text and end right behind it.
fn check(payload: []const u8, from: usize, edit: Edit) !void {
    const start = @as(usize, edit.start) * 2;
    const end = @as(usize, edit.end) * 2;
    if (edit.start < mark_units or start - mark_units * 2 < from or end < start or end + mark_units * 2 > payload.len) return error.InvalidTextRange;
    const begin = payload[start - mark_units * 2 ..][0 .. mark_units * 2];
    if (std.mem.readInt(u16, begin[0..2], .little) != 3 or std.mem.readInt(u32, begin[2..6], .little) != reference_id) return error.FieldNotFound;
    if (std.mem.readInt(u16, payload[end..][0..2], .little) != 4) return error.FieldNotFound;
    var at = start;
    while (at < end) : (at += 2) if (std.mem.readInt(u16, payload[at..][0..2], .little) < ' ') return error.UnsupportedFieldText;
}
