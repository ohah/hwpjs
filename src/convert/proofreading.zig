//! The observed sign and delete fields are zero-width. Their token ID is
//! specific, while CTRL_HEADER uses %unk. Require both endpoints and all
//! three copies of the identity (token, command, end) before promoting.
const std = @import("std");
const identity = @import("../hwp5/body/control_identity.zig");
const Properties = @import("../hwp5/body/field_start.zig").Properties;
const id = @import("../hwp5/body/control_rules.zig").id;
const src = @import("hwp5_source.zig");
pub const sign = id("%sig");
pub const deletion = id("%%*d");

pub fn supported(kind: u32) bool {
    return kind == sign or kind == deletion;
}

pub const Mark = struct { kind: u32, order: u32 };

fn orderMatches(kind: u32, n: u32) bool {
    return if (kind == sign) n == 0 else n > 0 and n <= std.math.maxInt(i32);
}

pub fn fromBinary(text: []const u8, kind: u32, properties: []const u8) ?Mark {
    if (kind != id("%unk") or text.len < 32) return null;
    const token = std.mem.readInt(u32, text[2..6], .little);
    if (!supported(token) or std.mem.readInt(u16, text[0..2], .little) != 3 or
        std.mem.readInt(u16, text[14..16], .little) != 3 or !std.mem.allEqual(u8, text[6..14], 0)) return null;
    const role = identity.resolve(token, kind, 3, properties) catch return null;
    if (role != .observed_revision_sign and role != .observed_revision_delete) return null;
    const field = Properties.parse(properties) catch return null;
    const expected: u32 = if (token == deletion) 0x8000 else 0;
    if (field.other != 0 or field.attributes != expected or field.instance_id == 0 or field.extra.len != 4) return null;
    const order = std.mem.readInt(u32, field.extra[0..4], .little);
    if (!orderMatches(token, order)) return null;
    if (std.mem.readInt(u16, text[16..18], .little) != 4 or std.mem.readInt(u16, text[30..32], .little) != 4 or
        std.mem.readInt(u32, text[18..22], .little) != (token & 0xffffff) or
        std.mem.readInt(u32, text[22..26], .little) != 0 or std.mem.readInt(u32, text[26..30], .little) != order) return null;
    return .{ .kind = token, .order = order };
}

pub fn xmlOrder(kind: u32, begin: *const src.Node, end: *const src.Node, command: []const u8) ?u32 {
    if (!supported(kind) or begin.int(u32, "fieldid", 0) != kind or end.int(u32, "fieldid", 0) != kind or
        begin.value("name", "").len != 0 or !src.eq(begin.value("editable", ""), "0") or
        !src.eq(begin.value("dirty", ""), if (kind == deletion) "1" else "0")) return null;
    if (!src.eq(command, if (kind == deletion) "$RevisionDelete;" else "$RevisionSign;1;")) return null;
    const order = std.fmt.parseInt(u32, begin.value("zorder", ""), 10) catch return null;
    return if (orderMatches(kind, order)) order else null;
}
