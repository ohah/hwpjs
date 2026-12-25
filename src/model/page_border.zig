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
    background: union(enum) { keep, none, color: u32 } = .keep,
    basis: Basis = .page,
    offsets: Offsets,
    /// The border around the text area goes around the header or the footer too.
    header: bool = false,
    footer: bool = false,
    fill_area: FillArea = .paper,
    pages: Pages = .all,

    /// The change to the resource that the section names. Without one, a new resource takes
    /// nothing over from the one that it is copied from.
    pub fn patch(self: Values, named: bool) p.Patch {
        var edges = self.edges;
        if (!named) for (&edges) |*edge| {
            edge.* = edge.* orelse none;
        };
        return .{ .border = .{ .edges = edges }, .background = switch (self.background) {
            .keep => if (named) null else .none,
            .none => .none,
            .color => |color| .{ .solid = .{ .color = color } },
        } };
    }
};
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
    try p.validate(value.patch(true));
}
