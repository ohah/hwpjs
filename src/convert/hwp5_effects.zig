//! Picture effects precede the dimensions and alpha byte. Build the block
//! separately so a malformed effect cannot shift subsequent fields.
const std = @import("std");
const src = @import("hwp5_source.zig");
const N = src.Node;
const S = src.Str;
const B = src.Buffer;
const effects = @import("effects.zig");

fn real(b: *B, n: *const N, key: S) !void {
    const v = std.fmt.parseFloat(f32, n.value(key, "")) catch return error.InvalidEffect;
    if (!std.math.isFinite(v)) return error.InvalidEffect;
    try b.long(@bitCast(v));
}
fn choice(b: *B, n: *const N, key: S, names: []const S) !void {
    const code = n.index(key, names, 0xffffffff);
    if (code >= names.len) return error.InvalidEffect;
    try b.long(code);
}
fn rotation(b: *B, n: *const N) !void {
    const value = n.int(u32, "rotationStyle", 2);
    if (value > 1) return error.InvalidEffect;
    try b.long(value);
}
fn transform(b: *B, n: *const N) !void {
    for ([_]S{ "skew", "scale" }) |key| {
        if (n.count(key) != 1) return error.InvalidEffect;
        try real(b, n.get(key), "x");
        try real(b, n.get(key), "y");
    }
}
fn color(b: *B, n: *const N) !void {
    const c = n.get("effectsColor");
    if (n.count("effectsColor") != 1 or !src.eq(c.value("type", ""), "RGB") or c.count("rgb") != 1) return error.InvalidEffect;
    try b.long(0);
    for ([_]S{ "r", "g", "b" }) |key| try b.put(u8, std.fmt.parseInt(u8, c.get("rgb").value(key, ""), 10) catch return error.InvalidEffect);
    try b.put(u8, 0);
    try b.long(@intCast(c.count("effect")));
    var next = c.child;
    while (next) |item| : (next = item.next) {
        if (item.is("rgb")) continue;
        if (!item.is("effect")) return error.InvalidEffect;
        try choice(b, item, "type", &effects.adjustments);
        try real(b, item, "value");
    }
}
fn block(b: *B, n: *const N) !void {
    const kinds = [_]S{ "shadow", "glow", "softEdge", "reflection" };
    var mask: u32 = 0;
    var next = n.child;
    while (next) |item| : (next = item.next) {
        const i = for (kinds, 0..) |key, i| {
            if (item.is(key)) break i;
        } else return error.InvalidEffect;
        const bit = @as(u32, 1) << @intCast(i);
        if (mask & bit != 0) return error.InvalidEffect;
        mask |= bit;
    }
    try b.long(mask);
    if (n.find("shadow")) |v| {
        try choice(b, v, "style", &.{ "OUTSIDE", "INSIDE" });
        for ([_]S{ "alpha", "radius", "direction", "distance" }) |key| try real(b, v, key);
        try choice(b, v, "alignStyle", &effects.places);
        try transform(b, v);
        try rotation(b, v);
        try color(b, v);
    }
    if (n.find("glow")) |v| {
        try real(b, v, "alpha");
        try real(b, v, "radius");
        try color(b, v);
    }
    if (n.find("softEdge")) |v| try real(b, v, "radius");
    if (n.find("reflection")) |v| {
        try choice(b, v, "alignStyle", &effects.places);
        for ([_]S{ "radius", "direction", "distance" }) |key| try real(b, v, key);
        try transform(b, v);
        try rotation(b, v);
        for ([_]S{ "start", "end" }) |key| {
            try real(b, v.get("alpha"), key);
            try real(b, v.get("pos"), key);
        }
        try real(b, v, "fadeDirection");
    }
}
pub fn write(out: *B, n: *const N, losses: *@import("losses.zig").Losses) !void {
    if (n.child == null) return out.long(0);
    var b = B{ .a = out.a };
    block(&b, n) catch |err| {
        if (err != error.InvalidEffect) return err;
        try losses.add(.picture_effect);
        return out.long(0);
    };
    try out.add(b.bytes());
}
