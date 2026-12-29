//! HWP5 FACE_NAME has no published HWPX binaryItemIDRef field. Keep a
//! private, data-only stream for HWPJS round trips. Never allocate a picture
//! ordinal, load a font, or silence the native formatting warning.
const std = @import("std");
const src = @import("hwp5_source.zig");
const Binary = @import("package.zig").Binary;
const Face = @import("../hwp5/docinfo/face_name.zig").FaceName;
const Reader = @import("../binary/reader.zig").Reader;
const Sha = std.crypto.hash.sha2.Sha256;
const S = []const u8;
const A = std.mem.Allocator;
const languages = @import("names.zig").languages;
const max_bytes = 16 * 1024 * 1024;
const max_files = 64;
const max_links = 1024;
pub const stream_name = "HWPJS.EmbeddedFonts.v1";

fn safeToken(text: S) bool {
    if (text.len == 0 or text.len > 128 or (!std.ascii.isAlphabetic(text[0]) and text[0] != '_')) return false;
    for (text) |c| if (!std.ascii.isAlphanumeric(c) and c != '-' and c != '_') return false;
    return true;
}

// package.content writes these directly as XML attributes. Exclude every
// generated manifest namespace and allow only a flat, local font filename.
fn validItem(id: S, path: S, mime: S) bool {
    if (!safeToken(id)) return false;
    for ([_]S{ "header", "settings", "sourcesc", "section", "masterpage", "image", "ole" }) |prefix|
        if (std.mem.startsWith(u8, id, prefix)) return false;
    if (!std.mem.startsWith(u8, path, "BinData/") or !std.mem.endsWith(u8, path, ".ttf") or
        path.len <= 12 or !safeToken(path[8 .. path.len - 4])) return false;
    return src.eq(mime, "application/x-font-ttf") or src.eq(mime, "font/ttf");
}

// Check the sfnt directory extents only. No glyph, SVG or hint interpreter.
fn directory(bytes: S) bool {
    if (bytes.len < 12 or !src.eq(bytes[0..4], "\x00\x01\x00\x00")) return false;
    const n: usize = std.mem.readInt(u16, bytes[4..6], .big);
    const end = 12 + 16 * n;
    if (n > 4096 or end > bytes.len) return false;
    var head = false;
    var cmap = false;
    for (0..n) |i| {
        const row = bytes[12 + 16 * i ..][0..16];
        const offset = std.mem.readInt(u32, row[8..12], .big);
        const len = std.mem.readInt(u32, row[12..16], .big);
        if (offset < end or offset > bytes.len or len > bytes.len - offset) return false;
        if (src.eq(row[0..4], "head") and len >= 54) head = true;
        if (src.eq(row[0..4], "cmap") and len >= 4) cmap = true;
    }
    return head and cmap;
}

const Key = struct {
    language: u8,
    index: u16,
    substitute: bool,

    fn fingerprint(key: Key, face: Face) ![32]u8 {
        const name = if (key.substitute) blk: {
            const other = face.substitute orelse return error.InvalidFont;
            if (other.kind != 1) return error.InvalidFont;
            break :blk other.name_utf16;
        } else blk: {
            if (face.attributes & 3 != 1) return error.InvalidFont;
            break :blk face.name_utf16;
        };
        if (name.len == 0) return error.InvalidFont;
        var hash: [32]u8 = undefined;
        Sha.hash(name, &hash, .{});
        return hash;
    }
};
const Link = struct { file: u8, fingerprint: [32]u8 };

pub const Fonts = struct {
    files: std.ArrayList(Binary) = .empty,
    links: std.AutoArrayHashMapUnmanaged(Key, Link) = .empty,
    remaining: usize = max_bytes,
    candidates: ?std.StringHashMapUnmanaged(usize) = null,

    pub fn capture(self: *Fonts, media: *@import("hwp5_media.zig").Media, node: *const src.Node, language: usize, index: usize, substitute: bool, record: S) !void {
        if (self.links.count() >= max_links or !src.eq(node.value("type", ""), "TTF")) return;
        const key = Key{ .language = @intCast(language), .index = @intCast(index), .substitute = substitute };
        const fingerprint = key.fingerprint(try Face.parse(record)) catch return;
        const id = node.value("binaryItemIDRef", "");
        if (!safeToken(id)) return;
        const a = media.a;
        if (self.candidates == null) {
            self.candidates = .empty;
            for (media.doc.manifest.items, 0..) |item, i| {
                if (item.embedded == false or item.entry_index == null or !validItem(item.id, item.href, item.media_type)) continue;
                try self.candidates.?.put(a, item.id, i);
            }
        }
        const i = self.candidates.?.get(id) orelse return;
        const item = media.doc.manifest.items[i];
        const file = for (self.files.items, 0..) |f, k| {
            if (src.eq(f.id, id)) break k;
            if (std.ascii.eqlIgnoreCase(item.href, f.path)) return;
        } else blk: {
            if (self.files.items.len >= max_files) return;
            const archive = media.doc.archive;
            const part = archive.entries[item.entry_index.?];
            if (!src.eq(part.name, item.href) or part.uncompressed_size > @min(media.remaining, self.remaining)) return;
            // Decode a rejected directory only once per manifest item.
            _ = self.candidates.?.remove(id);
            const bytes = try archive.decode(part, self.remaining);
            self.remaining -= bytes.len;
            media.remaining -= bytes.len;
            if (!directory(bytes)) return;
            try self.candidates.?.put(a, id, i);
            try self.files.append(a, .{ .id = item.id, .path = item.href, .media = item.media_type, .bytes = bytes });
            break :blk self.files.items.len - 1;
        };
        try self.links.put(a, key, .{ .file = @intCast(file), .fingerprint = fingerprint });
    }

    pub fn write(self: *const Fonts, a: A, nodes: *std.ArrayList(@import("../cfb/writer.zig").Node)) !void {
        if (self.files.items.len == 0) return;
        var b = src.Buffer{ .a = a };
        try b.word(@intCast(self.files.items.len));
        try b.word(@intCast(self.links.count()));
        for (self.files.items) |file| {
            for ([_]S{ file.id, file.path, file.media }) |s| {
                try b.put(u8, @intCast(s.len));
                try b.add(s);
            }
            try b.long(@intCast(file.bytes.len));
            try b.add(file.bytes);
        }
        for (self.links.keys(), self.links.values()) |key, link| {
            try b.put(u8, key.language);
            try b.word(key.index);
            try b.put(u8, @intFromBool(key.substitute));
            try b.put(u8, link.file);
            try b.add(&link.fingerprint);
        }
        var digest: [32]u8 = undefined;
        Sha.hash(b.bytes(), &digest, .{});
        try b.add(&digest);
        try nodes.append(a, .{ .name = stream_name, .parent = 0, .content = b.bytes() });
    }

    pub fn read(a: A, bytes: S, table: *const @import("doc_info.zig").Table) !Fonts {
        if (bytes.len < 36 or bytes.len > max_bytes + 65536) return error.InvalidFont;
        var r = Reader{ .bytes = bytes[0 .. bytes.len - 32] };
        var digest: [32]u8 = undefined;
        Sha.hash(r.bytes, &digest, .{});
        if (!src.eq(&digest, bytes[r.bytes.len..])) return error.InvalidFont;
        const count = try r.readInt(u16);
        const links = try r.readInt(u16);
        if (count == 0 or count > max_files or links < count or links > max_links) return error.InvalidFont;
        var result: Fonts = .{};
        for (0..count) |_| {
            const id = try r.take(try r.readInt(u8));
            const path = try r.take(try r.readInt(u8));
            const mime = try r.take(try r.readInt(u8));
            if (!validItem(id, path, mime)) return error.InvalidFont;
            for (result.files.items) |f| if (src.eq(f.id, id) or std.ascii.eqlIgnoreCase(f.path, path)) return error.InvalidFont;
            const data = try r.take(try r.readInt(u32));
            if (data.len > result.remaining or !directory(data)) return error.InvalidFont;
            result.remaining -= data.len;
            try result.files.append(a, .{ .id = id, .path = path, .media = mime, .bytes = data });
        }
        var offsets: [languages.len]usize = undefined;
        var next: usize = 0;
        for (&offsets, 0..) |*offset, i| {
            offset.* = next;
            const size = table.faceCount(i);
            if (size > table.faces.items.len - next) return error.InvalidFont;
            next += size;
        }
        if (next != table.faces.items.len) return error.InvalidFont;
        var seen: [max_files]bool = @splat(false);
        for (0..links) |_| {
            const language = try r.readInt(u8);
            const index = try r.readInt(u16);
            const substitute = try r.readInt(u8);
            const file = try r.readInt(u8);
            if (language >= languages.len or index >= table.faceCount(language) or substitute > 1 or file >= count) return error.InvalidFont;
            const key = Key{ .language = language, .index = index, .substitute = substitute != 0 };
            if (result.links.contains(key)) return error.InvalidFont;
            const fingerprint = try key.fingerprint(table.faces.items[offsets[language] + index]);
            if (!src.eq(&fingerprint, try r.take(32))) return error.InvalidFont;
            try result.links.put(a, key, .{ .file = file, .fingerprint = fingerprint });
            seen[file] = true;
        }
        if (r.offset != r.bytes.len or std.mem.indexOfScalar(bool, seen[0..count], false) != null) return error.InvalidFont;
        return result;
    }

    pub fn reference(self: *const Fonts, language: usize, index: usize, substitute: bool) ?S {
        if (self.links.count() == 0 or index > 65535) return null;
        const link = self.links.get(.{ .language = @intCast(language), .index = @intCast(index), .substitute = substitute }) orelse return null;
        return self.files.items[link.file].id;
    }
};
