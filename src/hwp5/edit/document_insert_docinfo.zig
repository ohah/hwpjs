//! Bring the resources that a donor document uses into the DocInfo of this one.
//! Equal resources share one entry. Numberings stay apart, as their numbers count together,
//! and a style of the same name is the one this document has.
const std = @import("std");
const Version = @import("../version.zig").Version;
const Field = @import("../docinfo/id_mappings.zig").Field;
const framing = @import("../record.zig");
const store = @import("../chart/created_resources.zig");
const Source = @import("../text_source.zig").Source;
const max_stream = 32 * 1024 * 1024;

/// Record tags of the resource groups, in their order in the DocInfo.
const first_tag = 18;
const group_tags = [_]u10{ 18, 19, 20, 21, 22, 23, 24, 25, 26 };
const faces = 7;

const List = std.ArrayList([]const u8);
const Lists = struct {
    /// One list for each tag of a group, and one for each language of the fonts.
    groups: [group_tags.len]List = @splat(.empty),
    fonts: [faces]List = @splat(.empty),

    fn read(a: std.mem.Allocator, bytes: []const u8, version: Version) !Lists {
        var self: Lists = .{};
        var counts: [faces]usize = @splat(0);
        var language: usize = 0;
        var it = framing.Iterator.init(bytes, .{});
        while (try it.next()) |record| {
            if (record.tag == 17) {
                const mapping = try @import("../docinfo/id_mappings.zig").IdMappings.parse(record.payload, version);
                for (&counts, 0..) |*count, index| count.* = std.math.cast(usize, mapping.get(@fromBackingInt(@intCast(1 + index))) orelse 0) orelse return error.NegativeMappingCount;
            }
            if (record.level != 1 or record.tag < first_tag or record.tag >= first_tag + group_tags.len) continue;
            if (record.tag == 19) {
                while (language < faces and self.fonts[language].items.len == counts[language]) language += 1;
                if (language == faces) return error.ResourceCountMismatch;
                try self.fonts[language].append(a, record.payload);
            } else try self.groups[record.tag - first_tag].append(a, record.payload);
        }
        return self;
    }
    fn of(self: *Lists, tag: u10) *List {
        return &self.groups[tag - first_tag];
    }
};

fn put(bytes: []u8, at: usize, comptime T: type, value: T) !void {
    if (at + @sizeOf(T) > bytes.len) return error.UnexpectedEnd;
    std.mem.writeInt(T, bytes[at..][0..@sizeOf(T)], value, .little);
}
fn get(bytes: []const u8, at: usize, comptime T: type) !T {
    if (at + @sizeOf(T) > bytes.len) return error.UnexpectedEnd;
    return std.mem.readInt(T, bytes[at..][0..@sizeOf(T)], .little);
}

/// Where the picture number of an image fill stands in a payload that holds the fill.
pub fn fillImage(payload: []const u8, fill: @import("../docinfo/fill.zig").Fill) !?usize {
    const known = switch (fill.data) {
        .unknown => return error.UnsupportedInsertFill,
        .known => |value| value,
    };
    if (known.image == null) return null;
    if (!known.additional_present) return error.UnsupportedInsertFill;
    // Behind the picture follow the length and the bytes of the additional part.
    return @intFromPtr(known.additional.ptr) - @intFromPtr(payload.ptr) - 6;
}

pub const Merge = struct {
    /// Freed as a whole by the caller.
    a: std.mem.Allocator,
    version: Version,
    source: *const Source,
    here: Lists,
    there: Lists,
    before: [group_tags.len]usize,
    fonts_before: [faces]usize,
    maps: [group_tags.len]std.AutoHashMapUnmanaged(u32, u32) = @splat(.empty),
    font_maps: [faces]std.AutoHashMapUnmanaged(u32, u32) = @splat(.empty),
    names: std.ArrayList([]const u8),
    entries: std.ArrayList(store.Entry) = .empty,

    /// `names` are the files that stand in the BinData storage already.
    pub fn init(a: std.mem.Allocator, docinfo: []const u8, version: Version, source: *const Source, names: []const []const u8) !Merge {
        const donor = try source.decodeDocInfo(a, max_stream);
        var self: Merge = .{ .a = a, .version = version, .source = source, .here = try Lists.read(a, docinfo, version), .there = try Lists.read(a, donor, source.header.version()), .before = undefined, .fonts_before = undefined, .names = .empty };
        for (&self.before, self.here.groups) |*count, list| count.* = list.items.len;
        for (&self.fonts_before, self.here.fonts) |*count, list| count.* = list.items.len;
        try self.names.appendSlice(a, names);
        return self;
    }

    fn payloadOf(self: *Merge, tag: u10, index: usize) ![]const u8 {
        const list = self.there.of(tag).items;
        if (index >= list.len) return error.InvalidResourceReference;
        return list[index];
    }
    /// The number of an equal resource, or of a new one at the end. Counted from zero.
    fn place(list: *List, a: std.mem.Allocator, payload: []const u8, share: bool) !u32 {
        if (share) for (list.items, 0..) |item, index| if (std.mem.eql(u8, item, payload)) return @intCast(index);
        if (list.items.len >= 0xfffe) return error.LimitExceeded;
        try list.append(a, payload);
        return @intCast(list.items.len - 1);
    }

    fn font(self: *Merge, language: usize, id: u16) !u16 {
        if (self.font_maps[language].get(id)) |known| return @intCast(known);
        const list = self.there.fonts[language].items;
        if (id >= list.len) return error.InvalidResourceReference;
        const made = try place(&self.here.fonts[language], self.a, list[id], true);
        try self.font_maps[language].put(self.a, id, made);
        return @intCast(made);
    }

    /// Pictures and OLE objects. Numbers count from one and zero stands for none.
    pub fn binary(self: *Merge, id: u16) !u16 {
        if (id == 0) return 0;
        if (self.maps[0].get(id)) |known| return @intCast(known);
        const payload = try self.payloadOf(18, id - 1);
        const BinData = @import("../docinfo/bin_data.zig").BinData;
        const item = try BinData.parse(payload);
        const list = self.here.of(18);
        const ordinal = std.math.cast(u16, list.items.len + 1) orelse return error.LimitExceeded;
        if (item.data == .link) {
            try list.append(self.a, payload);
        } else {
            const bytes = try @import("binary_resource.zig").read(self.a, self.source, id, max_stream);
            const target = (try item.target(.observed_optional_extension)) orelse return error.UnsupportedBinDataType;
            var records: std.ArrayList(BinData) = .empty;
            for (list.items) |record| try records.append(self.a, try BinData.parse(record));
            const physical = (try @import("../chart/create_single_ids.zig").plan(records.items, self.names.items)).physical;
            const extension = target.extension_utf16 orelse std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral("OLE"));
            const path = try @import("../container/paths.zig").binary(self.a, physical, extension);
            // The file is stored as it is, without compression.
            const own = try self.a.dupe(u8, payload);
            try put(own, 0, u16, (try get(own, 0, u16) & 15) | 0x20);
            try put(own, 2, u16, physical);
            try list.append(self.a, own);
            try self.names.append(self.a, path["/BinData/".len..]);
            try self.entries.append(self.a, .{ .ordinal = ordinal, .physical = physical, .path = path, .bytes = bytes });
        }
        try self.maps[0].put(self.a, id, ordinal);
        return ordinal;
    }

    /// Numbers count from one and zero stands for none.
    pub fn border(self: *Merge, id: u16) !u16 {
        if (id == 0) return 0;
        const map = &self.maps[20 - first_tag];
        if (map.get(id)) |known| return @intCast(known);
        const own = try self.a.dupe(u8, try self.payloadOf(20, id - 1));
        const parsed = try @import("../docinfo/border_fill.zig").BorderFill.parseWithAdditionalPolicy(own, .observed_absent);
        if (try fillImage(own, parsed.fill)) |at| try put(own, at, u16, try self.binary(try get(own, at, u16)));
        const made = try place(self.here.of(20), self.a, own, true) + 1;
        try map.put(self.a, id, made);
        return @intCast(made);
    }

    pub fn character(self: *Merge, id: u32) !u32 {
        const map = &self.maps[21 - first_tag];
        if (map.get(id)) |known| return known;
        const own = try self.a.dupe(u8, try self.payloadOf(21, id));
        for (0..faces) |language| try put(own, language * 2, u16, try self.font(language, try get(own, language * 2, u16)));
        const Shape = @import("../docinfo/char_shape.zig").CharShape;
        const shape = try Shape.parseWithTailPolicy(own, self.source.header.version(), .observed_unresolved_four_bytes);
        if (shape.border_fill_id) |fill| try put(own, Shape.border_fill_offset, u16, try self.border(fill));
        const made = try place(self.here.of(21), self.a, own, true);
        try map.put(self.a, id, made);
        return made;
    }
    fn headCharacter(self: *Merge, own: []u8, at: usize) !void {
        const id = try get(own, at, u32);
        if (id != 0xffffffff) try put(own, at, u32, try self.character(id));
    }
    fn tab(self: *Merge, id: u16) !u16 {
        const map = &self.maps[22 - first_tag];
        if (map.get(id)) |known| return @intCast(known);
        const made = try place(self.here.of(22), self.a, try self.payloadOf(22, id), true);
        try map.put(self.a, id, made);
        return @intCast(made);
    }
    fn numbering(self: *Merge, id: u16) !u16 {
        if (id == 0) return 0;
        const map = &self.maps[23 - first_tag];
        if (map.get(id)) |known| return @intCast(known);
        const own = try self.a.dupe(u8, try self.payloadOf(23, id - 1));
        const parsed = try @import("../docinfo/numbering.zig").Numbering.parse(own, self.source.header.version());
        for (parsed.levels) |level| try self.levelHead(own, level.format_utf16);
        if (parsed.extension) |extension| for (extension.levels) |level| try self.levelHead(own, level.format_utf16);
        const made = try place(self.here.of(23), self.a, own, false) + 1;
        try map.put(self.a, id, made);
        return @intCast(made);
    }
    /// The number of the shape stands right before the length of the format.
    fn levelHead(self: *Merge, own: []u8, format: []const u8) !void {
        try self.headCharacter(own, @intFromPtr(format.ptr) - @intFromPtr(own.ptr) - 6);
    }
    fn bullet(self: *Merge, id: u16) !u16 {
        if (id == 0) return 0;
        const map = &self.maps[24 - first_tag];
        if (map.get(id)) |known| return @intCast(known);
        const own = try self.a.dupe(u8, try self.payloadOf(24, id - 1));
        try self.headCharacter(own, 8);
        const parsed = try @import("../docinfo/bullet.zig").Bullet.parse(own);
        if (parsed.image) |image| if (image.identifier != 0) try put(own, 21, u16, try self.binary(image.bin_data_id));
        const made = try place(self.here.of(24), self.a, own, true) + 1;
        try map.put(self.a, id, made);
        return @intCast(made);
    }

    pub fn paragraph(self: *Merge, id: u16) !u16 {
        const map = &self.maps[25 - first_tag];
        if (map.get(id)) |known| return @intCast(known);
        const own = try self.a.dupe(u8, try self.payloadOf(25, id));
        try put(own, 28, u16, try self.tab(try get(own, 28, u16)));
        const head = try get(own, 30, u16);
        try put(own, 30, u16, switch ((try get(own, 0, u32) >> 23) & 3) {
            0 => 0,
            1, 2 => try self.numbering(head),
            else => try self.bullet(head),
        });
        try put(own, 32, u16, try self.border(try get(own, 32, u16)));
        const made = try place(self.here.of(25), self.a, own, true);
        try map.put(self.a, id, made);
        return @intCast(made);
    }

    pub fn style(self: *Merge, id: u8) !u8 {
        const map = &self.maps[26 - first_tag];
        if (map.get(id)) |known| return @intCast(known);
        const Style = @import("../docinfo/style.zig").Style;
        const payload = try self.payloadOf(26, id);
        const parsed = try Style.parseWithCharacterPolicy(payload, .observed_absent);
        const list = self.here.of(26);
        for (list.items, 0..) |item, index| {
            const other = try Style.parseWithCharacterPolicy(item, .observed_absent);
            if (other.attributes & 7 != parsed.attributes & 7 or !std.mem.eql(u8, other.local_utf16, parsed.local_utf16)) continue;
            try map.put(self.a, id, @intCast(index));
            return @intCast(index);
        }
        const made = std.math.cast(u8, list.items.len) orelse return error.LimitExceeded;
        const own = try self.a.dupe(u8, payload);
        // Two styles may follow each other, so the number is known before the rest.
        try map.put(self.a, id, made);
        try list.append(self.a, own);
        const at = 4 + parsed.local_utf16.len + parsed.english_utf16.len;
        try put(own, at + 1, u8, try self.style(try get(own, at + 1, u8)));
        if (parsed.attributes & 7 == 0) try put(own, at + 4, u16, try self.paragraph(try get(own, at + 4, u16)));
        if (parsed.char_shape_present) try put(own, at + 6, u16, std.math.cast(u16, try self.character(try get(own, at + 6, u16))) orelse return error.LimitExceeded);
        return made;
    }

    /// The DocInfo with the new resources at the end of their groups.
    pub fn write(self: *Merge, docinfo: []const u8, limit: usize) ![]u8 {
        var out: std.ArrayList(u8) = .empty;
        var it = framing.Iterator.init(docinfo, .{});
        var state: Writer = .{ .merge = self, .out = &out, .limit = limit };
        while (try it.next()) |record| {
            const own = record.level == 1 and record.tag >= first_tag and record.tag < first_tag + group_tags.len;
            if (own) {
                try state.before(record.tag);
            } else if (record.level <= 1 and state.mapping != null) try state.before(first_tag + group_tags.len);
            if (record.raw.len > limit -| out.items.len) return error.LimitExceeded;
            if (record.tag == 17) state.mapping = out.items.len + record.raw.len - record.payload.len;
            try out.appendSlice(self.a, record.raw);
            if (own and record.tag == 19) state.seen += 1;
        }
        const mapping = state.mapping orelse return error.MissingIdMappings;
        try state.before(first_tag + group_tags.len);
        for (group_tags, self.here.groups) |tag, list| if (tag != 19) {
            const field: Field = switch (tag) {
                18 => .bin_data,
                20 => .border_fill,
                21 => .char_shape,
                22 => .tab_def,
                23 => .numbering,
                24 => .bullet,
                25 => .para_shape,
                else => .style,
            };
            std.mem.writeInt(i32, out.items[mapping + @as(usize, @backingInt(field)) * 4 ..][0..4], @intCast(list.items.len), .little);
        };
        for (self.here.fonts, 1..) |list, field| std.mem.writeInt(i32, out.items[mapping + field * 4 ..][0..4], @intCast(list.items.len), .little);
        return out.toOwnedSlice(self.a);
    }
};

const Writer = struct {
    merge: *Merge,
    out: *std.ArrayList(u8),
    limit: usize,
    mapping: ?usize = null,
    /// How far the groups are written, and the fonts among them.
    group: usize = 0,
    language: usize = 0,
    seen: usize = 0,

    fn append(self: *Writer, tag: u10, items: []const []const u8) !void {
        for (items) |payload| try @import("../record_writer.zig").append(self.merge.a, self.out, tag, 1, payload, self.limit);
    }
    /// Write what is new in the groups that end before a record with this tag.
    fn before(self: *Writer, tag: u10) !void {
        while (self.group < group_tags.len and group_tags[self.group] <= tag) {
            const current = group_tags[self.group];
            if (current == 19) {
                while (self.language < faces) : (self.language += 1) {
                    const old = self.merge.fonts_before[self.language];
                    if (tag == 19 and self.seen < old) return;
                    self.seen -= @min(self.seen, old);
                    try self.append(19, self.merge.here.fonts[self.language].items[old..]);
                }
            }
            if (current == tag) return;
            if (current != 19) try self.append(current, self.merge.here.groups[self.group].items[self.merge.before[self.group]..]);
            self.group += 1;
        }
    }
};
