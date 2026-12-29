//! One master page of a section as the body of a section of its own. The screen shows it as a small
//! document behind the pages. Page numbers become marks, which the reader replaces for every page.
const std = @import("std");
const wire = @import("../record.zig");
const rules = @import("../body/control_rules.zig");
const Header = @import("../body/paragraph_header.zig").Header;
const Auto = @import("../body/number_control.zig").Auto;

const tag = struct {
    const header = 66;
    const text = 67;
    const characters = 68;
    const lines = 69;
    const ranges = 70;
    const control = 71;
    const list = 72;
};
const number_code = 18;
/// The first character of the marks; the next number of a master page has the next one.
pub const first_mark = 0xe100;
/// The settings of a section and its columns take these places in the text.
const settings_units = 16;
const side_shift = 29;
const master = @import("../body/master_page.zig");

pub const Number = struct { total: bool, format: u8, symbol: u16, prefix: u16, suffix: u16 };
pub const Side = enum { both, even, odd, other };
pub const Page = struct { side: Side, empty: bool, objects: bool, numbers: []Number };
pub const Report = struct {
    flags: u32,
    /// The records of the master pages, counted in the section.
    first_node: usize,
    end_node: usize,
    pages: []Page,
    last_page: ?master.Range = null,
    numbered_page: ?master.Range = null,
};

const Lists = struct {
    rows: []const wire.Record,
    settings: struct { first: usize, end: usize },
    /// The first record of each list, and the end of the last one.
    bounds: []usize,
    extended: ?master.Range,

    fn page(self: Lists, index: usize) ![]const wire.Record {
        const count = self.bounds.len - 1;
        if (index < count) return self.rows[self.bounds[index]..self.bounds[index + 1]];
        if (index == count) {
            if (self.extended) |last| return self.rows[last.first_node..last.end_node];
        }
        return error.InvalidMasterPage;
    }

    fn read(own: std.mem.Allocator, raw: []const u8) !?Lists {
        var records: std.ArrayList(wire.Record) = .empty;
        var it = wire.Iterator.init(raw, .{});
        while (try it.next()) |record| try records.append(own, record);
        const rows = records.items;
        const first = for (rows, 0..) |record, index| {
            if (record.level == 1 and record.tag == tag.control and record.payload.len >= 8 and std.mem.readInt(u32, record.payload[0..4], .little) == rules.section_id) break index;
        } else return null;
        var end = first + 1;
        while (end < rows.len and rows[end].level > 1) end += 1;
        var bounds: std.ArrayList(usize) = .empty;
        for (rows[first + 1 .. end], first + 1..) |record, index| if (record.level == 2 and record.tag == tag.list) try bounds.append(own, index);
        if (bounds.items.len == 0) return null;
        for (rows[bounds.items[0]..end]) |record| if (record.level == 2 and record.tag != tag.list and record.tag != tag.header) return error.UnsupportedMasterPageList;
        try bounds.append(own, end);
        const payload = rows[first].payload;
        const declared = if (payload.len == 47) std.mem.readInt(u32, payload[30..34], .little) else 0;
        return .{ .rows = rows, .settings = .{ .first = first, .end = end }, .bounds = bounds.items, .extended = master.trailing(rows, declared) };
    }
    fn flags(self: Lists) u32 {
        return std.mem.readInt(u32, self.rows[self.settings.first].payload[4..8], .little);
    }
};

fn numberOf(record: wire.Record) !?Number {
    if (record.tag != tag.control or record.payload.len < 4 or std.mem.readInt(u32, record.payload[0..4], .little) != rules.id("atno")) return null;
    const value = try Auto.parse(record.payload[4..]);
    const kind = value.header.kind();
    if (kind != 0 and kind != 6) return null;
    return .{ .total = kind == 6, .format = value.shape(), .symbol = value.symbol, .prefix = value.prefix, .suffix = value.suffix };
}

/// Null without master pages. The result belongs to the arena.
pub fn read(own: std.mem.Allocator, raw: []const u8) !?Report {
    const lists = (try Lists.read(own, raw)) orelse return null;
    const flags = lists.flags();
    // The sides that the section sets come first, in this order.
    var sides: [3]Side = undefined;
    var known: usize = 0;
    for ([_]Side{ .both, .even, .odd }, 0..) |side, bit| if (flags >> @intCast(side_shift + bit) & 1 != 0) {
        sides[known] = side;
        known += 1;
    };
    const pages = try own.alloc(Page, lists.bounds.len - 1 + @as(usize, @intFromBool(lists.extended != null)));
    for (pages, 0..) |*page, index| {
        var numbers: std.ArrayList(Number) = .empty;
        var empty = true;
        var objects = false;
        for (try lists.page(index)) |record| {
            if (try numberOf(record)) |number| try numbers.append(own, number);
            if (record.tag == tag.control) objects = true;
            if (record.tag == tag.text and record.payload.len > 2) empty = false;
        }
        page.* = .{ .side = if (index < known and index < lists.bounds.len - 1) sides[index] else .other, .empty = empty, .objects = objects, .numbers = numbers.items };
    }
    return .{ .flags = flags, .first_node = lists.bounds[0], .end_node = lists.settings.end, .pages = pages, .last_page = if (lists.extended != null and lists.extended.?.page_number == 0) lists.extended else null, .numbered_page = if (lists.extended != null and lists.extended.?.page_number != 0) lists.extended else null };
}

const Place = struct { at: u32, by: i64 };
fn moved(places: []const Place, position: u32) !u32 {
    var value: i64 = position;
    for (places) |place| if (place.at < position) {
        value += place.by;
    };
    return std.math.cast(u32, value) orelse error.InvalidParagraphText;
}
fn append(out: *std.ArrayList(u8), a: std.mem.Allocator, record_tag: u32, level: u32, payload: []const u8) !void {
    const long = payload.len >= 0xfff;
    var head: [8]u8 = undefined;
    std.mem.writeInt(u32, head[0..4], record_tag | level << 10 | @as(u32, if (long) 0xfff else @intCast(payload.len)) << 20, .little);
    if (long) std.mem.writeInt(u32, head[4..8], std.math.cast(u32, payload.len) orelse return error.LimitExceeded, .little);
    try out.appendSlice(a, head[0..if (long) 8 else 4]);
    try out.appendSlice(a, payload);
}
fn mark(out: *std.ArrayList(u8), a: std.mem.Allocator, id: u32) !void {
    var units: [16]u8 = @splat(0);
    units[0] = 2;
    std.mem.writeInt(u32, units[2..6], id, .little);
    units[14] = 2;
    try out.appendSlice(a, &units);
}

const Writer = struct {
    a: std.mem.Allocator,
    own: std.mem.Allocator,
    out: std.ArrayList(u8) = .empty,
    lists: Lists,
    lengths: []const u8,
    base_level: u10,
    next: usize = 0,

    /// A paragraph with everything below it. `settings` go into the first one.
    fn paragraph(self: *Writer, rows: []const wire.Record, settings: bool) !void {
        const level = rows[0].level;
        const inner = level + 1;
        const old = for (rows[1..]) |record| {
            if (record.level == inner and record.tag == tag.text) break record.payload;
        } else &[_]u8{ 13, 0 };
        const head = try self.own.dupe(u8, rows[0].payload);
        if (head.len < Header.instance_id_offset) return error.InvalidParagraphHeader;
        const count = std.mem.readInt(u32, head[Header.character_count_offset..][0..4], .little);
        if (old.len != 2 * @as(usize, count & 0x7fffffff)) return error.InvalidParagraphText;

        var places: std.ArrayList(Place) = .empty;
        var text: std.ArrayList(u8) = .empty;
        var dropped: std.AutoHashMap(usize, void) = .init(self.own);
        if (settings) {
            try mark(&text, self.own, rules.section_id);
            try mark(&text, self.own, rules.column_id);
            try places.append(self.own, .{ .at = 0, .by = settings_units });
        }
        var owner = self.controlAfter(rows, 0);
        var kept_number = false;
        var unit: usize = 0;
        while (unit * 2 < old.len) {
            const code = std.mem.readInt(u16, old[unit * 2 ..][0..2], .little);
            const width: usize = switch (code) {
                1...9, 11, 12, 14...23 => 8,
                else => 1,
            };
            if ((unit + width) * 2 > old.len) return error.InvalidParagraphText;
            const extended = switch (code) {
                1...3, 11, 12, 14...18, 21...23 => true,
                else => false,
            };
            const control = if (extended) owner else null;
            if (extended) owner = if (owner) |index| self.controlAfter(rows, index) else null;
            const number = if (code == number_code and control != null) try numberOf(rows[control.?]) else null;
            if (number != null) {
                if (self.next >= self.lengths.len) return error.InvalidMasterPageNumbers;
                const length = self.lengths[self.next];
                for (0..length) |_| try text.appendSlice(self.own, &std.mem.toBytes(std.mem.nativeToLittle(u16, first_mark + @as(u16, @intCast(self.next)))));
                self.next += 1;
                try places.append(self.own, .{ .at = @intCast(unit), .by = @as(i64, length) - 8 });
                try dropped.put(control.?, {});
            } else {
                kept_number = kept_number or code == number_code;
                try text.appendSlice(self.own, old[unit * 2 .. (unit + width) * 2]);
            }
            unit += width;
        }
        var mask = std.mem.readInt(u32, head[Header.control_mask_offset..][0..4], .little);
        if (!kept_number) mask &= ~@as(u32, 1 << number_code);
        if (settings) {
            mask |= 1 << 2;
            head[Header.break_flags_offset] |= 0b11;
        }
        std.mem.writeInt(u32, head[Header.control_mask_offset..][0..4], mask, .little);
        std.mem.writeInt(u32, head[Header.character_count_offset..][0..4], (count & 0x80000000) | @as(u32, @intCast(text.items.len / 2)), .little);
        try append(&self.out, self.a, tag.header, level - self.base_level, head);
        if (text.items.len > 2) try append(&self.out, self.a, tag.text, inner - self.base_level, text.items);

        var defined = !settings;
        var index: usize = 1;
        while (index < rows.len) {
            const record = rows[index];
            const step: usize, const width: usize = switch (record.tag) {
                tag.characters => .{ 8, 1 },
                tag.lines => .{ 36, 1 },
                tag.ranges => .{ 12, 2 },
                else => .{ 0, 0 },
            };
            if (record.level == inner and record.tag == tag.text) {
                index += 1;
                continue;
            }
            if (record.level == inner and step != 0) {
                const payload = try self.own.dupe(u8, record.payload);
                var start: usize = 0;
                while (start + step <= payload.len) : (start += step) for (0..width) |field| {
                    const position = payload[start + field * 4 ..][0..4];
                    std.mem.writeInt(u32, position, try moved(places.items, std.mem.readInt(u32, position, .little)), .little);
                };
                try append(&self.out, self.a, record.tag, inner - self.base_level, payload);
                index += 1;
                continue;
            }
            if (!defined) {
                defined = true;
                try self.define();
            }
            var end = index + 1;
            while (end < rows.len and rows[end].level > record.level) end += 1;
            if (dropped.contains(index)) {
                index = end;
                continue;
            }
            // Paragraphs stand beside their list, so each record is looked at by itself.
            try append(&self.out, self.a, record.tag, record.level - self.base_level, record.payload);
            index = try self.children(rows, index + 1, end);
        }
        if (!defined) try self.define();
    }
    fn children(self: *Writer, rows: []const wire.Record, first: usize, end: usize) anyerror!usize {
        var index = first;
        while (index < end) {
            if (rows[index].tag != tag.header) {
                try append(&self.out, self.a, rows[index].tag, rows[index].level - self.base_level, rows[index].payload);
                index += 1;
                continue;
            }
            var last = index + 1;
            while (last < end and rows[last].level > rows[index].level) last += 1;
            try self.paragraph(rows[index..last], false);
            index = last;
        }
        return end;
    }
    fn controlAfter(_: *Writer, rows: []const wire.Record, before: usize) ?usize {
        for (rows[before + 1 ..], before + 1..) |record, index| if (record.level == rows[0].level + 1 and record.tag == tag.control) return index;
        return null;
    }
    /// The settings of the section without its master pages, and one column.
    fn define(self: *Writer) !void {
        for (self.lists.rows[self.lists.settings.first..self.lists.bounds[0]], 0..) |record, index| {
            const payload = try self.own.dupe(u8, record.payload);
            if (index == 0) {
                std.mem.writeInt(u32, payload[4..8], self.lists.flags() & ((1 << side_shift) - 1), .little);
                if (payload.len == 47 and self.lists.extended != null) @memset(payload[30..34], 0);
            }
            try append(&self.out, self.a, record.tag, record.level, payload);
        }
        var columns: [16]u8 = @splat(0);
        std.mem.writeInt(u32, columns[0..4], rules.column_id, .little);
        std.mem.writeInt(u16, columns[4..6], 1 << 12 | 1 << 2, .little);
        try append(&self.out, self.a, tag.control, 1, &columns);
    }
};

/// A preview has a fresh Section0 and a one-section DocInfo. The generic
/// save path also copies unchanged streams, including other original
/// sections. Exclude only those direct BodyText children from the preview.
pub fn singleSection(a: std.mem.Allocator, saved: []const u8, count: usize, limit: usize) ![]u8 {
    const cfb = @import("../../cfb/reader.zig");
    const writer = @import("../../cfb/writer.zig");
    const limits = cfb.Options{ .strict = true, .max_input_bytes = limit };
    var file = try cfb.File.open(a, saved, limits);
    defer file.deinit();
    const storage = try file.findExact("/BodyText") orelse return error.StreamNotFound;
    const parent = try file.nodeIndex(storage);
    const nodes = try file.toNodes(a);
    defer a.free(nodes);
    const indices = try a.alloc(u32, nodes.len);
    defer a.free(indices);
    var size: usize = 0;
    var first = false;
    for (nodes, 0..) |node, i| {
        if (node.parent == parent and node.kind == 2) {
            const number = (try @import("../container/numbered_stream.zig").index(u16, "Section", node.name)) orelse return error.UnexpectedBodyStream;
            if (number >= count) return error.SectionCountMismatch;
            if (number != 0) {
                indices[i] = std.math.maxInt(u32);
                continue;
            }
            first = true;
        }
        indices[i] = @intCast(size);
        nodes[size] = node;
        size += 1;
    }
    if (!first or nodes.len - size + 1 != count) return error.SectionCountMismatch;
    for (nodes[1..size]) |*node| {
        if (node.parent >= indices.len or indices[node.parent] >= size) return error.InvalidDirectoryReference;
        node.parent = indices[node.parent];
    }
    return writer.write(a, nodes[0..size], .{ .version = file.header.major, .limits = limits });
}

test "master preview removes only unselected body streams and preserves nested resources" {
    const a = std.testing.allocator;
    const writer = @import("../../cfb/writer.zig");
    const data = try writer.write(a, &.{
        .{ .name = "Root Entry", .kind = 5 },
        .{ .name = "BodyText", .kind = 1, .parent = 0 },
        .{ .name = "Section1", .parent = 1, .content = "unselected" },
        .{ .name = "BinData", .kind = 1, .parent = 0 },
        .{ .name = "Section0", .parent = 1, .content = "preview" },
        .{ .name = "Section1", .parent = 3, .content = "still present" },
    }, .{});
    defer a.free(data);
    try std.testing.expectError(error.SectionCountMismatch, singleSection(a, data, 3, 1 << 20));
    const copy = try singleSection(a, data, 2, 1 << 20);
    defer a.free(copy);
    var file = try @import("../../cfb/reader.zig").File.open(a, copy, .{ .strict = true });
    defer file.deinit();
    try std.testing.expect((try file.findExact("/BodyText/Section1")) == null);
    const preview = try file.readStream(a, "/BodyText/Section0");
    const resource = try file.readStream(a, "/BinData/Section1");
    try std.testing.expectEqualStrings("preview", preview);
    try std.testing.expectEqualStrings("still present", resource);
}

/// The records of a section that holds only this master page. The marks of its numbers have
/// `lengths`.
pub fn build(a: std.mem.Allocator, raw: []const u8, index: usize, lengths: []const u8) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    const lists = (try Lists.read(own, raw)) orelse return error.InvalidMasterPage;
    const page = try lists.page(index);
    const rows = page[1..];
    if (rows.len == 0 or rows[0].tag != tag.header or rows[0].level != page[0].level) return error.InvalidMasterPage;
    var writer: Writer = .{ .a = a, .own = own, .lists = lists, .lengths = lengths, .base_level = page[0].level };
    errdefer writer.out.deinit(a);
    var first: usize = 0;
    while (first < rows.len) {
        var end = first + 1;
        while (end < rows.len and rows[end].level > rows[first].level) end += 1;
        try writer.paragraph(rows[first..end], first == 0);
        first = end;
    }
    if (writer.next != lengths.len) return error.InvalidMasterPageNumbers;
    return writer.out.toOwnedSlice(a);
}

test "a master page becomes the body of a section with its numbers marked" {
    const a = std.testing.allocator;
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/table-bug.hwp", a, .limited(4_000_000));
    defer a.free(bytes);
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const report = (try read(arena.allocator(), raw)).?;
    try std.testing.expectEqual(@as(usize, 1), report.pages.len);
    try std.testing.expectEqual(Side.both, report.pages[0].side);
    try std.testing.expect(report.pages[0].empty);
    const made = try build(a, raw, 0, &.{});
    defer a.free(made);
    try std.testing.expect((try read(arena.allocator(), made)) == null);
    try std.testing.expectError(error.InvalidMasterPage, build(a, raw, 1, &.{}));
    try std.testing.expectError(error.InvalidMasterPageNumbers, build(a, raw, 0, &.{2}));
}
