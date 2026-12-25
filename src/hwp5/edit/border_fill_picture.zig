//! The picture in the fill of a BORDER_FILL payload. A saved file of 5.0.1.7 has fills with a picture
//! alone and with a color around it; files since 5.0.3.0 end a fill with one opacity for each part.
const std = @import("std");
const model = @import("../../model/page_border.zig");
const resources = @import("border_fill_docinfo_patch.zig");
const BorderFill = @import("../docinfo/border_fill.zig").BorderFill;

pub const Picture = struct { mode: u8, contrast: i8 = 0, brightness: i8 = 0, effect: u8 = 0, data: u16 };
const has_color = 1;
const has_picture = 2;
const borders = 32;

/// The picture that a payload has now, whatever it looks like.
pub fn find(payload: []const u8) !?Picture {
    const source = try BorderFill.parseWithAdditionalPolicy(payload, .observed_absent);
    if (source.fill.data != .known) return null;
    const image = source.fill.data.known.image orelse return null;
    const own = image.picture;
    return .{ .mode = image.mode, .contrast = own.contrast, .brightness = own.brightness, .effect = own.effect, .data = own.bin_data_id };
}

/// The color of a fill, alone or around a picture.
fn present(payload: []const u8) !model.Present {
    const source = try BorderFill.parseWithAdditionalPolicy(payload, .observed_absent);
    if (source.fill.data != .known) return .{};
    const fill = source.fill.data.known;
    const color = if (fill.pattern) |pattern| if (pattern.kind == -1 and pattern.background <= 0xffffff) @import("../../model/rgb_color.zig").hwp5(pattern.background) else null else null;
    return .{ .picture = fill.image != null, .color = color };
}

/// A new resource that takes the rest from the one with this number, or from nothing. `data` is the
/// number of the file of a new picture, which `info` holds already.
pub fn make(a: std.mem.Allocator, info: []const u8, version: @import("../version.zig").Version, id: u32, value: model.Values, data: ?u16, limit: usize) !resources.Result {
    const old = if (id == 0) null else try resources.resource(info, id);
    const fill = try value.fill(id != 0, if (old) |payload| try present(payload) else .{});
    var picture: ?Picture = switch (fill.picture) {
        .as_it_is, .none => null,
        .kept => try find(old.?),
        .new => .{ .mode = 0, .data = data orelse return error.MissingBackgroundImage },
    };
    if (picture) |*next| if (value.image.way()) |mode| {
        // The last number of the format stands for no way at all.
        if (mode == .ZOOM) return error.UnsupportedBackgroundImageMode;
        next.mode = @backingInt(mode);
    };
    return resources.writeWithPicture(a, info, version, @max(id, 1), fill.patch, picture, limit);
}

/// `payload` has no fill or one color.
pub fn add(a: std.mem.Allocator, payload: []const u8, version: @import("../version.zig").Version, picture: Picture) ![]u8 {
    const source = try BorderFill.parseWithAdditionalPolicy(payload, .observed_absent);
    if (source.fill.data != .known or source.fill.flags & ~@as(u32, has_color) != 0) return error.UnsupportedBorderFillPicture;
    var out: [borders + 4 + 12 + 6 + 4 + 2]u8 = undefined;
    @memcpy(out[0..borders], payload[0..borders]);
    std.mem.writeInt(u32, out[borders..][0..4], source.fill.flags | has_picture, .little);
    var at: usize = borders + 4;
    if (source.fill.data.known.pattern != null) {
        @memcpy(out[at..][0..12], payload[at..][0..12]);
        at += 12;
    }
    out[at] = picture.mode;
    out[at + 1] = @bitCast(picture.contrast);
    out[at + 2] = @bitCast(picture.brightness);
    out[at + 3] = picture.effect;
    std.mem.writeInt(u16, out[at + 4 ..][0..2], picture.data, .little);
    at += 6;
    const parts: usize = if (version.raw < 0x05000300) 0 else if (source.fill.data.known.pattern == null) 1 else 2;
    @memset(out[at .. at + 4 + parts], 0);
    return a.dupe(u8, out[0 .. at + 4 + parts]);
}
