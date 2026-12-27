//! Build a fresh HWP 5.0.3 container with uncompressed document streams. The source package and
//! all decoded parts are scratch data, including on a failed conversion.
const std = @import("std");
const limits = @import("../hwp5/text_source.zig").cfb_limits;
const cfb = @import("../cfb/writer.zig");
const package = @import("../hwpx/package.zig");
const source = @import("hwp5_source.zig");
const Info = @import("hwp5_info.zig").Info;
const B = source.Buffer;
const S = source.Str;

pub fn convert(backing: std.mem.Allocator, input: S) !@import("root.zig").Converted {
    var arena = std.heap.ArenaAllocator.init(backing);
    defer arena.deinit();
    const a = arena.allocator();
    const doc = try package.inspectDocument(a, input, .{});
    const protection = try doc.inspectProtection(a, .{});
    if (protection.encrypted_paths.len != 0) return error.UnsupportedEncryption;
    const trees = try doc.readXmlTrees(a, .{});
    if (trees.sections.len == 0 or trees.sections.len > 1024) return error.InvalidSectionCount;
    var losses = @import("losses.zig").Losses{ .a = backing };
    defer losses.deinit();
    var info = Info{ .losses = &losses };
    var header: [256]u8 = @splat(0);
    @memcpy(header[0..17], "HWP Document File");
    std.mem.writeInt(u32, header[32..36], 0x05000300, .little);
    var nodes: std.ArrayList(cfb.Node) = .empty;
    try nodes.appendSlice(a, &.{
        .{ .name = "Root Entry", .kind = 5 },
        .{ .name = "FileHeader", .parent = 0, .content = &header },
        .{ .name = "DocInfo", .parent = 0 },
        .{ .name = "BodyText", .parent = 0, .kind = 1 },
    });
    var binary = B{ .a = a };
    var remaining: usize = 256 * 1024 * 1024;
    for (doc.manifest.items) |item| {
        if (std.mem.startsWith(u8, item.href, "Chart/")) try losses.add(.chart);
        if (std.mem.startsWith(u8, item.href, "Scripts/")) try losses.add(.script);
        if (std.mem.startsWith(u8, item.href, "Contents/masterpage")) try losses.add(.formatting);
        const idx = item.entry_index orelse {
            if (std.mem.startsWith(u8, item.media_type, "image/")) try info.links.put(a, item.id, {});
            continue;
        };
        if (!std.mem.startsWith(u8, item.href, "BinData/")) continue;
        const suffix = std.fs.path.extension(item.href);
        const extension = for ([_]S{ "png", "jpg", "jpeg", "gif", "bmp", "tif", "tiff", "wmf", "emf", "svg", "webp", "pcx" }) |ext| {
            if (suffix.len > 1 and std.ascii.eqlIgnoreCase(suffix[1..], ext)) break ext;
        } else continue;
        if (info.images.count() >= 65535) return error.LimitExceeded;
        const ordinal: u16 = @intCast(info.images.count() + 1);
        if (ordinal == 1) try nodes.append(a, .{ .name = "BinData", .parent = 0, .kind = 1 });
        // ZIP method 8 and HWP BinData both use raw DEFLATE. Check the
        // decoded size and CRC before retaining the borrowed wire bytes.
        const part = doc.archive.entries[idx];
        const data = try doc.archive.decode(part, @min(remaining, limits.max_stream_bytes));
        remaining -= data.len;
        a.free(data);
        if (part.compressed.len > limits.max_stream_bytes) return error.LimitExceeded;
        try info.images.put(a, item.id, ordinal);
        const name = try std.fmt.allocPrint(a, "BIN{X:0>4}.{s}", .{ ordinal, extension });
        try nodes.append(a, .{ .name = name, .parent = 4, .content = part.compressed });
        var entry = B{ .a = a };
        try entry.word(if (part.method == 8) 0x11 else 0x21);
        try entry.word(ordinal);
        try entry.string(extension);
        try binary.record(18, 1, entry.bytes());
    }
    var meta = B{ .a = a };
    try info.write(&meta, try source.root(a, &trees.header), @intCast(trees.sections.len), binary.bytes());
    nodes.items[2].content = meta.bytes();
    for (trees.sections, 0..) |*tree, k| {
        losses.section = @intCast(k);
        losses.paragraph = null;
        var temp = std.heap.ArenaAllocator.init(backing);
        defer temp.deinit();
        const root = try source.root(temp.allocator(), tree);
        var body = B{ .a = a };
        try @import("hwp5_body.zig").write(&body, &info, root);
        try nodes.append(a, .{ .name = try std.fmt.allocPrint(a, "Section{d}", .{k}), .parent = 3, .content = body.bytes() });
    }
    const result = try cfb.write(backing, nodes.items, .{ .limits = limits });
    errdefer backing.free(result);
    return .{ .a = backing, .bytes = result, .losses = try losses.json() };
}
