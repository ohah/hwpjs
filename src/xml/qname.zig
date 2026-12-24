const View = @import("text.zig").View;
const scalars = @import("scalars.zig");
const chars = @import("characters.zig");
pub const QName = struct { prefix: ?View, local: View };
/// Borrowed QName split. No prefix binding or URI policy belongs here.
pub fn parse(name: View) !QName {
    if (name.encoding == .utf8 and name.raw.len != 0 and @import("name_ascii.zig").run(name.raw) == name.raw.len) return ascii(name);
    var offset: usize = 0;
    var start: usize = 0;
    var prefix: ?View = null;
    var first = true;
    while (try scalars.read(name.raw, offset, name.encoding)) |c| {
        if (c.value == ':') {
            if (first or prefix != null) return error.InvalidXmlQName;
            prefix = .{ .raw = name.raw[0..offset], .encoding = name.encoding };
            start = c.end;
            first = true;
        } else {
            if (if (first) !chars.nameStart(c.value) else !chars.nameContinue(c.value)) return error.InvalidXmlQName;
            first = false;
        }
        offset = c.end;
    }
    if (first) return error.InvalidXmlQName;
    return .{ .prefix = prefix, .local = .{ .raw = name.raw[start..], .encoding = name.encoding } };
}
/// The whole name is made of ASCII name characters; only the colon and the first letters are left.
fn ascii(name: View) !QName {
    const std = @import("std");
    const colon = std.mem.indexOfScalar(u8, name.raw, ':') orelse {
        if (!chars.nameStart(name.raw[0])) return error.InvalidXmlQName;
        return .{ .prefix = null, .local = name };
    };
    const local = name.raw[colon + 1 ..];
    if (colon == 0 or local.len == 0 or std.mem.indexOfScalar(u8, local, ':') != null or
        !chars.nameStart(name.raw[0]) or !chars.nameStart(local[0])) return error.InvalidXmlQName;
    return .{ .prefix = .{ .raw = name.raw[0..colon], .encoding = .utf8 }, .local = .{ .raw = local, .encoding = .utf8 } };
}
pub fn ncname(name: View) !void {
    if ((try parse(name)).prefix != null) return error.InvalidXmlNCName;
}
