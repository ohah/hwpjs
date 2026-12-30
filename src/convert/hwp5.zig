//! Build a fresh HWP 5.1.0.1 container with uncompressed document streams. The source package and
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
    return convertImpl(backing, input, false, .automatic);
}

/// Keep the RGB values printed by the Viewer for older HWPX documents.
/// This affects the exported copy only, including the header and master pages.
pub fn convertWithXmlColors(backing: std.mem.Allocator, input: S) !@import("root.zig").Converted {
    return convertImpl(backing, input, false, .xml_rgb);
}

pub fn checkUnclosedClick(backing: std.mem.Allocator, input: S) !@import("root.zig").Converted {
    return convertImpl(backing, input, true, .automatic);
}

const ColorMode = enum { automatic, xml_rgb };

fn convertImpl(backing: std.mem.Allocator, input: S, check_click: bool, mode: ColorMode) !@import("root.zig").Converted {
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
    var info = Info{ .losses = &losses, .media = .{ .a = a, .doc = &doc, .backing = backing } };
    var header: [256]u8 = @splat(0);
    @memcpy(header[0..17], "HWP Document File");
    std.mem.writeInt(u32, header[32..36], 0x05010001, .little);
    var nodes: std.ArrayList(cfb.Node) = .empty;
    try nodes.appendSlice(a, &.{
        .{ .name = "Root Entry", .kind = 5 },
        .{ .name = "FileHeader", .parent = 0, .content = &header },
        .{ .name = "DocInfo", .parent = 0 },
        .{ .name = "BodyText", .parent = 0, .kind = 1 },
    });
    const producer = try @import("../hwpx/source_version_metadata.zig").readDocument(a, &doc, .{ .max_xml_bytes = 1024 * 1024, .max_attribute_bytes = 4096 });
    try @import("hwp5_properties.zig").append(a, &doc, &nodes, producer.sourceVersion, trees.sections);
    try info.media.indexCharts();
    for (doc.manifest.items) |item| {
        if (std.mem.startsWith(u8, item.href, "Contents/masterpage") and !@import("../hwpx/masterpage_parts.zig").isPartHref(item.href)) try losses.add(.formatting);
        const idx = item.entry_index orelse {
            if (std.mem.startsWith(u8, item.media_type, "image/")) {
                const media = @import("picture_links.zig").mediaType(item.href);
                const valid = media != null and std.mem.eql(u8, media.?, item.media_type);
                try info.links.put(a, item.id, .{ .path = if (valid) item.href else null });
            }
            continue;
        };
        if (!std.mem.startsWith(u8, item.href, "BinData/")) continue;
        const suffix = std.fs.path.extension(item.href);
        const extension = for ([_]S{ "png", "jpg", "jpeg", "gif", "bmp", "tif", "tiff", "wmf", "emf", "svg", "webp", "pcx" }) |ext| {
            if (suffix.len > 1 and std.ascii.eqlIgnoreCase(suffix[1..], ext)) break ext;
        } else continue;
        try info.images.put(a, item.id, try info.media.image(idx, extension));
    }
    const policy = @import("../hwpx/source_color_profile.zig");
    const colors: policy.Profile = switch (mode) {
        .automatic => policy.classify(if (producer.sourceVersion) |*v| v else null),
        .xml_rgb => .{},
    };
    try info.masters.read(a, &doc, &colors);
    const xml_version = if (producer.sourceVersion) |v| v.xml_version orelse "" else "";
    const head = try source.headerRoot(a, &trees.header, &colors, xml_version);
    var resources = B{ .a = a };
    try info.resources(&resources, head, &trees);
    if (info.settings.tracking.enabled) header[37] |= 0x40;
    var bodies: std.ArrayList(cfb.Node) = .empty;
    for (trees.sections, 0..) |*tree, k| {
        losses.section = @intCast(k);
        losses.paragraph = null;
        var temp = std.heap.ArenaAllocator.init(backing);
        defer temp.deinit();
        const root = try source.root(temp.allocator(), tree, &colors);
        const body = @import("hwp5_body.zig");
        for (try body.parts(temp.allocator(), root, 1024 - bodies.items.len)) |part| {
            var stream = B{ .a = a };
            try body.write(&stream, &info, root, part);
            try bodies.append(a, .{ .name = try std.fmt.allocPrint(a, "Section{d}", .{bodies.items.len}), .parent = 3, .content = stream.bytes() });
        }
    }
    var binary = B{ .a = a };
    try info.media.write(&nodes, &binary);
    try info.inline_shadows.append(a, &nodes);
    try info.embedded.write(a, &nodes);
    if (info.track_descriptor) {
        const tracking = @import("tracking_options.zig");
        try nodes.append(a, .{ .name = tracking.descriptor_name, .parent = 0, .content = tracking.descriptor_bytes });
    }
    losses.stored_font_links = info.embedded.links.count();
    try nodes.appendSlice(a, bodies.items);
    losses.section = null;
    losses.paragraph = null;
    // A manifest entry by itself is not evidence of a preserved chart.
    for (doc.manifest.items) |item| {
        if (std.mem.startsWith(u8, item.href, "Chart/") and !info.media.verified_charts.contains(item.href))
            try losses.add(.chart);
    }
    var pages = info.masters.entries.valueIterator();
    while (pages.next()) |entry| if (!entry.used) {
        try losses.add(.formatting);
    };
    try @import("hwp5_template.zig").write(a, &nodes, &doc, info.controls, &header, &losses);
    var meta = B{ .a = a };
    try info.write(&meta, head, @intCast(bodies.items.len));
    try meta.add(binary.bytes());
    try meta.add(resources.bytes());
    nodes.items[2].content = meta.bytes();
    const result = try cfb.write(backing, nodes.items, .{ .limits = limits });
    errdefer backing.free(result);
    const rows = losses.rows.items;
    const frames = @import("empty_frames.zig");
    if (check_click) {
        if (!losses.singleUnclosedClick()) return error.UnexpectedRoundTripLoss;
    } else if (losses.singleUnclosedClick()) {
        losses.verified_unclosed_click = @import("unclosed_click.zig").verify(backing, &doc, trees.sections, result) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => false,
        };
    } else if (rows.len == 1 and rows[0].kind == .linked_picture and rows[0].count == losses.picture_link_count) {
        losses.verified_picture_links = frames.verify(backing, &doc, trees.sections, result, rows[0].count, .link) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => false,
        };
    } else if (rows.len == 1 and rows[0].kind == .missing_binary and (rows[0].count == losses.empty_picture_count or rows[0].count == losses.empty_equation_count)) {
        losses.verified_empty_frames = frames.verify(backing, &doc, trees.sections, result, rows[0].count, if (losses.empty_equation_count != 0) .equation else .picture) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => false,
        };
    }
    return .{ .a = backing, .bytes = result, .losses = try losses.json() };
}
