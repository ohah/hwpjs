//! 그림 효과: 그림자, 네온, 부드러운 가장자리, 반사.
const std = @import("std");
const Out = @import("xml_out.zig").Out;
const names = @import("names.zig");
const Effects = @import("../hwp5/body/picture_effects.zig").Effects;
const Color = @import("../hwp5/body/picture_color.zig").Color;

pub const places = [_][]const u8{ "TOP_LEFT", "TOP", "TOP_RIGHT", "LEFT", "CENTER", "RIGHT", "BOTTOM_LEFT", "BOTTOM", "BOTTOM_RIGHT" };
pub const adjustments = [_][]const u8{
    "ALPHA",    "ALPHA_MOD", "ALPHA_OFF", "RED",     "RED_MOD", "RED_OFF", "GREEN",     "GREEN_MOD", "GREEN_OFF", "BLUE",
    "BLUE_MOD", "BLUE_OFF",  "HUE",       "HUE_MOD", "HUE_OFF", "SAT",     "SAT_MOD",   "SAT_OFF",   "LUM",       "LUM_MOD",
    "LUM_OFF",  "SHADE",     "TINT",      "GRAY",    "COMP",    "GAMMA",   "INV_GAMMA", "INV",
};

fn real(out: *Out, name: []const u8, bits: u32) !void {
    try out.print(" {s}=\"", .{name});
    try out.number(@as(f32, @bitCast(bits)));
    try out.raw("\"");
}
fn pair(out: *Out, element: []const u8, first: []const u8, one: u32, second: []const u8, two: u32) !void {
    try out.print("<hp:{s}", .{element});
    try real(out, first, one);
    try real(out, second, two);
    try out.raw("/>");
}
fn place(index: i32) []const u8 {
    return if (index >= 0) names.at(&places, @intCast(index)) else places[0];
}
fn color(out: *Out, value: Color) !void {
    const rgb = value.value_raw;
    try out.print("<hp:effectsColor type=\"RGB\" schemeIdx=\"-1\" systemIdx=\"-1\" presetIdx=\"-1\"><hp:rgb r=\"{d}\" g=\"{d}\" b=\"{d}\"/>", .{ rgb & 255, rgb >> 8 & 255, rgb >> 16 & 255 });
    for (0..value.effects.count()) |index| {
        const effect = value.effects.get(index).?;
        const kind: usize = @as(u32, @bitCast(effect.kind_raw));
        if (kind >= adjustments.len) continue;
        try out.print("<hp:effect type=\"{s}\"", .{adjustments[kind]});
        try real(out, "value", effect.value_bits);
        try out.raw("/>");
    }
    try out.raw("</hp:effectsColor>");
}

pub fn write(out: *Out, value: Effects) !void {
    if (value.flags == 0) return out.raw("<hp:effects/>");
    try out.raw("<hp:effects>");
    if (value.shadow) |shadow| {
        const row = shadow.properties;
        try out.print("<hp:shadow style=\"{s}\"", .{if (row.style == 1) @as([]const u8, "INSIDE") else @as([]const u8, "OUTSIDE")});
        try real(out, "alpha", row.transparency_bits);
        try real(out, "radius", row.blur_bits);
        try real(out, "direction", row.direction_bits);
        try real(out, "distance", row.distance_bits);
        try out.print(" alignStyle=\"{s}\" rotationStyle=\"{d}\">", .{ place(row.alignment), row.rotate_with_shape });
        try pair(out, "skew", "x", row.skew_x_bits, "y", row.skew_y_bits);
        try pair(out, "scale", "x", row.scale_x_bits, "y", row.scale_y_bits);
        try color(out, shadow.color);
        try out.raw("</hp:shadow>");
    }
    if (value.neon) |neon| {
        try out.raw("<hp:glow");
        try real(out, "alpha", neon.properties.transparency_bits);
        try real(out, "radius", neon.properties.radius_bits);
        try out.raw(">");
        try color(out, neon.color);
        try out.raw("</hp:glow>");
    }
    if (value.soft_edge_radius_bits) |bits| {
        try out.raw("<hp:softEdge");
        try real(out, "radius", bits);
        try out.raw("/>");
    }
    if (value.reflection) |row| {
        try out.print("<hp:reflection alignStyle=\"{s}\"", .{place(row.style)});
        try real(out, "radius", row.radius_bits);
        try real(out, "direction", row.direction_bits);
        try real(out, "distance", row.distance_bits);
        try out.print(" rotationStyle=\"{d}\"", .{row.rotation_style});
        try real(out, "fadeDirection", row.offset_direction_bits);
        try out.raw(">");
        try pair(out, "skew", "x", row.skew_x_bits, "y", row.skew_y_bits);
        try pair(out, "scale", "x", row.scale_x_bits, "y", row.scale_y_bits);
        try pair(out, "alpha", "start", row.start_transparency_bits, "end", row.end_transparency_bits);
        try pair(out, "pos", "start", row.start_position_bits, "end", row.end_position_bits);
        try out.raw("</hp:reflection>");
    }
    try out.raw("</hp:effects>");
}
