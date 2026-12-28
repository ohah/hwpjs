//! Passive form properties. Never copy a command or activate a script.
const std = @import("std");
const src = @import("hwp5_source.zig");
const N = src.Node;
const B = src.Buffer;
const S = src.Str;
const Info = @import("hwp5_info.zig").Info;
const color = @import("hwp5_info.zig").color;

pub fn supports(n: *const N) bool {
    return n.is("checkBtn") or n.is("radioBtn") or n.is("btn") or n.is("edit") or n.is("comboBox");
}
const Props = struct {
    a: std.mem.Allocator,
    value: std.ArrayList(u8) = .empty,

    fn print(p: *Props, comptime format: S, args: anytype) !void {
        try p.value.print(p.a, format, args);
        if (p.value.items.len > 65535 * 3) return error.LimitExceeded;
    }
    fn int(p: *Props, key: S, v: u32) !void {
        try p.print("{s}:int:{d} ", .{ key, v });
    }
    fn boolean(p: *Props, key: S, n: *const N, attr: S, default: u32) !void {
        const v = if (n.value(attr, "").len != 0) n.flag(attr) else default;
        try p.print("{s}:bool:{d} ", .{ key, v });
    }
    fn string(p: *Props, key: S, v: S) !void {
        try p.print("{s}:wstring:{d}:{s} ", .{ key, try std.unicode.calcUtf16LeLen(v), v });
    }
    fn group(p: *Props, key: S, child: *Props) !void {
        const s = child.value.items;
        try p.print("{s}:set:{d}:{s} ", .{ key, try std.unicode.calcUtf16LeLen(s), s });
        child.value.clearRetainingCapacity();
    }
};

pub fn write(out: *B, info: *Info, n: *const N, level: u10) !void {
    info.controls.observe(n);
    var groups = Props{ .a = out.a };
    var props = Props{ .a = out.a };
    if (n.value("command", "").len != 0) try info.losses.add(.unknown_form);
    try props.string("Name", n.value("name", ""));
    try props.int("ForeColor", color(n, "foreColor", 0));
    try props.int("BackColor", color(n, "backColor", 0xffffff));
    try props.string("GroupName", n.value("groupName", ""));
    try props.boolean("TabStop", n, "tabStop", 1);
    try props.int("TabOrder", n.int(u32, "tabOrder", 0));
    try props.boolean("Enabled", n, "enabled", 1);
    try props.int("BorderType", n.int(u32, "borderTypeIDRef", 0));
    try props.boolean("DrawFrame", n, "drawFrame", 1);
    try props.string("Command", "");
    try props.boolean("Editable", n, "editable", 1);
    try props.boolean("Printable", n, "printable", 1);
    try groups.group("CommonSet", &props);
    const font = n.get("formCharPr");
    try props.int("CharShapeID", try info.ref(.character, font, "charPrIDRef"));
    try props.boolean("FollowContext", font, "followContext", 0);
    try props.boolean("AutoSize", font, "autoSz", 0);
    try props.boolean("WordWrap", font, "wordWrap", 0);
    try groups.group("CharShapeSet", &props);

    const tag: S = if (n.is("edit")) "tde+" else if (n.is("comboBox")) "boc+" else if (n.is("radioBtn")) "tbr+" else if (n.is("checkBtn")) "tbc+" else "tbp+";
    if (n.is("edit")) {
        var text = B{ .a = out.a };
        var next = n.get("text").child;
        while (next) |part| : (next = part.next) try text.add(part.text);
        try props.string("Text", text.bytes());
        try props.boolean("MultiLine", n, "multiLine", 0);
        try props.string("PasswordChar", n.value("passwordChar", ""));
        try props.int("MaxLength", n.int(u32, "maxLength", 2147483647));
        try props.int("ScrollBars", n.index("scrollBars", &.{ "NONE", "HORIZONTAL", "VERTICAL", "BOTH" }, 0));
        try props.int("TabKeyBehavior", n.index("tabKeyBehavior", &.{ "NEXT_OBJECT", "INSERT_TAB" }, 0));
        try props.boolean("Number", n, "numOnly", 0);
        try props.boolean("ReadOnly", n, "readOnly", 0);
        try props.int("AlignText", n.index("alignText", &.{ "LEFT", "CENTER", "RIGHT" }, 0));
        try groups.group("EditSet", &props);
    } else if (n.is("comboBox")) {
        const item = n.get("listItem");
        if (n.count("listItem") > 1 or item.value("displayText", "").len != 0 or n.value("selectedValue", "").len != 0) try info.losses.add(.unknown_form);
        try props.int("ListBoxRows", n.int(u32, "listBoxRows", 4));
        try props.string("Text", item.value("value", ""));
        try props.int("ListBoxWidth", n.int(u32, "listBoxWidth", 0));
        try props.boolean("EditEnable", n, "editEnable", 1);
        try groups.group("ComboBoxSet", &props);
    } else {
        try props.string("Caption", n.value("caption", ""));
        if (!n.is("btn")) {
            const value = n.index("value", &.{ "UNCHECKED", "CHECKED", "INDETERMINATE" }, 3);
            if (value == 3) try info.losses.add(.unknown_form);
            try props.int("Value", if (value == 3) 0 else value);
            try props.boolean("TriState", n, "triState", 0);
            try props.int("BackStyle", n.index("backStyle", &.{ "TRANSPARENT", "OPAQUE" }, 1));
        }
        if (n.is("radioBtn")) try props.string("RadioGroupName", n.value("radioGroupName", ""));
        try groups.group("ButtonSet", &props);
    }
    var b = B{ .a = out.a };
    try b.add(tag);
    try b.add(tag);
    const length = try std.unicode.calcUtf16LeLen(groups.value.items);
    if (length > 65535) return error.LimitExceeded;
    try b.long(@intCast(length));
    try b.string(groups.value.items);
    try out.record(91, level, b.bytes());
}
