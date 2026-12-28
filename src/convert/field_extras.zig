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

pub const Extra = union(enum) {
    none,
    tag: S,
    local: u32,
    fixed: bool,
};

fn safeTag(tag: S) bool {
    const start = "{\"name\":\"#";
    const end = "\"}";
    if (tag.len > 1024 or tag.len <= start.len + end.len or !std.mem.startsWith(u8, tag, start) or !std.mem.endsWith(u8, tag, end)) return false;
    for (tag[start.len .. tag.len - end.len]) |c| if (c < 32 or c == '"' or c == '\\') return false;
    return true;
}

pub fn readTag(node: *const src.Node) Extra {
    const value = node.child orelse return .none;
    if (node.fields.len != 0 or value.element != null or value.next != null or !safeTag(value.text)) return .none;
    return .{ .tag = value.text };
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
        .tag => |tag| try std.fmt.allocPrint(out.a, magic ++ "{d}:tag:{s}", .{ instance, tag }),
        .local => |value| try std.fmt.allocPrint(out.a, magic ++ "{d}:id:{d}", .{ instance, value }),
        .fixed => |value| try std.fmt.allocPrint(out.a, magic ++ "{d}:xref:{d}", .{ instance, @intFromBool(value) }),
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
        if (src.eq(value, "xref:0")) return .{ .fixed = false };
        if (src.eq(value, "xref:1")) return .{ .fixed = true };
    } else if (kind == click.id) {
        if (std.mem.startsWith(u8, value, "id:")) {
            const number = std.fmt.parseInt(u32, value[3..], 10) catch return .none;
            if (number != 0 and number >> 24 != '%') return .{ .local = number };
        } else if (std.mem.startsWith(u8, value, "tag:") and safeTag(value[4..])) {
            // Borrow the UTF-16 value after the ASCII header, for Out.text.
            return .{ .tag = last.value.string[(prefix.len + 4) * 2 ..] };
        }
    }
    return .none;
}
