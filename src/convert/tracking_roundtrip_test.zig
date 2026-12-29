//! Real, synthetic CFB -> HWPX -> CFB. Compare settings and mapping slots
//! directly so that symmetric conversion bugs do not validate each other.
const std = @import("std");
const expect = std.testing.expect;
const eq = @import("hwp5_source.zig").eq;
const A = std.mem.Allocator;
const S = []const u8;
const Buffer = @import("hwp5_source.zig").Buffer;
const File = @import("../cfb/reader.zig").File;
const Iterator = @import("../hwp5/record.zig").Iterator;
const zip = @import("../zip/archive.zig");
const store = @import("../zip/store_writer.zig");
const toHwp = @import("hwp5.zig").convert;
const toXml = @import("root.zig").hwpx;

const author = "\x02\x00\x00\x00A\x00B\x00\x01\x00\x00\x00\x08\x00\x00\x00";
const change = "\x10\x00\x00\x00\xe8\x07\x03\x00\x15\x00\x08\x00\x31\x00\x01\x00" ++ "\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00";
const Mode = enum { config, history, author_only, malformed, wrong_count, extra };
fn sample(a: A, mode: Mode) !S {
    const base = try toHwp(a, try @import("../new_document/root.zig").hwpx(a));
    var file = try File.open(a, base.bytes, .{ .strict = true });
    const head = try a.dupe(u8, try file.readStream(a, "/FileHeader"));
    var info = Buffer{ .a = a };
    var it = Iterator.init(try file.readStream(a, "/DocInfo"), .{});
    const with_author = mode != .config and mode != .extra;
    const with_change = with_author and mode != .author_only;
    if (with_change) head[37] |= 0x40;
    while (try it.next()) |r| {
        if (r.tag == 32 or r.tag == 27) continue;
        if (r.tag == 17) {
            const data = try a.dupe(u8, r.payload);
            data[64] = @intFromBool(with_change);
            data[68] = if (mode == .wrong_count) 2 else @intFromBool(with_author);
            try info.record(17, 0, data);
        } else try info.record(r.tag, r.level, r.payload);
    }
    if (with_author) try info.record(97, 1, if (mode == .malformed) author[1..] else author);
    if (with_change) try info.record(96, 1, change);
    const print = @import("document_settings.zig").Print{ .method = 4, .overlap = true };
    try print.writeHwp(&info);
    var core: [1033]u8 = @splat(0);
    core[0] = 56;
    core[9] = 159;
    core[1031] = 201;
    try info.record(32, 1, if (mode == .extra) &core else core[0..1032]);
    return @import("../cfb/writer.zig").write(a, &.{
        .{ .name = "Root Entry", .kind = 5 },
        .{ .name = "FileHeader", .parent = 0, .content = head },
        .{ .name = "DocInfo", .parent = 0, .content = info.bytes() },
        .{ .name = "BodyText", .parent = 0, .kind = 1 },
        .{ .name = "Section0", .parent = 3, .content = try file.readStream(a, "/BodyText/Section0") },
    }, .{});
}

fn inspect(a: A, input: S, has_author: bool, enabled: bool, restored: bool, flags: u8) !void {
    var file = try File.open(a, input, .{ .strict = true });
    const header = try file.readStream(a, "/FileHeader");
    try expect((header[37] & 64 != 0) == enabled);
    var seen: [5]u32 = @splat(0);
    var it = Iterator.init(try file.readStream(a, "/DocInfo"), .{});
    while (try it.next()) |r| switch (r.tag) {
        17 => {
            try expect(r.payload.len == 72);
            try expect(std.mem.readInt(u32, r.payload[64..68], .little) == @intFromBool(enabled));
            try expect(std.mem.readInt(u32, r.payload[68..72], .little) == @intFromBool(has_author));
            seen[0] += 1;
        },
        32 => {
            var data: [1032]u8 = @splat(0);
            data[0] = flags;
            if (restored) {
                data[9] = 159;
                data[1031] = 201;
            }
            try expect(r.level == 1 and eq(r.payload, &data));
            seen[1] += 1;
        },
        97 => {
            try expect(r.level == 1 and eq(r.payload, author));
            seen[2] += 1;
        },
        96 => {
            try expect(r.level == 1 and eq(r.payload, change));
            seen[3] += 1;
        },
        27 => seen[4] += 1,
        else => {},
    };
    try std.testing.expectEqual([5]u32{ 1, 1, @intFromBool(has_author), @intFromBool(enabled), 1 }, seen);
}

test "HWP changes retain bytes, count slots and FileHeader through settings without hiding the history warning" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    for ([_]Mode{ .config, .history, .author_only, .malformed, .wrong_count, .extra }) |mode| {
        const xml = try toXml(a, try sample(a, mode));
        try expect((std.mem.indexOf(u8, xml.losses, "tracked_change") != null) == (mode != .config));
        const back = try toHwp(a, xml.bytes);
        try std.testing.expectEqualStrings("[]", back.losses);
        const has_author = mode == .history or mode == .author_only;
        try inspect(a, back.bytes, has_author, mode == .history, mode == .config or has_author, 56);
    }
}

test "HWPX changed source or damaged tracking settings never install stale history" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const xml = try toXml(a, try sample(a, .history));
    const archive = try zip.open(a, xml.bytes, .{});
    const set = "<config:config-item-set name=\"HWPJS.TrackChange.v1\">";
    for ([_][3]S{
        .{ "Contents/header.xml", "flags=\"56\"", "flags=\"60\"" },
        .{ "Contents/section0.xml", "</hs:sec>", " </hs:sec>" },
        .{ "settings.xml", "name=\"Configuration\"", "name=\"Change\"" },
        .{ "settings.xml", "name=\"Checksum\" type=\"string\">", "name=\"Checksum\" type=\"string\">!" },
        .{ "settings.xml", "name=\"Author\"", "name=\"Change\"" },
        .{ "settings.xml", set, set ++ "</config:config-item-set>" ++ set },
        .{ "settings.xml", "AQ==", "AA==" },
    }, 0..) |variant, k| {
        var parts: std.ArrayList(store.Source) = .empty;
        var changed = false;
        for (archive.entries) |part| {
            var data: S = try archive.decode(part, 1 << 20);
            if (eq(part.name, variant[0])) {
                const modified = try std.mem.replaceOwned(u8, a, data, variant[1], variant[2]);
                changed = !eq(data, modified);
                data = modified;
            }
            try parts.append(a, .{ .name = part.name, .bytes = data });
        }
        try expect(changed);
        const back = try toHwp(a, try store.write(a, parts.items, .{}));
        try expect(std.mem.indexOf(u8, back.losses, "tracked_change") != null);
        try inspect(a, back.bytes, false, false, false, if (k == 0) 60 else 56);
    }
}
