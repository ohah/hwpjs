//! Adds a numbering definition to DocInfo, changes one, or copies one so that numbers begin again.
//! The field values are those of saved definitions.
const std = @import("std");
const model = @import("../../model/numbering_definition.zig");
const document_model = @import("../../model/document.zig");
const mappings = @import("../docinfo/id_mappings.zig");
const Version = @import("../version.zig").Version;
const append = @import("../record_writer.zig").append;

// Left, as wide as the number, with a hanging text.
const shape = 0b1100;
const format_shift = 5;
const format_mask: u32 = 0xf << format_shift;
const text_offset = 50;
const same_letters = 0xffffffff;
const head_size = 12;
/// 5.0.2.5 added a first number for each level.
const starts_version = 0x05000205;

pub const Written = struct { bytes: []u8, id: u16 };

/// Where the definitions stand in DocInfo.
const Place = struct {
    count: u16 = 0,
    declared: i32,
    mapping: usize,
    /// Behind the last definition, or where the first one belongs.
    insertion: usize,

    fn read(info: []const u8, version: Version) !Place {
        var it = @import("../record.zig").Iterator.init(info, .{});
        var out: ?Place = null;
        while (try it.next()) |record| {
            if (record.tag == 17) out = .{
                .declared = (try mappings.IdMappings.parse(record.payload, version)).get(.numbering) orelse return error.MissingIdMappings,
                .mapping = record.offset + record.raw.len - record.payload.len + @backingInt(mappings.Field.numbering) * 4,
                .insertion = 0,
            };
            // Resources stand in the order of their tags, and numberings have 23.
            if (out) |*place| {
                if (record.tag >= 17 and record.tag <= 23) place.insertion = record.offset + record.raw.len;
                place.count += @intFromBool(record.tag == 23);
            }
        }
        const place = out orelse return error.MissingIdMappings;
        return if (place.declared == place.count) place else error.ResourceCountMismatch;
    }
};

fn add(a: std.mem.Allocator, info: []const u8, place: Place, payload: []const u8, limit: usize) !Written {
    return .{ .bytes = try @import("docinfo_resource_append.zig").write(a, info, place.insertion, place.mapping, place.declared, 23, payload, limit), .id = place.count + 1 };
}

fn payloadOf(info: []const u8, id: u32) ![]const u8 {
    var it = @import("../record.zig").Iterator.init(info, .{});
    var ordinal: u32 = 0;
    while (try it.next()) |record| if (record.tag == 23) {
        ordinal += 1;
        if (ordinal == id) return record.payload;
    };
    return error.UnknownNumberingDefinition;
}

fn put(comptime T: type, bytes: []u8, at: usize, value: T) void {
    std.mem.writeInt(T, bytes[at..][0..@sizeOf(T)], value, .little);
}

pub fn write(a: std.mem.Allocator, info: []const u8, version: Version, value: model.Values, limit: usize) !Written {
    const place = try Place.read(info, version);
    var heads: [model.levels][head_size]u8 = @splat(@splat(0));
    for (&heads) |*head| {
        put(u32, head, 0, shape);
        put(u16, head, 6, text_offset);
        put(u32, head, 8, same_letters);
    }
    const payload = try compose(a, &heads, value.levels, version.raw >= starts_version, "");
    defer a.free(payload);
    return add(a, info, place, payload, limit);
}

fn compose(a: std.mem.Allocator, heads: *const [model.levels][head_size]u8, levels: []const model.Level, starts: bool, rest: []const u8) ![]u8 {
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    for (heads, levels) |saved, level| {
        const text = try std.unicode.utf8ToUtf16LeAlloc(a, level.text);
        defer a.free(text);
        var head = saved;
        put(u32, &head, 0, std.mem.readInt(u32, head[0..4], .little) & ~format_mask | @as(u32, @backingInt(level.format)) << format_shift);
        try out.appendSlice(a, &head);
        var length: [2]u8 = undefined;
        put(u16, &length, 0, @intCast(text.len));
        try out.appendSlice(a, &length);
        try out.appendSlice(a, std.mem.sliceAsBytes(text));
    }
    var number: [4]u8 = undefined;
    put(u32, &number, 0, levels[0].start);
    try out.appendSlice(a, number[0..2]);
    if (starts) for (levels) |level| {
        put(u32, &number, 0, level.start);
        try out.appendSlice(a, &number);
    } else for (levels[1..]) |level| if (level.start != 1) return error.UnsupportedNumberingStart;
    try out.appendSlice(a, rest);
    return out.toOwnedSlice(a);
}

/// Offsets in a saved definition: each level, then the first numbers.
const Layout = struct {
    levels: [model.levels]usize,
    start: usize,
    /// First number of each level, when the definition has them.
    starts: ?usize,

    fn read(payload: []const u8, version: Version) !Layout {
        _ = try @import("../docinfo/numbering.zig").Numbering.parse(payload, version);
        var out: Layout = undefined;
        var at: usize = 0;
        for (&out.levels) |*level| {
            level.* = at;
            at += head_size + 2 + @as(usize, std.mem.readInt(u16, payload[at + head_size ..][0..2], .little)) * 2;
        }
        out.start = at;
        out.starts = if (version.raw >= starts_version and at + 2 < payload.len) at + 2 else null;
        return out;
    }
};

/// Everything but the look and the first number of a level stays.
pub fn change(a: std.mem.Allocator, info: []const u8, version: Version, value: model.Values, limit: usize) ![]u8 {
    const id = value.id.?;
    const old = try payloadOf(info, id);
    const layout = try Layout.read(old, version);
    var heads: [model.levels][head_size]u8 = undefined;
    for (&heads, layout.levels) |*head, at| head.* = old[at..][0..head_size].*;
    const rest = if (layout.starts) |at| old[at + model.levels * 4 ..] else "";
    const payload = try compose(a, &heads, value.levels, version.raw >= starts_version, rest);
    defer a.free(payload);
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    var it = @import("../record.zig").Iterator.init(info, .{});
    var ordinal: u32 = 0;
    while (try it.next()) |record| {
        ordinal += @intFromBool(record.tag == 23);
        if (record.tag == 23 and ordinal == id) try append(a, &out, record.tag, record.level, payload, limit) else try out.appendSlice(a, record.raw);
    }
    if (out.items.len > limit) return error.LimitExceeded;
    return out.toOwnedSlice(a);
}

/// A twin of a definition whose numbers of this level begin at `first`.
pub fn restart(a: std.mem.Allocator, info: []const u8, version: Version, id: u32, level: u4, first: u32, limit: usize) !Written {
    const old = try payloadOf(info, id);
    const layout = try Layout.read(old, version);
    if (level >= model.levels) return error.UnsupportedBulletLevel;
    const payload = try a.dupe(u8, old);
    defer a.free(payload);
    if (layout.starts) |at| put(u32, payload, at + @as(usize, level) * 4, first) else if (level != 0) return error.UnsupportedNumberingStart;
    // Zero leaves the first number to the levels.
    if (level == 0 and (layout.starts == null or std.mem.readInt(u16, payload[layout.start..][0..2], .little) != 0)) put(u16, payload, layout.start, @intCast(first));
    return add(a, info, try Place.read(info, version), payload, limit);
}

pub const Follower = struct { section: usize, paragraph: usize, level: u4 };
const Bullet = @import("../../model/formatting_patch.zig").Bullet;

/// The paragraph and those behind it that count on from its number. `docinfo` holds the shapes that
/// the session made too.
pub fn followers(a: std.mem.Allocator, document: *const document_model.Document, decoded: []const []u8, docinfo: []const u8, version: Version, section: usize, index: usize) !struct { id: u32, items: []Follower } {
    var shapes: std.AutoHashMapUnmanaged(u16, Bullet) = .empty;
    defer shapes.deinit(a);
    const bulletOf = struct {
        fn read(allocator: std.mem.Allocator, known: *std.AutoHashMapUnmanaged(u16, Bullet), bytes: []const u8, at: Version, id: u16) !Bullet {
            const slot = try known.getOrPut(allocator, id);
            // A shape that cannot be read has no number that this one follows.
            if (!slot.found_existing) slot.value_ptr.* = @import("paragraph_bullet_payload.zig").read(bytes, at, id) catch .{ .id = null };
            return slot.value_ptr.*;
        }
    }.read;
    const own = try bulletOf(a, &shapes, docinfo, version, document.sections[section].paragraphs[index].para_shape_id);
    if (own.kind != .number) return error.ParagraphNotNumbered;
    const id = own.id orelse return error.ParagraphNotNumbered;
    var out: std.ArrayList(Follower) = .empty;
    errdefer out.deinit(a);
    var key: ?u32 = null;
    pass: for (document.sections[section..], section..) |part, ordinal| {
        var tree = try @import("source_tree.zig").parse(a, decoded[ordinal], version, .{});
        defer tree.deinit(a);
        if (ordinal == section) key = listOf(tree, part.paragraphs[index]) else if (key != null) break;
        for (part.paragraphs, 0..) |p, at| {
            if ((ordinal == section and at < index) or listOf(tree, p) != key) continue;
            const bullet = try bulletOf(a, &shapes, docinfo, version, p.para_shape_id);
            if (bullet.kind != .number or bullet.id != id) continue;
            // A number of a higher level goes on, and this level begins anew below it anyway.
            if (bullet.level < own.level) break :pass;
            try out.append(a, .{ .section = ordinal, .paragraph = at, .level = @intCast(bullet.level) });
        }
    }
    return .{ .id = id, .items = try out.toOwnedSlice(a) };
}

/// The list that counts a paragraph. The body and the cells of tables count together.
fn listOf(tree: @import("../body/tree.zig").Tree, p: document_model.Paragraph) ?u32 {
    const parent = p.parent_node orelse return null;
    if (parent >= tree.nodes.len) return parent;
    const value = tree.nodes[parent].record.value;
    return if (value == .control_header and value.control_header.id == @import("../body/control_rules.zig").table_id) null else parent;
}
