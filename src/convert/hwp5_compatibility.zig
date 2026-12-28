//! DocInfo line-breaking lists and compatibility settings. XML gives the
//! lists as UTF-16LE bytes in base64. Preserve their order and empty slots.
const std = @import("std");
const src = @import("hwp5_source.zig");
const N = src.Node;
const B = src.Buffer;
const S = src.Str;
const Losses = @import("losses.zig").Losses;
const forbidden = @import("../hwp5/docinfo/forbidden_chars.zig");

pub fn write(out: *B, header: *const N, losses: *Losses) !void {
    if (header.find("forbiddenWordList")) |list| {
        if (header.count("forbiddenWordList") != 1 or !try words(out, list)) try losses.add(.formatting);
    }
    const compatible = header.find("compatibleDocument") orelse return;
    const target = compatible.index("targetProgram", &.{ "HWP201X", "HWP200X", "MS_WORD" }, 3);
    if (target == 3 or header.count("compatibleDocument") != 1) return losses.add(.word_layout);
    var b = B{ .a = out.a };
    try b.long(target);
    try out.record(30, 0, b.bytes());
    // A standalone target record causes Hancom Viewer to reject the file.
    // Table 56 requires five DWORDs. Use defaults even for a reported loss,
    // never deriving flag positions from the order of XML elements.
    try out.record(31, 1, &@as([20]u8, @splat(0)));
    const layout = compatible.find("layoutCompatibility") orelse return;
    if (compatible.count("layoutCompatibility") != 1 or layout.fields.len != 0) return losses.add(.word_layout);
    var next = layout.child;
    while (next) |item| : (next = item.next) {
        if (item.fields.len != 0 or item.child != null or !(item.is("char") or item.is("paragraph") or item.is("section") or item.is("object") or item.is("field"))) return losses.add(.word_layout);
    }
}

fn words(out: *B, list: *const N) !bool {
    if (list.count("forbiddenWord") != 4 or list.int(u32, "itemCnt", 4) != 4) return false;
    const decoder = std.base64.standard.Decoder;
    var slots: [4]S = undefined;
    var next = list.child;
    for (&slots) |*slot| {
        const entry = next orelse return false;
        next = entry.next;
        if (!entry.is("forbiddenWord")) return false;
        var clean: std.ArrayList(u8) = .empty;
        defer clean.deinit(out.a);
        var text = entry.child;
        while (text) |part| : (text = part.next) {
            if (part.element != null) return false;
            for (part.text) |ch| {
                if (std.ascii.isWhitespace(ch)) continue;
                if (clean.items.len >= 1024 * 1024) return false;
                try clean.append(out.a, ch);
            }
        }
        const length = decoder.calcSizeForSlice(clean.items) catch return false;
        if (length % 2 != 0) return false;
        const dest = try out.a.alloc(u8, length);
        decoder.decode(dest, clean.items) catch return false;
        slot.* = dest;
    }
    if (next != null) return false;
    // In the one-sided lists observed in paired HWP/HWPX documents,
    // a single space stands for an empty slot. A literal space in
    // the last slot overrides the viewer's default line-end rules.
    const space = " \x00";
    if (slots[2].len > space.len and src.eq(slots[0], space) and
        src.eq(slots[1], space) and src.eq(slots[3], space))
    {
        slots[0] = "";
        slots[1] = "";
        slots[3] = "";
    }
    var payload = B{ .a = out.a };
    for (slots) |slot| try payload.long(@intCast(slot.len / 2));
    for (slots) |slot| try payload.add(slot);
    try out.record(forbidden.tag, 1, payload.bytes());
    return true;
}

pub fn xml(out: *@import("xml_out.zig").Out, lists: forbidden.Lists) !void {
    const encoder = std.base64.standard.Encoder;
    try out.raw("<hh:forbiddenWordList itemCnt=\"4\">");
    for (lists.lists) |bytes| {
        try out.raw("<hh:forbiddenWord>");
        const buffer = try out.a.alloc(u8, encoder.calcSize(bytes.len));
        defer out.a.free(buffer);
        try out.raw(encoder.encode(buffer, bytes));
        try out.raw("</hh:forbiddenWord>");
    }
    try out.raw("</hh:forbiddenWordList>");
}
