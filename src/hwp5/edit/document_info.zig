//! The values of a file about itself, in the stream of its summary.
const std = @import("std");
const model = @import("../../model/document_info.zig");
const Document = @import("../summary/parser.zig").Document;
const header = @import("../summary/header.zig");
pub const path = "/\x05HwpSummaryInformation";
const max_properties = 4096;

fn idOf(which: model.Text) u32 {
    return switch (which) {
        .title => 2,
        .subject => 3,
        .author => 4,
        .keywords => 5,
        .description => 6,
    };
}
const saved_by_id = 8;
const created_id = 12;
const modified_id = 13;

fn textOf(own: std.mem.Allocator, value: @import("../summary/parser.zig").Value) ![]const u8 {
    if (value != .utf16) return "";
    const units = try own.alloc(u16, value.utf16.len / 2);
    for (units, 0..) |*unit, index| unit.* = std.mem.readInt(u16, value.utf16[index * 2 ..][0..2], .little);
    const text = std.unicode.utf16LeToUtf8Alloc(own, units) catch |err| return if (err == error.OutOfMemory) error.OutOfMemory else "";
    return std.mem.trimEnd(u8, text, "\x00");
}

/// Everything belongs to `own`, an arena. A file without a summary says nothing.
pub fn read(own: std.mem.Allocator, stream: ?[]const u8) !model.Observed {
    const parsed = try Document.parse(own, stream orelse return .{}, max_properties);
    var out: model.Observed = .{};
    for (parsed.properties) |property| switch (property.id) {
        2 => out.title = try textOf(own, property.value),
        3 => out.subject = try textOf(own, property.value),
        4 => out.author = try textOf(own, property.value),
        5 => out.keywords = try textOf(own, property.value),
        6 => out.description = try textOf(own, property.value),
        saved_by_id => out.saved_by = try textOf(own, property.value),
        created_id => out.created = if (property.value == .filetime) model.fromFileTime(property.value.filetime) else null,
        modified_id => out.modified = if (property.value == .filetime) model.fromFileTime(property.value.filetime) else null,
        else => {},
    };
    return out;
}

const Property = struct { id: u32, raw: []const u8 };

fn stringProperty(own: std.mem.Allocator, text: []const u8) ![]const u8 {
    const units = try std.unicode.utf8ToUtf16LeAlloc(own, text);
    // The count takes in the zero behind the text, and the next property begins at a multiple of 4.
    const raw = try own.alloc(u8, std.mem.alignForward(usize, 8 + (units.len + 1) * 2, 4));
    @memset(raw, 0);
    std.mem.writeInt(u32, raw[0..4], 31, .little);
    std.mem.writeInt(u32, raw[4..8], @intCast(units.len + 1), .little);
    @memcpy(raw[8..][0 .. units.len * 2], std.mem.sliceAsBytes(units));
    return raw;
}

/// The stream with these values. What it says besides stays as it is.
pub fn write(a: std.mem.Allocator, stream: ?[]const u8, value: model.Values) ![]u8 {
    return emit(a, stream, value, null);
}

/// Create a new HWP summary without granting editor updates to last-save fields.
pub fn create(a: std.mem.Allocator, summary: model.Summary) !?[]u8 {
    const fields = summary.fields;
    var value: model.Values = .{ .created = fields.created };
    var any = fields.modified != null or fields.created != null or fields.saved_by.len != 0 or summary.date_text.len != 0;
    inline for (model.texts) |key| {
        const text = @field(fields, @tagName(key));
        if (text.len != 0) {
            @field(value, @tagName(key)) = text;
            any = true;
        }
    }
    if (!any) return null;
    return try emit(a, null, value, summary);
}

fn emit(a: std.mem.Allocator, stream: ?[]const u8, value: model.Values, imported: ?model.Summary) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    var properties: std.ArrayList(Property) = .empty;
    var head: [48]u8 = undefined;
    if (stream) |bytes| {
        const parsed = try Document.parse(own, bytes, max_properties);
        if (parsed.extra.len != 0 or parsed.header.set_offset != head.len) return error.UnsupportedSummaryLayout;
        @memcpy(&head, bytes[0..head.len]);
        for (parsed.properties) |property| try properties.append(own, .{ .id = property.id, .raw = property.raw });
    } else {
        @memset(&head, 0);
        std.mem.writeInt(u16, head[0..2], 0xfffe, .little);
        std.mem.writeInt(u32, head[4..8], 0x0002000a, .little);
        std.mem.writeInt(u32, head[24..28], 1, .little);
        @memcpy(head[28..44], &header.hwp_fmt);
        std.mem.writeInt(u32, head[44..48], head.len, .little);
    }
    for (model.texts) |which| if (value.text(which)) |text| {
        // Lines of a file end the way of Windows.
        const lines = if (imported != null) text else try std.mem.replaceOwned(u8, own, text, "\n", "\r\n");
        try put(own, &properties, idOf(which), try stringProperty(own, lines));
    };
    if (imported) |data| {
        if (data.fields.saved_by.len != 0) try put(own, &properties, saved_by_id, try stringProperty(own, data.fields.saved_by));
        if (data.date_text.len != 0) try put(own, &properties, 20, try stringProperty(own, data.date_text));
    }
    const modified = if (imported) |data| data.fields.modified else null;
    for ([_]?u64{ value.created, modified }, [_]u32{ created_id, modified_id }) |instant, id| if (instant) |time| {
        if (time > model.max_time) return error.InvalidSummaryDate;
        const raw = try own.alloc(u8, 12);
        std.mem.writeInt(u32, raw[0..4], 64, .little);
        std.mem.writeInt(u64, raw[4..12], model.fileTime(time), .little);
        try put(own, &properties, id, raw);
    };
    var size: usize = 8 + properties.items.len * 8;
    for (properties.items) |property| size = std.mem.alignForward(usize, size, 4) + property.raw.len;
    const total = head.len + std.mem.alignForward(usize, size, 4);
    const out = try a.alloc(u8, total);
    errdefer a.free(out);
    @memset(out, 0);
    @memcpy(out[0..head.len], &head);
    const set = out[head.len..];
    std.mem.writeInt(u32, set[0..4], @intCast(set.len), .little);
    std.mem.writeInt(u32, set[4..8], @intCast(properties.items.len), .little);
    var at: usize = 8 + properties.items.len * 8;
    for (properties.items, 0..) |property, index| {
        at = std.mem.alignForward(usize, at, 4);
        std.mem.writeInt(u32, set[8 + index * 8 ..][0..4], property.id, .little);
        std.mem.writeInt(u32, set[12 + index * 8 ..][0..4], @intCast(at), .little);
        @memcpy(set[at..][0..property.raw.len], property.raw);
        at += property.raw.len;
    }
    _ = try Document.parse(own, out, max_properties);
    return out;
}

fn put(own: std.mem.Allocator, properties: *std.ArrayList(Property), id: u32, raw: []const u8) !void {
    for (properties.items) |*property| if (property.id == id) {
        property.raw = raw;
        return;
    };
    // Properties stand in the order of their numbers.
    const at = for (properties.items, 0..) |property, index| {
        if (property.id > id) break index;
    } else properties.items.len;
    try properties.insert(own, at, .{ .id = id, .raw = raw });
}

test "a summary takes new values and keeps the rest" {
    const t = std.testing;
    var arena = std.heap.ArenaAllocator.init(t.allocator);
    defer arena.deinit();
    const own = arena.allocator();
    const first = try write(own, null, .{ .title = "제목", .description = "한 줄\n두 줄", .created = 1776170204000 });
    const second = try write(own, first, .{ .author = "지은이", .title = "새 제목" });
    const now = try read(own, second);
    try t.expectEqualStrings("새 제목", now.title);
    try t.expectEqualStrings("지은이", now.author);
    try t.expectEqualStrings("한 줄\r\n두 줄", now.description);
    try t.expectEqual(@as(?u64, 1776170204000), now.created);
    // Files of Hancom Office keep the length of their values when the same values are written again.
    const bytes = try std.Io.Dir.cwd().readFileAlloc(t.io, "legacy/rust/crates/hwp-core/tests/fixtures/noori.hwp", own, .limited(8_000_000));
    var file = try @import("../../cfb/reader.zig").File.open(own, bytes, .{});
    defer file.deinit();
    const stream = file.entries[(try file.findExact(path)).?].content;
    const old = try read(own, stream);
    const again = try read(own, try write(own, stream, .{ .title = "다른 제목" }));
    try t.expectEqualStrings("다른 제목", again.title);
    try t.expectEqualStrings(old.author, again.author);
    try t.expectEqual(old.created, again.created);
    try t.expectEqual(old.modified, again.modified);
}
