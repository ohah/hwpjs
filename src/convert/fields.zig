//! 필드의 명령을 HWPX의 매개변수로 풀어 적는다.
const std = @import("std");
const Out = @import("xml_out.zig").Out;
const id = @import("../hwp5/body/control_rules.zig").id;
const Properties = @import("../hwp5/body/field_start.zig").Properties;
const CrossReference = @import("../hwp5/body/cross_reference_command.zig").View;

const jumps = [_][]const u8{ "HWPHYPERLINK_JUMP_CURRENTTAB", "HWPHYPERLINK_JUMP_NEWTAB", "HWPHYPERLINK_JUMP_NEWWINDOW" };

/// 매개변수 하나하나를 먼저 모아 개수와 함께 적는다.
const List = struct {
    out: *Out,
    body: Out,
    count: usize = 0,

    fn open(self: *List, kind: []const u8, name: []const u8, preserve: bool) !void {
        self.count += 1;
        try self.body.print("<hp:{s}Param name=\"{s}\"{s}>", .{ kind, name, if (preserve) " xml:space=\"preserve\"" else "" });
    }
    fn number(self: *List, name: []const u8, value: u32) !void {
        try self.open("integer", name, false);
        try self.body.print("{d}</hp:integerParam>", .{value});
    }
    fn text(self: *List, name: []const u8, utf16: []const u8) !void {
        try self.open("string", name, spaced(utf16));
        try self.body.text(utf16);
        try self.body.raw("</hp:stringParam>");
    }
    fn word(self: *List, name: []const u8, value: []const u8) !void {
        try self.open("string", name, false);
        try self.body.raw(value);
        try self.body.raw("</hp:stringParam>");
    }
    fn flag(self: *List, name: []const u8, value: bool) !void {
        try self.open("boolean", name, false);
        try self.body.raw(if (value) "true</hp:booleanParam>" else "false</hp:booleanParam>");
    }
    fn fixedReference(self: *List, value: bool) !void {
        try self.open("boolean", "Fiexde", false);
        try self.body.raw(if (value) "1</hp:booleanParam>" else "0</hp:booleanParam>");
    }
    fn finish(self: *List) !void {
        try self.out.print("<hp:parameters cnt=\"{d}\" name=\"\">", .{self.count});
        try self.out.raw(self.body.list.items);
        try self.out.raw("</hp:parameters>");
    }
};
/// 끝이나 처음의 빈칸은 xml:space 없이는 사라질 수 있다.
fn spaced(utf16: []const u8) bool {
    if (utf16.len < 2) return false;
    return unitAt(utf16, 0) == ' ' or unitAt(utf16, utf16.len / 2 - 1) == ' ';
}
fn unitAt(utf16: []const u8, index: usize) u16 {
    return std.mem.readInt(u16, utf16[index * 2 ..][0..2], .little);
}

pub fn parameters(a: std.mem.Allocator, out: *Out, control: u32, field: Properties, fixed: ?@import("field_extras.zig").Fixed) !void {
    var list: List = .{ .out = out, .body = .{ .a = a } };
    defer list.body.deinit();
    if (fixed) |v| if (v.position == .first) try list.fixedReference(v.value);
    try list.number("Prop", field.other);
    if (fixed) |v| if (v.position == .after_prop) try list.fixedReference(v.value);
    if (field.command.len != 0) try list.text("Command", field.command);
    if (fixed) |v| if (v.position == .after_command) try list.fixedReference(v.value);
    try derived(a, &list, control, field);
    try list.finish();
}

// Use one command decoder in both directions. The HWP writer must detect
// inconsistent redundant HWPX attributes before dropping the XML copies.
pub fn derived(a: std.mem.Allocator, list: anytype, control: u32, field: Properties) !void {
    if (control == id("%hlk")) try hyperlink(a, list, field.command);
    if (control == id("%clk")) try clickHere(list, field.command);
    if (control == id("%fmu")) if (field.formulaView()) |formula| {
        const split = formula.expression.len + 2;
        try list.text("Formula", field.command[0..split]);
        // 결과 형식은 뒤에 붙는 쉼표까지다.
        try list.text("ResultFormat", field.command[split + 4 ..][0 .. formula.format.len + 2]);
        try list.text("LastResult", formula.cached_display);
    } else |_| {};
    if (control == id("%xrf")) try crossReference(list, field.command);
}

/// "주소;종류;대상;여는 곳;"이고 주소 안의 특수 글자 앞에는 역슬래시가 있다.
fn hyperlink(a: std.mem.Allocator, list: anytype, command: []const u8) !void {
    var path: std.ArrayList(u8) = .empty;
    defer path.deinit(a);
    const units = command.len / 2;
    var index: usize = 0;
    // 세로줄 뒤는 마우스를 올렸을 때 나오는 설명이다.
    var tip: ?usize = null;
    while (index < units) : (index += 1) {
        var unit = unitAt(command, index);
        if (unit == ';') break;
        if (unit == '|' and tip == null) {
            tip = path.items.len;
            continue;
        }
        if (unit == '\\' and index + 1 < units and escaped(unitAt(command, index + 1))) {
            index += 1;
            unit = unitAt(command, index);
        }
        var wire: [2]u8 = undefined;
        std.mem.writeInt(u16, &wire, unit, .little);
        try path.appendSlice(a, &wire);
    }
    var options: [3]usize = .{ 0, 0, 0 };
    for (&options) |*option| {
        index += 1;
        var value: usize = 0;
        while (index < units and unitAt(command, index) != ';') : (index += 1) {
            const digit = unitAt(command, index) -% '0';
            if (digit <= 9) value = @min(value * 10 + digit, 1000);
        }
        option.* = value;
    }
    const kinds = [_][]const u8{ "HWPHYPERLINK_TYPE_HWP", "HWPHYPERLINK_TYPE_URL", "HWPHYPERLINK_TYPE_EMAIL", "HWPHYPERLINK_TYPE_EX" };
    const targets = [_][]const u8{
        "HWPHYPERLINK_TARGET_BOOKMARK", "HWPHYPERLINK_TARGET_OUTLINE", "HWPHYPERLINK_TARGET_TABLE", "HWPHYPERLINK_TARGET_FIGURE", "HWPHYPERLINK_TARGET_EQUATION", "HWPHYPERLINK_TARGET_HYPERLINK",
    };
    const at = @import("names.zig").at;
    const end = tip orelse path.items.len;
    if (end != 0) try list.text("Path", path.items[0..end]);
    try list.word("Category", at(&kinds, options[0]));
    try list.word("TargetType", at(&targets, options[1]));
    try list.word("DocOpenType", at(&jumps, options[2]));
    if (end < path.items.len) try list.text("ToolTip", path.items[end..]);
}
fn escaped(unit: u16) bool {
    return switch (unit) {
        ':', ';', '?', '#', '|', '\\' => true,
        else => false,
    };
}

/// "Clickhere:set:길이:Direction:wstring:길이:안내문 HelpState:wstring:길이:도움말 ..."
fn clickHere(list: anytype, command: []const u8) !void {
    for ([_][]const u8{ "Direction", "HelpState" }) |name| if (wstring(command, name)) |value| if (value.len != 0) try list.text(name, value);
}
fn wstring(command: []const u8, name: []const u8) ?[]const u8 {
    const units = command.len / 2;
    var start: usize = 0;
    search: while (start + name.len < units) : (start += 1) {
        for (name, 0..) |byte, index| if (unitAt(command, start + index) != byte) continue :search;
        var at = start + name.len;
        for (":wstring:") |byte| {
            if (at >= units or unitAt(command, at) != byte) continue :search;
            at += 1;
        }
        var length: usize = 0;
        while (at < units and unitAt(command, at) != ':') : (at += 1) {
            const digit = unitAt(command, at) -% '0';
            if (digit > 9 or length > 100_000) return null;
            length = length * 10 + digit;
        }
        at += 1;
        if (at + length > units) return null;
        return command[at * 2 ..][0 .. length * 2];
    }
    return null;
}

fn crossReference(list: anytype, command: []const u8) !void {
    const view = CrossReference.parse(command) catch return;
    const meaning = view.semantics() catch return;
    var end: usize = 0;
    while (end < command.len / 2 and unitAt(command, end) != ';') end += 1;
    try list.text("RefPath", command[0..@min(command.len, (end + 1) * 2)]);
    try list.word("RefType", switch (meaning.object) {
        .table => "TARGET_TABLE",
        .picture => "TARGET_PICTURE",
        .equation => "TARGET_EQUATION",
        .footnote => "TARGET_FOOTNOTE",
        .endnote => "TARGET_ENDNOTE",
        .outline => "TARGET_OUTLINE",
        .bookmark => "TARGET_BOOKMARK",
    });
    try list.word("RefContentType", switch (meaning.content) {
        .page => "OBJECT_TYPE_PAGE",
        .number_or_name => "OBJECT_TYPE_NUMBER",
        .text => "OBJECT_TYPE_CONTENTS",
        .relative_position => "OBJECT_TYPE_UPDOWNPOS",
    });
    try list.flag("RefHyperLink", meaning.hyperlink);
    try list.word("RefOpenType", jumps[@backingInt(meaning.open_mode)]);
}

fn decimal(utf16: []const u8) ?u32 {
    if (utf16.len == 0) return null;
    var value: u64 = 0;
    for (0..utf16.len / 2) |index| {
        const digit = unitAt(utf16, index) -% '0';
        if (digit > 9) return null;
        value = value * 10 + digit;
        if (value > std.math.maxInt(u32)) return null;
    }
    return @intCast(value);
}

/// MEMO/모양/번호/... 순서의 명령에서 번호와 지은이를 풀어 적는다.
pub fn memo(a: std.mem.Allocator, out: *Out, field: Properties, index: u32) !void {
    var list: List = .{ .out = out, .body = .{ .a = a } };
    defer list.body.deinit();
    try list.number("Prop", field.other);
    if (field.command.len != 0) try list.text("Command", field.command);
    try list.open("string", "ID", false);
    try list.body.print("memo{d}</hp:stringParam>", .{index});
    try list.number("Number", index);
    var parts: [8][]const u8 = @splat(&.{});
    var count: usize = 0;
    var start: usize = 0;
    for (0..field.command.len / 2) |at| if (unitAt(field.command, at) == '/' and count < parts.len) {
        parts[count] = field.command[start * 2 .. at * 2];
        count += 1;
        start = at + 1;
    };
    if (count > 5) try list.text("Author", parts[5]);
    if (count > 1) try list.text("MemoShapeIDRef", parts[1]);
    if (count > 4) if (decimal(parts[3])) |low| if (decimal(parts[4])) |high| {
        if (@import("package.zig").date(@bitCast(@as(u64, high) << 32 | low))) |time| {
            try list.open("string", "CreateDateTime", false);
            try list.body.print("{d:0>4}-{d:0>2}-{d:0>2}T{d:0>2}:{d:0>2}:{d:0>2}Z</hp:stringParam>", .{ time[0], time[1], time[2], time[3], time[4], time[5] });
        }
    };
    try list.finish();
}
