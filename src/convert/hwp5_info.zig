//! OWPML refList → HWP 5.0 DocInfo. XML IDs need not be contiguous or
//! follow declaration order. Only the resulting record indices go on wire.
const std = @import("std");
const src = @import("hwp5_source.zig");
const N = src.Node;
const S = src.Str;
const B = src.Buffer;
const names = @import("names.zig");
const Losses = @import("losses.zig").Losses;
const Group = enum { border, character, tab, numbering, bullet, paragraph, style };
const lists = [_]S{ "borderFills", "charProperties", "tabProperties", "numberings", "bullets", "paraProperties", "styles" };
const items = [_]S{ "borderFill", "charPr", "tabPr", "numbering", "bullet", "paraPr", "style" };
const Map = std.AutoHashMapUnmanaged(u32, u16);
const Resource = struct {
    ids: Map = .empty,
    nodes: std.ArrayList(*const N) = .empty,
    fn collect(r: *Resource, a: std.mem.Allocator, parent: *const N, name: S, first: u16, required: bool) !void {
        var cur = parent.child;
        while (cur) |n| : (cur = n.next) {
            if (!n.is(name)) continue;
            if (r.nodes.items.len >= 65535) return error.LimitExceeded;
            const id = first + @as(u16, @intCast(r.nodes.items.len));
            const key = n.int(u32, "id", id);
            if (r.ids.contains(key)) return error.DuplicateResource;
            try r.ids.put(a, key, id);
            try r.nodes.append(a, n);
        }
        if (required and r.nodes.items.len == 0) {
            try r.ids.put(a, first, first);
            try r.nodes.append(a, &src.empty);
        }
    }
};
pub const Info = struct {
    faces: [7]Resource = @splat(.{}),
    groups: [7]Resource = @splat(.{}),
    images: std.StringHashMapUnmanaged(u16) = .empty,
    links: std.StringHashMapUnmanaged(void) = .empty,
    losses: *Losses,
    pub fn ref(i: *const Info, g: Group, n: *const N, key: S) !u16 {
        const v = n.int(u32, key, 0);
        if (v == 0 and (g == .border or g == .numbering or g == .bullet)) return 0;
        const index = i.groups[@backingInt(g)].ids.get(v) orelse {
            try i.losses.add(.formatting);
            return 0;
        };
        // Only references, not the number of declarations, occupy one byte.
        if (g == .style and index > 255) return error.LimitExceeded;
        return index;
    }

    pub fn write(i: *Info, out: *B, header: *const N, sections: u16, binary: S) !void {
        const a = out.a;
        const refs = header.get("refList");
        var buf = B{ .a = a };
        try buf.word(sections);
        for ([_]S{ "page", "footnote", "endnote", "pic", "tbl", "equation" }) |k| try buf.word(header.get("beginNum").int(u16, k, 1));
        try buf.add(&@as([12]u8, @splat(0)));
        try out.record(16, 0, buf.bytes());
        buf.data.clearRetainingCapacity();
        try buf.long(i.images.count());
        for (&i.faces, names.languages) |*r, lang| {
            var f = refs.get("fontfaces").child;
            while (f) |n| : (f = n.next) if (n.is("fontface") and src.eq(n.value("lang", ""), lang)) break;
            try r.collect(a, f orelse &src.empty, "font", 0, true);
            try buf.long(@intCast(r.nodes.items.len));
        }
        for (&i.groups, 0..) |*r, k| {
            const g: Group = @fromBackingInt(@intCast(k));
            try r.collect(a, refs.get(lists[k]), items[k], @intFromBool(g == .border or g == .numbering or g == .bullet), g != .numbering and g != .bullet);
            try buf.long(@intCast(r.nodes.items.len));
        }
        try buf.long(0);
        try out.record(17, 0, buf.bytes());
        try out.add(binary);
        for (i.faces) |r| for (r.nodes.items) |n| {
            buf.data.clearRetainingCapacity();
            try buf.put(u8, 0);
            try buf.string(n.value("face", "함초롬바탕"));
            if (n.flag("isEmbedded") != 0) try i.losses.add(.formatting);
            try out.record(19, 1, buf.bytes());
        };
        for (i.groups, 0..) |r, k| for (r.nodes.items) |n| {
            buf.data.clearRetainingCapacity();
            switch (@as(Group, @fromBackingInt(@intCast(k)))) {
                .border => try i.border(&buf, n),
                .character => try i.character(&buf, n),
                .tab => try tabs(&buf, n),
                .numbering, .bullet => try i.numbering(&buf, n),
                .paragraph => try i.paragraph(&buf, n),
                .style => {
                    try buf.string(n.value("name", "바탕글"));
                    try buf.string(n.value("engName", "Normal"));
                    try buf.put(u8, @intFromBool(src.eq(n.value("type", ""), "CHAR")));
                    try buf.put(u8, @intCast(try i.ref(.style, n, "nextStyleIDRef")));
                    try buf.word(n.int(u16, "langID", 1042));
                    try buf.word(try i.ref(.paragraph, n, "paraPrIDRef"));
                    try buf.word(try i.ref(.character, n, "charPrIDRef"));
                },
            }
            try out.record(@intCast(20 + k), 1, buf.bytes());
        };
    }

    fn character(i: *Info, b: *B, n: *const N) !void {
        for (i.faces, names.language_attributes) |r, key| {
            const index = n.get("fontRef").int(u32, key, 0);
            try b.word(r.ids.get(index) orelse blk: {
                try i.losses.add(.formatting);
                break :blk 0;
            });
        }
        inline for (.{ "ratio", "spacing", "relSz", "offset" }, .{ u8, i8, u8, i8 }, .{ 100, 0, 100, 0 }) |key, T, default| {
            for (names.language_attributes) |lang| try b.put(T, n.get(key).int(T, lang, default));
        }
        try b.long(n.int(u32, "height", 1000));
        const u = n.get("underline");
        const strike = n.get("strikeout");
        const style = strike.index("shape", &names.lines, 0);
        const shadow = n.get("shadow");
        var bits = u.index("type", &.{ "NONE", "BOTTOM", "CENTER", "TOP" }, 0) << 2 |
            ((u.index("shape", &names.lines, 1) -| 1) & 15) << 4 | n.get("outline").index("type", &names.outlines, 0) << 8 |
            shadow.index("type", &names.shadows, 0) << 11 | @as(u32, @intFromBool(style != 0)) << 18 |
            n.index("symMark", &names.marks, 0) << 21 | n.flag("useFontSpace") << 25 | ((style -| 1) & 15) << 26 | n.flag("useKerning") << 30;
        for ([_]S{ "italic", "bold", "emboss", "engrave", "supscript", "subscript" }, [_]u5{ 0, 1, 13, 14, 15, 16 }) |key, bit| if (n.has(key)) {
            bits |= @as(u32, 1) << bit;
        };
        try b.long(bits);
        for ([_]S{ "offsetX", "offsetY" }) |key| try b.put(i8, shadow.int(i8, key, 0));
        try b.long(color(n, "textColor", 0));
        try b.long(color(u, "color", 0));
        try b.long(color(n, "shadeColor", 0xffffffff));
        try b.long(color(shadow, "color", 0xb2b2b2));
        try b.word(try i.ref(.border, n, "borderFillIDRef"));
        try b.long(color(strike, "color", 0));
    }
    fn border(i: *Info, b: *B, n: *const N) !void {
        const f = n.get("fillBrush");
        try b.word(@intCast(n.flag("threeD") | n.flag("shadow") << 1 | slash(n.get("slash")) << 2 | slash(n.get("backSlash")) << 5));
        for ([_]S{ "leftBorder", "rightBorder", "topBorder", "bottomBorder", "diagonal" }) |key| {
            const side = n.get(key);
            try b.put(u8, @intCast(side.index("type", &names.lines, 0)));
            try b.put(u8, @intCast(side.index("width", &names.widths, 0)));
            try b.long(color(side, "color", 0));
        }
        if (f.find("winBrush")) |w| {
            try b.long(1);
            try b.long(color(w, "faceColor", 0xffffffff));
            try b.long(color(w, "hatchColor", 0));
            try b.long(w.index("hatchStyle", &names.hatches, 0xffffffff));
            try b.long(0);
            try b.put(u8, w.int(u8, "alpha", 0));
        } else {
            try b.long(0);
            try b.long(0);
            if (f.child != null) try i.losses.add(.formatting);
        }
    }
    fn paragraph(i: *Info, b: *B, n: *const N) !void {
        const br = n.get("breakSetting");
        const alignment = n.get("align");
        const h = n.get("heading");
        const box = n.get("border");
        const kind = n.get("lineSpacing").index("type", &names.spacings, 0);
        const amount = n.get("lineSpacing").int(i32, "value", 160);
        const heading = h.index("type", &names.headings, 0);
        try b.long(kind | alignment.index("horizontal", &names.aligns, 0) << 2 | br.index("breakLatinWord", &names.latin_breaks, 0) << 5 |
            br.index("breakNonLatinWord", &.{ "BREAK_WORD", "KEEP_WORD" }, 0) << 7 | n.flag("snapToGrid") << 8 | (n.int(u32, "condense", 0) & 127) << 9 |
            br.flag("widowOrphan") << 16 | br.flag("keepWithNext") << 17 | br.flag("keepLines") << 18 | br.flag("pageBreakBefore") << 19 |
            alignment.index("vertical", &names.vertical_aligns, 0) << 20 | n.flag("fontLineHeight") << 22 | heading << 23 |
            (h.int(u32, "level", 0) & 7) << 25 | box.flag("connect") << 28 | box.flag("ignoreMargin") << 29);
        for ([_]S{ "left", "right", "intent", "prev", "next" }) |k| try b.put(i32, n.get("margin").get(k).int(i32, "value", 0));
        try b.put(i32, amount);
        try b.word(try i.ref(.tab, n, "tabPrIDRef"));
        try b.word(if (heading == 0) 0 else try i.ref(if (heading == 3) .bullet else .numbering, h, "idRef"));
        try b.word(try i.ref(.border, box, "borderFillIDRef"));
        for ([_]S{ "offsetLeft", "offsetRight", "offsetTop", "offsetBottom" }) |k| try b.put(i16, box.int(i16, k, 0));
        const space = n.get("autoSpacing");
        try b.long(br.index("lineWrap", &names.line_wraps, 0) | space.flag("eAsianEng") << 4 | space.flag("eAsianNum") << 5);
        try b.long(kind);
        try b.put(i32, amount);
    }
    fn numbering(i: *Info, b: *B, n: *const N) !void {
        const bullet = n.is("bullet");
        var starts: [7]u32 = @splat(1);
        var it = n.child;
        for (&starts) |*start| {
            while (it) |p| : (it = p.next) if (p.is("paraHead")) break;
            const h: *const N = it orelse &src.empty;
            it = h.next;
            start.* = h.int(u32, "start", 1);
            const num = if (bullet) h.flag("checkable") else h.index("numFormat", &names.numbers, 0);
            try b.long(h.index("align", &names.head_aligns, 0) | h.flag("useInstWidth") << 2 | h.flag("autoIndent") << 3 | h.index("textOffsetType", &.{ "PERCENT", "HWPUNIT" }, 0) << 4 | num << 5);
            try b.put(i16, h.int(i16, "widthAdjust", 0));
            try b.put(i16, h.int(i16, "textOffset", 0));
            try b.long(if (h.int(u32, "charPrIDRef", 0xffffffff) == 0xffffffff) 0xffffffff else try i.ref(.character, h, "charPrIDRef"));
            if (bullet) {
                const s = try std.unicode.utf8ToUtf16LeAlloc(b.a, n.value("char", "•"));
                try b.word(if (s.len == 1) s[0] else '•');
                if (n.flag("useImage") != 0) try i.losses.add(.picture_effect);
                return;
            }
            try b.string(if (h.child) |c| c.text else "");
        }
        try b.word(n.int(u16, "start", 1));
        for (starts) |start| try b.long(start);
    }
};
fn slash(n: *const N) u32 {
    if (n.value("type", "").len == 0) return 0;
    return n.index("type", &.{ "NONE", "", "CENTER", "CENTER_BELOW", "", "", "CENTER_ABOVE", "ALL" }, 0);
}
pub fn color(n: *const N, key: S, default: u32) u32 {
    const s = n.value(key, "");
    if (src.eq(s, "none") or src.eq(s, "NONE")) return 0xffffffff;
    if (s.len != 7 or s[0] != '#') return default;
    return @byteSwap(std.fmt.parseInt(u32, s[1..], 16) catch return default) >> 8;
}
fn tabs(b: *B, n: *const N) !void {
    try b.long(n.flag("autoTabLeft") | n.flag("autoTabRight") << 1);
    try b.long(@intCast(n.count("tabItem")));
    var cur = n.child;
    while (cur) |v| : (cur = v.next) if (v.is("tabItem")) {
        try b.long(v.int(u32, "pos", 0));
        try b.put(u8, @intCast(v.index("type", &names.tabs, 0)));
        try b.put(u8, @intCast(v.index("leader", &names.lines, 0)));
        try b.word(0);
    };
}
