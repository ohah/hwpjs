//! Extended text markers have an eight-unit anchor and one CTRL_HEADER.
//! Their parameter sets belong to the header, not to the paragraph.
const std = @import("std");
const src = @import("hwp5_source.zig");
const N = src.Node;
const B = src.Buffer;
const S = src.Str;
const Info = @import("hwp5_info.zig").Info;
const names = @import("names.zig");
const rules = @import("../hwp5/body/control_rules.zig");
const id = rules.id;

fn string(b: *B, n: *const N) !void {
    var utf8: std.ArrayList(u8) = .empty;
    defer utf8.deinit(b.a);
    var next = n.child;
    while (next) |p| : (next = p.next) try utf8.appendSlice(b.a, p.text);
    try b.string(utf8.items);
}

pub fn supports(n: *const N) bool {
    return n.is("bookmark") or n.is("indexmark") or n.is("compose") or n.is("dutmal");
}

pub fn write(out: *B, info: *Info, n: *const N, level: u10) !?u32 {
    const kind = if (n.is("bookmark")) id("bokm") else if (n.is("indexmark")) id("idxm") else if (n.is("compose")) id("tcps") else id("tdut");
    var b = B{ .a = out.a };
    try b.long(kind);
    if (n.is("bookmark")) {
        const name = n.value("name", "");
        if (n.child != null or name.len == 0 or name.len > 65535) return null;
        try out.record(71, level, b.bytes());
        try out.record(87, level + 1, try @import("../hwp5/edit/click_field_records.zig").nameData(out.a, name));
        return kind;
    } else if (n.is("indexmark")) {
        if (n.count("firstKey") != 1 or n.count("secondKey") > 1) return null;
        try string(&b, n.get("firstKey"));
        try string(&b, n.get("secondKey"));
        try b.word(0);
    } else if (n.is("compose")) {
        const count = n.count("charPr");
        const frame = n.index("circleType", &names.overlap_frames, 255);
        const spread = n.index("composeType", &names.overlap_kinds, 255);
        const size = std.fmt.parseInt(i8, n.value("charSz", "0"), 10) catch return null;
        if (count > 255 or count != n.int(u32, "charPrCnt", 256) or frame == 255 or spread == 255) return null;
        try b.string(n.value("composeText", ""));
        try b.put(u8, @intCast(frame));
        try b.put(i8, size);
        try b.put(u8, @intCast(spread));
        try b.put(u8, @intCast(count));
        var next = n.child;
        while (next) |p| : (next = p.next) {
            if (!p.is("charPr")) return null;
            const ref = std.fmt.parseInt(u32, p.value("prIDRef", ""), 10) catch return null;
            try b.long(if (ref == 0xffffffff) ref else try info.ref(.character, p, "prIDRef"));
        }
    } else {
        if (n.count("mainText") != 1 or n.count("subText") != 1) return null;
        try string(&b, n.get("mainText"));
        try string(&b, n.get("subText"));
        try b.long(n.index("posType", &names.ruby_places, 0));
        try b.long(n.int(u32, "szRatio", 0));
        try b.long(n.int(u32, "option", 0));
        try b.long(try info.ref(.style, n, "styleIDRef"));
        try b.long(n.index("align", &names.aligns, 3));
    }
    try out.record(71, level, b.bytes());
    return kind;
}
