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
const proof = @import("proofreading.zig");
const extras = @import("field_extras.zig");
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
const Descriptor = struct { name: S, kind: u32, prop: u8 };
const types = [_]Descriptor{
    .{ .name = "PROOFREADING_MARKS_SIGN", .kind = proof.sign, .prop = 0 },
    .{ .name = "PROOFREADING_MARKS_DELETE", .kind = proof.deletion, .prop = 0 },
    .{ .name = "CLICK_HERE", .kind = click.id, .prop = 9 },
    .{ .name = "MEMO", .kind = memo_id, .prop = 0 },
    .{ .name = "HYPERLINK", .kind = id("%hlk"), .prop = 0 },
    .{ .name = "USER_INFO", .kind = id("%usr"), .prop = 8 },
    .{ .name = "FORMULA", .kind = id("%fmu"), .prop = 8 },
    .{ .name = "CROSSREF", .kind = id("%xrf"), .prop = 0 },
    .{ .name = "BOOKMARK", .kind = id("%bmk"), .prop = 2 },
};

const Check = struct {
    a: std.mem.Allocator,
    begin: *const N,
    remaining: usize,
    valid: bool = true,

    fn match(self: *Check, key: S, kind: S, expected: S) void {
        if (parameter(self.begin, key, kind)) |actual| {
            if (!src.eq(expected, actual) or self.remaining == 0) {
                self.valid = false;
            } else self.remaining -= 1;
        }
    }
    pub fn text(self: *Check, key: S, utf16: S) !void {
        // A hyperlink path may come from a byte-aligned scratch buffer.
        // A wstring length supplied by the document can split a surrogate.
        if (utf16.len % 2 != 0) {
            self.valid = false;
            return;
        }
        const units = try self.a.alloc(u16, utf16.len / 2);
        defer self.a.free(units);
        @memcpy(std.mem.sliceAsBytes(units), utf16);
        const value = std.unicode.utf16LeToUtf8Alloc(self.a, units) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => {
                self.valid = false;
                return;
            },
        };
        defer self.a.free(value);
        try self.word(key, value);
    }
    pub fn word(self: *Check, key: S, value: S) !void {
        // Character references retain CR and LF separately. Compare those
        // literally before trying XML's normalization of physical newlines.
        if (parameter(self.begin, key, "stringParam")) |actual| {
            if (src.eq(value, actual)) return self.match(key, "stringParam", value);
        }
        const normalized = try std.mem.replaceOwned(u8, self.a, value, "\r\n", "\n");
        defer self.a.free(normalized);
        self.match(key, "stringParam", normalized);
    }
    pub fn flag(self: *Check, key: S, value: bool) !void {
        self.match(key, "booleanParam", if (value) "true" else "false");
    }
};
fn safeLink(command: S) bool {
    // Do not turn script pseudo-URLs into clickable controls on export.
    var prefix: [16]u8 = undefined;
    var n: usize = 0;
    for (command) |c| {
        if (c == '\\' or c <= 32) continue;
        if (c == ':') {
            for ([_]S{ "javascript", "vbscript", "data" }) |scheme| if (std.ascii.eqlIgnoreCase(prefix[0..n], scheme)) return false;
            break;
        }
        if (c == ';' or n == prefix.len) break;
        prefix[n] = c;
        n += 1;
    }
    return true;
}

fn matches(a: std.mem.Allocator, begin: *const N, count: usize, desc: Descriptor, command: S) !bool {
    const units = try std.unicode.utf8ToUtf16LeAlloc(a, command);
    defer a.free(units);
    var check = Check{ .a = a, .begin = begin, .remaining = count };
    try @import("fields.zig").derived(a, &check, desc.kind, .{ .attributes = 0, .other = desc.prop, .command = std.mem.sliceAsBytes(units), .instance_id = 0, .extra = "" });
    return check.valid and check.remaining == 0;
}
const Pair = struct {
    prop: u8,
    extra_metadata: bool = false,
    unclosed: bool = false,
    extra: extras.Extra = .none,
    kind: u32,
    command: S,
    number: u32 = 0,

    fn inspect(a: std.mem.Allocator, begin: *const N, end: *const N) !?Pair {
        const desc = for (types) |entry| {
            if (src.eq(begin.value("type", ""), entry.name)) break entry;
        } else return null;
        const kind = desc.kind;
        const is_memo = kind == memo_id;
        const start_id = begin.int(u32, "fieldid", 0);
        const nonstandard = begin.value("fieldid", "").len != 0 and start_id != kind;
        if (nonstandard) {
            // Some XML producers assign a local number to both endpoints.
            // Do not reinterpret another HWP field control ID as a click field.
            if (kind != click.id or start_id == 0 or start_id >> 24 == '%' or
                end.int(u32, "fieldid", 0) != start_id) return null;
        } else if (end.value("fieldid", "").len != 0 and end.int(u32, "fieldid", 0) != kind) return null;
        if (begin.count("parameters") != 1 or end.child != null or begin.value("name", "").len > 65535) return null;
        const params = begin.get("parameters");
        const prop = parameter(begin, "Prop", "integerParam");
        if (prop) |value| {
            const n = std.fmt.parseInt(u8, value, 10) catch return null;
            if (n != desc.prop) return null;
        }
        const raw_command = parameter(begin, "Command", "stringParam");
        const command = raw_command orelse "";
        if (command.len > 65535) return null;
        // Only the observed company field has a verified command and
        // property byte. A mismatched field must stay visible as a loss.
        if (kind == id("%usr") and (prop == null or !src.eq(command, "$Company") or
            start_id != kind or end.int(u32, "fieldid", 0) != kind)) return null;
        if (proof.supported(kind)) {
            if (begin.child != params or params.next != null or params.int(u32, "cnt", 0) != 2 or
                params.value("name", "").len != 0 or params.child == null or params.child.?.next == null or
                params.child.?.next.?.next != null or !src.eq(prop orelse return null, "0")) return null;
            const order = proof.xmlOrder(kind, begin, end, command) orelse return null;
            return .{ .kind = kind, .prop = 0, .command = command, .number = order };
        }
        if (kind == id("%bmk")) {
            if (begin.value("name", "").len == 0 or command.len != 0 or prop == null) return null;
        } else if (command.len == 0 and !(kind == click.id and prop != null and begin.value("name", "").len != 0)) return null;
        if (!is_memo) {
            if (begin.child != params) return null;
            if (params.next) |extra| if (!extra.is("metaTag") or extra.next != null) return null;
            if (kind == id("%hlk") and !safeLink(command)) return null;
            if (nonstandard and (prop == null or !std.mem.startsWith(u8, command, "Clickhere:set:") or
                parameter(begin, "Direction", "stringParam") == null)) return null;
            var metadata = nonstandard or params.next != null;
            var extra: extras.Extra = if (nonstandard) .{ .local = start_id } else .none;
            if (kind == click.id and !nonstandard) {
                if (params.next) |tag| extra = extras.readTag(tag, begin.value("metaTag", "?").len == 0);
            }
            var count: usize = 0;
            var child = params.child;
            while (child) |param| : (child = param.next) {
                const key = param.value("name", "");
                if (src.eq(key, "Prop") and prop != null) continue;
                if (src.eq(key, "Command") and raw_command != null) continue;
                // This extra flag is not part of the cross-reference command.
                // Preserve it separately, without guessing a native flag.
                if (kind == id("%xrf") and src.eq(key, "Fiexde")) {
                    const flag = parameter(begin, "Fiexde", "booleanParam") orelse return null;
                    extra = .{ .fixed = .{
                        .value = @import("../hwpx/xml_values.zig").boolean(flag) catch return null,
                        .position = if (param == params.child) .first else if (params.child.?.next == param and src.eq(params.child.?.value("name", ""), "Prop")) .after_prop else .after_command,
                    } };
                    if (parameter(begin, "RefPath", "stringParam") == null) return null;
                    metadata = true;
                    continue;
                }
                count += 1;
                if (count > 8) return null;
            }
            var stored = command;
            if (!try matches(a, begin, count, desc, stored)) {
                // XML normalizes CRLF but legacy wstring lengths count both
                // units. Restore CRLF only when all derived values then agree.
                if (kind != click.id or std.mem.indexOfScalar(u8, command, '\n') == null) return null;
                // A referenced CR is already present. Inserting a second
                // one can make an invalid length consume a different value.
                if (std.mem.indexOf(u8, command, "\r\n") != null) return null;
                stored = try std.mem.replaceOwned(u8, a, command, "\n", "\r\n");
                if (stored.len > 65535 or !try matches(a, begin, count, desc, stored)) return null;
            }
            return .{ .kind = kind, .prop = desc.prop, .command = stored, .extra_metadata = metadata, .extra = extra };
        }
        var seen: u16 = 0;
        var child = params.child;
        const names = [_]S{ "Prop", "Command", "ID", "Number", "Author", "MemoShapeIDRef", "CreateDateTime" };
        while (child) |param| : (child = param.next) {
            const i = for (names, 0..) |key, i| {
                if (src.eq(param.value("name", ""), key)) break i;
            } else return null;
            const bit = @as(u16, 1) << @intCast(i);
            if ((seen & bit) != 0) return null;
            seen |= bit;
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
        return .{ .kind = kind, .prop = desc.prop, .command = command, .number = number };
    }
};
pub const Plan = std.AutoHashMapUnmanaged(*const N, Pair);
const Endpoints = struct { begin: ?*const N = null, next_control: ?*const N = null, end: ?*const N = null, invalid: bool = false };

// Some cells have two independent start controls but no ends. Only retain
// both when adjacent, individually valid, and identical except for the ID.
// Neither endpoint can establish a range. Both still report unknown_field.
fn adjacentStarts(a: std.mem.Allocator, first: Endpoints, second: Endpoints, result: *Plan) !void {
    if (first.invalid or second.invalid or first.end != null or second.end != null) return;
    const left = first.begin orelse return;
    const right = second.begin orelse return;
    if (first.next_control != right or !src.eq(left.value("name", ""), right.value("name", ""))) return;
    if (left.fields.len != right.fields.len) return;
    var checked: [2]Pair = undefined;
    const starts = [_]*const N{ left, right };
    for (starts, &checked) |node, *pair| {
        if (!src.eq(node.value("type", ""), "CLICK_HERE") or node.value("name", "").len == 0 or
            !src.eq(node.value("editable", ""), "1")) return;
        const params = node.get("parameters");
        if (params.child == null or params.value("name", "").len != 0) return;
        const count = params.int(u32, "cnt", 0);
        switch (node.fields.len) {
            4 => if (count != 1 or params.child.?.next != null) return,
            7 => {
                // The normal HWP export writes the full click header and
                // derives Direction and HelpState from the stored command.
                if (!src.eq(node.value("dirty", ""), "0") or !src.eq(node.value("zorder", ""), "-1") or
                    node.int(u32, "fieldid", 0) != click.id or count < 2 or count > 4 or
                    count != params.count("integerParam") + params.count("stringParam") or
                    !src.eq(parameter(node, "Prop", "integerParam") orelse return, "9")) return;
            },
            else => return,
        }
        pair.* = try Pair.inspect(a, node, &src.empty) orelse return;
        if (pair.extra_metadata or !std.mem.startsWith(u8, pair.command, "Clickhere:set:")) return;
        pair.unclosed = true;
    }
    if (!src.eq(checked[0].command, checked[1].command)) return;
    for (starts, checked) |node, pair| try result.put(a, node, pair);
}

pub fn plan(a: std.mem.Allocator, parent: *const N, info: *Info) !Plan {
    const section = &info.fields;
    var pairs: std.AutoHashMapUnmanaged(u32, Endpoints) = .empty;
    defer pairs.deinit(a);
    var stack: std.ArrayList(u32) = .empty;
    defer stack.deinit(a);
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
                        if (pair.begin != null or instance == 0) pair.invalid = true;
                        pair.begin = item;
                        if (ctrl.child == item and item.next == null) {
                            if (ctrl.next) |sibling| {
                                if (sibling.is("ctrl") and sibling.child != null and sibling.child.?.next == null)
                                    pair.next_control = sibling.child;
                            }
                        }
                        try stack.append(a, instance);
                    } else {
                        const open = stack.pop();
                        if (open != instance or pair.begin == null or pair.end != null) {
                            pair.invalid = true;
                            if (open) |other| pairs.getPtr(other).?.invalid = true;
                        }
                        pair.end = item;
                    }
                }
            }
        }
    }
    var result: Plan = .empty;
    if (parent.is("subList") and pairs.count() == 2 and stack.items.len == 2 and stack.items[0] != stack.items[1]) {
        try adjacentStarts(a, pairs.get(stack.items[0]).?, pairs.get(stack.items[1]).?, &result);
        return result;
    }
    var entries = pairs.valueIterator();
    while (entries.next()) |row| {
        if (row.invalid) continue;
        const begin = row.begin orelse continue;
        const end = row.end orelse {
            // A single unclosed click field in a section or sublist still owns its
            // leading control. Do not invent an end or infer a range.
            if ((!parent.is("subList") and !parent.is("sec")) or pairs.count() != 1 or stack.items.len != 1 or
                !src.eq(begin.value("type", ""), "CLICK_HERE")) continue;
            var unclosed = try Pair.inspect(a, begin, &src.empty) orelse continue;
            if (!std.mem.startsWith(u8, unclosed.command, "Clickhere:set:") or unclosed.extra_metadata) continue;
            unclosed.unclosed = true;
            try result.put(a, begin, unclosed);
            continue;
        };
        // Count only matched pairs. Their two markers still go through
        // the normal rejection path, with no command in the output.
        if (src.eq(begin.value("type", ""), "HYPERLINK") and !safeLink(parameter(begin, "Command", "stringParam") orelse "")) {
            info.losses.blocked_link_count += 1;
            continue;
        }
        const pair = try Pair.inspect(a, begin, end) orelse continue;
        if (proof.supported(pair.kind) and row.next_control != end) continue;
        if (pair.kind == memo_id and (section.in_memo or (try section.numbers.getOrPut(a, pair.number)).found_existing)) continue;
        try result.put(a, begin, pair);
        try result.put(a, end, pair);
    }
    return result;
}

pub fn write(controls: *B, text: *B, info: *Info, n: *const N, pair: Pair, level: u10) !void {
    const memo = pair.kind == memo_id;
    const prop = pair.prop;
    if (n.is("fieldEnd")) {
        try text.long((pair.kind & 0x00ffffff) | (@as(u32, prop) << 24));
        try text.long(if (memo) 0x00ffff01 else 0);
        try text.long(pair.number);
        try text.word(4);
        return;
    }
    if (pair.unclosed) {
        if (pair.kind == click.id) info.losses.unclosed_click_count += 1;
        try info.losses.add(.unknown_field);
    }
    if (pair.extra_metadata) {
        try info.losses.add(.formatting);
        info.losses.field_metadata += 1;
    }
    try text.long(pair.kind);
    try text.put(u64, 0);
    try text.word(3);
    var b = B{ .a = controls.a };
    try b.long(if (memo or proof.supported(pair.kind)) id("%unk") else pair.kind);
    // Hancom HWP fixtures set bits 11 and 13 on hyperlink starts.
    const flags: u32 = if (pair.kind == id("%hlk")) 0x2800 else 0;
    try b.long(flags | n.flag("editable") | n.flag("dirty") << 15);
    try b.put(u8, prop);
    try b.string(pair.command);
    try b.long(n.int(u32, "id", 0));
    try b.long(pair.number);
    try controls.record(71, level, b.bytes());
    const name = n.value("name", "");
    try extras.write(controls, level + 1, name, n.int(u32, "id", 0), pair.extra);
    if (memo) try info.fields.pending.append(b.a, .{ .number = pair.number, .list = n.get("subList"), .paragraph = info.losses.paragraph });
}
