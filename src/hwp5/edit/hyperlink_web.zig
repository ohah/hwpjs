//! Observed web field command profile. Never navigates or executes commands.
const std = @import("std");
const properties = @import("../body/field_start.zig");
pub const id = @import("../body/control_rules.zig").id("%hlk");
const suffix = ";1;0;0;";

pub fn command(a: std.mem.Allocator, url: []const u8) ![]u8 {
    @import("../../model/web_hyperlink_url.zig").validate(url, 2048) catch return error.InvalidHyperlinkAddress;
    var escaped: std.Io.Writer.Allocating = .init(a);
    defer escaped.deinit();
    for (url) |c| {
        if (c == '?' or c == ':') try escaped.writer.writeByte('\\');
        try escaped.writer.writeByte(c);
    }
    try escaped.writer.writeAll(suffix);
    const wide = try std.unicode.utf8ToUtf16LeAlloc(a, escaped.written());
    defer a.free(wide);
    return a.dupe(u8, std.mem.sliceAsBytes(wide));
}

pub fn address(a: std.mem.Allocator, raw: []const u8) ![]u8 {
    if (raw.len % 2 != 0 or raw.len > 8192) return error.UnsupportedHyperlinkCommand;
    const ascii = try a.alloc(u8, raw.len / 2);
    defer a.free(ascii);
    for (ascii, 0..) |*c, i| {
        if (raw[i * 2 + 1] != 0) return error.UnsupportedHyperlinkCommand;
        c.* = raw[i * 2];
    }
    if (!std.mem.endsWith(u8, ascii, suffix)) return error.UnsupportedHyperlinkCommand;
    const body = ascii[0 .. ascii.len - suffix.len];
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    var i: usize = 0;
    while (i < body.len) : (i += 1) {
        if (body[i] == '\\') {
            i += 1;
            if (i == body.len or (body[i] != ':' and body[i] != '?')) return error.UnsupportedHyperlinkCommand;
        }
        try out.append(a, body[i]);
    }
    const canonical = try command(a, out.items);
    defer a.free(canonical);
    if (!std.mem.eql(u8, canonical, raw)) return error.UnsupportedHyperlinkCommand;
    return out.toOwnedSlice(a);
}

pub fn payload(a: std.mem.Allocator, before: properties.Properties, value: []const u8) ![]u8 {
    const bytes = try before.withCommand(a, value, before.attributes);
    defer a.free(bytes);
    const result = try a.alloc(u8, 4 + bytes.len);
    std.mem.writeInt(u32, result[0..4], id, .little);
    @memcpy(result[4..], bytes);
    return result;
}
