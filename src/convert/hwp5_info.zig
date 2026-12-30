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
    track_descriptor: bool = false,
    inline_shadows: @import("inline_shadow.zig").Index = .{},
    embedded: @import("embedded_fonts.zig").Fonts = .{},
    faces: [7]Resource = @splat(.{}),
    groups: [7]Resource = @splat(.{}),
    memos: Resource = .{},
    settings: @import("document_settings.zig").Settings = .{},
    images: std.StringHashMapUnmanaged(u16) = .empty,
    links: std.StringHashMapUnmanaged(@import("hwp5_media.zig").PictureLink) = .empty,
    losses: *Losses,
    media: @import("hwp5_media.zig").Media,
    form_serial: u32 = 0,
    controls: @import("hwp5_template.zig").Controls = .{},
    masters: @import("hwp5_masters.zig").Pages = .{},
    fields: @import("hwp5_fields.zig").Section = .{},
    // Some producers retain the initial outline slot even when there are
    // no numbering definitions and no paragraph style uses an outline.
    pub fn outline(i: *const Info, section: *const N) !u16 {
        if (i.groups[@backingInt(Group.numbering)].nodes.items.len == 0 and src.eq(section.value("outlineShapeIDRef", ""), "1")) {
            for (i.groups[@backingInt(Group.paragraph)].nodes.items) |p| {
                if (src.eq(p.get("heading").value("type", ""), "OUTLINE")) break;
            } else return 1;
        }
        return i.ref(.numbering, section, "outlineShapeIDRef");
    }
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

    pub fn tableBorder(i: *Info, n: *const N) !u16 {
        const id = try i.ref(.border, n, "borderFillIDRef");
        if (id == 0) return 0;
        const border_node = i.groups[@backingInt(Group.border)].nodes.items[id - 1];
        // An inactive downward bend alone has the same bits as the table
        // split flag. Warn before saving that ambiguous table reference.
        if (border_node.flag("breakCellSeparateLine") == 0 and borderDirections(border_node, 0) == 0x0400) {
            try i.losses.add(.formatting);
        }
        return id;
    }

    // A character style does not select a paragraph shape or the next
    // paragraph style. Preserve resolvable IDs, and map a dangling, inactive
    // option to slot zero. Active references still use the strict path.
    fn paragraphOption(i: *const Info, n: *const N, group: Group, key: S) !u16 {
        if (src.eq(n.value("type", ""), "CHAR")) {
            const value = try i.number(u32, n, key);
            if (!i.groups[@backingInt(group)].ids.contains(value)) return 0;
        }
        return i.ref(group, n, key);
    }

    pub fn number(i: *const Info, comptime T: type, n: *const N, key: S) !T {
        const raw = n.value(key, "0");
        return std.fmt.parseInt(T, raw, 10) catch {
            try i.losses.add(.formatting);
            return 0;
        };
    }
    pub fn memoRef(i: *const Info, n: *const N) !u16 {
        const key = try i.number(u32, n, "memoShapeIDRef");
        if (key == 0) return 0;
        return i.memos.ids.get(key) orelse {
            try i.losses.add(.formatting);
            return 0;
        };
    }

    pub fn write(i: *Info, out: *B, header: *const N, sections: u16) !void {
        const a = out.a;
        var buf = B{ .a = a };
        try buf.word(sections);
        for ([_]S{ "page", "footnote", "endnote", "pic", "tbl", "equation" }) |k| try buf.word(header.get("beginNum").int(u16, k, 1));
        for (i.settings.caret) |position| try buf.long(position);
        try out.record(16, 0, buf.bytes());
        buf.data.clearRetainingCapacity();
        try buf.long(@intCast(i.media.entries.items.len));
        for (i.faces) |r| try buf.long(@intCast(r.nodes.items.len));
        for (i.groups) |r| try buf.long(@intCast(r.nodes.items.len));
        // 5.0.3.2 and later include three trailing counts: memo shapes,
        // tracked changes and authors. Configuration flags are separate.
        try buf.long(@intCast(i.memos.nodes.items.len));
        try buf.long(@intCast(i.settings.tracking.changes.items.len));
        try buf.long(@intCast(i.settings.tracking.authors.items.len));
        try out.record(17, 0, buf.bytes());
    }

    pub fn resources(i: *Info, out: *B, header: *const N, trees: *const @import("../hwpx/package.zig").XmlTrees) !void {
        const a = out.a;
        const refs = header.get("refList");
        const options = try @import("tracking_options.zig").read(header, i.losses);
        i.track_descriptor = options.descriptor;
        i.settings = try @import("document_settings.zig").Settings.read(a, i.media.doc, i.losses, options, trees);
        var buf = B{ .a = a };
        for (&i.faces, names.languages) |*r, lang| {
            var f = refs.get("fontfaces").child;
            while (f) |n| : (f = n.next) if (n.is("fontface") and src.eq(n.value("lang", ""), lang)) break;
            try r.collect(a, f orelse &src.empty, "font", 0, true);
        }
        for (&i.groups, 0..) |*r, k| {
            const g: Group = @fromBackingInt(@intCast(k));
            try r.collect(a, refs.get(lists[k]), items[k], @intFromBool(g == .border or g == .numbering or g == .bullet), g != .numbering and g != .bullet);
        }
        // With only a Korean font group the viewer uses its sans-serif
        // default for Latin. Never replace a declared face, including ID 0.
        const korean_only = refs.get("fontfaces").count("fontface") == 1 and i.faces[0].nodes.items[0] != &src.empty;
        for (i.faces, names.languages, 0..) |r, lang, language| for (r.nodes.items, 0..) |n, index| {
            buf.data.clearRetainingCapacity();
            const substitute = n.find("substFont");
            const details = n.find("typeInfo");
            // Generated Hamchorom faces are TrueType, just as on HWPX
            // export. Leave the type of every supplied font untouched.
            var flags: u8 = if (n == &src.empty) 1 else faceType(n);
            if (substitute != null) flags |= 0x80;
            if (details != null) flags |= 0x40;
            try buf.put(u8, flags);
            const latin_default = korean_only and n == &src.empty and src.eq(lang, "LATIN");
            try buf.string(n.value("face", if (latin_default) "함초롬돋움" else "함초롬바탕"));
            if (substitute) |other| {
                try buf.put(u8, faceType(other));
                try buf.string(other.value("face", ""));
            }
            if (details) |v| {
                try buf.put(u8, @intCast(v.index("familyType", &names.font_families, 0)));
                try buf.put(u8, 0); // No serif classification in HWPX typeInfo.
                for ([_]S{ "weight", "proportion", "contrast", "strokeVariation", "armStyle", "letterform", "midline", "xHeight" }) |key| {
                    try buf.put(u8, v.int(u8, key, 0));
                }
            }
            for ([_]?*const N{ n, substitute }, 0..) |item, slot| {
                const font = item orelse continue;
                if (font.flag("isEmbedded") == 0) continue;
                try i.losses.add(.formatting);
                i.losses.embedded_font_links += 1;
                try i.embedded.capture(&i.media, font, language, index, slot == 1, buf.bytes());
            }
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
                    try buf.put(u8, @intCast(try i.paragraphOption(n, .style, "nextStyleIDRef")));
                    // HWP table 47 stores INT16. Some HWPX writers print
                    // the unsigned decimal representation of those same bits.
                    const language = n.int(i32, "langID", 1042);
                    if (language < -32768 or language > 65535) try i.losses.add(.formatting);
                    try buf.word(if (language >= -32768 and language <= 65535) @truncate(@as(u32, @bitCast(language))) else 1042);
                    try buf.word(try i.paragraphOption(n, .paragraph, "paraPrIDRef"));
                    try buf.word(try i.ref(.character, n, "charPrIDRef"));
                },
            }
            try out.record(@intCast(20 + k), 1, buf.bytes());
        };
        const memos = refs.get("memoProperties");
        try i.memos.collect(a, memos, "memoPr", 1, false);
        if (refs.count("memoProperties") > 1 or memos.int(usize, "itemCnt", i.memos.nodes.items.len) != i.memos.nodes.items.len) try i.losses.add(.formatting);
        for (i.memos.nodes.items) |n| {
            buf.data.clearRetainingCapacity();
            const line = n.index("lineType", &names.lines, 255);
            const memo_type = n.index("memoType", &names.memo_types, if (src.eq(n.value("memoType", "NOMAL"), "NOMAL")) 0 else 255);
            if (line == 255 or n.child != null or n.int(u32, "id", 0) == 0 or memo_type == 255) try i.losses.add(.formatting);
            try buf.long(try i.number(u32, n, "width"));
            try buf.put(u8, @intCast(if (line == 255) 0 else line));
            try buf.put(u8, try i.number(u8, n, "lineWidth"));
            for ([_]S{ "lineColor", "fillColor", "activeColor" }) |key| {
                const rgb = color(n, key, 0x1000000);
                if (rgb == 0x1000000) try i.losses.add(.formatting);
                try buf.long(if (rgb == 0x1000000) 0 else rgb);
            }
            try buf.long(if (memo_type == 255) 0 else memo_type);
            try out.record(92, 1, buf.bytes());
        }
        try i.settings.tracking.history(out);
        if (i.settings.print) |settings| try settings.writeHwp(out);
        try @import("hwp5_compatibility.zig").write(out, header, i.losses);
        // Configuration presence affects line breaking even with zero flags.
        if (i.settings.tracking.configuration) |data| {
            try out.record(32, 1, data);
        } else if (options.flags) |flags| {
            var core: [@import("../hwp5/docinfo/track_change_info.zig").specified_size]u8 = @splat(0);
            std.mem.writeInt(u32, core[0..4], flags, .little);
            try out.record(32, 1, &core);
        }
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
        const plain = n.flag("threeD") | n.flag("shadow") << 1;
        const directions = borderDirections(n, plain) orelse fallback: {
            try i.losses.add(.formatting);
            break :fallback slash(n.get("slash")) << 2 | slash(n.get("backSlash")) << 5;
        };
        try b.word(@intCast(plain | directions));
        for ([_]S{ "leftBorder", "rightBorder", "topBorder", "bottomBorder", "diagonal" }) |key| {
            const side = n.get(key);
            try b.put(u8, @intCast(side.index("type", &names.lines, 0)));
            try b.put(u8, @intCast(side.index("width", &names.widths, 0)));
            try b.long(color(side, "color", 0));
        }
        try i.fill(b, f);
    }
    /// Border fills and drawing components share the same HWP5 fill body.
    /// The order on wire (pattern, gradient, image) differs from bit order.
    pub fn fill(i: *Info, b: *B, f: *const N) !void {
        const pattern = f.find("winBrush");
        const grad = f.find("gradation");
        const brush = f.find("imgBrush");
        var cur = f.child;
        while (cur) |v| : (cur = v.next) {
            if (v != pattern and v != grad and v != brush) try i.losses.add(.formatting);
        }

        // Only two stops have unambiguous positions in the source. Never use
        // the declared colorNum as a loop bound or silently invent positions.
        var kind: u32 = 0;
        if (grad) |g| {
            const stops = g.count("color");
            if (stops == 2 and (g.value("colorNum", "").len == 0 or g.int(u32, "colorNum", 0) == 2)) {
                kind = g.index("type", names.gradients[1..], 0xff) + 1;
                if (kind >= names.gradients.len) kind = 0;
            }
            if (kind == 0) try i.losses.add(.formatting);
        }
        var image_id: ?u16 = null;
        var mode: u32 = 0;
        if (brush) |node| {
            const image_ref = node.get("img").value("binaryItemIDRef", "");
            mode = node.index("mode", &names.picture_modes, 0xff);
            if (mode >= names.picture_modes.len or node.count("img") != 1) {
                try i.losses.add(.formatting);
            } else {
                image_id = i.images.get(image_ref);
                if (image_id == null) try i.losses.add(if (i.links.contains(image_ref)) .linked_picture else .missing_binary);
            }
        }
        const flags: u32 = @as(u32, @intFromBool(pattern != null)) | @as(u32, @intFromBool(image_id != null)) << 1 | @as(u32, @intFromBool(kind != 0)) << 2;
        try b.long(flags);
        if (pattern) |w| {
            try b.long(color(w, "faceColor", 0xffffffff));
            try b.long(color(w, "hatchColor", 0));
            try b.long(w.index("hatchStyle", &names.hatches, 0xffffffff));
        }
        if (kind != 0) {
            const g = grad.?;
            try b.put(u8, @intCast(kind));
            for ([_]S{ "angle", "centerX", "centerY", "step" }) |key| try b.long(g.int(u32, key, 0));
            try b.long(2);
            var stop = g.child;
            while (stop) |c| : (stop = c.next) if (c.is("color")) {
                try b.long(color(c, "value", 0));
            };
        }
        if (image_id) |ordinal| {
            const img = brush.?.get("img");
            try b.put(u8, @intCast(mode));
            try writePicture(b, img, ordinal);
        }
        try b.long(@intFromBool(kind != 0));
        if (kind != 0) try b.put(u8, grad.?.int(u8, "stepCenter", 50));
        if (pattern) |w| try b.put(u8, w.int(u8, "alpha", 0));
        if (kind != 0) try b.put(u8, grad.?.int(u8, "alpha", 0));
        if (image_id != null) try b.put(u8, brush.?.get("img").int(u8, "alpha", 0));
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
        const margin = n.get("margin");
        for ([_]S{ "left", "right", "intent", "prev", "next" }) |k| {
            const v = margin.get(k).int(i32, "value", 0);
            try b.put(i32, if (margin.double_margins) try std.math.mul(i32, v, 2) else v);
        }
        try b.put(i32, amount);
        try b.word(try i.ref(.tab, n, "tabPrIDRef"));
        try b.word(if (heading == 0) 0 else try i.ref(if (heading == 3) .bullet else .numbering, h, "idRef"));
        try b.word(try i.ref(.border, box, "borderFillIDRef"));
        for ([_]S{ "offsetLeft", "offsetRight", "offsetTop", "offsetBottom" }) |k| try b.put(i16, box.int(i16, k, 0));
        const space = n.get("autoSpacing");
        try b.long(br.index("lineWrap", &names.line_wraps, 0) | space.flag("eAsianEng") << 4 | space.flag("eAsianNum") << 5);
        try b.long(kind);
        try b.put(i32, amount);
        // 5.1 stores a full-width level after the modern spacing pair.
        // The three legacy bits alone flatten lists in Hangul Viewer.
        try b.long(h.int(u32, "level", 0));
    }
    // An active picture bullet uses a full 16-bit BinData ID after
    // the image indicator. Do not use the compact empty-image layout.
    fn bulletImage(i: *Info, b: *B, n: *const N) !void {
        const img = n.get("img");
        const alpha = std.fmt.parseInt(u8, img.value("alpha", "0"), 10) catch return i.losses.add(.picture_effect);
        if (n.count("img") != 1 or img.child != null or
            alpha != 0 or img.index("effect", &names.picture_effects, 255) == 255 or
            n.value("checkedChar", "").len != 0) return i.losses.add(.picture_effect);
        const ref_id = img.value("binaryItemIDRef", "");
        const ordinal = i.images.get(ref_id) orelse
            return i.losses.add(if (i.links.contains(ref_id)) .linked_picture else .missing_binary);
        for ([_]S{ "contrast", "bright" }) |key| {
            const adjustment = std.fmt.parseInt(i8, img.value(key, "0"), 10) catch return i.losses.add(.picture_effect);
            if (adjustment < -100 or adjustment > 100) return i.losses.add(.picture_effect);
        }
        try b.long(1);
        try writePicture(b, img, ordinal);
    }

    fn numbering(i: *Info, b: *B, n: *const N) !void {
        const bullet = n.is("bullet");
        var starts: [10]u32 = @splat(1);
        var it = n.child;
        for (&starts, 0..) |*start, index| {
            if (index == 7) {
                try b.word(n.int(u16, "start", 1));
                for (starts[0..7]) |value| try b.long(value);
            }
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
                if (n.flag("useImage") != 0) try i.bulletImage(b, n);
                return;
            }
            try b.string(if (h.child) |c| c.text else "");
        }
        for (starts[7..]) |value| try b.long(value);
    }
};
fn lineValue(n: *const N, key: S, limit: u32) ?u32 {
    const text = n.value(key, "0");
    if (src.eq(text, "true")) return 1;
    if (src.eq(text, "false")) return 0;
    if (text.len != 1 or text[0] < '0' or text[0] > '0' + limit) return null;
    return text[0] - '0';
}

fn borderDirections(n: *const N, plain: u32) ?u32 {
    const up = n.get("slash");
    const down = n.get("backSlash");
    const shape = slash(up) << 2 | slash(down) << 5;
    for ([_]*const N{ up, down }) |part| {
        if (slash(part) == 0 and !src.eq(part.value("type", "NONE"), "NONE")) return null;
    }
    const turns = (lineValue(up, "isCounter", 1) orelse return null) << 11 | (lineValue(down, "isCounter", 1) orelse return null) << 12;
    const curves = (lineValue(up, "Crooked", 3) orelse return null) << 8 | (lineValue(down, "Crooked", 1) orelse return null) << 10;
    const center = n.value("centerLine", "NONE");
    if ((lineValue(n, "breakCellSeparateLine", 1) orelse return null) != 0) {
        // Witnessed independently on a split table. A bend or a centre
        // line cannot share this encoding without losing its meaning.
        if (plain | shape | turns | curves != 0 or !src.eq(center, "NONE")) return null;
        return 0x0400;
    }
    if (src.eq(center, "NONE")) return shape | turns | curves;
    if (shape != 0) return null;
    const diagonal = @import("../model/table_diagonal_values.zig");
    const kind = diagonal.fromHwpx(center, null, null, null, null) orelse return null;
    const attrs: u16 = @intCast((1 << 13) | curves | turns);
    if (curves == 0) return diagonal.hwp5Bits(kind) | turns;
    if (diagonal.fromHwp5(attrs) != kind) return null;
    return attrs;
}

fn slash(n: *const N) u32 {
    if (n.value("type", "").len == 0) return 0;
    return n.index("type", &.{ "NONE", "", "CENTER", "CENTER_BELOW", "", "", "CENTER_ABOVE", "ALL" }, 0);
}
pub fn color(n: *const N, key: S, default: u32) u32 {
    const s = n.value(key, "");
    if (src.eq(s, "none") or src.eq(s, "NONE")) return 0xffffffff;
    // Follow the same producer and field policy as the native editor before
    // encoding HWP5 COLORREF. No-color sentinels are not RGB values.
    if (s.len == 9 and std.ascii.eqlIgnoreCase(s[0..3], "#FF")) {
        for (s[3..]) |c| if (!std.ascii.isHex(c)) return default;
        return 0xffffffff;
    }
    const policy = @import("../hwpx/source_color_profile.zig");
    const field: policy.Field = if (src.eq(key, "faceColor")) .win_brush_face_color else if (src.eq(key, "hatchColor")) .win_brush_hatch_color else if (n.is("color") and src.eq(key, "value")) .gradation_color_value else if (src.eq(key, "textColor")) .character_text_color else if (src.eq(key, "shadeColor") or n.is("underline") or n.is("strikeout") or n.is("shadow")) .character_decoration_color else .line_color;
    const rgb = policy.decode(if (n.colors) |p| p.* else .{}, field, s) orelse return default;
    return @import("../model/rgb_color.zig").hwp5(rgb);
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

fn faceType(n: *const N) u8 {
    return @intCast(n.index("type", &.{ "", "TTF", "HFT" }, 0));
}

/// Keep the signed wire order used by docinfo/picture_info.zig for both
/// fill images and standalone pictures. HWPX names the two fields explicitly.
pub fn writePicture(b: *B, img: *const N, ordinal: u16) !void {
    try b.put(i8, img.int(i8, "contrast", 0));
    try b.put(i8, img.int(i8, "bright", 0));
    try b.put(u8, @intCast(img.index("effect", &names.picture_effects, 0)));
    try b.word(ordinal);
}
