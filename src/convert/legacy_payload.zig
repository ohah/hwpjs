//! Additional checks for two observed local OLE storage layouts. These
//! bound the record envelopes for opaque transport, not rendering or editing.
const std = @import("std");
const S = []const u8;
const eq = @import("hwp5_source.zig").eq;

fn word(b: S, at: usize) u16 {
    return std.mem.readInt(u16, b[at..][0..2], .little);
}

fn dword(b: S, at: usize) u32 {
    return std.mem.readInt(u32, b[at..][0..4], .little);
}

// A flat HanCell workbook with a single numeric sheet. This variant
// uses its own version, UTF-16 sheet name, row and numeric run layouts.
// Do not accept formulas, external references, macros or new record IDs.
pub fn workbook(b: S) bool {
    var pos: usize = 0;
    var phase: enum { begin, globals, next, sheet, done } = .begin;
    var offset: ?usize = null;
    var dimensions = false;
    var numeric = false;
    while (pos < b.len) {
        if (b.len - pos < 4) return false;
        const code = word(b, pos);
        const len = word(b, pos + 2);
        if (len > b.len - pos - 4) return false;
        const data = b[pos + 4 ..][0..len];
        switch (phase) {
            .begin, .next => {
                if (code != 0x809 or len != 16 or word(data, 0) != 0x1001) return false;
                if (phase == .begin) {
                    if (word(data, 2) != 5) return false;
                    phase = .globals;
                } else {
                    if (word(data, 2) != 0x10 or offset != pos) return false;
                    phase = .sheet;
                }
            },
            .globals => switch (code) {
                0x85 => {
                    // BoundSheet: one visible worksheet, pointing at the
                    // BOF immediately after the globals EOF.
                    if (offset != null or len < 10 or word(data, 4) != 0 or data[6] > 31 or data[7] != 0 or
                        len != 8 + @as(usize, data[6]) * 2) return false;
                    offset = dword(data, 0);
                },
                0xa => {
                    if (len != 0 or offset == null) return false;
                    phase = .next;
                },
                0x42, 0x19, 0x12, 0x13, 0x22, 0x900, 0xe, 0x160 => if (len != 2) return false,
                0x293, 0xa030, 0xa101 => if (len != 4) return false,
                0xfc => if (len != 8 or !std.mem.allEqual(u8, data, 0)) return false,
                0x5c, 0x1ba, 0x3d, 0x31, 0x41e, 0xe0, 0x88d, 0x88e, 0x88f, 0x890 => if (len == 0 or len > 1024) return false,
                else => return false,
            },
            .sheet => switch (code) {
                0x200 => {
                    if (dimensions or len != 14 or dword(data, 0) >= dword(data, 4) or word(data, 8) >= word(data, 10)) return false;
                    dimensions = true;
                },
                0x208 => if (!dimensions or len != 18) return false,
                0xbd => {
                    if (!dimensions or len < 14 or (len - 8) % 6 != 0) return false;
                    const first = word(data, 4);
                    const last = word(data, len - 2);
                    if (first > last or last - first != (len - 14) / 6) return false;
                    numeric = true;
                },
                0xb002 => if (!numeric or len != 8 or dword(data, 0) > dword(data, 4)) return false,
                0xa => {
                    if (len != 0 or !numeric) return false;
                    phase = .done;
                },
                0xd, 0xc, 0xf, 0x11, 0x5f, 0x2a, 0x2b, 0x81, 0x83, 0x84, 0x55 => if (len != 2) return false,
                0x10, 0x80, 0x26, 0x27, 0x28, 0x29 => if (len != 8) return false,
                0x14, 0x15 => if (len != 0) return false,
                0x225, 0xa1, 0x7d, 0x23e, 0x1d, 0x1ba => if (len == 0 or len > 1024) return false,
                else => return false,
            },
            .done => return false,
        }
        pos += 4 + @as(usize, len);
    }
    return phase == .done;
}

// Static drawing with a version 6 file header and a final trailer block.
// Never decompress the drawing or construct a viewer for it.
pub fn drawing(b: S) bool {
    if (b.len < 54 or !std.mem.startsWith(u8, b, "Visio (TM) Drawing\r\n") or
        word(b, 26) != 6 or dword(b, 28) != b.len or dword(b, 36) != 20) return false;
    const off = dword(b, 44);
    return off >= 54 and off < b.len and dword(b, 48) == b.len - off;
}

pub fn component(b: S, clsid: S) bool {
    if (b.len < 28 or dword(b, 0) != 0xfffe0001 or !eq(b[12..28], clsid)) return false;
    var at: usize = 28;
    for ([_]S{ "", "VISIO 6.0 Shapes\x00", "Visio.Drawing.11\x00" }) |expected| {
        if (b.len - at < 4) return false;
        const n = dword(b, at);
        at += 4;
        if (n == 0 or n > b.len - at or b[at + n - 1] != 0) return false;
        if (expected.len == 0) {
            if (!std.mem.startsWith(u8, b[at..][0..n], "Microsoft Visio ")) return false;
        } else if (!eq(b[at..][0..n], expected)) return false;
        at += n;
    }
    return b.len - at == 16 and dword(b, at) == 0x71b239f4 and std.mem.allEqual(u8, b[at + 4 ..], 0);
}

// Only the outer property-set directory and its offsets are consumed.
pub fn properties(b: S, count: usize) bool {
    var off = 28 + 20 * count;
    if (b.len < off or dword(b, 0) != 0xfffe or dword(b, 24) != count) return false;
    for (0..count) |i| {
        if (dword(b, 44 + i * 20) != off or b.len - off < 8) return false;
        const n = dword(b, off);
        const items = dword(b, off + 4);
        if (n < 8 or n > b.len - off or items == 0 or items > (n - 8) / 8) return false;
        for (0..items) |k| {
            const value = dword(b, off + 12 + k * 8);
            if (value < 8 + items * 8 or value >= n) return false;
        }
        off += n;
    }
    return off == b.len;
}
