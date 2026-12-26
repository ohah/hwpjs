//! The border and the background of the pages of a section, as both formats keep them.
const std = @import("std");
const p = @import("border_fill_patch.zig");

/// Where the distances of the border are measured from: outwards from the text area of the page,
/// or inwards from the edges of the paper.
pub const Basis = enum { page, paper };
pub const FillArea = enum { paper, page, border };
/// A section only sets its first page apart.
pub const Pages = enum { all, not_first, first_only };
const none: p.Edge = .{ .style = .NONE, .width_hundredth_mm = 10, .color = 0 };
/// HWPUNIT.
pub const Offsets = struct { left: u16, right: u16, top: u16, bottom: u16 };

pub const Values = struct {
    /// Left, right, top and bottom. A line that is left out stays as it is.
    edges: [4]?p.Edge = @splat(null),
    background: union(enum) { keep, none, color: u32, hatch: p.Pattern, linear: p.Linear } = .keep,
    basis: Basis = .page,
    offsets: Offsets,
    /// The border around the text area goes around the header or the footer too.
    header: bool = false,
    footer: bool = false,
    fill_area: FillArea = .paper,
    pages: Pages = .all,
    image: ImageChange = .keep,

    /// The change to the resource that the section names. Without one, a new resource takes
    /// nothing over from the one that it is copied from.
    pub fn fill(self: Values, named: bool, now: Present) !Fill {
        var edges = self.edges;
        if (!named) for (&edges) |*edge| {
            edge.* = edge.* orelse none;
        };
        const picture: Picture = switch (self.image) {
            .keep => if (now.picture) .kept else .none,
            .none => .none,
            .mode => if (now.picture) .kept else return error.MissingBackgroundImage,
            .file => .new,
        };
        const removes = self.image == .none and now.picture;
        if (self.background == .keep and (self.image == .keep or self.image == .none) and !removes)
            return .{ .patch = .{ .border = .{ .edges = edges }, .background = if (named) null else .none }, .picture = .as_it_is };
        const background: p.Background = switch (self.background) {
            .keep => if (now.color) |color| .{ .solid = .{ .color = color } } else .none,
            .none => .none,
            .color => |color| .{ .solid = .{ .color = color } },
            .hatch => |value| .{ .hatch = value },
            .linear => |value| .{ .linear = value },
        };
        return .{ .patch = .{ .border = .{ .edges = edges }, .background = background }, .picture = picture };
    }
};
/// What the pages have now: whether a picture, and which color is there or around it.
pub const Present = struct { picture: bool = false, color: ?u32 = null };
pub const Picture = enum { as_it_is, none, kept, new };
/// The new fill without its picture, which each format adds in its own way.
pub const Fill = struct {
    patch: p.Patch,
    picture: Picture,

    pub fn has(self: Fill) bool {
        return p.has(self.patch) or self.picture == .kept or self.picture == .new;
    }
};
/// What becomes of the picture behind the pages.
pub const ImageChange = union(enum) {
    keep,
    none,
    /// The present picture lies in another way.
    mode: ImageMode,
    /// A PNG or JPEG file in base64.
    file: struct { mode: ImageMode = .TOTAL, data: []const u8 },

    /// The change to a fill that has nothing else, such as that of a cell. A new picture takes the
    /// place of the color.
    pub fn alone(self: ImageChange) Values {
        return .{ .background = if (self == .file) .none else .keep, .offsets = .{ .left = 0, .right = 0, .top = 0, .bottom = 0 }, .image = self };
    }

    pub fn way(self: ImageChange) ?ImageMode {
        return switch (self) {
            .keep, .none => null,
            .mode => |mode| mode,
            .file => |file| file.mode,
        };
    }
};

/// The bytes of the file. The caller owns them.
pub fn decodeFile(a: std.mem.Allocator, text: []const u8) ![]u8 {
    const decoder = std.base64.standard.Decoder;
    const size = decoder.calcSizeForSlice(text) catch return error.InvalidBackgroundImage;
    if (size == 0 or size > @import("../image/picture_input.zig").max_image_bytes) return error.LimitExceeded;
    const bytes = try a.alloc(u8, size);
    errdefer a.free(bytes);
    decoder.decode(bytes, text) catch return error.InvalidBackgroundImage;
    return bytes;
}
/// How a picture lies in its area, in the order of the numbers in HWP5.
pub const ImageMode = enum(u8) { TILE, TILE_HORZ_TOP, TILE_HORZ_BOTTOM, TILE_VERT_LEFT, TILE_VERT_RIGHT, TOTAL, CENTER, CENTER_TOP, CENTER_BOTTOM, LEFT_CENTER, LEFT_TOP, LEFT_BOTTOM, RIGHT_CENTER, RIGHT_TOP, RIGHT_BOTTOM, ZOOM };
/// The picture of a background. Its bytes are read on their own.
pub const Image = struct {
    mode: ImageMode,
    /// The number of the data in HWP5.
    data: u32 = 0,
    brightness: i64 = 0,
    contrast: i64 = 0,
    gray: bool = false,
    /// The color around the picture.
    color: ?u32 = null,
};
pub const Observed = struct {
    section: usize,
    /// A section without a resource has neither lines nor a background.
    edges: [4]p.EdgeValue = @splat(.{ .style = .NONE }),
    background: ?p.Background = .none,
    image: ?Image = null,
    basis: Basis,
    offsets: [4]i32,
    header: bool,
    footer: bool,
    fill_area: FillArea,
    border_pages: Pages,
    fill_pages: Pages,
};

pub fn validate(value: Values) !void {
    for (value.edges) |edge| if (edge) |line| if (line.style) |style| try p.requireDrawn(style);
    inline for (.{ "left", "right", "top", "bottom" }) |side| if (@field(value.offsets, side) > std.math.maxInt(i16)) return error.InvalidPageBorderOffset;
    try p.validate((try value.fill(true, .{ .picture = true })).patch);
}
