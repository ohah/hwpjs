//! Preflight fields in one paragraph list at a time. An end in a child
//! cell, caption or note must never close a field belonging to its parent.
const std = @import("std");
const src = @import("hwp5_source.zig");
const N = src.Node;
const B = src.Buffer;
const S = src.Str;
const id = @import("../hwp5/body/control_rules.zig").id;
const click = @import("../hwp5/edit/click_field_records.zig");
const memo_id = @import("../hwp5/edit/memo_create_records.zig").field_id;
const body = @import("hwp5_body.zig");
const Info = @import("hwp5_info.zig").Info;
const Memo = struct { number: u32, list: *const N, paragraph: ?u32 };
pub const Section = struct {
    numbers: std.AutoHashMapUnmanaged(u32, void) = .empty,
    pending: std.ArrayList(Memo) = .empty,
    in_memo: bool = false,
};

pub fn flush(out: *B, info: *Info) !void {
    info.fields.in_memo = true;
    defer info.fields = .{};
    for (info.fields.pending.items) |memo| {
        info.losses.paragraph = memo.paragraph;
        var b = B{ .a = out.a };
        try b.long(memo.number);
        try out.record(93, 1, b.bytes());
        b.data.clearRetainingCapacity();
        try body.listHeader(&b, memo.list, 0);
        try b.put(u64, 0);
        try out.record(72, 1, b.bytes());
        try body.paragraphs(out, info, memo.list, 1);
    }
}

fn parameter(n: *const N, key: S, kind: S) ?S {
    var next = n.get("parameters").child;
    var value: ?S = null;
    while (next) |param| : (next = param.next) {
        if (!src.eq(param.value("name", ""), key)) continue;
        const text = param.child orelse return null;
        if (value != null or !param.is(kind) or text.element != null or text.next != null) return null;
        value = text.text;
    }
    return value;
}
const Pair = struct {
    kind: u32,
    command: S,
    number: u32 = 0,

    fn inspect(begin: *const N, end: *const N) ?Pair {
        const is_memo = src.eq(begin.value("type", ""), "MEMO");
        if (!is_memo and !src.eq(begin.value("type", ""), "CLICK_HERE")) return null;
        const kind = if (is_memo) memo_id else click.id;
        for ([_]*const N{ begin, end }) |marker| {
            const raw = marker.value("fieldid", "");
            if (raw.len != 0 and marker.int(u32, "fieldid", 0) != kind) return null;
        }
        if (begin.count("parameters") != 1 or end.child != null or begin.value("name", "").len > 65535) return null;
        const command = parameter(begin, "Command", "stringParam") orelse return null;
        if (command.len == 0 or command.len > 65535) return null;
        const params = begin.get("parameters");
        var seen: u16 = 0;
        var child = params.child;
        const names: []const S = if (is_memo) &.{ "Prop", "Command", "ID", "Number", "Author", "MemoShapeIDRef", "CreateDateTime" } else &.{ "Prop", "Command", "Direction", "HelpState" };
        while (child) |param| : (child = param.next) {
            const i = for (names, 0..) |key, i| {
                if (src.eq(param.value("name", ""), key)) break i;
            } else return null;
            const bit = @as(u16, 1) << @intCast(i);
            if ((seen & bit) != 0) return null;
            seen |= bit;
        }
        const prop = parameter(begin, "Prop", "integerParam");
        if (seen & 1 != 0 and prop == null) return null;
        if (!is_memo) {
            if (begin.has("subList") or (prop != null and !src.eq(prop.?, "9"))) return null;
            return .{ .kind = kind, .command = command };
        }
        if (begin.count("subList") != 1 or !begin.get("subList").has("p") or begin.value("name", "").len != 0) return null;
        if (prop == null or !src.eq(prop.?, "0")) return null;
        const raw = parameter(begin, "Number", "integerParam") orelse return null;
        const number = std.fmt.parseInt(u32, raw, 10) catch return null;
        if (number == 0 or number != begin.int(u32, "zorder", 0)) return null;
        const shape = parameter(begin, "MemoShapeIDRef", "stringParam") orelse return null;
        if (!src.eq(shape, "65535")) return null;
        var it = std.mem.splitScalar(u8, command, '/');
        if (!src.eq(it.next() orelse return null, "MEMO") or !src.eq(it.next() orelse return null, "65535") or
            !src.eq(it.next() orelse return null, raw)) return null;
        for (0..2) |_| _ = std.fmt.parseInt(u32, it.next() orelse return null, 10) catch return null;
        if (!src.eq(it.next() orelse return null, parameter(begin, "Author", "stringParam") orelse return null) or
            !src.eq(it.next() orelse return null, "\\;;") or it.next() != null) return null;
        return .{ .kind = kind, .command = command, .number = number };
    }
};
pub const Plan = std.AutoHashMapUnmanaged(*const N, Pair);
const Endpoints = struct { begin: ?*const N = null, end: ?*const N = null, invalid: bool = false };

pub fn plan(a: std.mem.Allocator, parent: *const N, section: *Section) !Plan {
    var pairs: std.AutoHashMapUnmanaged(u32, Endpoints) = .empty;
    defer pairs.deinit(a);
    var depth: usize = 0;
    var overlap = false;
    var paragraphs = parent.child;
    while (paragraphs) |p| : (paragraphs = p.next) {
        if (!p.is("p")) continue;
        var runs = p.child;
        while (runs) |r| : (runs = r.next) {
            if (!r.is("run")) continue;
            var controls = r.child;
            while (controls) |ctrl| : (controls = ctrl.next) {
                if (!ctrl.is("ctrl")) continue;
                var items = ctrl.child;
                while (items) |item| : (items = item.next) {
                    const begin = item.is("fieldBegin");
                    if (!begin and !item.is("fieldEnd")) continue;
                    const instance = item.int(u32, if (begin) "id" else "beginIDRef", 0);
                    const row = try pairs.getOrPut(a, instance);
                    if (!row.found_existing) row.value_ptr.* = .{};
                    const pair = row.value_ptr;
                    if (begin) {
                        if (depth == 0) overlap = false else overlap = true;
                        depth += 1;
                        if (pair.begin != null or overlap or instance == 0) pair.invalid = true;
                        pair.begin = item;
                    } else {
                        if (pair.begin == null or pair.end != null or depth == 0 or overlap) pair.invalid = true;
                        pair.end = item;
                        depth -|= 1;
                    }
                }
            }
        }
    }
    var result: Plan = .empty;
    var entries = pairs.valueIterator();
    while (entries.next()) |row| {
        if (row.invalid) continue;
        const begin = row.begin orelse continue;
        const end = row.end orelse continue;
        const pair = Pair.inspect(begin, end) orelse continue;
        if (pair.kind == memo_id and (section.in_memo or (try section.numbers.getOrPut(a, pair.number)).found_existing)) continue;
        try result.put(a, begin, pair);
        try result.put(a, end, pair);
    }
    return result;
}

pub fn write(controls: *B, text: *B, info: *Info, n: *const N, pair: Pair, level: u10) !void {
    const memo = pair.kind == memo_id;
    const prop: u8 = if (memo) 0 else 9;
    if (n.is("fieldEnd")) {
        try text.long((pair.kind & 0x00ffffff) | (@as(u32, prop) << 24));
        try text.long(if (memo) 0x00ffff01 else 0);
        try text.long(pair.number);
        try text.word(4);
        return;
    }
    try text.long(pair.kind);
    try text.put(u64, 0);
    try text.word(3);
    var b = B{ .a = controls.a };
    try b.long(if (memo) id("%unk") else pair.kind);
    try b.long(n.flag("editable") | n.flag("dirty") << 15);
    try b.put(u8, prop);
    try b.string(pair.command);
    try b.long(n.int(u32, "id", 0));
    try b.long(pair.number);
    try controls.record(71, level, b.bytes());
    const name = n.value("name", "");
    if (name.len != 0) try controls.record(87, level + 1, try click.nameData(b.a, name));
    if (memo) try info.fields.pending.append(b.a, .{ .number = pair.number, .list = n.get("subList"), .paragraph = info.losses.paragraph });
}
