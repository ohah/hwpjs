//! Only the exact new-document header and optional empty templates qualify.
//! Match complete UTF-16LE members, then emit constants, never user code.
const std = @import("std");
const cfb = @import("../cfb/writer.zig");
const Document = @import("../hwpx/package.zig").Document;
const src = @import("hwp5_source.zig");
const S = src.Str;
const names = [_]S{ "Scripts/headerScripts.js", "Scripts/sourceScripts.js" };
const header = utf16("var Documents = XHwpDocuments;\r\nvar Document = Documents.Active_XHwpDocument;\r\n");
const empty = "function OnDocument_New()\r\n{\r\n\t//todo : \r\n}\r\n";
const bodies = [_]S{ utf16(empty), utf16(empty ++ "\r\n") };

fn utf16(comptime text: S) S {
    return std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral(text));
}

fn match(doc: *const Document) !?S {
    var parts: [2]?usize = @splat(null);
    for (doc.manifest.items) |item| {
        if (!std.mem.startsWith(u8, item.href, "Scripts/")) continue;
        if (!src.eq(item.media_type, "application/x-javascript ;charset=utf-16")) return null;
        const i: usize = if (src.eq(item.href, names[0])) 0 else if (src.eq(item.href, names[1])) 1 else return null;
        if (parts[i] != null) return null;
        parts[i] = item.entry_index orelse return null;
    }
    const h = doc.archive.entries[parts[0] orelse return null];
    const raw_header = try doc.archive.decode(h, header.len);
    defer doc.archive.allocator.free(raw_header);
    if (!src.eq(raw_header, header)) return null;
    const s = doc.archive.entries[parts[1] orelse return ""];
    const raw_body = try doc.archive.decode(s, bodies[1].len);
    defer doc.archive.allocator.free(raw_body);
    if (raw_body.len == 0) return "";
    for (bodies) |body| if (src.eq(raw_body, body)) return body;
    return null;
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
    const matched = if (declared == present and (declared == 1 or declared == 2)) match(doc) catch |err| switch (err) {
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
