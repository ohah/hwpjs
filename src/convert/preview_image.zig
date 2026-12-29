//! Recovery is confined to the optional package preview. It does not change
//! the PNG reader or the validation of any picture in the document body.
const std = @import("std");
const deflate = @import("../compression/raw_deflate.zig");
const Version = @import("../hwpx/version_xml.zig").Version;
const png = @import("../image/png/pixels.zig");
const A = std.mem.Allocator;
const Bytes = []const u8;
const signature = "\x89PNG\r\n\x1a\n";

pub fn image(a: A, bytes: Bytes, version: ?Version) !?Bytes {
    if (std.mem.startsWith(u8, bytes, "\xff\xd8\xff\xe0")) {
        const converted = try jfif(a, bytes) orelse return null;
        try validate(a, converted);
        return converted;
    }
    validate(a, bytes) catch |err| {
        if (err == error.OutOfMemory) return err;
        if (!@import("preview_text.zig").hangulVersion(version, "11,")) return null;
        const fixed = try transparent(a, bytes) orelse return null;
        try validate(a, fixed);
        return fixed;
    };
    return bytes;
}

fn validate(a: A, bytes: Bytes) !void {
    const report = try png.inspect(a, bytes, .{
        .structure = .{ .max_pixels = 4 * 1024 * 1024 },
        .max_decoded_bytes = 32 << 20,
        .max_text_bytes = 1 << 20,
    });
    if (report.zlib_trailing_bytes != 0) return error.TrailingData;
}

// Only a single non-interlaced gray-alpha pixel, no ancillary chunks.
// Both stale checksums are required. Do not salvage visible or partial data.
fn transparent(a: A, b: Bytes) !?Bytes {
    const header = signature ++ "\x00\x00\x00\x0dIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x04\x00\x00\x00";
    if (b.len < 64 or b.len > 96 or !std.mem.startsWith(u8, b, header) or
        !std.mem.eql(u8, b[37..41], "IDAT") or std.mem.readInt(u32, b[33..37], .big) != b.len - 57 or
        !std.mem.eql(u8, b[b.len - 12 ..][0..8], "\x00\x00\x00\x00IEND") or
        !std.mem.eql(u8, b[41..43], "\x78\x9c")) return null;
    const crc = b.len - 16;
    const check = crc - 4;
    if (std.hash.Crc32.hash(b[37..crc]) == std.mem.readInt(u32, b[crc..][0..4], .big)) return null;
    const row = try deflate.decode(a, b[43..check], 3);
    if (row.len != 3 or row[0] > 4 or row[1] != 0 or row[2] != 0) return null;
    const adler = std.hash.Adler32.hash(row);
    if (adler == std.mem.readInt(u32, b[check..][0..4], .big)) return null;
    const fixed = try a.dupe(u8, b);
    std.mem.writeInt(u32, fixed[check..][0..4], adler, .big);
    std.mem.writeInt(u32, fixed[crc..][0..4], std.hash.Crc32.hash(fixed[37..crc]), .big);
    return fixed;
}

fn chunk(out: []u8, kind: *const [4]u8, body: Bytes) void {
    std.debug.assert(out.len == body.len + 12);
    std.mem.writeInt(u32, out[0..4], @intCast(body.len), .big);
    @memcpy(out[4..8], kind);
    @memcpy(out[8..][0..body.len], body);
    std.mem.writeInt(u32, out[out.len - 4 ..][0..4], std.hash.Crc32.hash(out[4 .. out.len - 4]), .big);
}

// Decode a single complete JFIF. APP metadata might change the intended
// orientation or colour interpretation, so decline it rather than stripping it.
fn jfif(a: A, b: Bytes) !?Bytes {
    const pixels = 1 << 20;
    var image_data = try @import("../image/jpeg/jfif_rgb.zig").decode(a, b, .{
        .upsampling = .bilinear,
        .colour_management = .unmanaged,
        .max_rgb_bytes = pixels * 3,
        .max_adobe_markers = 0,
        .max_icc_bytes = 0,
        .planes = .{ .frame = .{ .structure = .{ .frame = .{ .max_pixels = pixels, .max_components = 3 }, .max_scans = 3, .markers = .{ .max_markers = 512 } }, .max_blocks = 65536 }, .max_samples = pixels * 3 },
    });
    defer image_data.deinit(a);
    if (image_data.application_markers != 0 or image_data.icc_chunks != 0 or image_data.adobe_headers != 0 or image_data.unknown_extensions != 0 or image_data.unchecked_compressed_thumbnails != 0) return null;
    const raster = image_data.raster;
    const stride = @as(usize, raster.width) * 3;
    // Bound compressed output independently of the input. Push one row
    // at a time to avoid retaining a second copy of the uncompressed raster.
    const flate = std.compress.flate;
    const max_bytes = @min(4 << 20, (stride + 1) * @as(usize, raster.height) * 2 + 1024);
    var sink = std.Io.Writer.fixed(try a.alloc(u8, max_bytes));
    const compressor = try a.create(flate.Compress);
    compressor.* = try flate.Compress.init(&sink, try a.alloc(u8, flate.max_window_len), .zlib, .level_4);
    for (0..raster.height) |i| {
        try compressor.writer.writeByte(0);
        try compressor.writer.writeAll(raster.rgb[i * stride ..][0..stride]);
    }
    try compressor.finish();
    const z = sink.buffered();
    var ihdr: [13]u8 = @splat(0);
    std.mem.writeInt(u32, ihdr[0..4], raster.width, .big);
    std.mem.writeInt(u32, ihdr[4..8], raster.height, .big);
    ihdr[8] = 8;
    ihdr[9] = 2;
    const out = try a.alloc(u8, z.len + 57);
    @memcpy(out[0..8], signature);
    chunk(out[8..33], "IHDR", &ihdr);
    chunk(out[33 .. out.len - 12], "IDAT", z);
    chunk(out[out.len - 12 ..], "IEND", "");
    return out;
}
