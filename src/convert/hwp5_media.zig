//! Allocate binary ordinals in DocInfo order. Resources referenced only by
//! section content are appended after the original embedded images.
const std = @import("std");
const src = @import("hwp5_source.zig");
const B = src.Buffer;
const S = src.Str;
const cfb = @import("../cfb/writer.zig");
const limits = @import("../hwp5/text_source.zig").cfb_limits;
const Chart = struct { path: S, checked: ?S = null, ordinal: ?u16 = null, authored: bool = false };
pub const PictureLink = struct { path: ?S, ordinal: ?u16 = null };
const Entry = struct { extension: S, bytes: S, compressed: bool, link: ?S = null };
pub const Media = struct {
    a: std.mem.Allocator,
    backing: std.mem.Allocator,
    parts: std.StringHashMapUnmanaged(usize) = .empty,
    verified_charts: std.StringHashMapUnmanaged(void) = .empty,
    charts: std.StringHashMapUnmanaged(Chart) = .empty,
    doc: *const @import("../hwpx/package.zig").Document,
    entries: std.ArrayList(Entry) = .empty,
    remaining: usize = 256 * 1024 * 1024,
    blank_id: ?u16 = null,

    fn append(m: *Media, entry: Entry) !u16 {
        if (m.entries.items.len >= 65535 or entry.bytes.len > limits.max_stream_bytes) return error.LimitExceeded;
        try m.entries.append(m.a, entry);
        return @intCast(m.entries.items.len);
    }
    pub fn image(m: *Media, idx: usize, extension: S) !u16 {
        // ZIP method 8 and HWP BinData both use raw DEFLATE. Verify CRC and
        // decoded length before borrowing the original wire bytes.
        const part = m.doc.archive.entries[idx];
        const data = try m.doc.archive.decode(part, @min(m.remaining, limits.max_stream_bytes));
        m.remaining -= data.len;
        m.a.free(data);
        return m.append(.{ .extension = extension, .bytes = part.compressed, .compressed = part.method == 8 });
    }
    pub fn linked(m: *Media, row: *PictureLink) !?u16 {
        const path = row.path orelse return null;
        if (row.ordinal == null)
            row.ordinal = try m.append(.{ .extension = "", .bytes = "", .compressed = false, .link = path });
        return row.ordinal;
    }
    pub fn blank(m: *Media) !u16 {
        if (m.blank_id) |v| return v;
        // One transparent RGBA pixel shared by missing/linked picture frames.
        // The caller still reports every loss at its original paragraph.
        const data = "\x89\x50\x4e\x47\x0d\x0a\x1a\x0a\x00\x00\x00\x0d\x49\x48\x44\x52\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\x0b\x49\x44\x41\x54\x78\x9c\x63\x60\x00\x02\x00\x00\x05\x00\x01\x7a\x5e\xab\x3f\x00\x00\x00\x00\x49\x45\x4e\x44\xae\x42\x60\x82";
        const v = try m.append(.{ .extension = "png", .bytes = data, .compressed = false });
        m.blank_id = v;
        return v;
    }
    pub fn indexCharts(m: *Media) !void {
        for (m.doc.manifest.items) |item| {
            if (!localPart(item.href, "BinData/", ".ole")) continue;
            if (src.eq(item.media_type, "application/ole") or src.eq(item.media_type, "application/octet-stream"))
                try m.charts.put(m.a, item.id, .{ .path = item.href });
        }
        if (m.charts.count() == 0) return;
        for (m.doc.archive.entries, 0..) |item, i| {
            if (localPart(item.name, "Chart/", ".xml") or localPart(item.name, "BinData/", ".ole"))
                try m.parts.put(m.a, item.name, i);
        }
    }

    // Copy only local storage with a recognized, flat data-only layout.
    // Never instantiate an OLE server or resolve a moniker.
    pub fn embedded(m: *Media, n: *const src.Node) !?u16 {
        if (n.value("href", "").len != 0 or !src.eq(n.value("hasMoniker", ""), "0") or
            !src.eq(n.value("drawAspect", ""), "CONTENT") or n.int(u32, "eqBaseLine", 0) > 127) return null;
        const kind = n.value("objectType", "");
        if (!src.eq(kind, "EQUATION") and !src.eq(kind, "STATIC") and !src.eq(kind, "UNKNOWN") and !src.eq(kind, "EMBEDDED")) return null;
        if (!src.eq(kind, "EQUATION") and n.int(u32, "eqBaseLine", 0) != 0) return null;
        for ([_]S{ "x", "y" }) |key| if (n.get("extent").int(i32, key, 0) <= 0) return null;
        const ref = m.charts.getPtr(n.value("binaryItemIDRef", "")) orelse return null;
        if (ref.checked) |prior| return if (src.eq(prior, kind)) ref.ordinal else null;
        const ole = m.doc.archive.entries[m.parts.get(ref.path) orelse return null];
        ref.checked = kind;
        if (ole.uncompressed_size > limits.max_stream_bytes or ole.uncompressed_size > m.remaining) return null;
        m.remaining -= ole.uncompressed_size;
        const verified = verifyStorage(m, ole, kind) catch |err| {
            if (err == error.OutOfMemory) return err;
            return null;
        };
        ref.ordinal = try m.append(verified);
        return ref.ordinal;
    }

    pub fn chart(m: *Media, n: *const src.Node) !?u16 {
        const path = n.chart_path orelse return null;
        if (!localPart(path, "Chart/", ".xml") or n.value("href", "").len != 0 or
            !src.eq(n.value("hasMoniker", ""), "0") or !src.eq(n.value("drawAspect", ""), "CONTENT") or
            !src.eq(n.value("objectType", ""), if (n.authored_chart) "EMBEDDED" else "UNKNOWN") or !src.eq(n.value("eqBaseLine", "0"), "0")) return null;
        if (!n.authored_chart) {
            for ([_]S{ "x", "y" }) |key| if (n.get("extent").int(i32, key, 0) <= 0) return null;
        }
        const ref = m.charts.getPtr(n.value("binaryItemIDRef", "")) orelse return null;
        if (ref.checked) |prior| return if (ref.authored == n.authored_chart and src.eq(prior, path)) ref.ordinal else null;
        // Some producers mark the fallback external, yet include both exact
        // ZIP members. Only those package bytes are eligible for comparison.
        const xml = m.doc.archive.entries[m.parts.get(path) orelse return null];
        const ole = m.doc.archive.entries[m.parts.get(ref.path) orelse return null];
        ref.checked = xml.name;
        ref.authored = n.authored_chart;
        if (ole.uncompressed_size > limits.max_stream_bytes or xml.uncompressed_size > 16 * 1024 * 1024 or
            ole.uncompressed_size + xml.uncompressed_size > m.remaining) return null;
        m.remaining -= ole.uncompressed_size + xml.uncompressed_size;
        const verified = verifyChart(m, ole, xml, n.authored_chart) catch |err| {
            if (err == error.OutOfMemory) return err;
            return null;
        };
        ref.ordinal = try m.append(verified);
        try m.verified_charts.put(m.a, xml.name, {});
        return ref.ordinal;
    }

    pub fn write(m: *const Media, nodes: *std.ArrayList(cfb.Node), binary: *B) !void {
        if (m.entries.items.len == 0) return;
        var parent: ?u32 = null;
        var entry = B{ .a = m.a };
        for (m.entries.items, 1..) |part, n| {
            entry.data.clearRetainingCapacity();
            if (part.link) |path| {
                // HWP5 tables 17-18. A link occupies its ordinal in DocInfo,
                // but never has an embedded BIN stream.
                try entry.word(0);
                try entry.string(path);
                try entry.word(0);
                try binary.record(18, 1, entry.bytes());
                continue;
            }
            if (parent == null) {
                parent = @intCast(nodes.items.len);
                try nodes.append(m.a, .{ .name = "BinData", .parent = 0, .kind = 1 });
            }
            const ordinal: u16 = @intCast(n);
            const storage = part.extension.len == 0;
            const name = try std.fmt.allocPrint(m.a, "BIN{X:0>4}{s}{s}", .{ ordinal, if (storage) "" else ".", part.extension });
            try nodes.append(m.a, .{ .name = name, .parent = parent.?, .content = part.bytes });
            try entry.word(@as(u16, if (part.compressed) 0x10 else 0x20) | @as(u16, if (storage) 2 else 1));
            try entry.word(ordinal);
            if (!storage) try entry.string(part.extension);
            try binary.record(18, 1, entry.bytes());
        }
    }
};

fn localPart(path: S, dir: S, suffix: S) bool {
    if (!std.mem.startsWith(u8, path, dir) or path.len <= dir.len + suffix.len) return false;
    const base = path[dir.len .. path.len - suffix.len];
    for (base) |c| if (!std.ascii.isAlphanumeric(c) and c != '_' and c != '-') return false;
    return std.ascii.eqlIgnoreCase(path[path.len - suffix.len ..], suffix);
}
const zip = @import("../zip/archive.zig");
fn verifyChart(m: *Media, ole: zip.Entry, xml: zip.Entry, authored: bool) !Entry {
    const a = m.backing;
    var archive = m.doc.archive;
    archive.allocator = a;
    const data = try archive.decode(ole, limits.max_stream_bytes);
    defer a.free(data);
    const inner = try @import("../ole/envelope.zig").payload(data, .observed_size_prefix, limits.max_stream_bytes);
    const reader = @import("../cfb/reader.zig");
    const bounds = reader.Options{
        .strict = true,
        .max_input_bytes = limits.max_stream_bytes,
        .max_stream_bytes = 16 * 1024 * 1024,
        .max_total_stream_bytes = limits.max_stream_bytes,
    };
    var file = reader.File.open(a, inner, bounds) catch |err| switch (err) {
        // Certain chart producers leave a creation date on the root and
        // zero fill unused FAT tails. Require a strict re-open of the copy.
        error.InvalidFat, error.InvalidRoot => blk: {
            var repaired = try @import("../cfb/observed_repairs.zig").open(a, inner, bounds);
            errdefer repaired.deinit();
            const d = repaired.deviations;
            if (d.off_by_one_fat_markers != 0 or d.zero_unclaimed_fat_slots != 0 or d.orphan_end_fat_slots != 0 or
                d.zero_unclaimed_mini_slots != 0 or d.zero_unused_entries != 0 or d.stale_unused_entries != 0)
                return error.UnsupportedChart;
            break :blk repaired.file;
        },
        else => return err,
    };
    defer file.deinit();
    const clsid = @import("../hwp5/body/ole.zig").chart_clsid;
    const expected: [16]u8 = if (authored) @splat(0) else clsid;
    if (!src.eq(&file.entries[0].clsid, &expected)) return error.UnsupportedChart;
    var streams: usize = 0;
    var contents: ?S = null;
    for (file.entries[1..]) |entry| {
        if (entry.kind == 0) continue;
        if (entry.kind != 2 or entry.parent != 0) return error.UnsupportedChart;
        if (src.eq(entry.name, "OOXMLChartContents")) {
            contents = entry.content;
        } else if (!src.eq(entry.name, "Contents") and !src.eq(entry.name, "\x02OlePres000")) return error.UnsupportedChart;
        streams += 1;
    }
    if (authored and streams != 1) return error.UnsupportedChart;
    const bytes = try archive.decode(xml, 16 * 1024 * 1024);
    defer a.free(bytes);
    if (!src.eq(contents orelse return error.UnsupportedChart, bytes)) return error.ChartMismatch;
    var tree = try @import("../hwpx/chart_tree.zig").parse(a, bytes, 0, .{});
    defer tree.deinit(a);
    if (streams == 1) {
        // Re-emit only an exact canonical XML-only CFB. Never promote a
        // foreign storage just because its stream has the expected name.
        const writer = @import("../hwpx/chart_create_ole.zig");
        const original = try writer.createWithClass(a, bytes, expected);
        defer a.free(original);
        if (!src.eq(original, data)) return error.UnsupportedChart;
        if (authored) return .{ .extension = "", .bytes = try writer.createWithClass(m.a, bytes, clsid), .compressed = false };
    } else if (streams == 2) {
        try @import("../hwp5/edit/chart_object_geometry.zig").requirePresentation(a, data, .observed26);
    } else if (streams != 3) return error.UnsupportedChart;
    if (src.eq(inner, file.bytes)) return .{ .extension = "", .bytes = ole.compressed, .compressed = ole.method == 8 };
    if (file.bytes.len != inner.len) return error.UnsupportedChart;
    const copy = try m.a.dupe(u8, data);
    @memcpy(copy[4..], file.bytes);
    return .{ .extension = "", .bytes = copy, .compressed = false };
}

fn verifyStorage(m: *Media, ole: zip.Entry, kind: S) !Entry {
    const a = m.backing;
    var archive = m.doc.archive;
    archive.allocator = a;
    const data = try archive.decode(ole, limits.max_stream_bytes);
    defer a.free(data);
    const inner = try @import("../ole/envelope.zig").payload(data, .observed_size_prefix, limits.max_stream_bytes);
    const reader = @import("../cfb/reader.zig");
    const bounds = reader.Options{
        .strict = true,
        .max_input_bytes = limits.max_stream_bytes,
        .max_stream_bytes = 16 * 1024 * 1024,
        .max_total_stream_bytes = limits.max_stream_bytes,
    };
    var file = try reader.File.open(a, inner, bounds);
    defer file.deinit();
    const static_emf = "\x19\x03\x00\x00\x00\x00\x00\x00\xc0\x00\x00\x00\x00\x00\x00\x46";
    if (src.eq(kind, "UNKNOWN") or src.eq(kind, "EMBEDDED") or
        (src.eq(kind, "STATIC") and !src.eq(&file.entries[0].clsid, static_emf)))
    {
        if (try @import("legacy_storage.zig").inspect(&file, kind)) |image| {
            return .{ .extension = "wmf", .bytes = try m.a.dupe(u8, image), .compressed = false };
        }
        return .{ .extension = "", .bytes = ole.compressed, .compressed = ole.method == 8 };
    }
    const equation = src.eq(kind, "EQUATION");
    const clsid: S = if (equation) "\xc5\xa5\x2a\x8f\x9c\x8c\xd3\x11\x8a\xc6\x00\xa0\x24\xcd\x20\x88" else static_emf;
    if (!src.eq(&file.entries[0].clsid, clsid)) return error.UnsupportedStorage;
    var mask: u8 = 0;
    for (file.entries[1..]) |entry| {
        if (entry.kind == 0) continue;
        if (entry.kind != 2 or entry.parent != 0) return error.UnsupportedStorage;
        const bytes = entry.content;
        if (equation) {
            if (!src.eq(entry.name, "Contents") or !std.mem.startsWith(u8, bytes, "Hwp 5.0 Equation Editor(HwpEq5x)\x00")) return error.UnsupportedStorage;
            mask |= 1;
        } else if (src.eq(entry.name, "CONTENTS")) {
            if (bytes.len < 48 or !src.eq(bytes[44..48], " EMF")) return error.UnsupportedStorage;
            mask |= 1;
        } else if (src.eq(entry.name, "\x01Ole")) {
            if (bytes.len != 20 or std.mem.readInt(u32, bytes[4..8], .little) != 0) return error.UnsupportedStorage;
            mask |= 2;
        } else if (src.eq(entry.name, "\x01CompObj")) {
            mask |= 4;
        } else if (src.eq(entry.name, "\x02OlePres000")) {
            mask |= 8;
        } else return error.UnsupportedStorage;
    }
    if (mask != @as(u8, if (equation) 1 else 15)) return error.UnsupportedStorage;
    return .{ .extension = "", .bytes = ole.compressed, .compressed = ole.method == 8 };
}
