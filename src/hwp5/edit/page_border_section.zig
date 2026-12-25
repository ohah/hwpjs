//! Reads and writes the border and the background of the pages of a section. A section has three
//! records: for both pages, even pages and odd pages. Hangul draws the first one.
const std = @import("std");
const model = @import("../../model/page_border.zig");
const RGB = @import("../../model/rgb_color.zig");
const border_picture = @import("border_fill_picture.zig");
const Border = @import("../body/page_border.zig").Border;
const Iterator = @import("../record.zig").Iterator;
const Version = @import("../version.zig").Version;
const section_id = @import("../body/control_rules.zig").section_id;

const measured_from_page = 1;
const around_header = 2;
const around_footer = 4;
const fill_area_shift = 3;
// Bits of the section definition: not on its first page, or there only.
const hide_first = .{ .border = 1 << 3, .fill = 1 << 4 };
const only_first = .{ .border = 1 << 8, .fill = 1 << 9 };

/// Offsets of the two payloads in the section.
const Place = struct { section: usize, border: usize, value: Border, flags: u32 };

fn find(raw: []const u8) !Place {
    var it = Iterator.init(raw, .{});
    var section: ?usize = null;
    while (try it.next()) |record| {
        const at = record.offset + record.raw.len - record.payload.len;
        if (section == null and record.tag == 71 and record.payload.len >= 8 and std.mem.readInt(u32, record.payload[0..4], .little) == section_id) section = at;
        if (record.tag == 75) {
            const owner = section orelse return error.MissingPageBorder;
            return .{ .section = owner, .border = at, .value = try Border.parse(record.payload), .flags = std.mem.readInt(u32, raw[owner + 4 ..][0..4], .little) };
        }
    }
    return error.MissingPageBorder;
}

fn pagesOf(flags: u32, hidden: u32, only: u32) model.Pages {
    return if (flags & hidden != 0) .not_first else if (flags & only != 0) .first_only else .all;
}

pub fn read(info: []const u8, raw: []const u8, section: usize) !model.Observed {
    const place = try find(raw);
    const v = place.value;
    var out: model.Observed = .{
        .section = section,
        .basis = if (v.flags & measured_from_page != 0) .page else .paper,
        .offsets = .{ v.left, v.right, v.top, v.bottom },
        .header = v.flags & around_header != 0,
        .footer = v.flags & around_footer != 0,
        .fill_area = std.enums.fromInt(model.FillArea, v.flags >> fill_area_shift & 3) orelse .paper,
        .border_pages = pagesOf(place.flags, hide_first.border, only_first.border),
        .fill_pages = pagesOf(place.flags, hide_first.fill, only_first.fill),
    };
    if (v.border_fill_id == 0) return out;
    const resource = try @import("border_fill_docinfo_patch.zig").resource(info, v.border_fill_id);
    const fill = try @import("border_fill_payload_patch.zig").observe(resource);
    out.edges = fill.edges;
    out.background = fill.background;
    out.image = try image(resource);
    return out;
}

/// The color of a fill, alone or around a picture.
fn present(resource: []const u8) !model.Present {
    const source = try @import("../docinfo/border_fill.zig").BorderFill.parseWithAdditionalPolicy(resource, .observed_absent);
    if (source.fill.data != .known) return .{};
    const fill = source.fill.data.known;
    const color = if (fill.pattern) |pattern| if (pattern.kind == -1 and pattern.background <= 0xffffff) RGB.hwp5(pattern.background) else null else null;
    return .{ .picture = fill.image != null, .color = color };
}

fn image(resource: []const u8) !?model.Image {
    const source = try @import("../docinfo/border_fill.zig").BorderFill.parseWithAdditionalPolicy(resource, .observed_absent);
    if (source.fill.data != .known) return null;
    const fill = source.fill.data.known;
    const found = fill.image orelse return null;
    // The opacity of each part. One that shows through is not drawn yet.
    for (fill.extra) |byte| if (byte != 0) return null;
    if (found.picture.effect > 1) return null;
    const base = if (fill.pattern) |pattern| if (pattern.background <= 0xffffff) RGB.hwp5(pattern.background) else null else null;
    return .{
        // The last number of the format stands for no way at all.
        .mode = if (found.mode < 15) std.enums.fromInt(model.ImageMode, found.mode).? else return null,
        .data = found.picture.bin_data_id,
        .brightness = found.picture.brightness,
        .contrast = found.picture.contrast,
        .gray = found.picture.effect == 1,
        .color = base,
    };
}

/// The section keeps its length. DocInfo is new when it takes another resource.
pub const Written = struct { raw: []u8, docinfo: ?[]u8 };

/// `data` is the number of the file of a new picture, which `info` holds already.
pub fn write(a: std.mem.Allocator, info: []const u8, raw: []const u8, version: Version, value: model.Values, data: ?u16, limit: usize) !Written {
    const place = try find(raw);
    const out = try a.dupe(u8, raw);
    errdefer a.free(out);
    var id = place.value.border_fill_id;
    var docinfo: ?[]u8 = null;
    if ((try value.fill(true, .{ .picture = true })).has()) {
        const docinfo_patch = @import("border_fill_docinfo_patch.zig");
        const old = if (id == 0) null else try docinfo_patch.resource(info, id);
        const fill = try value.fill(id != 0, if (old) |payload| try present(payload) else .{});
        var picture: ?border_picture.Picture = switch (fill.picture) {
            .as_it_is, .none => null,
            .kept => try border_picture.find(old.?),
            .new => .{ .mode = 0, .data = data orelse return error.MissingPageBackgroundImage },
        };
        if (picture) |*next| if (value.image.way()) |mode| {
            // The last number of the format stands for no way at all.
            if (mode == .ZOOM) return error.UnsupportedPageBackgroundImageMode;
            next.mode = @backingInt(mode);
        };
        const result = try docinfo_patch.writeWithPicture(a, info, version, @max(id, 1), fill.patch, picture, limit);
        docinfo = result.bytes;
        id = result.id;
    }
    // Files keep other bits here that nothing explains.
    var flags = place.value.flags & ~@as(u32, 31);
    if (value.basis == .page) flags |= measured_from_page;
    if (value.header) flags |= around_header;
    if (value.footer) flags |= around_footer;
    flags |= @as(u32, @backingInt(value.fill_area)) << fill_area_shift;
    const border = out[place.border..];
    std.mem.writeInt(u32, border[0..4], flags, .little);
    inline for (.{ "left", "right", "top", "bottom" }, 0..) |side, index| std.mem.writeInt(u16, border[4 + index * 2 ..][0..2], @field(value.offsets, side), .little);
    std.mem.writeInt(u16, border[12..14], id, .little);
    const both = hide_first.border | hide_first.fill | only_first.border | only_first.fill;
    const pages: u32 = switch (value.pages) {
        .all => 0,
        .not_first => hide_first.border | hide_first.fill,
        .first_only => only_first.border | only_first.fill,
    };
    std.mem.writeInt(u32, out[place.section + 4 ..][0..4], place.flags & ~@as(u32, both) | pages, .little);
    return .{ .raw = out, .docinfo = docinfo };
}
