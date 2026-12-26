//! Divides the records of a section before one of its paragraphs. The new section takes the settings
//! and the columns that hold there, and its pages go on counting from the section before.
const std = @import("std");
const wire = @import("../record.zig");
const rules = @import("../body/control_rules.zig");
const Header = @import("../body/paragraph_header.zig").Header;

const tag = struct {
    const header = 66;
    const text = 67;
    const characters = 68;
    const lines = 69;
    const ranges = 70;
    const control = 71;
    const memo = 93;
};
/// The marks of the section and of its columns, in the text.
const marks = 16;
/// The page, picture, table and equation numbers that a section starts with.
const starts = .{ .first = 20, .end = 28 };

pub const Parts = struct {
    left: []u8,
    right: []u8,
    pub fn deinit(self: *Parts, a: std.mem.Allocator) void {
        a.free(self.left);
        a.free(self.right);
        self.* = undefined;
    }
};

fn mark(out: *std.ArrayList(u8), a: std.mem.Allocator, id: u32) !void {
    var units: [16]u8 = @splat(0);
    units[0] = 2;
    std.mem.writeInt(u32, units[2..6], id, .little);
    units[14] = 2;
    try out.appendSlice(a, &units);
}
fn append(out: *std.ArrayList(u8), a: std.mem.Allocator, record_tag: u32, level: u32, payload: []const u8) !void {
    const long = payload.len >= 0xfff;
    var head: [8]u8 = undefined;
    std.mem.writeInt(u32, head[0..4], record_tag | level << 10 | @as(u32, if (long) 0xfff else @intCast(payload.len)) << 20, .little);
    if (long) std.mem.writeInt(u32, head[4..8], std.math.cast(u32, payload.len) orelse return error.LimitExceeded, .little);
    try out.appendSlice(a, head[0..if (long) 8 else 4]);
    try out.appendSlice(a, payload);
}

/// `ordinal` counts the paragraphs of the body.
pub fn split(a: std.mem.Allocator, raw: []const u8, ordinal: usize) !Parts {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    var records: std.ArrayList(wire.Record) = .empty;
    var it = wire.Iterator.init(raw, .{});
    while (try it.next()) |record| try records.append(own, record);
    const rows = records.items;
    var seen: usize = 0;
    const host = for (rows, 0..) |record, index| {
        if (record.level != 0 or record.tag != tag.header) continue;
        if (seen == ordinal) break index;
        seen += 1;
    } else return error.InvalidParagraph;
    // A section holds a paragraph at least.
    if (ordinal == 0) return error.EmptySectionBeforeBreak;
    const section = control(rows[0..host], rules.section_id, .first) orelse return error.MissingSectionDefinition;
    const columns = control(rows[0..host], rules.column_id, .last) orelse return error.MissingColumnDefinition;

    const memos = try leftMemos(own, rows, host);
    const at = rows[host].offset;
    var before_break: std.ArrayList(u8) = .empty;
    errdefer before_break.deinit(a);
    try before_break.appendSlice(a, raw[0..at]);
    for (rows[host..], memos) |record, moves| if (moves) try before_break.appendSlice(a, record.raw);
    const left = try before_break.toOwnedSlice(a);
    errdefer a.free(left);
    // This bit marks the last paragraph of a list.
    const last = for (0..host) |back| {
        const record = rows[host - 1 - back];
        if (record.level == 0 and record.tag == tag.header) break record;
    } else unreachable;
    left[last.offset + last.raw.len - last.payload.len + Header.character_count_offset + 3] |= 0x80;

    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    var end = host + 1;
    while (end < rows.len and rows[end].level != 0) end += 1;
    const body = rows[host + 1 .. end];
    const head = try own.dupe(u8, rows[host].payload);
    if (head.len < Header.instance_id_offset) return error.InvalidParagraphHeader;
    const before = std.mem.readInt(u32, head[Header.character_count_offset..][0..4], .little);
    std.mem.writeInt(u32, head[Header.character_count_offset..][0..4], before + marks, .little);
    const mask = std.mem.readInt(u32, head[Header.control_mask_offset..][0..4], .little);
    std.mem.writeInt(u32, head[Header.control_mask_offset..][0..4], mask | 1 << 2, .little);
    // It begins a section and columns now. That is a new page already.
    head[Header.break_flags_offset] = head[Header.break_flags_offset] & ~@as(u8, 0b1111) | 0b11;
    std.mem.writeInt(u16, head[Header.line_segment_count_offset..][0..2], 0, .little);
    try append(&out, a, tag.header, 0, head);
    var text: std.ArrayList(u8) = .empty;
    try mark(&text, own, rules.section_id);
    try mark(&text, own, rules.column_id);
    const old = for (body) |record| {
        if (record.level == 1 and record.tag == tag.text) break record.payload;
    } else &[_]u8{ 13, 0 };
    if (old.len != 2 * @as(usize, before & 0x7fffffff)) return error.InvalidParagraphText;
    try text.appendSlice(own, old);
    try append(&out, a, tag.text, 1, text.items);
    var defined = false;
    for (body, memos[1..][0..body.len]) |record, moves| {
        if (moves) continue;
        if (record.level == 1) switch (record.tag) {
            // The lines get other places.
            tag.text, tag.lines => continue,
            tag.characters => {
                const moved = try own.dupe(u8, record.payload);
                var start: usize = 8;
                while (start + 8 <= moved.len) : (start += 8) try shift(moved[start..][0..4]);
                try append(&out, a, record.tag, 1, moved);
                continue;
            },
            tag.ranges => {
                const moved = try own.dupe(u8, record.payload);
                var start: usize = 0;
                while (start + 12 <= moved.len) : (start += 12) {
                    try shift(moved[start..][0..4]);
                    try shift(moved[start + 4 ..][0..4]);
                }
                try append(&out, a, record.tag, 1, moved);
                continue;
            },
            else => {},
        };
        if (!defined) {
            defined = true;
            try define(&out, a, own, section, columns);
        }
        try out.appendSlice(a, record.raw);
    }
    if (!defined) try define(&out, a, own, section, columns);
    for (rows[end..], memos[end - host ..]) |record, moves| if (!moves) try out.appendSlice(a, record.raw);
    return .{ .left = left, .right = try out.toOwnedSlice(a) };
}
/// The texts of the memos stand behind the last paragraph of a section. Tells for every record from
/// `host` on whether it is of a memo that begins before `host`.
fn leftMemos(own: std.mem.Allocator, rows: []const wire.Record, host: usize) ![]bool {
    const moves = try own.alloc(bool, rows.len - host);
    @memset(moves, false);
    const first = for (rows, 0..) |record, index| {
        if (record.tag == tag.memo) break index;
    } else return moves;
    // Only the end of the section holds them.
    if (first < host) return error.UnsupportedSectionBreakMemo;
    for (rows[first..]) |record| if (record.level == 0) return error.UnsupportedSectionBreakMemo;
    var begun: std.AutoHashMap(u32, void) = .init(own);
    for (rows[0..host]) |record| {
        if (record.tag != tag.control) continue;
        const value = try @import("../body/control_header.zig").Header.parse(record.payload);
        if (value.id != rules.id("%%me") and value.id != rules.id("%unk")) continue;
        const properties = @import("../body/field_start.zig").Properties.parse(value.properties) catch continue;
        const reference = (try @import("../body/memo_field.zig").fromField(value.id, properties)) orelse continue;
        try begun.put(reference.index orelse return error.UnsupportedSectionBreakMemo, {});
    }
    var moving = false;
    for (rows[first..], first..) |record, index| {
        if (record.tag == tag.memo) moving = begun.contains((try @import("../body/memo_list.zig").Header.parse(record.payload)).memo_index);
        moves[index - host] = moving;
    }
    return moves;
}
fn shift(position: *[4]u8) !void {
    const value = std.mem.readInt(u32, position, .little);
    std.mem.writeInt(u32, position, std.math.add(u32, value, marks) catch return error.LimitExceeded, .little);
}
fn define(out: *std.ArrayList(u8), a: std.mem.Allocator, own: std.mem.Allocator, section: []const wire.Record, columns: []const wire.Record) !void {
    for ([_][]const wire.Record{ section, columns }, 0..) |rows, kind| for (rows, 0..) |record, index| {
        if (kind == 0 and index == 0 and record.payload.len >= starts.end) {
            const definition = try own.dupe(u8, record.payload);
            @memset(definition[starts.first..starts.end], 0);
            try append(out, a, record.tag, record.level, definition);
        } else try out.appendSlice(a, record.raw);
    };
}
/// A definition of the body with everything below it.
fn control(rows: []const wire.Record, id: u32, which: enum { first, last }) ?[]const wire.Record {
    var found: ?[]const wire.Record = null;
    for (rows, 0..) |record, index| {
        if (record.level != 1 or record.tag != tag.control or record.payload.len < 4 or std.mem.readInt(u32, record.payload[0..4], .little) != id) continue;
        var end = index + 1;
        while (end < rows.len and rows[end].level > 1) end += 1;
        found = rows[index..end];
        if (which == .first) break;
    }
    return found;
}

test "a section divides before a paragraph and keeps its definitions" {
    const a = std.testing.allocator;
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/noori.hwp", a, .limited(8_000_000));
    defer a.free(bytes);
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    try std.testing.expectError(error.EmptySectionBeforeBreak, split(a, raw, 0));
    try std.testing.expectError(error.InvalidParagraph, split(a, raw, 100_000));
    var parts = try split(a, raw, 2);
    defer parts.deinit(a);
    const read = @import("section_settings_snapshot.zig").read;
    const before = try read(a, raw, source.header.version());
    const after = try read(a, parts.right, source.header.version());
    try std.testing.expectEqual(before.flags, after.flags);
    try std.testing.expectEqual(@as(u16, 0), after.page_start);
    var it = wire.Iterator.init(parts.right, .{});
    const first = try Header.parse((try it.next()).?.payload, source.header.version());
    try std.testing.expectEqual(@as(u8, 3), first.break_flags & 0b1111);
    try std.testing.expectEqual(@as(u16, 0), first.line_segment_count);
    try std.testing.expectEqual(@as(usize, 2 * first.characterUnits()), (try it.next()).?.payload.len);
    // Only the mark of the last paragraph is new on the left.
    var changed: usize = 0;
    for (raw[0..parts.left.len], parts.left) |old, now| changed += @intFromBool(old != now);
    try std.testing.expectEqual(@as(usize, 1), changed);
}
