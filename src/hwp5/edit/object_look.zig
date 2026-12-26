//! The light of a picture and the shadow of a shape.
const std = @import("std");
const model = @import("../../model/section_rewrite.zig");
const rewrite = @import("section_rewrite.zig");
const Tag = rewrite.Tag;
const put = rewrite.put;

/// The object itself or one inside a group.
fn component(s: *const rewrite.Sheet, request: model.Request) !usize {
    const control = request.node;
    if (request.inside) |node| return node;
    if (try rewrite.get(u32, s.payload(control), 0) != @import("../body/control_rules.zig").drawing_id) return error.UnsupportedObjectLook;
    return s.child(control, Tag.component) orelse error.UnsupportedObjectLook;
}
pub fn picture(s: *rewrite.Sheet, request: model.Request) !void {
    const record = s.child(try component(s, request), @import("../body/shape_picture.zig").tag) orelse return error.UnsupportedObjectLook;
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
const Look = struct { node: usize, bytes: []u8, extra: usize, style: @import("../body/drawing_style.zig").Style, rest: []const u8 };
/// The line, the fill and the shadow of a shape. `rest` follows the shadow.
fn look(s: *rewrite.Sheet, request: model.Request) !Look {
    const node = try component(s, request);
    const bytes = try s.own(node);
    const shape = try @import("../body/shape_component.zig").Component.parse(bytes, if (request.inside == null) .double_id else .single_id);
    switch (shape.id) {
        0x24726563, 0x24656c6c, 0x246c696e, 0x24706f6c, 0x24617263, 0x24637572 => {},
        else => return error.UnsupportedObjectLook,
    }
    const style = try @import("../body/drawing_style.zig").Style.parseWithTail(shape.extra, .observed13, .alpha_shadow);
    return .{ .node = node, .bytes = bytes, .extra = bytes.len - shape.extra.len, .style = style, .rest = switch (style.tail) {
        .known => |known| known.extra,
        else => return error.UnsupportedObjectLook,
    } };
}
fn bgr(color: u32) u32 {
    return @byteSwap(color) >> 8;
}
pub fn line(s: *rewrite.Sheet, request: model.Request) !void {
    const own = try look(s, request);
    // The format counts dashes before dots.
    const style = ([_]u32{ 0, 1, 3, 2, 4, 5 })[@intCast(request.value)];
    put(u32, own.bytes, own.extra, bgr(request.color));
    put(u32, own.bytes, own.extra + 4, request.width);
    // A line that was not there has no ends of its own yet.
    const old = try rewrite.get(u32, own.bytes, own.extra + 8);
    const ends: u32 = if (old & 63 == 0 and style != 0) 1 << 6 else old & (15 << 6);
    put(u32, own.bytes, own.extra + 8, old & ~@as(u32, 1023) | ends | style);
}
pub fn fill(s: *rewrite.Sheet, request: model.Request) !void {
    const own = try look(s, request);
    var out: std.ArrayList(u8) = .empty;
    // After the color, the width, the style and the outline of the line.
    try out.appendSlice(s.a, own.bytes[0 .. own.extra + 13]);
    switch (model.fillOf(request.value)) {
        .none => for (0..2) |_| try rewrite.number(s.a, &out, u32, 0),
        .solid => for ([_]u32{ 1, bgr(request.color), 0, std.math.maxInt(u32), 0 }) |value| try rewrite.number(s.a, &out, u32, value),
        .hatch => |style| for ([_]u32{ 1, bgr(request.color), bgr(request.second), @intCast(@import("../../model/border_fill_patch.zig").hwp5Hatch(style)), 0 }) |value| try rewrite.number(s.a, &out, u32, value),
        .gradient => |kind| {
            try rewrite.number(s.a, &out, u32, 4);
            try out.append(s.a, @as(u8, @intFromEnum(kind)) + 1);
            // The end is how much more there is: where the middle of the two colors lies.
            for ([_]u32{ request.width, @intCast(request.x), @intCast(request.y), model.gradient_step, 2, bgr(request.color), bgr(request.second), 1 }) |value| try rewrite.number(s.a, &out, u32, value);
            try out.append(s.a, 50);
        },
    }
    // Every fill ends with how much of it one can see through.
    if (request.value != 0) try out.append(s.a, 0);
    try out.appendSlice(s.a, own.bytes[own.bytes.len - own.rest.len - 16 ..]);
    try s.set(own.node, out.items);
}
pub fn shadow(s: *rewrite.Sheet, request: model.Request) !void {
    const own = try look(s, request);
    const at = own.bytes.len - own.rest.len - 16;
    put(u32, own.bytes, at, @intCast(request.value));
    put(u32, own.bytes, at + 4, bgr(request.color));
    put(i32, own.bytes, at + 8, request.x);
    put(i32, own.bytes, at + 12, request.y);
}
