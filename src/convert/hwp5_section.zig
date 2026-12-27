//! Section and column control records, including their page and note children.
const src = @import("hwp5_source.zig");
const N = src.Node;
const S = src.Str;
const B = src.Buffer;
const rules = @import("../hwp5/body/control_rules.zig");
const Info = @import("hwp5_info.zig").Info;
const color = @import("hwp5_info.zig").color;
const names = @import("names.zig");

pub fn write(out: *B, info: *Info, n: *const N, level: u10) !void {
    var b = B{ .a = out.a };
    const start = n.get("startNum");
    const grid = n.get("grid");
    const v = n.get("visibility");
    const masters = try info.masters.select(info, n);
    try b.long(rules.section_id);
    try b.long(masters.flags | v.flag("hideFirstHeader") | v.flag("hideFirstFooter") << 1 | v.flag("hideFirstMasterPage") << 2 | v.flag("hideFirstPageNum") << 5 |
        v.flag("hideFirstEmptyLine") << 19 | start.index("pageStartsOn", &.{ "BOTH", "EVEN", "ODD" }, 0) << 20 | grid.flag("wonggojiFormat") << 22);
    try b.put(i16, n.int(i16, "spaceColumns", 0));
    try b.put(i16, grid.int(i16, "lineGrid", 0));
    try b.put(i16, grid.int(i16, "charGrid", 0));
    try b.long(n.int(u32, "tabStop", 8000));
    try b.word(try info.outline(n));
    for ([_]S{ "page", "pic", "tbl", "equation" }) |k| try b.word(start.int(u16, k, 1));
    try b.word(1042);
    try out.record(71, level, b.bytes());
    b.data.clearRetainingCapacity();
    const page = n.get("pagePr");
    try b.long(page.int(u32, "width", 59528));
    try b.long(page.int(u32, "height", 84188));
    for ([_]S{ "left", "right", "top", "bottom", "header", "footer", "gutter" }, [_]u32{ 8504, 8504, 5669, 4252, 4252, 4252, 0 }) |k, default| try b.long(page.get("margin").int(u32, k, default));
    try b.long(page.index("landscape", &.{ "WIDELY", "NARROWLY" }, 0) | page.index("gutterType", &.{ "LEFT_ONLY", "LEFT_RIGHT", "TOP_BOTTOM" }, 0) << 1);
    try out.record(73, level + 1, b.bytes());
    if (n.has("footNotePr") or n.has("endNotePr")) {
        try note(out, level + 1, n.get("footNotePr"), true);
        try note(out, level + 1, n.get("endNotePr"), false);
    }
    var cur = n.child;
    while (cur) |box| : (cur = box.next) if (box.is("pageBorderFill")) {
        b.data.clearRetainingCapacity();
        try b.long(box.index("textBorder", &.{ "CONTENT", "PAPER" }, 0) | box.flag("headerInside") << 1 | box.flag("footerInside") << 2 | box.index("fillArea", &.{ "PAPER", "PAGE", "BORDER" }, 0) << 3);
        for ([_]S{ "left", "right", "top", "bottom" }) |k| try b.put(i16, box.get("offset").int(i16, k, 0));
        try b.word(try info.ref(.border, box, "borderFillIDRef"));
        try out.record(75, level + 1, b.bytes());
    };
    try masters.write(out, info, level + 1);
    if (!src.eq(n.value("textDirection", "HORIZONTAL"), "HORIZONTAL") or v.flag("showLineNumber") != 0) try info.losses.add(.formatting);
}
pub fn format(b: *B, f: *const N) !void {
    for ([_]S{ "userChar", "prefixChar", "suffixChar" }) |k| {
        const s = try @import("std").unicode.utf8ToUtf16LeAlloc(b.a, f.value(k, ""));
        try b.word(if (s.len == 1) s[0] else 0);
    }
}
fn note(out: *B, level: u10, n: *const N, foot: bool) !void {
    var b = B{ .a = out.a };
    const f = n.get("autoNumFormat");
    const p = n.get("placement");
    const line = n.get("noteLine");
    const num = n.get("numbering");
    const place = if (foot) p.index("place", &.{ "EACH_COLUMN", "MERGED_COLUMN", "RIGHT_MOST_COLUMN" }, 0) else p.index("place", &.{ "END_OF_DOCUMENT", "END_OF_SECTION" }, 0);
    try b.long(f.index("type", &names.numbers, 0) | place << 8 | num.index("type", &.{ "CONTINUOUS", "ON_SECTION", "ON_PAGE" }, 0) << 10 | f.flag("supscript") << 12 | p.flag("beneathText") << 13);
    try format(&b, f);
    try b.word(num.int(u16, "newNum", 1));
    try b.put(i32, line.int(i32, "length", -1));
    for ([_]S{ "aboveLine", "belowLine", "betweenNotes" }) |k| try b.put(i16, n.get("noteSpacing").int(i16, k, 0));
    try rule(&b, line);
    try out.record(74, level, b.bytes());
}
fn rule(b: *B, line: *const N) !void {
    try b.put(u8, @intCast(line.index("type", &names.lines, 0)));
    try b.put(u8, @intCast(line.index("width", &names.widths, 0)));
    try b.long(color(line, "color", 0));
}
pub fn columns(out: *B, info: *Info, n: *const N, level: u10) !void {
    var b = B{ .a = out.a };
    try b.long(rules.column_id);
    const count = @max(1, n.int(u8, "colCount", 1));
    const variable = count > 1 and n.flag("sameSz") == 0 and n.count("colSz") == count;
    if (count > 1 and n.flag("sameSz") == 0 and !variable) try info.losses.add(.formatting);
    try b.word(@intCast(n.index("type", &.{ "NEWSPAPER", "BALANCED_NEWSPAPER", "PARALLEL" }, 0) | @as(u32, count) << 2 | n.index("layout", &.{ "LEFT", "RIGHT", "MIRROR" }, 0) << 10 | @as(u32, @intFromBool(!variable)) << 12));
    if (!variable) try b.put(i16, n.int(i16, "sameGap", 0));
    try b.word(0);
    if (variable) {
        var cur = n.child;
        while (cur) |c| : (cur = c.next) if (c.is("colSz")) {
            try b.word(c.int(u16, "width", 0));
            try b.word(c.int(u16, "gap", 0));
        };
    }
    try rule(&b, n.get("colLine"));
    try out.record(71, level, b.bytes());
}
