//! Adds a style with the shapes of a paragraph, or gives those shapes to a style that is there.
//! Paragraphs that look like a changed style go on looking like it, and what was formatted by hand
//! stays. A style can also get another name or go away.
const std = @import("std");
const model = @import("../../model/document.zig");
const Values = @import("../../model/paragraph_style_definition.zig").Values;
const Style = @import("../docinfo/style.zig").Style;
const mappings = @import("../docinfo/id_mappings.zig");
const Iterator = @import("../record.zig").Iterator;
const Version = @import("../version.zig").Version;
const plain = @import("plain_text_content.zig");

pub const Shapes = struct { paragraph: u16, character: u16 };
pub const Written = struct {
    bytes: []u8,
    id: u8,
    /// What a changed style had before.
    old: ?Shapes = null,
};

pub fn count(info: []const u8) usize {
    var it = Iterator.init(info, .{});
    var total: usize = 0;
    while (it.next() catch null) |record| total += @intFromBool(record.tag == 26);
    return total;
}

/// The first letter says how the letters look.
pub fn shapesOf(a: std.mem.Allocator, p: model.Paragraph) !Shapes {
    const text = try plain.textBytes(a, p);
    defer a.free(text);
    var unit: u32 = 0;
    while (unit * 2 < text.len) {
        const code = std.mem.readInt(u16, text[unit * 2 ..][0..2], .little);
        if (code >= ' ') break;
        unit += switch (code) {
            0, 10, 13, 24...31 => 1,
            else => 8,
        };
    }
    if (unit * 2 >= text.len) unit = 0;
    if (p.character_runs.len == 0) return error.InvalidCharacterShapeReference;
    var character = p.character_runs[0].char_shape_id;
    for (p.character_runs) |run| if (run.start_unit <= unit) {
        character = run.char_shape_id;
    };
    return .{ .paragraph = p.para_shape_id, .character = std.math.cast(u16, character) orelse return error.InvalidCharacterShapeReference };
}

pub fn write(a: std.mem.Allocator, info: []const u8, version: Version, value: Values, shapes: Shapes, limit: usize) !Written {
    const name = try std.unicode.utf8ToUtf16LeAlloc(a, value.name);
    defer a.free(name);
    const local = std.mem.sliceAsBytes(name);
    var it = Iterator.init(info, .{});
    var ordinal: u32 = 0;
    var declared: ?i32 = null;
    var mapping: usize = 0;
    var insertion: usize = 0;
    var extra: usize = 0;
    var found: ?struct { at: usize, old: Shapes } = null;
    while (try it.next()) |record| {
        const at = record.offset + record.raw.len - record.payload.len;
        if (record.tag == 17) {
            declared = (try mappings.IdMappings.parse(record.payload, version)).get(.style) orelse return error.MissingIdMappings;
            mapping = at + @backingInt(mappings.Field.style) * 4;
        }
        if (record.tag != 26) continue;
        defer ordinal += 1;
        insertion = record.offset + record.raw.len;
        const style = try Style.parseWithCharacterPolicy(record.payload, .observed_absent);
        extra = style.extra.len;
        if (value.id == null and std.mem.eql(u8, style.local_utf16, local)) return error.StyleNameExists;
        if (value.id == ordinal) {
            if (style.attributes & 7 != 0 or !style.char_shape_present) return error.InvalidStyleReference;
            found = .{ .at = at + record.payload.len - style.extra.len - 4, .old = .{ .paragraph = style.para_shape_id, .character = style.char_shape_id } };
        }
    }
    if (value.id) |id| {
        const place = found orelse return error.InvalidStyleReference;
        const bytes = try a.dupe(u8, info);
        std.mem.writeInt(u16, bytes[place.at..][0..2], shapes.paragraph, .little);
        std.mem.writeInt(u16, bytes[place.at + 2 ..][0..2], shapes.character, .little);
        return .{ .bytes = bytes, .id = @intCast(id), .old = place.old };
    }
    if (ordinal == 0 or declared == null or declared.? != ordinal) return error.ResourceCountMismatch;
    const id = std.math.cast(u8, ordinal) orelse return error.LimitExceeded;
    const payload = try a.alloc(u8, 2 + local.len + 2 + 8 + extra);
    defer a.free(payload);
    @memset(payload, 0);
    std.mem.writeInt(u16, payload[0..2], @intCast(name.len), .little);
    @memcpy(payload[2..][0..local.len], local);
    // No English name, and a paragraph style that the next paragraph keeps.
    const rest = payload[2 + local.len + 2 ..];
    rest[1] = id;
    std.mem.writeInt(i16, rest[2..4], 1042, .little);
    std.mem.writeInt(u16, rest[4..6], shapes.paragraph, .little);
    std.mem.writeInt(u16, rest[6..8], shapes.character, .little);
    return .{ .bytes = try @import("docinfo_resource_append.zig").write(a, info, insertion, mapping, declared.?, 26, payload, limit), .id = id };
}

fn paragraphStyleAt(info: []const u8, id: u32) !struct { style: Style, record: @import("../record.zig").Record } {
    var it = Iterator.init(info, .{});
    var ordinal: u32 = 0;
    while (try it.next()) |record| if (record.tag == 26) {
        defer ordinal += 1;
        if (ordinal != id) continue;
        const style = try Style.parseWithCharacterPolicy(record.payload, .observed_absent);
        if (style.attributes & 7 != 0 or !style.char_shape_present) return error.InvalidStyleReference;
        return .{ .style = style, .record = record };
    };
    return error.InvalidStyleReference;
}

pub fn rename(a: std.mem.Allocator, info: []const u8, id: u32, text: []const u8, limit: usize) ![]u8 {
    const name = try std.unicode.utf8ToUtf16LeAlloc(a, text);
    defer a.free(name);
    const local = std.mem.sliceAsBytes(name);
    var it = Iterator.init(info, .{});
    var ordinal: u32 = 0;
    while (try it.next()) |record| if (record.tag == 26) {
        defer ordinal += 1;
        const style = try Style.parseWithCharacterPolicy(record.payload, .observed_absent);
        if (ordinal != id and std.mem.eql(u8, style.local_utf16, local)) return error.StyleNameExists;
    };
    const found = try paragraphStyleAt(info, id);
    const rest = found.record.payload[2 + found.style.local_utf16.len ..];
    const payload = try a.alloc(u8, 2 + local.len + rest.len);
    defer a.free(payload);
    std.mem.writeInt(u16, payload[0..2], @intCast(name.len), .little);
    @memcpy(payload[2..][0..local.len], local);
    @memcpy(payload[2 + local.len ..], rest);
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    try out.appendSlice(a, info[0..found.record.offset]);
    try @import("../record_writer.zig").append(a, &out, 26, found.record.level, payload, limit);
    try out.appendSlice(a, info[found.record.offset + found.record.raw.len ..]);
    if (out.items.len > limit) return error.LimitExceeded;
    return out.toOwnedSlice(a);
}

pub const Removed = struct { bytes: []u8, id: u8, old: Shapes, new: Shapes };

/// The number that a style has once another one is gone. The first style takes over.
pub fn moved(style: u8, removed: u8) u8 {
    return if (style == removed) 0 else if (style > removed) style - 1 else style;
}

pub fn remove(a: std.mem.Allocator, info: []const u8, version: Version, id: u32) !Removed {
    // The first style is what every text without another one has.
    if (id == 0) return error.StyleNotRemovable;
    const base = (try paragraphStyleAt(info, 0)).style;
    const gone = try paragraphStyleAt(info, id);
    const number: u8 = @intCast(id);
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    var it = Iterator.init(info, .{});
    var ordinal: u32 = 0;
    var mapping: ?usize = null;
    var declared: i32 = 0;
    while (try it.next()) |record| {
        const payload_at = out.items.len + record.raw.len - record.payload.len;
        if (record.tag == 17) {
            declared = (try mappings.IdMappings.parse(record.payload, version)).get(.style) orelse return error.MissingIdMappings;
            mapping = payload_at + @backingInt(mappings.Field.style) * 4;
        }
        if (record.tag != 26) {
            try out.appendSlice(a, record.raw);
            continue;
        }
        defer ordinal += 1;
        if (ordinal == id) continue;
        try out.appendSlice(a, record.raw);
        const style = try Style.parseWithCharacterPolicy(record.payload, .observed_absent);
        const next = payload_at + 2 + style.local_utf16.len + 2 + style.english_utf16.len + 1;
        out.items[next] = moved(style.next_style_id, number);
    }
    if (mapping == null or declared != ordinal) return error.ResourceCountMismatch;
    std.mem.writeInt(i32, out.items[mapping.?..][0..4], declared - 1, .little);
    return .{
        .bytes = try out.toOwnedSlice(a),
        .id = number,
        .old = .{ .paragraph = gone.style.para_shape_id, .character = gone.style.char_shape_id },
        .new = .{ .paragraph = base.para_shape_id, .character = base.char_shape_id },
    };
}

/// A paragraph of a changed style. Text that this editor cannot format keeps its letters.
pub fn follow(a: std.mem.Allocator, source: []const u8, version: Version, p: *model.Paragraph, old: Shapes, new: Shapes, char_count: usize) !void {
    if (p.para_shape_id == old.paragraph) p.para_shape_id = new.paragraph;
    if (old.character == new.character) return;
    const named = for (p.character_runs) |run| {
        if (run.char_shape_id == old.character) break true;
    } else false;
    if (!named) return;
    const validated = @import("plain_text_source.zig").validateCharacterFormat(a, source, version, p.*, char_count) catch |err| return if (err == error.OutOfMemory) err else {};
    const text = plain.editableTextBytes(a, p.*) catch |err| return if (err == error.OutOfMemory) err else {};
    defer a.free(text);
    const ranges = @import("character_format.zig").prepareRanges(a, p.*, validated.ranges, text) catch |err| return if (err == error.OutOfMemory) err else {};
    var runs: std.ArrayList(@TypeOf(p.character_runs[0])) = .empty;
    errdefer runs.deinit(a);
    errdefer a.free(ranges);
    for (p.character_runs) |run| {
        const id = if (run.char_shape_id == old.character) new.character else run.char_shape_id;
        if (runs.items.len != 0 and runs.items[runs.items.len - 1].char_shape_id == id) continue;
        try runs.append(a, .{ .start_unit = run.start_unit, .char_shape_id = id });
    }
    const owned = try runs.toOwnedSlice(a);
    a.free(p.character_runs);
    if (p.range_tags) |tags| a.free(tags);
    p.character_runs = owned;
    p.range_tags = ranges;
    p.deferred_direct_records = validated.preserved_direct_records;
}
