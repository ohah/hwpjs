//! Makes, rewrites and removes the master pages of a section, and tells what they hold. Their lists
//! follow the other settings below the definition of the section, first the one of both pages, then
//! that of the even and that of the odd ones. A flag of the definition says which are there.
const std = @import("std");
const wire = @import("../record.zig");
const rules = @import("../body/control_rules.zig");
const model = @import("../../model/master_page.zig");
const values = @import("../../model/control_insertion.zig");
const records = @import("control_create_records.zig");
const Header = @import("../body/paragraph_header.zig").Header;
const Version = @import("../version.zig").Version;

const tag = struct {
    const header = 66;
    const text = 67;
    const characters = 68;
    const control = 71;
    const list = 72;
    const page = 73;
    const component = 76;
};
const number_code = 18;
const drawing_code = 11;
const side_shift = 29;
const last_in_list = 0x80000000;
const body_level = 2;
/// The paragraphs of a box that stands in a paragraph of a master page.
const box_level = 5;
const max_bytes = 64 * 1024 * 1024;

pub const Look = struct { resources: values.Resources, line_height: u32, instance: u32 };
/// `lines` are the paragraphs that came in, counted in the section.
pub const Written = struct { bytes: []u8, lines: struct { first: usize, count: usize } = .{ .first = 0, .count = 0 } };

const Settings = struct {
    rows: []const wire.Record,
    first: usize,
    end: usize,
    /// The first record of each list, and the end of the last one.
    bounds: []const usize,

    fn read(own: std.mem.Allocator, raw: []const u8) !Settings {
        var rows: std.ArrayList(wire.Record) = .empty;
        var it = wire.Iterator.init(raw, .{});
        while (try it.next()) |record| try rows.append(own, record);
        const all = rows.items;
        const first = for (all, 0..) |record, index| {
            if (record.level == 1 and record.tag == tag.control and record.payload.len >= 8 and idOf(record) == rules.section_id) break index;
        } else return error.MissingSectionDefinition;
        var end = first + 1;
        while (end < all.len and all[end].level > 1) end += 1;
        var bounds: std.ArrayList(usize) = .empty;
        for (all[first + 1 .. end], first + 1..) |record, index| if (record.level == body_level) {
            if (record.tag == tag.list) try bounds.append(own, index) else if (bounds.items.len != 0 and record.tag != tag.header) return error.UnsupportedMasterPageList;
        };
        try bounds.append(own, end);
        return .{ .rows = all, .first = first, .end = end, .bounds = bounds.items };
    }
    fn flags(self: Settings) u32 {
        return std.mem.readInt(u32, self.rows[self.first].payload[4..8], .little);
    }
    fn has(self: Settings, pages: model.Pages) bool {
        return self.flags() & bitOf(pages) != 0;
    }
    /// Where the list of these pages is, or where it belongs.
    fn place(self: Settings, pages: model.Pages) usize {
        var index: usize = 0;
        for ([_]model.Pages{ .both, .even, .odd }) |one| {
            if (one == pages) break;
            index += @intFromBool(self.has(one));
        }
        return @min(index, self.bounds.len - 1);
    }
};

fn bitOf(pages: model.Pages) u32 {
    return @as(u32, 1) << (side_shift + @as(u5, switch (pages) {
        .both => 0,
        .even => 1,
        .odd => 2,
    }));
}
fn idOf(record: wire.Record) u32 {
    return if (record.payload.len < 4) 0 else std.mem.readInt(u32, record.payload[0..4], .little);
}
fn append(out: *std.ArrayList(u8), own: std.mem.Allocator, record_tag: u32, level: u32, payload: []const u8) !void {
    const long = payload.len >= 0xfff;
    var head: [8]u8 = undefined;
    std.mem.writeInt(u32, head[0..4], record_tag | level << 10 | @as(u32, if (long) 0xfff else @intCast(payload.len)) << 20, .little);
    if (long) std.mem.writeInt(u32, head[4..8], std.math.cast(u32, payload.len) orelse return error.LimitExceeded, .little);
    try out.appendSlice(own, head[0..if (long) 8 else 4]);
    try out.appendSlice(own, payload);
    if (out.items.len > max_bytes) return error.LimitExceeded;
}

const Area = struct { width: u32 = 0, height: u32 = 0, top: u32 = 0, bottom: u32 = 0 };
/// The size of the body, which is what the list of a master page is as large as, and the room
/// above the header and below the footer.
fn areaOf(settings: Settings) Area {
    for (settings.rows[settings.first + 1 .. settings.end]) |record| {
        if (record.level != body_level or record.tag != tag.page or record.payload.len < 40) continue;
        var sizes: [10]u32 = undefined;
        for (&sizes, 0..) |*size, index| size.* = std.mem.readInt(u32, record.payload[index * 4 ..][0..4], .little);
        const width, const height, const left, const right, const top, const bottom, const header, const footer, const gutter, const attributes = sizes;
        const turned = attributes & 1 != 0;
        return .{
            .width = (if (turned) height else width) -| left -| right -| gutter,
            .height = (if (turned) width else height) -| top -| bottom -| header -| footer,
            .top = top,
            .bottom = bottom,
        };
    }
    return .{};
}

const Paragraph = struct {
    own: std.mem.Allocator,
    version: Version,
    resources: values.Resources,
    text: std.ArrayList(u16) = .empty,
    controls: std.ArrayList(u8) = .empty,
    mask: u32 = 0,

    fn words(self: *Paragraph, text: []const u8) !void {
        try self.text.appendSlice(self.own, try std.unicode.utf8ToUtf16LeAlloc(self.own, text));
    }
    fn mark(self: *Paragraph, code: u16, id: u32) !void {
        var units: [8]u16 = @splat(0);
        units[0] = code;
        units[1] = @truncate(id);
        units[2] = @truncate(id >> 16);
        units[7] = code;
        try self.text.appendSlice(self.own, &units);
        self.mask |= @as(u32, 1) << @intCast(code);
    }
    fn write(self: *Paragraph, out: *std.ArrayList(u8), level: u32, last: bool) !void {
        var header: [24]u8 = @splat(0);
        // The end of a paragraph counts as well. An empty one keeps no text record.
        const units: u32 = @intCast(self.text.items.len + 1);
        std.mem.writeInt(u32, header[Header.character_count_offset..][0..4], units | @as(u32, if (last) last_in_list else 0), .little);
        std.mem.writeInt(u32, header[Header.control_mask_offset..][0..4], self.mask, .little);
        Header.writeTextCounts(&header, units, 1, 0);
        if (!last) std.mem.writeInt(u32, header[Header.character_count_offset..][0..4], units, .little);
        std.mem.writeInt(u16, header[Header.para_shape_id_offset..][0..2], std.math.cast(u16, self.resources.paragraph) orelse return error.InvalidParagraphShapeReference, .little);
        header[Header.style_id_offset] = std.math.cast(u8, self.resources.style) orelse return error.InvalidStyleReference;
        try append(out, self.own, tag.header, level, header[0..if (self.version.raw >= 0x05000302) 24 else 22]);
        if (units > 1) {
            try self.text.append(self.own, 13);
            const bytes = try self.own.alloc(u8, self.text.items.len * 2);
            for (self.text.items, 0..) |unit, index| std.mem.writeInt(u16, bytes[index * 2 ..][0..2], unit, .little);
            try append(out, self.own, tag.text, level + 1, bytes);
        }
        var runs: [8]u8 = @splat(0);
        std.mem.writeInt(u32, runs[4..8], self.resources.character, .little);
        try append(out, self.own, tag.characters, level + 1, &runs);
        try out.appendSlice(self.own, self.controls.items);
    }
};

fn boxOf(area: Area, position: model.Position, count: usize, line_height: u32) values.Box {
    const height = @max(1, @min(area.height, line_height *| @as(u32, @intCast(count))));
    const distance = switch (position) {
        .top => area.top -| height,
        .center => 0,
        .bottom => area.bottom -| height,
    };
    return lookOf(position, @max(1, area.width), height, std.math.cast(i32, distance) orelse 0);
}
/// Nothing but its words shows of the box, and it lies behind the text of the page.
fn lookOf(position: model.Position, width: u32, height: u32, distance: i32) values.Box {
    return .{ .width = width, .height = height, .y = distance, .look = .{
        .line_style = .none,
        .fill = null,
        .wrap = .behind_text,
        .down = .paper,
        .across = .page,
        .down_from = switch (position) {
            .top => .top,
            .center => .center,
            .bottom => .bottom,
        },
    } };
}

/// The records of a list with one paragraph that holds the box of the lines.
fn create(own: std.mem.Allocator, version: Version, value: model.Values, area: Area, look: Look) ![]const u8 {
    const lines = value.lines.?;
    const box = boxOf(area, value.position, lines.len, look.line_height);
    var fragment = try records.create(own, version, .{ .kind = .textbox, .box = box, .resources = look.resources }, .{ .instance = look.instance, .z_order = 0 }, body_level, max_bytes);
    defer fragment.deinit();
    var host: Paragraph = .{ .own = own, .version = version, .resources = look.resources };
    try host.mark(drawing_code, rules.drawing_id);
    var it = wire.Iterator.init(fragment.records, .{});
    while (try it.next()) |record| switch (record.tag) {
        tag.list => {
            const list = try own.dupe(u8, record.payload);
            std.mem.writeInt(u32, list[0..4], @intCast(lines.len), .little);
            std.mem.writeInt(u32, list[4..8], @as(u32, switch (value.position) {
                .top => 0,
                .center => 1,
                .bottom => 2,
            }) << 5, .little);
            @memset(list[8..16], 0);
            try append(&host.controls, own, tag.list, record.level, list);
            for (lines, 1..) |line, order| {
                var paragraph: Paragraph = .{ .own = own, .version = version, .resources = look.resources };
                var parts = std.mem.splitSequence(u8, line, model.page_number);
                var first = true;
                while (parts.next()) |part| {
                    if (!first) {
                        try paragraph.mark(number_code, rules.id("atno"));
                        var number: [16]u8 = @splat(0);
                        std.mem.writeInt(u32, number[0..4], rules.id("atno"), .little);
                        number[8] = 1;
                        try append(&paragraph.controls, own, tag.control, record.level + 1, &number);
                    }
                    first = false;
                    try paragraph.words(part);
                }
                try paragraph.write(&host.controls, record.level, order == lines.len);
            }
        },
        // The box came with an empty paragraph.
        tag.header, tag.characters => {},
        else => try append(&host.controls, own, record.tag, record.level, record.payload),
    };
    var list: [34]u8 = @splat(0);
    std.mem.writeInt(u32, list[0..4], 1, .little);
    std.mem.writeInt(u32, list[8..12], area.width, .little);
    std.mem.writeInt(u32, list[12..16], area.height, .little);
    var out: std.ArrayList(u8) = .empty;
    try append(&out, own, tag.list, body_level, &list);
    try host.write(&out, body_level, true);
    return out.items;
}

/// Everything beside the words of these paragraphs stays.
fn reworded(own: std.mem.Allocator, rows: []const wire.Record, texts: []const model.Text) ![]const u8 {
    var out: std.ArrayList(u8) = .empty;
    var order: u32 = 0;
    var done: usize = 0;
    var index: usize = 0;
    while (index < rows.len) {
        const record = rows[index];
        index += 1;
        if (record.tag != tag.header) {
            try append(&out, own, record.tag, record.level, record.payload);
            continue;
        }
        defer order += 1;
        const new = for (texts) |one| {
            if (one.index == order) break one.text;
        } else {
            try append(&out, own, record.tag, record.level, record.payload);
            continue;
        };
        const line = try wordsOf(own, rows[index - 1 ..]);
        if (line.fixed or line.text.len == 0) return error.UnsupportedMasterPageText;
        const units = try std.unicode.utf8ToUtf16LeAlloc(own, new);
        const count: u32 = @intCast(units.len + 1);
        const header = try own.dupe(u8, record.payload);
        const last = std.mem.readInt(u32, header[Header.character_count_offset..][0..4], .little) & last_in_list;
        Header.writeTextCounts(header, count, 1, 0);
        std.mem.writeInt(u32, header[Header.character_count_offset..][0..4], count | last, .little);
        try append(&out, own, tag.header, record.level, header);
        if (units.len != 0) {
            const bytes = try own.alloc(u8, count * 2);
            for (units, 0..) |unit, at| std.mem.writeInt(u16, bytes[at * 2 ..][0..2], unit, .little);
            std.mem.writeInt(u16, bytes[units.len * 2 ..][0..2], 13, .little);
            try append(&out, own, tag.text, record.level + 1, bytes);
        }
        // The first look of the letters stays. The lines and marks belong to the old words.
        while (index < rows.len and rows[index].level > record.level) : (index += 1) {
            const inner = rows[index];
            if (inner.tag == tag.characters and inner.level == record.level + 1 and inner.payload.len >= 8) try append(&out, own, inner.tag, inner.level, inner.payload[0..8]);
        }
        done += 1;
    }
    if (done != texts.len) return error.UnsupportedMasterPageText;
    return out.items;
}

/// The result belongs to `a`.
pub fn write(a: std.mem.Allocator, raw: []const u8, version: Version, value: model.Values, look: Look) !Written {
    var arena: std.heap.ArenaAllocator = .init(a);
    defer arena.deinit();
    const own = arena.allocator();
    const settings = try Settings.read(own, raw);
    const at = settings.place(value.pages);
    const there = settings.has(value.pages) and at + 1 < settings.bounds.len;
    if (!there and value.lines == null) return error.MissingMasterPage;
    const from = settings.bounds[at];
    const to = if (there) settings.bounds[at + 1] else from;
    const new: []const u8 = if (value.lines != null) try create(own, version, value, areaOf(settings), look) else if (value.texts) |texts| try reworded(own, settings.rows[from..to], texts) else "";
    const start = if (from < settings.rows.len) settings.rows[from].offset else raw.len;
    const end = if (to < settings.rows.len) settings.rows[to].offset else raw.len;
    const bytes = try std.mem.concat(a, u8, &.{ raw[0..start], new, raw[end..] });
    const definition = settings.rows[settings.first];
    const flags = bytes[definition.offset + definition.raw.len - definition.payload.len + 4 ..][0..4];
    std.mem.writeInt(u32, flags, if (value.remove) settings.flags() & ~bitOf(value.pages) else settings.flags() | bitOf(value.pages), .little);
    if (value.lines == null) return .{ .bytes = bytes };
    var first: usize = 1;
    for (settings.rows[0..from]) |record| first += @intFromBool(record.tag == tag.header);
    return .{ .bytes = bytes, .lines = .{ .first = first, .count = value.lines.?.len } };
}

const Line = struct { text: []const u8, fixed: bool, odd: bool };
/// The words of the paragraph that `rows` begins with.
fn wordsOf(own: std.mem.Allocator, rows: []const wire.Record) !Line {
    const level = rows[0].level + 1;
    var text: []const u8 = "";
    var numbers: std.ArrayList(bool) = .empty;
    for (rows[1..]) |record| {
        if (record.level < level) break;
        if (record.level != level) continue;
        if (record.tag == tag.text) text = record.payload;
        if (record.tag == tag.control) try numbers.append(own, idOf(record) == rules.id("atno") and record.payload.len >= 8 and record.payload[4] & 0xf == 0);
    }
    var out: std.ArrayList(u8) = .empty;
    var units: std.ArrayList(u16) = .empty;
    var fixed = false;
    var odd = false;
    var control: usize = 0;
    var unit: usize = 0;
    while (unit * 2 + 1 < text.len) {
        const code = std.mem.readInt(u16, text[unit * 2 ..][0..2], .little);
        if (code >= 32) {
            try units.append(own, code);
            unit += 1;
            continue;
        }
        const wide = switch (code) {
            1...9, 11, 12, 14...23 => true,
            else => false,
        };
        const listed = switch (code) {
            1...3, 11, 12, 14...18, 21...23 => true,
            else => false,
        };
        unit += if (wide) 8 else 1;
        if (code == 13) break;
        fixed = true;
        const number = listed and control < numbers.items.len and code == number_code and numbers.items[control];
        control += @intFromBool(listed);
        if (!number) {
            odd = true;
            continue;
        }
        try out.appendSlice(own, try std.unicode.utf16LeToUtf8Alloc(own, units.items));
        units.clearRetainingCapacity();
        try out.appendSlice(own, model.page_number);
    }
    try out.appendSlice(own, try std.unicode.utf16LeToUtf8Alloc(own, units.items));
    return .{ .text = out.items, .fixed = fixed, .odd = odd };
}

/// The box that this file writes, when it is all that the page holds.
fn frameOf(own: std.mem.Allocator, version: Version, rows: []const wire.Record) !?model.Position {
    var hosts: usize = 0;
    var common: ?[]const u8 = null;
    var component: ?[]const u8 = null;
    for (rows) |record| {
        if (record.level == body_level and record.tag == tag.header) hosts += 1;
        if (record.level != body_level + 1 or record.tag != tag.control) {
            if (record.level == body_level + 2 and record.tag == tag.component) component = record.payload;
            continue;
        }
        if (common != null or idOf(record) != rules.drawing_id) return null;
        common = record.payload;
    }
    if (hosts != 1) return null;
    const object = common orelse return null;
    const shape = component orelse return null;
    if (object.len < 40) return null;
    const flags = std.mem.readInt(u32, object[4..8], .little);
    const position: model.Position = switch (flags >> 5 & 7) {
        0 => .top,
        1 => .center,
        2 => .bottom,
        else => return null,
    };
    const width = std.mem.readInt(u32, object[16..20], .little);
    const height = std.mem.readInt(u32, object[20..24], .little);
    const instance = std.mem.readInt(u32, object[36..40], .little);
    if (width == 0 or height == 0 or instance == 0) return null;
    const box = lookOf(position, width, height, std.mem.readInt(i32, object[8..12], .little));
    var same = records.create(own, version, .{ .kind = .textbox, .box = box, .resources = .{ .paragraph = 0, .character = 0, .style = 0 } }, .{ .instance = instance, .z_order = 0 }, body_level, max_bytes) catch return null;
    defer same.deinit();
    var it = wire.Iterator.init(same.records, .{});
    while (try it.next()) |record| {
        if (record.tag == tag.component and !std.mem.eql(u8, record.payload, shape)) return null;
        if (record.tag == tag.control and std.mem.readInt(u32, record.payload[4..8], .little) != flags) return null;
    }
    return position;
}

/// Everything belongs to `own`, an arena. `alignments` has one entry for each paragraph shape.
pub fn read(own: std.mem.Allocator, raw: []const u8, version: Version, alignments: []const u32) ![]const model.Observed {
    const settings = Settings.read(own, raw) catch |err| switch (err) {
        error.UnsupportedMasterPageList => return &.{},
        else => return err,
    };
    var out: std.ArrayList(model.Observed) = .empty;
    for ([_]model.Pages{ .both, .even, .odd }) |pages| {
        const at = settings.place(pages);
        if (!settings.has(pages) or at + 1 >= settings.bounds.len) continue;
        const rows = settings.rows[settings.bounds[at]..settings.bounds[at + 1]];
        const frame = try frameOf(own, version, rows);
        const level: u32 = if (frame != null) box_level else body_level;
        var lines: std.ArrayList([]const u8) = .empty;
        var texts: std.ArrayList(model.Text) = .empty;
        var plain = true;
        var alignment: ?model.Alignment = null;
        var order: u32 = 0;
        for (rows, 0..) |record, index| {
            if (record.tag != tag.header) continue;
            defer order += 1;
            if (record.level < level) continue;
            const line = try wordsOf(own, rows[index..]);
            if (line.text.len != 0 and !line.fixed) try texts.append(own, .{ .index = order, .text = line.text });
            if (record.level != level or line.odd) {
                plain = false;
                continue;
            }
            try lines.append(own, line.text);
            if (alignment == null and record.payload.len > Header.para_shape_id_offset + 2) {
                const id = std.mem.readInt(u16, record.payload[Header.para_shape_id_offset..][0..2], .little);
                alignment = if (id >= alignments.len) .left else switch (alignments[id]) {
                    2 => .right,
                    3 => .center,
                    else => .left,
                };
            }
        }
        try out.append(own, .{ .pages = pages, .lines = if (plain) lines.items else null, .alignment = alignment orelse .left, .position = frame orelse .top, .texts = texts.items });
    }
    return out.items;
}

/// Zero without master pages, and otherwise another number whenever they change.
pub fn stamp(hash: *std.hash.Crc32, a: std.mem.Allocator, raw: []const u8) !bool {
    var arena: std.heap.ArenaAllocator = .init(a);
    defer arena.deinit();
    const settings = try Settings.read(arena.allocator(), raw);
    if (settings.bounds.len < 2) return false;
    hash.update(std.mem.asBytes(&settings.flags()));
    for (settings.rows[settings.bounds[0]..settings.end]) |record| hash.update(record.raw);
    return true;
}

test "a section takes, rewrites and loses a master page" {
    const a = std.testing.allocator;
    var arena: std.heap.ArenaAllocator = .init(a);
    defer arena.deinit();
    const own = arena.allocator();
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/noori.hwp", own, .limited(8_000_000));
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const raw = try source.decodeSection(own, 0);
    const version = source.header.version();
    const look: Look = .{ .resources = .{ .paragraph = 0, .character = 0, .style = 0 }, .line_height = 1600, .instance = 77 };
    try std.testing.expectEqual(@as(usize, 0), (try read(own, raw, version, &.{})).len);
    try std.testing.expectError(error.MissingMasterPage, write(own, raw, version, .{ .pages = .odd, .remove = true }, look));
    const lines = [_][]const u8{ "바탕 글", "- " ++ model.page_number ++ " -", "" };
    const odd = try write(own, raw, version, .{ .pages = .odd, .lines = &lines, .position = .bottom }, look);
    const both = try write(own, odd.bytes, version, .{ .pages = .both, .lines = lines[0..1] }, look);
    const seen = try read(own, both.bytes, version, &.{});
    try std.testing.expectEqual(@as(usize, 2), seen.len);
    try std.testing.expectEqual(model.Pages.both, seen[0].pages);
    try std.testing.expectEqual(model.Position.bottom, seen[1].position);
    for (lines, seen[1].lines.?) |line, now| try std.testing.expectEqualStrings(line, now);
    const words = try write(own, both.bytes, version, .{ .pages = .odd, .texts = &.{.{ .index = seen[1].texts[0].index, .text = "새 글" }} }, look);
    try std.testing.expectEqualStrings("새 글", (try read(own, words.bytes, version, &.{}))[1].lines.?[0]);
    // What was there before is the same again without them.
    const one = try write(own, words.bytes, version, .{ .pages = .odd, .remove = true }, look);
    const none = try write(own, one.bytes, version, .{ .pages = .both, .remove = true }, look);
    try std.testing.expectEqualSlices(u8, raw, none.bytes);
}
