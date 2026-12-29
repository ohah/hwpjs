//! Object placement is shared by tables, embedded pictures and equations.
const std = @import("std");
const src = @import("hwp5_source.zig");
const N = src.Node;
const S = src.Str;
const B = src.Buffer;
const Info = @import("hwp5_info.zig").Info;
const color = @import("hwp5_info.zig").color;
const body = @import("hwp5_body.zig");
const names = @import("names.zig");
const sides = [_]S{ "left", "right", "top", "bottom" };

pub fn margins(b: *B, n: *const N) !void {
    for (sides) |k| try b.put(i16, n.int(i16, k, 0));
}
// A negative cell margin may be written as the unsigned decimal spelling
// of its sign-extended 32-bit value. Never truncate a positive overflow.
fn cellMargins(b: *B, info: *Info, n: *const N) !void {
    for (sides) |key| {
        const raw = n.value(key, "0");
        const value = std.fmt.parseInt(i32, raw, 10) catch @as(i32, @bitCast(try info.number(u32, n, key)));
        const margin = std.math.cast(i16, value) orelse blk: {
            try info.losses.add(.formatting);
            break :blk 0;
        };
        try b.put(i16, margin);
    }
}

pub fn offset(n: *const N, key: S) u32 {
    return n.int(u32, key, @bitCast(n.int(i32, key, 0)));
}
fn text(b: *B, n: *const N) !void {
    var s = B{ .a = b.a };
    var child = n.child;
    while (child) |c| : (child = c.next) try s.add(if (c.is("lineBreak")) "\n" else c.text);
    try b.string(s.bytes());
}
pub fn write(out: *B, info: *Info, n: *const N, kind: u32, level: u10) anyerror!bool {
    const pos = n.get("pos");
    const size = n.get("sz");
    if (n.is("pic") and !n.has("img")) {
        try info.losses.add(.missing_binary);
        return false;
    }
    const width = size.int(u32, "width", 0);
    const height = size.int(u32, "height", 0);
    const form = kind == @import("../hwp5/body/control_rules.zig").form_id;
    if (form) info.form_serial += 1;
    const instance = if (form) 0x70000000 + info.form_serial else @max(1, n.int(u32, "id", 1));
    if ((n.is("pic") or n.is("ole")) and (width == 0 or height == 0 or width > 0x7fffffff or height > 0x7fffffff)) {
        try info.losses.add(.damaged_object);
        return false;
    }
    const storage = if (n.is("ole")) blk: {
        if (n.chart_path != null) break :blk (try info.media.chart(n)) orelse {
            try info.losses.add(.chart);
            return false;
        };
        break :blk (try info.media.embedded(n)) orelse {
            const missing = n.value("binaryItemIDRef", "").len == 0;
            try info.losses.add(if (missing) .missing_binary else .unknown_object);
            if (missing and src.eq(n.value("objectType", ""), "EQUATION") and src.eq(n.value("hasMoniker", ""), "0") and n.value("href", "").len == 0) {
                // A fully described empty equation still has its own type,
                // baseline and extent. It must not acquire an image resource.
                if (n.value("binaryItemIDRef", "?").len == 0 and src.eq(n.value("drawAspect", ""), "CONTENT") and
                    n.int(u32, "eqBaseLine", 128) <= 101 and n.count("extent") == 1 and
                    n.get("extent").int(i32, "x", 0) > 0 and n.get("extent").int(i32, "y", 0) > 0)
                {
                    info.losses.empty_equation_count += 1;
                    break :blk @as(u16, 0);
                }
                break :blk try info.media.blank();
            }
            return false;
        };
    } else null;
    var b = B{ .a = out.a };
    try b.long(kind);
    try b.long(pos.flag("treatAsChar") | pos.flag("affectLSpacing") << 2 | pos.index("vertRelTo", &names.vertical_relations, 2) << 3 |
        pos.index("vertAlign", &names.vertical_sides, 0) << 5 | pos.index("horzRelTo", &names.horizontal_relations, 3) << 8 |
        pos.index("horzAlign", &names.horizontal_sides, 0) << 10 | pos.flag("flowWithText") << 13 | pos.flag("allowOverlap") << 14 |
        size.index("widthRelTo", &names.width_relations, 4) << 15 | size.index("heightRelTo", &names.height_relations, 2) << 18 |
        size.flag("protect") << 20 | n.index("textWrap", &names.wraps, 0) << 21 | n.index("textFlow", &names.flows, 0) << 24 |
        n.index("numberingType", &names.categories, 0) << 26 | @as(u32, @intFromBool(n.has("caption"))) << 29 | n.flag("lock") << 30);
    try b.long(offset(pos, "vertOffset"));
    try b.long(offset(pos, "horzOffset"));
    try b.long(width);
    try b.long(height);
    try b.long(offset(n, "zOrder"));
    try margins(&b, n.get("outMargin"));
    try b.long(instance);
    try b.long(pos.flag("holdAnchorAndSO"));
    try text(&b, n.get("shapeComment"));
    const stamp = info.inline_shadows.adjust(n, b.data.items);
    try out.record(71, level, b.bytes());
    if (@import("hwp5_shapes.zig").supported(n)) try @import("shape_parameters.zig").toHwp(out, info, n, level + 1, true);
    if (n.is("tbl")) try @import("control_parameters.zig").toHwp(out, info, n, level + 1, .table);
    b.data.clearRetainingCapacity();
    if (n.find("caption")) |cap| {
        const list = cap.get("subList");
        try body.listHeader(&b, list, 0);
        try b.long(cap.index("side", &names.caption_sides, 0) | cap.flag("fullSz") << 2);
        try b.long(cap.int(u32, "width", 0));
        try b.put(i16, cap.int(i16, "gap", 0));
        try b.long(cap.int(u32, "lastWidth", 0));
        try out.record(72, level + 1, b.bytes());
        try body.paragraphs(out, info, list, level + 1);
        b.data.clearRetainingCapacity();
    }
    if (form) try @import("hwp5_forms.zig").write(out, info, n, level + 1) else if (n.is("tbl")) try table(out, info, n, level + 1) else if (@import("hwp5_shapes.zig").supported(n)) {
        try @import("hwp5_shapes.zig").write(out, info, n, level + 1, 0, stamp);
    } else if (storage) |ordinal| {
        const shapes = @import("hwp5_shapes.zig");
        const ext = if (ordinal == 0) "" else info.media.entries.items[ordinal - 1].extension;
        if (ext.len == 0) {
            try shapes.ole(out, n, level + 1, ordinal);
        } else {
            if (src.eq(ext, "wmf")) try info.losses.add(.unknown_object);
            try shapes.olePicture(out, n, level + 1, ordinal);
        }
    } else {
        try b.long(n.index("lineMode", &.{ "CHAR", "LINE" }, 0));
        try text(&b, n.get("script"));
        try b.long(n.int(u32, "baseUnit", 1000));
        try b.long(color(n, "textColor", 0));
        try b.put(i16, n.int(i16, "baseLine", 0));
        try b.word(0);
        try b.string(n.value("version", "Equation Version 60"));
        try b.string(n.value("font", "HYhwpEQ"));
        try out.record(88, level + 1, b.bytes());
    }
    return true;
}
fn table(out: *B, info: *Info, n: *const N, level: u10) !void {
    const rows = n.int(u16, "rowCnt", 0);
    const cols = n.int(u16, "colCnt", 0);
    if (rows == 0 or cols == 0 or rows != n.count("tr")) return error.InvalidTable;
    var b = B{ .a = out.a };
    try b.long(n.index("pageBreak", &names.table_breaks, 0) | n.flag("repeatHeader") << 2 | n.flag("noAdjust") << 3);
    try b.word(rows);
    try b.word(cols);
    try b.put(i16, n.int(i16, "cellSpacing", 0));
    try margins(&b, n.get("inMargin"));
    var row = n.child;
    while (row) |r| : (row = r.next) if (r.is("tr")) {
        const count = r.count("tc");
        if (count > cols) return error.InvalidTable;
        try b.word(@intCast(count));
    };
    try b.word(try info.tableBorder(n));
    const zones = n.get("cellzoneList");
    const count = zones.count("cellzone");
    if (count > 65535) return error.LimitExceeded;
    try b.word(@intCast(count));
    var cur = zones.child;
    while (cur) |z| : (cur = z.next) if (z.is("cellzone")) {
        for ([_]S{ "startRowAddr", "startColAddr", "endRowAddr", "endColAddr" }) |k| try b.word(z.int(u16, k, 0));
        try b.word(try info.ref(.border, z, "borderFillIDRef"));
    };
    try out.record(77, level, b.bytes());
    row = n.child;
    var row_index: u16 = 0;
    while (row) |r| : (row = r.next) {
        if (!r.is("tr")) continue;
        var cell = r.child;
        while (cell) |c| : (cell = c.next) {
            if (!c.is("tc")) continue;
            b.data.clearRetainingCapacity();
            const list = c.get("subList");
            try body.listHeader(&b, list, c.flag("hasMargin") << 16 | c.flag("protect") << 17 | c.flag("header") << 18 | c.flag("editable") << 19);
            const addr = c.get("cellAddr");
            const x = addr.int(u16, "colAddr", 0);
            const y = addr.int(u16, "rowAddr", 0);
            const span = c.get("cellSpan");
            const w = span.int(u16, "colSpan", 1);
            const h = span.int(u16, "rowSpan", 1);
            if (y != row_index or w == 0 or h == 0 or x >= cols or w > cols - x or h > rows - y) return error.InvalidTable;
            try b.word(x);
            try b.word(y);
            try b.word(w);
            try b.word(h);
            try b.long(c.get("cellSz").int(u32, "width", 0));
            try b.long(c.get("cellSz").int(u32, "height", 0));
            try cellMargins(&b, info, c.get("cellMargin"));
            try b.word(try info.ref(.border, c, "borderFillIDRef"));
            const name = c.value("name", "");
            if (name.len > 65535) {
                try info.losses.add(.unknown_field);
            } else if (name.len != 0) {
                try b.long(list.int(u32, "textWidth", 0));
                try b.put(u8, 0xff);
                try b.add(try @import("../hwp5/edit/click_field_records.zig").nameData(b.a, name));
            }
            try out.record(72, level, b.bytes());
            try body.cellParagraphs(out, info, list, level);
        }
        row_index += 1;
    }
}
