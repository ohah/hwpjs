//! Paragraph offsets count UTF-16 units, including full eight-unit control
//! markers. The corresponding control records follow the paragraph runs.
const std = @import("std");
const src = @import("hwp5_source.zig");
const N = src.Node;
const S = src.Str;
const B = src.Buffer;
const Info = @import("hwp5_info.zig").Info;
const rules = @import("../hwp5/body/control_rules.zig");
const id = rules.id;
const names = @import("names.zig");
const section = @import("hwp5_section.zig");
const fields = @import("hwp5_fields.zig");
const inline_items = @import("hwp5_inline.zig");
const objects = @import("hwp5_objects.zig");

// One HWP stream can own just one section definition, on its first
// paragraph. Some XML producers start further sections on page breaks
// inside the same part. Never split a list in a cell or an open field.
const Part = struct { first: *N, last: *N, offset: u32 };

pub fn parts(a: std.mem.Allocator, root: *const N, limit: usize) ![]const Part {
    if (!root.is("sec") or !root.has("p") or limit == 0) return error.InvalidSection;
    var result: std.ArrayList(Part) = .empty;
    var part = Part{ .first = root.child.?, .last = root.child.?, .offset = 0 };
    var index: u32 = 0;
    var depth: usize = 0;
    var current = root.child;
    while (current) |p| : (current = p.next) {
        if (p.is("p")) {
            const first_run = p.get("run");
            if (index != 0 and depth == 0 and p.flag("pageBreak") != 0 and
                first_run.child != null and first_run.child.?.is("secPr") and first_run.count("secPr") == 1 and first_run.get("ctrl").has("colPr"))
            {
                if (result.items.len + 1 >= limit) return error.InvalidSectionCount;
                try result.append(a, part);
                part = .{ .first = p, .last = p, .offset = index };
            }
            var run = p.child;
            while (run) |r| : (run = r.next) {
                if (!r.is("run")) continue;
                var control = r.child;
                while (control) |ctrl| : (control = ctrl.next) {
                    if (!ctrl.is("ctrl")) continue;
                    var item = ctrl.child;
                    while (item) |it| : (item = it.next) {
                        if (it.is("fieldBegin")) depth += 1;
                        if (it.is("fieldEnd")) depth -|= 1;
                    }
                }
            }
            index += 1;
        }
        part.last = p;
    }
    try result.append(a, part);
    return result.items;
}

pub fn write(out: *B, info: *Info, root: *const N, part: Part) !void {
    // The in-memory index is private to this conversion. Constrain the
    // ordinary list and field planners to this slice, even on error.
    var view = root.*;
    view.child = part.first;
    view.tail = part.last;
    const next = part.last.next;
    part.last.next = null;
    defer part.last.next = next;
    try paragraphsAt(out, info, &view, 0, part.offset, false);
    try info.masters.finish(out, info);
    try fields.flush(out, info);
}

pub fn paragraphs(out: *B, info: *Info, parent: *const N, level: u10) anyerror!void {
    return paragraphsAt(out, info, parent, level, 0, false);
}

pub fn cellParagraphs(out: *B, info: *Info, parent: *const N, level: u10) anyerror!void {
    return paragraphsAt(out, info, parent, level, 0, true);
}

// A section definition cannot own a section inside a table cell. Emitting
// its single-column companion alone creates an independent column change
// and moves the following lines. Keep the empty line, with its geometry.
fn nestedColumn(p: *const N) ?*const N {
    if (p.flag("pageBreak") != 0 or p.flag("columnBreak") != 0) return null;
    const first = p.child orelse return null;
    if (!first.is("run")) return null;
    const sec = first.child orelse return null;
    if (!sec.is("secPr")) return null;
    const ctrl = sec.next orelse return null;
    if (!ctrl.is("ctrl") or ctrl.next != null) return null;
    const col = ctrl.child orelse return null;
    if (!col.is("colPr") or col.next != null or col.child != null or col.value("id", "").len != 0 or
        !src.eq(col.value("type", ""), "NEWSPAPER") or !src.eq(col.value("layout", ""), "LEFT") or
        col.int(u16, "colCount", 0) != 1 or col.flag("sameSz") != 1 or !src.eq(col.value("sameGap", ""), "0")) return null;
    const rest = first.next orelse return null;
    if (!rest.is("run")) return null;
    const t = rest.child orelse return null;
    if (!t.is("t") or t.next != null or t.child != null or t.text.len != 0) return null;
    const lines = rest.next orelse return null;
    if (!lines.is("linesegarray") or lines.next != null) return null;
    const line = lines.child orelse return null;
    if (!line.is("lineseg") or line.next != null or !src.eq(line.value("textpos", ""), "0")) return null;
    return col;
}

fn paragraphsAt(out: *B, info: *Info, parent: *const N, level: u10, offset: u32, in_cell: bool) anyerror!void {
    if (level > 32) return error.LimitExceeded;
    const count = parent.count("p");
    if (count == 0) return error.EmptyParagraphList;
    var planned = try fields.plan(out.a, parent, info);
    defer planned.deinit(out.a);
    var index: u32 = 0;
    var cur = parent.child;
    while (cur) |p| : (cur = p.next) {
        if (!p.is("p")) continue;
        if (level == 0) info.losses.paragraph = offset + index;
        var q = Paragraph{ .text = .{ .a = out.a }, .runs = .{ .a = out.a }, .controls = .{ .a = out.a }, .info = info, .level = level + 1 };
        const first = p.get("run");
        if (in_cell) q.first_column = nestedColumn(p);
        try q.style(try info.ref(.character, first, "charPrIDRef"));
        if (index == 0 and level == 0) {
            var run = p.child;
            var sec: *const N = &src.empty;
            var col: *const N = &src.empty;
            while (run) |r| : (run = r.next) {
                if (r.find("secPr")) |v| {
                    if (sec != &src.empty or r.count("secPr") != 1) try info.losses.add(.formatting);
                    sec = v;
                }
                if (r.get("ctrl").find("colPr")) |v| col = v;
            }
            q.starts = 3; // Section and column definitions (PARA_HEADER split flags).
            try q.token(2, rules.section_id);
            try section.write(&q.controls, info, sec, q.level);
            try q.token(2, rules.column_id);
            try section.columns(&q.controls, info, col, q.level);
            q.first_column = col;
            // Some writers put a definition in secPr as well as an inline
            // reference with the same ID. Emit each header/footer only once.
            var def = sec.child;
            while (def) |n| : (def = n.next) {
                const key: S = if (n.is("header")) "header" else if (n.is("footer")) "footer" else continue;
                var inline_run = p.child;
                const present = while (inline_run) |r| : (inline_run = r.next) {
                    var it = r.child;
                    while (it) |c| : (it = c.next) {
                        if (!c.is("ctrl")) continue;
                        if (c.find(key)) |ctrl| if (src.eq(ctrl.value("id", ""), n.value("id", ""))) break;
                    } else continue;
                    break true;
                } else false;
                if (!present) {
                    try q.control(n);
                    q.reflow = true;
                }
            }
        }
        var run = p.child;
        while (run) |r| : (run = r.next) {
            if (!r.is("run")) {
                if (!r.is("linesegarray")) try info.losses.add(.unknown_control);
                continue;
            }
            try q.style(try info.ref(.character, r, "charPrIDRef"));
            var cur_item = r.child;
            while (cur_item) |item| : (cur_item = item.next) {
                if (item.is("t")) try q.inlineText(item) else if (item.is("ctrl")) {
                    var it = item.child;
                    while (it) |c| : (it = c.next) {
                        if (planned.get(c)) |pair| {
                            try q.single(if (c.is("fieldBegin")) 3 else 4);
                            try fields.write(&q.controls, &q.text, info, c, pair, q.level);
                        } else try q.control(c);
                    }
                } else if (inline_items.supports(item)) {
                    try q.control(item);
                } else if (item.is("markpenBegin") or item.is("markpenEnd")) {
                    try q.pen(item);
                } else if (item.is("secPr") and level == 0 and index == 0) {
                    continue;
                } else if (in_cell and item.is("secPr") and q.first_column != null) {
                    try info.losses.add(.unknown_object);
                } else if (@import("hwp5_forms.zig").supports(item)) {
                    if (try objects.write(&q.controls, info, item, rules.form_id, q.level)) try q.token(11, rules.form_id) else q.reflow = true;
                } else if (item.is("tbl") or item.is("ole") or @import("hwp5_shapes.zig").supported(item) or item.is("equation")) {
                    const kind = if (item.is("ole") or @import("hwp5_shapes.zig").supported(item)) rules.drawing_id else if (item.is("tbl")) rules.table_id else rules.equation_id;
                    if (try objects.write(&q.controls, info, item, kind, q.level)) try q.token(11, kind) else q.reflow = true;
                } else {
                    try info.losses.add(if (item.is("video")) .video else if (item.is("insertBegin") or item.is("insertEnd") or item.is("deleteBegin") or item.is("deleteEnd")) .tracked_change else .unknown_object);
                    q.reflow = true;
                }
            }
        }
        // The implicit paragraph break counts as a unit, not a control
        // present in the paragraph mask.
        try q.text.word(13);
        try q.finish(out, p, index + 1 == count);
        index += 1;
    }
}

pub fn listHeader(b: *B, list: *const N, bits: u32) !void {
    const count = list.count("p");
    if (count == 0 or count > 32767) return error.InvalidParagraphCount;
    try b.long(@intCast(count));
    try b.long(bits | list.index("textDirection", &names.directions, 0) | list.index("lineWrap", &names.line_wraps, 0) << 3 | list.index("vertAlign", &names.list_aligns, 0) << 5);
}
const Paragraph = struct {
    text: B,
    runs: B,
    controls: B,
    info: *Info,
    level: u10,
    mask: u32 = 0,
    ranges: std.ArrayList(u8) = .empty,
    pending: ?struct { start: u32, color: u32 } = null,
    pen_depth: u32 = 0,

    last_style: ?u16 = null,
    last_at: u32 = 0,
    reflow: bool = false,
    first_column: ?*const N = null,
    starts: u8 = 0,
    fn pen(q: *Paragraph, marker: *const N) !void {
        if (marker.is("markpenBegin")) {
            q.pen_depth += 1;
            const color = @import("hwp5_info.zig").color(marker, "color", 0xffffffff);
            if (q.pen_depth > 1 or color > 0xffffff) {
                q.pending = null;
                return q.info.losses.add(.formatting);
            }
            q.pending = .{ .start = q.units(), .color = color };
            return;
        }
        if (q.pen_depth == 0) return q.info.losses.add(.formatting);
        q.pen_depth -= 1;
        const start = q.pending orelse return;
        q.pending = null;
        // Empty paragraphs may carry the original highlight color at
        // offset zero. There is no character to paint or consume.
        if (q.units() == start.start and (start.start != 0 or q.ranges.items.len != 0)) return q.info.losses.add(.formatting);
        if (q.ranges.items.len >= 65535 * 12) return error.LimitExceeded;
        var b = B{ .a = q.text.a, .data = q.ranges };
        try b.long(start.start);
        try b.long(q.units());
        try b.long(0x02000000 | start.color);
        q.ranges = b.data;
    }

    fn units(q: *const Paragraph) u32 {
        return @intCast(q.text.bytes().len / 2);
    }
    fn style(q: *Paragraph, value: u16) !void {
        if (q.last_style == value) return;
        if (q.last_style != null and q.last_at == q.units()) q.runs.data.items.len -= 8;
        q.last_at = q.units();
        q.last_style = value;
        try q.runs.long(q.last_at);
        try q.runs.long(value);
    }
    fn single(q: *Paragraph, code: u5) !void {
        q.mask |= @as(u32, 1) << code;
        try q.text.word(code);
    }
    fn token(q: *Paragraph, code: u5, kind: u32) !void {
        try q.single(code);
        try q.text.long(kind);
        try q.text.put(u64, 0);
        try q.text.word(code);
    }
    fn inlineText(q: *Paragraph, n: *const N) !void {
        var cur = n.child;
        while (cur) |item| : (cur = item.next) {
            if (item.element == null) {
                const chars = try std.unicode.utf8ToUtf16LeAlloc(q.text.a, item.text);
                for (chars) |ch| {
                    switch (ch) {
                        9 => try q.token(9, 0),
                        10, 13 => try q.single(10),
                        else => if (ch < 32) return error.InvalidControlCharacter else try q.text.word(ch),
                    }
                }
            } else if (item.is("tab")) {
                try q.single(9);
                try q.text.long(item.int(u32, "width", 0));
                try q.text.put(u8, item.int(u8, "leader", 0));
                try q.text.put(u8, item.int(u8, "type", 0));
                try q.text.add(&@as([6]u8, @splat(0)));
                try q.text.word(9);
            } else if (item.is("lineBreak")) {
                try q.single(10);
            } else if (item.is("hyphen") or item.is("hypen")) {
                try q.single(24);
            } else if (item.is("nbSpace")) {
                try q.single(30);
            } else if (item.is("fwSpace")) {
                try q.single(31);
            } else if (item.is("markpenBegin") or item.is("markpenEnd")) {
                try q.pen(item);
            } else if (item.is("titleMark")) {
                try q.token(8, if (item.flag("ignore") != 0) id("Mign") else id("Titl"));
            } else {
                try q.info.losses.add(.unknown_control);
                q.reflow = true;
            }
        }
    }
    fn control(q: *Paragraph, n: *const N) anyerror!void {
        var b = B{ .a = q.text.a };
        if (inline_items.supports(n)) {
            const kind = try inline_items.write(&q.controls, q.info, n, q.level) orelse {
                q.reflow = true;
                return q.info.losses.add(.unknown_control);
            };
            return q.token(@intCast(rules.expectedCode(kind).?), kind);
        }
        if (n.is("colPr")) {
            if (n == q.first_column) return;
            if (q.level == 1) q.starts |= 2;
            try q.token(2, rules.column_id);
            return section.columns(&q.controls, q.info, n, q.level);
        }
        const note = n.is("footNote") or n.is("endNote");
        if (note or n.is("header") or n.is("footer")) {
            const kind = if (note) (if (n.is("footNote")) id("fn  ") else id("en  ")) else if (n.is("header")) id("head") else id("foot");
            try q.token(if (note) 17 else 16, kind);
            try b.long(kind);
            if (note) {
                try b.long(n.int(u32, "number", 1));
                try b.word(n.int(u16, "prefixChar", 0));
                try b.word(n.int(u16, "suffixChar", 0));
                try b.long(0);
                try b.long(n.int(u32, "instId", 0));
            } else {
                try b.long(n.index("applyPageType", &.{ "BOTH", "EVEN", "ODD" }, 0));
                try b.long(n.int(u32, "id", 0));
            }
            try q.controls.record(71, q.level, b.bytes());
            b.data.clearRetainingCapacity();
            const list = n.get("subList");
            try listHeader(&b, list, 0);
            if (note) try b.put(u64, 0) else {
                try b.long(list.int(u32, "textWidth", 0));
                try b.long(list.int(u32, "textHeight", 0));
                try b.put(u8, @intCast(list.flag("hasTextRef")));
                try b.put(u8, @intCast(list.flag("hasNumRef")));
            }
            try q.controls.record(72, q.level + 1, b.bytes());
            try paragraphs(&q.controls, q.info, list, q.level + 1);
        } else if (n.is("pageNum") or n.is("pageHiding") or n.is("pageNumCtrl")) {
            const kind = if (n.is("pageNum")) id("pgnp") else if (n.is("pageHiding")) id("pghd") else id("pgct");
            try q.token(21, kind);
            try b.long(kind);
            if (n.is("pageNum")) {
                try b.long(n.index("formatType", &names.numbers, 0) | n.index("pos", &names.page_positions, 0) << 8);
                try b.add(&@as([6]u8, @splat(0)));
                const dash = try std.unicode.utf8ToUtf16LeAlloc(b.a, n.value("sideChar", ""));
                try b.word(if (dash.len == 1) dash[0] else 0);
            } else if (n.is("pageHiding")) {
                try b.long(n.flag("hideHeader") | n.flag("hideFooter") << 1 | n.flag("hideMasterPage") << 2 | n.flag("hideBorder") << 3 | n.flag("hideFill") << 4 | n.flag("hidePageNum") << 5);
            } else try b.long(n.index("pageStartsOn", &.{ "BOTH", "EVEN", "ODD" }, 0));
            try q.controls.record(71, q.level, b.bytes());
        } else if (n.is("autoNum") or n.is("newNum")) {
            const auto = n.is("autoNum");
            const kind = if (auto) id("atno") else id("nwno");
            try q.token(if (auto) 18 else 21, kind);
            try b.long(kind);
            const f = n.get("autoNumFormat");
            try b.long(n.index("numType", &names.auto_numbers, 0) | section.numberType(f) << 4 | f.flag("supscript") << 12);
            try b.word(n.int(u16, "num", 0));
            if (auto) try section.format(&b, f);
            try q.controls.record(71, q.level, b.bytes());
        } else {
            q.reflow = true;
            try q.info.losses.add(if (n.is("fieldBegin") or n.is("fieldEnd")) .unknown_field else .unknown_control);
        }
    }
    // A floating object in another paragraph can split even an empty
    // line into two spans. Its second span follows the paragraph mark.
    fn emptyWrap(q: *const Paragraph, first: S, line: *const N) bool {
        if (q.units() != 1 or q.mask != 0 or first.len != 36) return false;
        const read = std.mem.readInt;
        const left = read(i32, first[24..28], .little);
        const width = read(i32, first[28..32], .little);
        const height = read(i32, first[8..12], .little);
        return width > 0 and height > 0 and line.int(i32, "horzsize", 0) > 0 and
            line.int(i32, "vertsize", 0) == height and
            line.int(i32, "vertpos", 0) == read(i32, first[4..8], .little) and
            @as(i64, left) + width <= line.int(i32, "horzpos", 0);
    }

    // Some XML producers count one character per inline object in an
    // object-only paragraph. Accept that convention only if each object
    // has its own line and every position is its zero-based ordinal.
    fn objectLinePrefix(q: *const Paragraph, p: *const N) ?u32 {
        const array = p.get("linesegarray");
        const second = (array.child orelse return null).next orelse return null;
        if (second.int(u32, "textpos", 0) != 1 or q.mask & (1 << 11) == 0) return null;
        const prefix: u32 = if (q.starts == 3) 16 else 0;
        var line = array.child;
        var n: u32 = 0;
        var run = p.child;
        while (run) |r| : (run = r.next) {
            if (!r.is("run")) continue;
            var cur = r.child;
            while (cur) |item| : (cur = item.next) {
                if (item.is("secPr") or item.is("ctrl")) continue;
                if (item.get("pos").flag("treatAsChar") == 0) return null;
                const seg = line orelse return null;
                if (!seg.is("lineseg") or seg.int(u32, "textpos", 0) != n) return null;
                n += 1;
                line = seg.next;
            }
        }
        if (line != null or n > 65535 or q.units() != prefix + n * 8 + 1) return null;
        return prefix;
    }

    // A stale tail must not erase the preceding full lines. Only retain
    // strictly increasing, unsplit lines of plain text starting at zero.
    fn overrunTail(q: *Paragraph, lines: S, first: *const N) bool {
        if (q.mask != 0 or q.units() < 2 or lines.len == 0) return false;
        var prev: u32 = 0;
        var at: usize = 0;
        while (at < lines.len) : (at += 36) {
            const pos = std.mem.readInt(u32, lines[at..][0..4], .little);
            if (if (at == 0) pos != 0 else pos <= prev) return false;
            if (std.mem.readInt(u32, lines[at + 32 ..][0..4], .little) != 0x60000) return false;
            prev = pos;
        }
        var dropped: usize = 0;
        var cur: ?*const N = first;
        while (cur) |line| : (cur = line.next) {
            dropped += 1;
            const pos = line.int(u32, "textpos", 0);
            if (!line.is("lineseg") or line.int(u32, "flags", 0) != 0x60000 or pos <= prev or pos < q.units()) return false;
            prev = pos;
        }
        q.info.losses.discarded_line_starts += dropped;
        return true;
    }

    fn finish(q: *Paragraph, out: *B, p: *const N, last: bool) !void {
        const count = q.runs.bytes().len / 8;
        if (count > 65535) return error.LimitExceeded;
        // Only a genuinely empty paragraph supports a zero-length marker.
        if (q.units() != 1 and q.ranges.items.len >= 12 and std.mem.readInt(u32, q.ranges.items[4..8], .little) == 0) {
            const remaining = q.ranges.items.len - 12;
            std.mem.copyForwards(u8, q.ranges.items[0..remaining], q.ranges.items[12..]);
            q.ranges.items.len = remaining;
            try q.info.losses.add(.formatting);
        }
        var lines = B{ .a = out.a };
        if (!q.reflow) {
            const object_prefix = q.objectLinePrefix(p);
            var cur = p.get("linesegarray").child;
            var prev: u32 = 0;
            while (cur) |line| : (cur = line.next) {
                if (!line.is("lineseg")) continue;
                const raw = line.int(u32, "textpos", 0);
                const pos = if (object_prefix) |prefix| (if (raw == 0) 0 else prefix + 8 * raw) else raw;
                // A final segment can close a wrap at the exclusive
                // end of the paragraph. An ordinary
                // line must still point to an actual code unit.
                const terminal = pos == q.units() and prev < pos and line.next == null and
                    lines.bytes().len != 0 and line.int(u32, "flags", 0) == 0x50000 and
                    (q.mask & (1 << 11) != 0 or q.emptyWrap(lines.bytes(), line)) and
                    std.mem.readInt(u32, lines.bytes()[lines.bytes().len - 4 ..][0..4], .little) == 0x20000;
                if ((pos >= q.units() and !terminal) or pos < prev or lines.bytes().len >= 65535 * 36) {
                    if (object_prefix != null or pos < q.units() or !q.overrunTail(lines.bytes(), line)) lines.data.clearRetainingCapacity();
                    try q.info.losses.add(.formatting);
                    break;
                }
                prev = pos;
                try lines.long(pos);
                for ([_]S{ "vertpos", "vertsize", "textheight", "baseline", "spacing", "horzpos", "horzsize" }) |name| try lines.put(i32, line.int(i32, name, 0));
                try lines.long(line.int(u32, "flags", 0));
            }
        }
        var b = B{ .a = out.a };
        try b.long(q.units() | @as(u32, @intFromBool(last)) << 31);
        try b.long(q.mask);
        try b.word(try q.info.ref(.paragraph, p, "paraPrIDRef"));
        try b.put(u8, @intCast(try q.info.ref(.style, p, "styleIDRef")));
        try b.put(u8, q.starts | @as(u8, @intCast(p.flag("pageBreak") << 2 | p.flag("columnBreak") << 3)));
        try b.word(@intCast(count));
        if (q.pen_depth != 0) try q.info.losses.add(.formatting);
        try b.word(@intCast(q.ranges.items.len / 12));
        try b.word(@intCast(lines.bytes().len / 36));
        try b.long(p.int(u32, "id", 0));
        try b.word(0); // No tracked paragraph merge in a newly written body.
        try out.record(66, q.level - 1, b.bytes());
        // An empty paragraph has a header and character run but no text
        // record. A CR-only PARA_TEXT is rejected by Hancom Viewer for Mac.
        if (q.units() > 1) try out.record(67, q.level, q.text.bytes());
        try out.record(68, q.level, q.runs.bytes());
        if (lines.bytes().len > 0) try out.record(69, q.level, lines.bytes());
        if (q.ranges.items.len > 0) try out.record(70, q.level, q.ranges.items);
        try out.add(q.controls.bytes());
    }
};
