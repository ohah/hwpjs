//! A few older packages wrote the binary PrvText encoding directly.
//! Without a BOM, require both legacy producer evidence and matching body text.
const std = @import("std");
const Tree = @import("../hwpx/xml_part_tree.zig").Tree;
const Version = @import("../hwpx/version_xml.zig").Version;
const Bytes = []const u8;

pub fn hangulVersion(version: ?Version, prefix: Bytes) bool {
    const v = version orelse return false;
    return std.mem.eql(u8, v.application orelse "", "Hancom Office Hangul") and
        std.mem.startsWith(u8, v.app_version orelse "", prefix);
}

pub fn text(a: std.mem.Allocator, raw: Bytes, version: ?Version, sections: []const Tree) !?Bytes {
    const marked = std.mem.startsWith(u8, raw, "\xff\xfe");
    if (!marked and std.unicode.utf8ValidateSlice(raw) and std.mem.indexOfScalar(u8, raw, 0) == null) {
        const units = try std.unicode.utf8ToUtf16LeAlloc(a, raw);
        return std.mem.sliceAsBytes(units);
    }
    if (!marked and (!hangulVersion(version, "9, 1,") or raw.len > 16384)) return null;
    const bytes = if (marked) raw[2..] else raw;
    if (bytes.len == 0 or bytes.len % 2 != 0) return null;
    const aligned = try a.alloc(u16, bytes.len / 2);
    @memcpy(std.mem.sliceAsBytes(aligned), bytes);
    const utf8 = std.unicode.utf16LeToUtf8Alloc(a, aligned) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return null,
    };
    for (utf8) |c| if (c < 32 and c != '\n' and c != '\r' and c != '\t') return null;
    if (!marked and !try inBody(a, utf8, sections)) return null;
    return bytes;
}

// Printed lines in these previews break in the middle of words. Compare all
// Hangul syllables and ASCII letters and digits across text runs, ignoring markup, spaces and punctuation.
fn matchingText(out: []u8, bytes: Bytes) ?usize {
    const view = std.unicode.Utf8View.init(bytes) catch return null;
    var it = view.iterator();
    var used: usize = 0;
    while (it.nextCodepointSlice()) |s| {
        if (s.len == 1 and std.ascii.isAlphanumeric(s[0])) {
            if (used == out.len) return null;
            out[used] = s[0];
            used += 1;
            continue;
        }
        if (s.len != 3) continue;
        const v = std.unicode.utf8Decode(s) catch return null;
        if (v < 0xac00 or v > 0xd7a3) continue;
        if (out.len - used < 3) return null;
        @memcpy(out[used..][0..3], s);
        used += 3;
    }
    return used;
}

fn inBody(a: std.mem.Allocator, utf8: Bytes, sections: []const Tree) !bool {
    const sample = try a.alloc(u8, utf8.len);
    const size = matchingText(sample, utf8) orelse return false;
    if (size < 12 * 3) return false;
    var hangul: usize = 0;
    for (sample[0..size]) |c| if (c >= 0xe0) {
        hangul += 1;
    };
    if (hangul < 12) return false;
    const limit = 1 << 20;
    const text_buf = try a.alloc(u8, limit);
    var remaining: usize = limit;
    for (sections) |tree| {
        var used: usize = 0;
        for (tree.elements) |element| {
            if (element.first_child != null or !element.is(@import("../hwpx/document_xml.zig").paragraph_uri, "t")) continue;
            const end = element.end_tag orelse continue;
            const bytes = tree.source[element.start_tag.end..end.start];
            if (bytes.len > remaining) break;
            remaining -= bytes.len;
            const content = try @import("../hwpx/document_info.zig").plain(a, bytes);
            used += matchingText(text_buf[used..], content) orelse return false;
        }
        if (std.mem.indexOf(u8, text_buf[0..used], sample[0..size]) != null) return true;
    }
    return false;
}
