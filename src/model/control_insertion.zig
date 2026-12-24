//! Values shared by both formats when a drawing, a header or a footer is created.
//! Ownership, ids and history belong to each format.
const std = @import("std");

pub const Kind = enum {
    rectangle,
    ellipse,
    line,
    textbox,
    header,
    footer,

    pub fn drawing(self: Kind) bool {
        return switch (self) {
            .rectangle, .ellipse, .line, .textbox => true,
            .header, .footer => false,
        };
    }
    /// These controls own a paragraph that takes the caret.
    pub fn text(self: Kind) bool {
        return switch (self) {
            .textbox, .header, .footer => true,
            .rectangle, .ellipse, .line => false,
        };
    }
    /// Local and English name of the style Hancom Office gives the new text.
    /// A document without it uses its first paragraph style.
    pub fn styleNames(self: Kind) [2][]const u8 {
        return switch (self) {
            .header, .footer => .{ "머리말", "Header" },
            else => .{ "바탕글", "Normal" },
        };
    }
};

/// HWPUNIT. A floating drawing measures x and y from the paper corner.
pub const Box = struct {
    width: u32,
    height: u32,
    x: i32 = 0,
    y: i32 = 0,
    /// The drawing stands in the text line and x and y stay zero.
    in_line: bool = false,
    /// A line from the lower left to the upper right.
    rising: bool = false,
};
/// The text area of a header or footer, and the pages that show it.
pub const Area = struct {
    width: u32,
    height: u32,
    pages: enum { both, even, odd } = .both,
};
/// Without them the text takes the paragraph and character shape of its style.
pub const Resources = struct { paragraph: u32, character: u32, style: u32 };
pub const Values = struct {
    kind: Kind,
    box: ?Box = null,
    area: ?Area = null,
    resources: ?Resources = null,
};

/// Hancom Office keeps a level or upright line as a 100 by 100 diagonal and
/// scales one side to nothing. Every other drawing is stored at its own size.
pub fn stored(box: Box) struct { width: u32, height: u32, scale: [2]f64 } {
    if (box.width != 0 and box.height != 0) return .{ .width = box.width, .height = box.height, .scale = .{ 1, 1 } };
    return .{ .width = 100, .height = 100, .scale = .{ @as(f64, @floatFromInt(box.width)) / 100, @as(f64, @floatFromInt(box.height)) / 100 } };
}

pub const line_width = 33;
pub const text_margin = 283;
const max_size = std.math.maxInt(i32);

pub fn validate(value: Values) !void {
    if (value.kind.drawing() != (value.box != null) or value.kind.drawing() == (value.area != null)) return error.InvalidControlInsertRequest;
    if (value.resources != null and !value.kind.text()) return error.InvalidControlInsertRequest;
    if (value.box) |box| {
        if (box.width > max_size or box.height > max_size) return error.InvalidControlInsertSize;
        // A horizontal or vertical line has one empty side.
        if (value.kind == .line) {
            if (box.width == 0 and box.height == 0) return error.InvalidControlInsertSize;
        } else if (box.width == 0 or box.height == 0) return error.InvalidControlInsertSize;
        if (box.rising and value.kind != .line) return error.InvalidControlInsertRequest;
        if (box.in_line and (box.x != 0 or box.y != 0)) return error.InvalidControlInsertRequest;
    }
    if (value.area) |area| {
        if (area.width == 0 or area.height == 0 or area.width > max_size or area.height > max_size) return error.InvalidControlInsertSize;
    }
}

test "control insertion values keep each kind to its own fields" {
    const t = std.testing;
    const box: Box = .{ .width = 100, .height = 200, .x = -3, .y = 4 };
    const area: Area = .{ .width = 100, .height = 200 };
    const resources: Resources = .{ .paragraph = 0, .character = 0, .style = 0 };
    try validate(.{ .kind = .rectangle, .box = box });
    try validate(.{ .kind = .textbox, .box = box, .resources = resources });
    try validate(.{ .kind = .textbox, .box = box });
    try validate(.{ .kind = .header, .area = area, .resources = resources });
    try validate(.{ .kind = .line, .box = .{ .width = 0, .height = 5, .rising = true } });
    const bad = [_]Values{
        .{ .kind = .rectangle },
        .{ .kind = .rectangle, .box = box, .resources = resources },
        .{ .kind = .rectangle, .box = box, .area = area },
        .{ .kind = .rectangle, .box = .{ .width = 1, .height = 1, .rising = true } },
        .{ .kind = .ellipse, .box = .{ .width = 1, .height = 1, .x = 1, .in_line = true } },
        .{ .kind = .textbox, .area = area },
        .{ .kind = .footer, .box = box, .resources = resources },
        .{ .kind = .footer },
    };
    for (bad) |value| try t.expectError(error.InvalidControlInsertRequest, validate(value));
    const sizes = [_]Values{
        .{ .kind = .line, .box = .{ .width = 0, .height = 0 } },
        .{ .kind = .ellipse, .box = .{ .width = 0, .height = 5 } },
        .{ .kind = .rectangle, .box = .{ .width = 0x80000000, .height = 5 } },
        .{ .kind = .header, .area = .{ .width = 5, .height = 0 }, .resources = resources },
    };
    for (sizes) |value| try t.expectError(error.InvalidControlInsertSize, validate(value));
}
