//! New drawing, header and footer fragments. Attribute order and fixed values
//! follow files saved by Hancom Office; no template bytes are kept.
const std = @import("std");
const values = @import("../model/control_insertion.zig");
const uri = @import("document_xml.zig").paragraph_uri;
const core_uri = "http://www.hancom.co.kr/hwpml/2011/core";

pub const Identity = struct { object: u32, instance: u32, paragraph: u32, z_order: u32 };

pub fn create(a: std.mem.Allocator, value: values.Values, id: Identity, limit: usize) ![]u8 {
    try values.validate(value);
    if (value.kind.text() and value.resources == null) return error.MissingControlInsertStyle;
    if (id.object == 0 or id.instance == 0 or (value.kind.text() and id.paragraph == 0)) return error.InvalidControlInsertIdentity;
    var out: std.Io.Writer.Allocating = .init(a);
    defer out.deinit();
    const w = &out.writer;
    // The writer only fails when its buffer cannot grow.
    (if (value.kind.drawing()) drawing(w, value, id) else pageArea(w, value, id)) catch return error.OutOfMemory;
    if (out.written().len > limit) return error.LimitExceeded;
    return out.toOwnedSlice();
}

fn paragraph(w: *std.Io.Writer, id: u32, resources: values.Resources) !void {
    try w.print("<hp:p id=\"{d}\" paraPrIDRef=\"{d}\" styleIDRef=\"{d}\" pageBreak=\"0\" columnBreak=\"0\" merged=\"0\"><hp:run charPrIDRef=\"{d}\"><hp:t></hp:t></hp:run></hp:p>", .{ id, resources.paragraph, resources.style, resources.character });
}

fn pageArea(w: *std.Io.Writer, value: values.Values, id: Identity) !void {
    const area = value.area.?;
    const tag = @tagName(value.kind);
    const pages = switch (area.pages) {
        .both => "BOTH",
        .even => "EVEN",
        .odd => "ODD",
    };
    try w.print("<hp:ctrl xmlns:hp=\"{s}\"><hp:{s} id=\"{d}\" applyPageType=\"{s}\"><hp:subList id=\"\" textDirection=\"HORIZONTAL\" lineWrap=\"BREAK\" vertAlign=\"{s}\" linkListIDRef=\"0\" linkListNextIDRef=\"0\" textWidth=\"{d}\" textHeight=\"{d}\" hasTextRef=\"0\" hasNumRef=\"0\">", .{ uri, tag, id.object, pages, if (value.kind == .header) "TOP" else "BOTTOM", area.width, area.height });
    try paragraph(w, id.paragraph, value.resources.?);
    try w.print("</hp:subList></hp:{s}></hp:ctrl>", .{tag});
}

fn drawing(w: *std.Io.Writer, value: values.Values, id: Identity) !void {
    const box = value.box.?;
    const tag = switch (value.kind) {
        .rectangle, .textbox => "rect",
        .ellipse => "ellipse",
        .line => "line",
        else => unreachable,
    };
    try w.print("<hp:{s} xmlns:hp=\"{s}\" xmlns:hc=\"{s}\" id=\"{d}\" zOrder=\"{d}\" numberingType=\"PICTURE\" textWrap=\"{s}\" textFlow=\"BOTH_SIDES\" lock=\"0\" dropcapstyle=\"None\" href=\"\" groupLevel=\"0\" instid=\"{d}\"", .{ tag, uri, core_uri, id.object, id.z_order, if (box.in_line) "SQUARE" else "IN_FRONT_OF_TEXT", id.instance });
    try w.writeAll(switch (value.kind) {
        .rectangle, .textbox => " ratio=\"0\">",
        .ellipse => " intervalDirty=\"0\" hasArcPr=\"0\" arcType=\"NORMAL\">",
        .line => " isReverseHV=\"0\">",
        else => unreachable,
    });
    const stored = values.stored(box);
    const scaled = stored.scale[0] != 1 or stored.scale[1] != 1;
    // An unscaled drawing has no current size of its own.
    try w.print("<hp:offset x=\"0\" y=\"0\"/><hp:orgSz width=\"{d}\" height=\"{d}\"/><hp:curSz width=\"{d}\" height=\"{d}\"/><hp:flip horizontal=\"0\" vertical=\"0\"/><hp:rotationInfo angle=\"0\" centerX=\"{d}\" centerY=\"{d}\" rotateimage=\"1\"/><hp:renderingInfo>", .{ stored.width, stored.height, if (scaled) box.width else 0, if (scaled) box.height else 0, box.width / 2, box.height / 2 });
    for ([_][]const u8{ "transMatrix", "scaMatrix", "rotMatrix" }, [_][2]f64{ .{ 1, 1 }, stored.scale, .{ 1, 1 } }) |name, scale| {
        try w.print("<hc:{s} e1=\"{d}\" e2=\"0\" e3=\"0\" e4=\"0\" e5=\"{d}\" e6=\"0\"/>", .{ name, scale[0], scale[1] });
    }
    try w.print("</hp:renderingInfo><hp:lineShape color=\"#000000\" width=\"{d}\" style=\"SOLID\" endCap=\"FLAT\" headStyle=\"NORMAL\" tailStyle=\"NORMAL\" headfill=\"1\" tailfill=\"1\" headSz=\"MEDIUM_MEDIUM\" tailSz=\"MEDIUM_MEDIUM\" outlineStyle=\"NORMAL\" alpha=\"0\"/>", .{values.line_width});
    if (value.kind != .line) try w.writeAll("<hc:fillBrush><hc:winBrush faceColor=\"#FFFFFF\" hatchColor=\"#000000\" alpha=\"0\"/></hc:fillBrush>");
    try w.writeAll("<hp:shadow type=\"NONE\" color=\"#000000\" offsetX=\"0\" offsetY=\"0\" alpha=\"0\"/>");
    if (value.kind == .textbox) {
        try w.print("<hp:drawText lastWidth=\"{d}\" name=\"\" editable=\"0\"><hp:subList id=\"\" textDirection=\"HORIZONTAL\" lineWrap=\"BREAK\" vertAlign=\"CENTER\" linkListIDRef=\"0\" linkListNextIDRef=\"0\" textWidth=\"0\" textHeight=\"0\" hasTextRef=\"0\" hasNumRef=\"0\">", .{box.width});
        try paragraph(w, id.paragraph, value.resources.?);
        try w.print("</hp:subList><hp:textMargin left=\"{0d}\" right=\"{0d}\" top=\"{0d}\" bottom=\"{0d}\"/></hp:drawText>", .{values.text_margin});
    }
    const width = stored.width;
    const height = stored.height;
    switch (value.kind) {
        .rectangle, .textbox => for ([_][2]u32{ .{ 0, 0 }, .{ width, 0 }, .{ width, height }, .{ 0, height } }, 0..) |point, i| {
            try w.print("<hc:pt{d} x=\"{d}\" y=\"{d}\"/>", .{ i, point[0], point[1] });
        },
        .ellipse => for ([_][]const u8{ "center", "ax1", "ax2", "start1", "end1", "start2", "end2" }, [_][2]u32{ .{ width / 2, height / 2 }, .{ width / 2, 0 }, .{ width, height / 2 }, .{ 0, 0 }, .{ 0, 0 }, .{ 0, 0 }, .{ 0, 0 } }) |name, point| {
            try w.print("<hc:{s} x=\"{d}\" y=\"{d}\"/>", .{ name, point[0], point[1] });
        },
        .line => try w.print("<hc:startPt x=\"0\" y=\"{d}\"/><hc:endPt x=\"{d}\" y=\"{d}\"/>", .{ if (box.rising) height else 0, width, if (box.rising) 0 else height }),
        else => unreachable,
    }
    try w.print("<hp:sz width=\"{d}\" widthRelTo=\"ABSOLUTE\" height=\"{d}\" heightRelTo=\"ABSOLUTE\" protect=\"0\"/>", .{ box.width, box.height });
    if (box.in_line) {
        try w.writeAll("<hp:pos treatAsChar=\"1\" affectLSpacing=\"0\" flowWithText=\"1\" allowOverlap=\"0\" holdAnchorAndSO=\"0\" vertRelTo=\"PARA\" horzRelTo=\"PARA\" vertAlign=\"TOP\" horzAlign=\"LEFT\" vertOffset=\"0\" horzOffset=\"0\"/>");
    } else {
        try w.print("<hp:pos treatAsChar=\"0\" affectLSpacing=\"0\" flowWithText=\"0\" allowOverlap=\"1\" holdAnchorAndSO=\"0\" vertRelTo=\"PAPER\" horzRelTo=\"PAPER\" vertAlign=\"TOP\" horzAlign=\"LEFT\" vertOffset=\"{d}\" horzOffset=\"{d}\"/>", .{ box.y, box.x });
    }
    try w.print("<hp:outMargin left=\"0\" right=\"0\" top=\"0\" bottom=\"0\"/></hp:{s}>", .{tag});
}
