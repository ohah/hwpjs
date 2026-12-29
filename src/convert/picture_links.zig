//! Local path metadata for an existing external picture. No filesystem or
//! network access. Never promote a URI, UNC, device, or directory to a link.
const std = @import("std");
const BinData = @import("../hwp5/docinfo/bin_data.zig").BinData;
const S = []const u8;

fn safePart(part: S) bool {
    if (part.len == 0 or part[part.len - 1] == '.' or part[part.len - 1] == ' ') return false;
    for (part) |ch| switch (ch) {
        0...31, 127, '/', ':', '"', '<', '>', '|', '*', '?', '%' => return false,
        else => {},
    };
    const stem = std.mem.trimEnd(u8, std.mem.sliceTo(part, '.'), " ");
    if (stem.len == 0) return false;
    for ([_]S{ "CON", "AUX", "NUL", "PRN", "CONIN$", "CONOUT$" }) |key|
        if (std.ascii.eqlIgnoreCase(stem, key)) return false;
    if (stem.len >= 4 and (std.ascii.eqlIgnoreCase(stem[0..3], "COM") or std.ascii.eqlIgnoreCase(stem[0..3], "LPT"))) {
        const suffix = stem[3..];
        if ((suffix.len == 1 and std.ascii.isDigit(suffix[0])) or
            std.mem.eql(u8, suffix, "\xc2\xb9") or std.mem.eql(u8, suffix, "\xc2\xb2") or std.mem.eql(u8, suffix, "\xc2\xb3")) return false;
    }
    return true;
}

pub fn mediaType(path: S) ?S {
    if (path.len < 8 or path.len > 259 or !std.ascii.isAlphabetic(path[0]) or
        !std.mem.eql(u8, path[1..3], ":\\") or !std.unicode.utf8ValidateSlice(path)) return null;
    var it = std.mem.splitScalar(u8, path[3..], '\\');
    while (it.next()) |part| if (!safePart(part)) return null;
    const dot = std.mem.lastIndexOfScalar(u8, path, '.') orelse return null;
    inline for (.{ "gif", "jpg", "jpeg", "bmp", "png" }) |ext|
        if (std.ascii.eqlIgnoreCase(path[dot + 1 ..], ext)) return "image/" ++ ext;
    return null;
}

pub fn fromRecord(a: std.mem.Allocator, item: BinData) !?S {
    if (item.data != .link or item.extra.len != 0 or item.attributes != 0) return null;
    const link = item.data.link;
    const raw = link.absolute_utf16;
    if (link.relative_utf16.len != 0 or raw.len == 0 or raw.len > 518 or raw.len % 2 != 0) return null;
    var units: [259]u16 = undefined;
    for (units[0 .. raw.len / 2], 0..) |*u, k| u.* = std.mem.readInt(u16, raw[k * 2 ..][0..2], .little);
    const path = std.unicode.utf16LeToUtf8Alloc(a, units[0 .. raw.len / 2]) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return null,
    };
    if (mediaType(path) != null) return path;
    a.free(path);
    return null;
}
