//! Bounded deterministic ZIP32 output whose entries are deflated when that makes them smaller. The
//! caller owns the bytes. No clock or filesystem dependencies.
const std = @import("std");
const archive = @import("archive.zig");
const flate = std.compress.flate;

/// `store` keeps the bytes as they are: a reader looks for the type of the package that way, and
/// packed pictures do not become smaller.
pub const Source = struct { name: []const u8, bytes: []const u8, store: bool = false };

pub fn write(a: std.mem.Allocator, sources: []const Source, max_output_bytes: usize) ![]u8 {
    if (sources.len >= 0xffff) return error.UnsupportedZip64;
    const limit = @min(max_output_bytes, 0xfffffffe);
    var out: std.ArrayList(u8) = .empty;
    defer out.deinit(a);
    var central: std.ArrayList(u8) = .empty;
    defer central.deinit(a);
    for (sources) |source| {
        if (!archive.validPath(source.name) or !std.unicode.utf8ValidateSlice(source.name)) return error.InvalidEntryName;
        if (source.name.len > 0xffff or source.bytes.len >= 0xffffffff) return error.UnsupportedZip64;
        const local: u32 = @intCast(out.items.len);
        const crc = std.hash.Crc32.hash(source.bytes);
        const packed_bytes = if (source.store) null else try deflate(a, source.bytes);
        defer if (packed_bytes) |bytes| a.free(bytes);
        const body = packed_bytes orelse source.bytes;
        if (body.len + 2 * source.name.len + 76 + 22 + central.items.len > limit -| out.items.len) return error.LimitExceeded;
        var fields: [26]u8 = @splat(0);
        std.mem.writeInt(u16, fields[0..2], 20, .little);
        std.mem.writeInt(u16, fields[2..4], 0x0800, .little); // UTF-8 names
        std.mem.writeInt(u16, fields[4..6], if (packed_bytes == null) 0 else 8, .little);
        std.mem.writeInt(u16, fields[8..10], 0x0021, .little); // 1980-01-01
        std.mem.writeInt(u32, fields[10..14], crc, .little);
        std.mem.writeInt(u32, fields[14..18], @intCast(body.len), .little);
        std.mem.writeInt(u32, fields[18..22], @intCast(source.bytes.len), .little);
        std.mem.writeInt(u16, fields[22..24], @intCast(source.name.len), .little);
        try out.appendSlice(a, "PK\x03\x04");
        try out.appendSlice(a, &fields);
        try out.appendSlice(a, source.name);
        try out.appendSlice(a, body);
        try central.appendSlice(a, "PK\x01\x02\x14\x00");
        try central.appendSlice(a, &fields);
        var place: [14]u8 = @splat(0);
        std.mem.writeInt(u32, place[10..14], local, .little);
        try central.appendSlice(a, place[0..]);
        try central.appendSlice(a, source.name);
    }
    var end: [22]u8 = @splat(0);
    @memcpy(end[0..4], "PK\x05\x06");
    std.mem.writeInt(u16, end[8..10], @intCast(sources.len), .little);
    std.mem.writeInt(u16, end[10..12], @intCast(sources.len), .little);
    std.mem.writeInt(u32, end[12..16], @intCast(central.items.len), .little);
    std.mem.writeInt(u32, end[16..20], @intCast(out.items.len), .little);
    try out.appendSlice(a, central.items);
    try out.appendSlice(a, &end);
    return out.toOwnedSlice(a);
}

/// Null when the bytes do not become smaller.
fn deflate(a: std.mem.Allocator, bytes: []const u8) !?[]u8 {
    if (bytes.len < 64) return null;
    var sink: std.Io.Writer.Allocating = try .initCapacity(a, 1024 + bytes.len / 8);
    defer sink.deinit();
    const window = try a.alloc(u8, flate.max_window_len);
    defer a.free(window);
    // The tables take about 200 KB, so they stay off the stack.
    const compress = try a.create(flate.Compress);
    defer a.destroy(compress);
    compress.* = flate.Compress.init(&sink.writer, window, .raw, .level_5) catch return error.OutOfMemory;
    compress.writer.writeAll(bytes) catch return error.OutOfMemory;
    compress.finish() catch return error.OutOfMemory;
    if (sink.written().len >= bytes.len) return null;
    return try sink.toOwnedSlice();
}

test "deflated entries are read back, and small or packed ones stay stored" {
    const a = std.testing.allocator;
    const paragraph = "<hp:p id=\"0\"><hp:t>같은 글</hp:t></hp:p>";
    const long = try a.alloc(u8, paragraph.len * 400);
    defer a.free(long);
    for (long, 0..) |*byte, index| byte.* = paragraph[index % paragraph.len];
    const sources = [_]Source{
        .{ .name = "mimetype", .bytes = "application/hwp+zip", .store = true },
        .{ .name = "Contents/section0.xml", .bytes = long },
        .{ .name = "BinData/image1.jpg", .bytes = long, .store = true },
        .{ .name = "empty.txt", .bytes = "" },
    };
    const bytes = try write(a, &sources, 1 << 20);
    defer a.free(bytes);
    try std.testing.expect(bytes.len < long.len + 2000);
    var opened = try archive.open(a, bytes, .{});
    defer opened.deinit();
    for (sources) |source| {
        const read = try opened.decode(opened.find(source.name).?, 1 << 20);
        defer opened.allocator.free(read);
        try std.testing.expectEqualStrings(source.bytes, read);
    }
    try std.testing.expectError(error.LimitExceeded, write(a, &sources, 1000));
}
