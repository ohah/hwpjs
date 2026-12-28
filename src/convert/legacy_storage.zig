//! Flat, local OLE storages observed in OWPML. Only HMapsi and VtChart
//! retain their native data. For Visio and Workbook, read the WMF display
//! cache alone. Do not activate an OLE server, resolve a link or load code.
const std = @import("std");
const src = @import("hwp5_source.zig");
const S = src.Str;
const File = @import("../cfb/reader.zig").File;
const unsupported = error.UnsupportedStorage;

const mapsi = "\x14\x42\x04\x00\x00\x00\x00\x00\xc0\x00\x00\x00\x00\x00\x00\x46";
const vt_chart = "\x80\x15\x72\x5a\xf0\x5a\xce\x11\x83\x84\x00\x20\xaf\x23\x37\xf2";
const visio = "\x14\x1a\x02\x00\x00\x00\x00\x00\xc0\x00\x00\x00\x00\x00\x00\x46";
const workbook = "\xee\x7a\x4f\xce\xd0\xdc\x6a\x45\x8d\x34\xaf\xe4\xb2\x58\x35\x87";

fn dword(bytes: S, off: usize) u32 {
    return std.mem.readInt(u32, bytes[off..][0..4], .little);
}

// MS-OLEDS OLEPresentationStream, CF_METAFILEPICT, DVASPECT_CONTENT.
// Drop the optional application-specific suffix, never the WMF header.
fn display(data: S) !S {
    if (data.len < 40 or dword(data, 0) != 0xffffffff or dword(data, 4) != 3 or
        dword(data, 8) != 4 or dword(data, 12) != 1 or dword(data, 16) != 0xffffffff or
        dword(data, 20) != 2 or dword(data, 24) != 0 or dword(data, 28) == 0 or dword(data, 32) == 0) return unsupported;
    const len = dword(data, 36);
    if (len > data.len - 40) return unsupported;
    const wmf = data[40..][0..len];
    const head = try @import("../image/wmf/header.zig").parseStandard(wmf);
    const records = @import("../image/wmf/records.zig");
    _ = try records.validate(wmf, head, .{});
    var it = try records.Iterator.init(wmf, head.records_offset, wmf.len);
    while (try it.next()) |r| {
        if (r.function == 0x0626) return unsupported; // META_ESCAPE
    }
    return wmf;
}

fn oleFlags(b: S, flags: u32) bool {
    return b.len == 20 and dword(b, 0) == 0x02000001 and dword(b, 4) == flags and
        std.mem.allEqual(u8, b[8..], 0);
}

// A null slice designates verified native storage. A borrowed non-null
// slice is only an image and must never be recorded as an OLE object.
pub fn inspect(file: *const File, kind: S) !?S {
    const clsid = &file.entries[0].clsid;
    const chart = src.eq(clsid, vt_chart) and src.eq(kind, "UNKNOWN");
    const art = src.eq(clsid, mapsi) and src.eq(kind, "UNKNOWN");
    const drawing = src.eq(clsid, visio) and src.eq(kind, "STATIC");
    const sheet = src.eq(clsid, workbook) and src.eq(kind, "EMBEDDED");
    if (!chart and !art and !drawing and !sheet) return unsupported;
    var count: usize = 0;
    var found: u8 = 0;
    var image: ?S = null;
    for (file.entries[1..]) |entry| {
        if (entry.kind == 0) continue;
        if (entry.kind != 2 or entry.parent != 0) return unsupported;
        count += 1;
        const name = entry.name;
        const b = entry.content;
        if (chart) {
            if (!src.eq(name, "Contents") or b.len < 60 or dword(b, 0) != 0x10000 or
                dword(b, 32) != b.len - 36 or !src.eq(b[44..54], "\x08\x00VtChart\x00")) return unsupported;
            found |= 1;
        } else if (src.eq(name, "\x01Ole")) {
            if (!oleFlags(b, if (drawing) 4 else 0)) return unsupported;
            found |= 1;
        } else if (src.eq(name, "\x02OlePres000")) {
            image = try display(b);
            if (art and image.?.len != b.len - 40) return unsupported;
            found |= 2;
        } else if (art and src.eq(name, "\x01Ole10Native")) {
            if (b.len < 20 or dword(b, 0) != b.len - 4 or !std.mem.startsWith(u8, b[4..], "Hmapsi file\x1a")) return unsupported;
            found |= 4;
        } else if (art and src.eq(name, "\x01CompObj")) {
            if (b.len < 36 or !src.eq(b[12..28], clsid) or std.mem.indexOf(u8, b[28..], "HMapsi\x00") == null) return unsupported;
            found |= 8;
        } else if (drawing or sheet) {
            // Other streams are never copied or interpreted.
            if (src.eq(name, if (drawing) "VisioDocument" else "Workbook")) found |= 4;
        } else return unsupported;
    }
    if ((chart and count == 1 and found == 1) or (art and count == 4 and found == 15)) return null;
    if ((sheet or drawing) and found == 7) return image orelse return unsupported;
    return unsupported;
}
