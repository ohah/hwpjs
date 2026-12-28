//! Recognized flat, local OLE storages. When a drawing or spreadsheet
//! does not meet the native transport profile, retain only its validated
//! WMF cache. Never activate a server, resolve a link or load code.
const payload = @import("legacy_payload.zig");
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
fn display(data: S, icon: bool) !S {
    if (data.len < 40 or dword(data, 0) != 0xffffffff or dword(data, 4) != 3 or
        dword(data, 8) != 4 or dword(data, 12) != @as(u32, if (icon) 4 else 1) or dword(data, 16) != 0xffffffff or
        dword(data, 20) != @as(u32, if (icon) 7 else 2) or dword(data, 24) != 0 or dword(data, 28) == 0 or dword(data, 32) == 0) return unsupported;
    const len = dword(data, 36);
    if (len > data.len - 40) return unsupported;
    const wmf = data[40..][0..len];
    const head = try @import("../image/wmf/header.zig").parseStandard(wmf);
    const records = @import("../image/wmf/records.zig");
    _ = try records.validate(wmf, head, .{});
    var it = try records.Iterator.init(wmf, head.records_offset, wmf.len);
    // The optional icon carries three inert MFCOMMENT records. Never
    // interpret a path from an icon or accept escapes in the main view.
    const comments = [_]S{ "\x0f\x00\x09\x00IconOnly\x00\x00", "\x0f\x00\x1e\x00C:\\Windows\\System32\\ole32.dll\x00", "\x0f\x00\x02\x000\x00" };
    var index: usize = 0;
    while (try it.next()) |r| {
        if (r.function != 0x0626) continue;
        if (!icon or index == comments.len or !src.eq(r.parameters, comments[index])) return unsupported;
        index += 1;
    }
    if (icon and (index != comments.len or data.len - 40 - len != 18 or
        !std.mem.allEqual(u8, data[40 + @as(usize, len) ..], 0))) return unsupported;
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
    var native = true;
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
            image = try display(b, false);
            const extra = b[40 + image.?.len ..];
            if (extra.len != 0) {
                native = extra.len >= 26 and std.mem.allEqual(u8, extra[0..18], 0) and src.eq(extra[18..22], "NANI") and
                    ((drawing and extra.len == 26 and dword(extra, 22) == 0) or
                        (sheet and extra.len == 70 and dword(extra, 22) == 1 and dword(extra, 26) == 0xffffffff and
                            dword(extra, 30) == 3 and dword(extra, 34) == 0 and dword(extra, 38) == 4 and dword(extra, 42) == 0xffffffff)) and native;
            }
            if (art and image.?.len != b.len - 40) return unsupported;
            found |= 2;
        } else if (art and src.eq(name, "\x01Ole10Native")) {
            if (b.len < 20 or dword(b, 0) != b.len - 4 or !std.mem.startsWith(u8, b[4..], "Hmapsi file\x1a")) return unsupported;
            found |= 4;
        } else if (art and src.eq(name, "\x01CompObj")) {
            if (b.len < 36 or !src.eq(b[12..28], clsid) or std.mem.indexOf(u8, b[28..], "HMapsi\x00") == null) return unsupported;
            found |= 8;
        } else if (drawing or sheet) {
            if (src.eq(name, if (drawing) "VisioDocument" else "Workbook")) {
                native = native and (if (drawing) payload.drawing(b) else payload.workbook(b));
                found |= 4;
            } else if (sheet and src.eq(name, "\x02OlePres001")) {
                _ = display(b, true) catch {
                    native = false;
                    continue;
                };
            } else if (src.eq(name, "\x05SummaryInformation")) {
                native = native and payload.properties(b, 1);
            } else if (drawing and src.eq(name, "\x05DocumentSummaryInformation")) {
                native = native and payload.properties(b, 2);
            } else if (drawing and src.eq(name, "VisioInformation")) {
                native = native and payload.properties(b, 0);
            } else if (drawing and src.eq(name, "\x01CompObj")) {
                native = native and payload.component(b, clsid);
                found |= 8;
            } else native = false;
        } else return unsupported;
    }
    if ((chart and count == 1 and found == 1) or (art and count == 4 and found == 15)) return null;
    if ((sheet or drawing) and found & 7 == 7) {
        if (native and (!drawing or found & 8 != 0)) return null;
        return image orelse return unsupported;
    }
    return unsupported;
}
