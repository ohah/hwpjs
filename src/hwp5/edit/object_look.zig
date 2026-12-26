//! The light of a picture and the shadow of a shape.
const std = @import("std");
const model = @import("../../model/section_rewrite.zig");
const rewrite = @import("section_rewrite.zig");
const Tag = rewrite.Tag;
const put = rewrite.put;

fn component(s: *const rewrite.Sheet, control: usize) !usize {
    if (try rewrite.get(u32, s.payload(control), 0) != @import("../body/control_rules.zig").drawing_id) return error.UnsupportedObjectLook;
    return s.child(control, Tag.component) orelse error.UnsupportedObjectLook;
}
pub fn picture(s: *rewrite.Sheet, request: model.Request) !void {
    const record = s.child(try component(s, request.node), @import("../body/shape_picture.zig").tag) orelse return error.UnsupportedObjectLook;
    const bytes = try s.own(record);
    // After the border, the corners, the crop and the margins.
    const at = 12 + 32 + 16 + 8;
    if (bytes.len < at + 5) return error.UnsupportedObjectStructure;
    bytes[at] = @bitCast(@as(i8, @intCast(request.y)));
    bytes[at + 1] = @bitCast(@as(i8, @intCast(request.x)));
    bytes[at + 2] = @intCast(request.value);
}
/// The size stays for the mouse. The format has room for this next to a paragraph only.
pub fn fixSize(s: *rewrite.Sheet, request: model.Request) !void {
    const common = try s.own(request.node);
    if (!@import("../body/object_common.zig").supports(try rewrite.get(u32, common, 0))) return error.UnsupportedObjectLook;
    const flags = try rewrite.get(u32, common, rewrite.Common.flags);
    if ((flags >> 3) & 3 != 2) return error.UnsupportedObjectSizeProtection;
    put(u32, common, rewrite.Common.flags, if (request.value == 0) flags & ~@as(u32, 1 << 20) else flags | 1 << 20);
}
pub fn shadow(s: *rewrite.Sheet, request: model.Request) !void {
    const node = try component(s, request.node);
    const bytes = try s.own(node);
    const shape = try @import("../body/shape_component.zig").Component.parse(bytes, .double_id);
    switch (shape.id) {
        0x24726563, 0x24656c6c, 0x246c696e, 0x24706f6c, 0x24617263, 0x24637572 => {},
        else => return error.UnsupportedObjectLook,
    }
    const style = try @import("../body/drawing_style.zig").Style.parseWithTail(shape.extra, .observed13, .alpha_shadow);
    const extra = switch (style.tail) {
        .known => |known| known.extra,
        else => return error.UnsupportedObjectLook,
    };
    const at = bytes.len - extra.len - 16;
    put(u32, bytes, at, @intCast(request.value));
    put(u32, bytes, at + 4, @byteSwap(request.color) >> 8);
    put(i32, bytes, at + 8, request.x);
    put(i32, bytes, at + 12, request.y);
}
