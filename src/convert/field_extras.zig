//! Optional HWPJS round-trip data, separate from the native field name.
//! HWP5 table 66 permits a control parameter set. The private string below
//! has no known Hancom semantics, so these fields still report formatting.
const std = @import("std");
const src = @import("hwp5_source.zig");
const id = @import("../hwp5/body/control_rules.zig").id;
const click = @import("../hwp5/edit/click_field_records.zig");
const S = []const u8;
const magic = "hwpjs:field:1:";
const item = 0x7ffe;

pub const Fixed = struct {
    value: bool,
    position: enum { first, after_prop, after_command } = .after_command,
};
pub const Extra = union(enum) {
    none,
    tag: struct { text: S, empty_attribute: bool },
    local: u32,
    fixed: Fixed,
};

fn safeTag(tag: S) bool {
    const start = "{\"name\":\"#";
    const end = "\"}";
    if (tag.len > 1024 or tag.len <= start.len + end.len or !std.mem.startsWith(u8, tag, start) or !std.mem.endsWith(u8, tag, end)) return false;
    for (tag[start.len .. tag.len - end.len]) |c| if (c < 32 or c == '"' or c == '\\') return false;
    return true;
}

pub fn readTag(node: *const src.Node, empty_attribute: bool) Extra {
    const value = node.child orelse return .none;
    if (node.fields.len != 0 or value.element != null or value.next != null or !safeTag(value.text)) return .none;
    return .{ .tag = .{ .text = value.text, .empty_attribute = empty_attribute } };
}

pub fn write(out: *src.Buffer, level: u10, name: S, instance: u32, extra: Extra) !void {
    const named = name.len != 0;
    if (extra == .none) {
        if (named) try out.record(87, level, try click.nameData(out.a, name));
        return;
    }
    var b = src.Buffer{ .a = out.a };
    if (named) {
        const data = try click.nameData(out.a, name);
        std.mem.writeInt(u16, data[2..4], 2, .little);
        try b.add(data);
    } else {
        try b.word(0x021b);
        try b.word(1);
        try b.word(0);
    }
    const raw = switch (extra) {
        .none => unreachable,
        .tag => |tag| try std.fmt.allocPrint(out.a, magic ++ "{d}:{s}:{s}", .{ instance, if (tag.empty_attribute) "tag0" else "tag", tag.text }),
        .local => |value| try std.fmt.allocPrint(out.a, magic ++ "{d}:id:{d}", .{ instance, value }),
        .fixed => |value| try std.fmt.allocPrint(out.a, magic ++ "{d}:{s}:{d}", .{ instance, switch (value.position) {
            .first => "xref-first",
            .after_prop => "xref-prop",
            .after_command => "xref",
        }, @intFromBool(value.value) }),
    };
    try b.word(item);
    try b.word(1); // PIT_BSTR
    try b.string(raw);
    try out.record(87, level, b.bytes());
}

pub fn read(a: std.mem.Allocator, doc: @import("../hwp5/parameters/parser.zig").Document, kind: u32, instance: u32) !Extra {
    if (doc.extra.len != 0 or doc.nodes.len < 2 or doc.nodes.len > 3 or doc.nodes[0].value != .set or doc.nodes[0].value.set.id != 0x021b) return .none;
    if (doc.nodes.len == 3 and (doc.nodes[1].parent != 0 or doc.nodes[1].item_id != 0x4000 or doc.nodes[1].value != .string)) return .none;
    const last = doc.nodes[doc.nodes.len - 1];
    if (last.parent != 0 or last.item_id != item or last.value != .string or last.value.string.len > 2200 or instance == 0) return .none;
    const units = try a.alloc(u16, last.value.string.len / 2);
    defer a.free(units);
    @memcpy(std.mem.sliceAsBytes(units), last.value.string);
    const raw = std.unicode.utf16LeToUtf8Alloc(a, units) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return .none,
    };
    defer a.free(raw);
    var buf: [32]u8 = undefined;
    const prefix = std.fmt.bufPrint(&buf, magic ++ "{d}:", .{instance}) catch return .none;
    if (!std.mem.startsWith(u8, raw, prefix)) return .none;
    const value = raw[prefix.len..];
    if (kind == id("%xrf")) {
        inline for (.{ "xref:", "xref-first:", "xref-prop:" }, .{ .after_command, .first, .after_prop }) |key, position| {
            if (src.eq(value, key ++ "0") or src.eq(value, key ++ "1"))
                return .{ .fixed = .{ .value = value[key.len] == '1', .position = position } };
        }
    } else if (kind == click.id) {
        if (std.mem.startsWith(u8, value, "id:")) {
            const number = std.fmt.parseInt(u32, value[3..], 10) catch return .none;
            if (number != 0 and number >> 24 != '%') return .{ .local = number };
        }
        inline for (.{ "tag:", "tag0:" }) |key| {
            if (std.mem.startsWith(u8, value, key) and safeTag(value[key.len..])) {
                // Borrow the UTF-16 value after the ASCII header, for Out.text.
                return .{ .tag = .{ .text = last.value.string[(prefix.len + key.len) * 2 ..], .empty_attribute = key.len == 5 } };
            }
        }
    }
    return .none;
}
