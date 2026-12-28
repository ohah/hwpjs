//! 테두리와 도형이 함께 쓰는 채우기.
const Out = @import("xml_out.zig").Out;
const names = @import("names.zig");
const Fill = @import("../hwp5/docinfo/fill.zig");
const Alpha = @import("../hwp5/docinfo/fill_alpha.zig").Alpha;
const Reader = @import("../binary/reader.zig").Reader;
const Losses = @import("losses.zig").Losses;

/// 채우기 종류마다 한 바이트인 투명도. 옛 레코드에는 없다.
pub fn trailingAlpha(fill: Fill.Fill) ?Alpha {
    const known = switch (fill.data) {
        .known => |value| value,
        .unknown => return null,
    };
    var reader: Reader = .{ .bytes = known.extra };
    return Alpha.read(&reader, fill.flags) catch null;
}

pub fn write(out: *Out, fill: Fill.Fill, alpha: ?Alpha, losses: *Losses) !void {
    const known = switch (fill.data) {
        .known => |value| value,
        .unknown => return,
    };
    if (known.pattern == null and known.gradient == null and known.image == null) return;
    try out.raw("<hc:fillBrush>");
    if (known.pattern) |pattern| {
        try out.raw("<hc:winBrush faceColor=\"");
        try out.color(pattern.background);
        try out.raw("\" hatchColor=\"");
        try out.color(pattern.foreground);
        try out.raw("\"");
        if (pattern.kind >= 0 and pattern.kind < names.hatches.len) try out.print(" hatchStyle=\"{s}\"", .{names.hatches[@intCast(pattern.kind)]});
        try out.print(" alpha=\"{d}\"/>", .{if (alpha) |value| value.pattern orelse 0 else 0});
    }
    if (known.gradient) |gradient| {
        if (gradient.positions.len != 0) try losses.add(.gradient_position);
        try out.print("<hc:gradation type=\"{s}\" angle=\"{d}\" centerX=\"{d}\" centerY=\"{d}\" step=\"{d}\" colorNum=\"{d}\" stepCenter=\"{d}\" alpha=\"{d}\">", .{
            names.at(&names.gradients, gradient.kind), gradient.angle,                                    gradient.center_x, gradient.center_y, gradient.blur, gradient.count(),
            known.blurCenter() orelse 50,              if (alpha) |value| value.gradient orelse 0 else 0,
        });
        for (0..gradient.count()) |index| {
            try out.raw("<hc:color value=\"");
            try out.color(gradient.color(index).?);
            try out.raw("\"/>");
        }
        try out.raw("</hc:gradation>");
    }
    if (known.image) |image| {
        try out.print("<hc:imgBrush mode=\"{s}\">", .{names.at(&names.picture_modes, image.mode)});
        try picture(out, image.picture, if (alpha) |value| value.image orelse 0 else 0);
        try out.raw("</hc:imgBrush>");
    }
    try out.raw("</hc:fillBrush>");
}

pub fn picture(out: *Out, value: Fill.Picture, alpha: u8) !void {
    try out.raw("<hc:img binaryItemIDRef=\"");
    if (value.bin_data_id != 0) try out.print("image{d}", .{value.bin_data_id});
    try out.print("\" bright=\"{d}\" contrast=\"{d}\" effect=\"{s}\" alpha=\"{d}\"/>", .{
        value.brightness, value.contrast, names.at(&names.picture_effects, value.effect), alpha,
    });
}
