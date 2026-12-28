//! Require the built-in header and validate every UTF-16 unit of any
//! optional empty event stubs. No statements, arguments or user comments.
const std = @import("std");
const cfb = @import("../cfb/writer.zig");
const Document = @import("../hwpx/package.zig").Document;
const src = @import("hwp5_source.zig");
const S = src.Str;
const names = [_]S{ "Scripts/headerScripts.js", "Scripts/sourceScripts.js" };
const header = utf16("var Documents = XHwpDocuments;\r\nvar Document = Documents.Active_XHwpDocument;\r\n");
const empty = "function OnDocument_New()\r\n{\r\n\t//todo : \r\n}\r\n";
const max_source = 64 * 1024;

fn utf16(comptime text: S) S {
    return std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral(text));
}

// A fixed first stub, followed only by empty form event handlers. Fail
// closed on any unconsumed byte (including odd tails, NUL and non-ASCII).
fn emptyEvents(raw: S) bool {
    if (raw.len == 0) return true;
    if (!std.mem.startsWith(u8, raw, utf16(empty))) return false;
    var tail = raw[utf16(empty).len..];
    const prefix = utf16("function On");
    const block = utf16("()\r\n{\r\n\t//todo : \r\n}\r\n");
    const gap = utf16("\r\n");
    while (tail.len != 0) {
        if (std.mem.startsWith(u8, tail, gap)) tail = tail[gap.len..];
        if (tail.len == 0) break;
        if (!std.mem.startsWith(u8, tail, prefix)) return false;
        tail = tail[prefix.len..];
        var size: usize = 0;
        while (size + 2 <= tail.len and tail[size + 1] == 0) : (size += 2) {
            const ch = tail[size];
            if (std.ascii.isAlphabetic(ch)) continue;
            if (size == 0) return false;
            if (!std.ascii.isDigit(ch) and ch != '_') break;
        }
        if (size == 0 or size > 128 or
            (!std.mem.endsWith(u8, tail[0..size], utf16("_Click")) and
                !std.mem.endsWith(u8, tail[0..size], utf16("_DblClick")))) return false;
        if (!std.mem.startsWith(u8, tail[size..], block)) return false;
        tail = tail[size + block.len ..];
    }
    return true;
}

fn match(a: std.mem.Allocator, doc: *const Document) !?S {
    var parts: [2]?usize = @splat(null);
    var has_suffix: ?bool = null;
    for (doc.manifest.items) |item| {
        if (!std.mem.startsWith(u8, item.href, "Scripts/")) continue;
        if (!src.eq(item.media_type, "application/x-javascript ;charset=utf-16")) return null;
        const suffix = std.mem.endsWith(u8, item.href, ".js");
        if (has_suffix != null and has_suffix.? != suffix) return null;
        has_suffix = suffix;
        const i = for (names, 0..) |name, idx| {
            if (src.eq(item.href, if (suffix) name else name[0 .. name.len - 3])) break idx;
        } else return null;
        if (parts[i] != null) return null;
        parts[i] = item.entry_index orelse return null;
    }
    const h = doc.archive.entries[parts[0] orelse return null];
    const raw_header = try doc.archive.decode(h, header.len);
    defer doc.archive.allocator.free(raw_header);
    if (!src.eq(raw_header, header)) return null;
    const s = doc.archive.entries[parts[1] orelse return ""];
    const raw_body = try doc.archive.decode(s, max_source);
    defer doc.archive.allocator.free(raw_body);
    if (raw_body.len == 0) return "";
    if (!emptyEvents(raw_body)) return null;
    return try a.dupe(u8, raw_body);
}

pub fn write(a: std.mem.Allocator, nodes: *std.ArrayList(cfb.Node), doc: *const Document, losses: *@import("losses.zig").Losses) !void {
    var declared: usize = 0;
    for (doc.manifest.items) |item| {
        if (std.mem.startsWith(u8, item.href, "Scripts/")) declared += 1;
    }
    var present: usize = 0;
    for (doc.archive.entries) |entry| {
        if (std.mem.startsWith(u8, entry.name, "Scripts/") and entry.name.len > "Scripts/".len) present += 1;
    }
    if (declared == 0 and present == 0) return;
    const matched = if (declared == present and (declared == 1 or declared == 2)) match(a, doc) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => null,
    } else null;
    const body = matched orelse {
        for (0..@max(declared, present)) |_| try losses.add(.script);
        return;
    };
    var b = src.Buffer{ .a = a };
    for ([_]S{ header, body, "", "" }) |part| {
        try b.long(@intCast(part.len / 2));
        try b.add(part);
    }
    try b.long(0xffffffff);
    const parent: u32 = @intCast(nodes.items.len);
    try nodes.appendSlice(a, &.{
        .{ .name = "Scripts", .parent = 0, .kind = 1 },
        .{ .name = "JScriptVersion", .parent = parent, .content = &.{ 1, 0, 0, 0, 0, 0, 0, 0 } },
        .{ .name = "DefaultJScript", .parent = parent, .content = b.bytes() },
    });
}
