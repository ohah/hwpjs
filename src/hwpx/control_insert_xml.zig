//! New drawing, header, footer and memo fragments. Attribute order and fixed values
//! follow files saved by Hancom Office; no template bytes are kept.
const std = @import("std");
const values = @import("../model/control_insertion.zig");
const uri = @import("document_xml.zig").paragraph_uri;
const core_uri = "http://www.hancom.co.kr/hwpml/2011/core";

pub const Identity = struct { object: u32, instance: u32, paragraph: u32, z_order: u32 };

pub fn create(a: std.mem.Allocator, value: values.Values, id: Identity, limit: usize) ![]u8 {
    try values.validate(value);
    // These change what is there. A caption has a writer of its own.
    if (value.kind == .columns or value.kind == .page_border or value.kind == .paragraph_style or value.kind == .numbering or value.kind == .cell_picture or value.kind == .tab_stop or value.kind == .caption or value.kind == .document_info or value.kind == .section_settings or value.kind == .section_break) return error.InvalidControlInsertRequest;
    if (value.kind.text() and value.resources == null) return error.MissingControlInsertStyle;
    if (id.object == 0 or id.instance == 0 or (value.kind.text() and id.paragraph == 0)) return error.InvalidControlInsertIdentity;
    var out: std.Io.Writer.Allocating = .init(a);
    defer out.deinit();
    const w = &out.writer;
    // The writer only fails when its buffer cannot grow.
    if (value.memo) |memo| {
        const command = try memo.command(a, id.z_order);
        defer a.free(command);
        const author = try @import("../xml/text_writer.zig").encode(a, memo.author, limit);
        defer a.free(author);
        const command_xml = try @import("../xml/text_writer.zig").encode(a, command, limit);
        defer a.free(command_xml);
        memoBegin(w, value, id, author, command_xml) catch return error.OutOfMemory;
    } else if (value.bookmark) |bookmark| {
        const name = try @import("../xml/attribute_writer.zig").encode(a, bookmark.name, limit);
        defer a.free(name);
        w.print("<hp:ctrl xmlns:hp=\"{s}\"><hp:bookmark name=\"{s}\"/></hp:ctrl>", .{ uri, name }) catch return error.OutOfMemory;
    } else if (value.result_field) |field| {
        const begin = try resultBegin(a, field, id.object, limit);
        defer a.free(begin);
        const text = try @import("../xml/text_writer.zig").encode(a, field.text, limit);
        defer a.free(text);
        const end = try fieldEnd(a, id.object, resultNumber(field));
        defer a.free(end);
        w.print("{s}<hp:t xmlns:hp=\"{s}\">{s}</hp:t>{s}", .{ begin, uri, text, end }) catch return error.OutOfMemory;
    } else if (value.dutmal) |dutmal| {
        const main = try @import("../xml/text_writer.zig").encode(a, dutmal.main, limit);
        defer a.free(main);
        const sub = try @import("../xml/text_writer.zig").encode(a, dutmal.sub, limit);
        defer a.free(sub);
        var names: [2][24]u8 = undefined;
        w.print("<hp:dutmal xmlns:hp=\"{s}\" posType=\"{s}\" szRatio=\"0\" option=\"0\" styleIDRef=\"0\" align=\"{s}\"><hp:mainText>{s}</hp:mainText><hp:subText>{s}</hp:subText></hp:dutmal>", .{ uri, upper(@tagName(dutmal.position), &names[0]), upper(@tagName(dutmal.alignment), &names[1]), main, sub }) catch return error.OutOfMemory;
    } else if (value.overlap) |overlap| {
        const text = try @import("../xml/attribute_writer.zig").encode(a, overlap.text, limit);
        defer a.free(text);
        w.print("<hp:compose xmlns:hp=\"{s}\" circleType=\"{s}\" charSz=\"{d}\" composeType=\"{s}\" charPrCnt=\"{d}\" composeText=\"{s}\">", .{ uri, values.Overlap.frames[overlap.frame], overlap.size, if (overlap.stacked) "OVERLAP" else "SPREAD", values.Overlap.shapes, text }) catch return error.OutOfMemory;
        // No letter has a shape of its own.
        for (0..values.Overlap.shapes) |_| w.writeAll("<hp:charPr prIDRef=\"4294967295\"/>") catch return error.OutOfMemory;
        w.writeAll("</hp:compose>") catch return error.OutOfMemory;
    } else if (value.click_field) |field| {
        const begin = if (value.reference) |reference| try referenceBegin(a, reference, id.object, limit) else try clickBegin(a, field, id.object, limit);
        defer a.free(begin);
        w.writeAll(begin) catch return error.OutOfMemory;
        // The guide stands in the field until someone writes over it.
        if (field.length == 0) {
            const guide = try @import("../xml/text_writer.zig").encode(a, field.guide, limit);
            defer a.free(guide);
            const end = try fieldEnd(a, id.object, if (value.reference != null) cross_reference else click_field);
            defer a.free(end);
            w.print("<hp:t xmlns:hp=\"{s}\">{s}</hp:t>{s}", .{ uri, guide, end }) catch return error.OutOfMemory;
        }
    } else (if (value.page_number) |number| pageNumber(w, number) else if (value.new_number) |new| newNumber(w, new) else if (value.page_hiding) |hiding| pageHiding(w, hiding) else if (value.kind.drawing()) drawing(w, value, id) else pageArea(w, value, id)) catch return error.OutOfMemory;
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

fn pageNumber(w: *std.Io.Writer, value: values.PageNumber) !void {
    var position: [32]u8 = undefined;
    var format: [32]u8 = undefined;
    try w.print("<hp:ctrl xmlns:hp=\"{s}\"><hp:pageNum pos=\"{s}\" formatType=\"{s}\" sideChar=\"{s}\"/></hp:ctrl>", .{ uri, std.ascii.upperString(&position, @tagName(value.position)), std.ascii.upperString(&format, @tagName(value.format)), if (value.dashes) "-" else "" });
}

fn newNumber(w: *std.Io.Writer, value: values.NewNumber) !void {
    try w.print("<hp:ctrl xmlns:hp=\"{s}\"><hp:newNum num=\"{d}\" numType=\"PAGE\"/></hp:ctrl>", .{ uri, value.number });
}

fn pageHiding(w: *std.Io.Writer, value: values.PageHiding) !void {
    try w.print("<hp:ctrl xmlns:hp=\"{s}\"><hp:pageHiding", .{uri});
    for ([_][]const u8{ "Header", "Footer", "MasterPage", "Border", "Fill", "PageNum" }, 0..) |name, index| try w.print(" hide{s}=\"{d}\"", .{ name, value.bits() >> @intCast(index) & 1 });
    try w.writeAll("/></hp:ctrl>");
}

/// One column definition. A saved file writes no line for columns without one.
pub fn columns(a: std.mem.Allocator, value: values.Columns) ![]u8 {
    const line = "<hp:colLine type=\"SOLID\" width=\"0.12 mm\" color=\"#000000\"/>";
    if (value.widths) |widths| {
        var out: std.Io.Writer.Allocating = .init(a);
        defer out.deinit();
        const w = &out.writer;
        w.print("<hp:colPr xmlns:hp=\"{s}\" id=\"\" type=\"NEWSPAPER\" layout=\"LEFT\" colCount=\"{d}\" sameSz=\"0\" sameGap=\"0\">{s}", .{ uri, value.count, if (value.line == .solid) line else "" }) catch return error.OutOfMemory;
        for (widths) |part| w.print("<hp:colSz width=\"{d}\" gap=\"{d}\"/>", .{ part.width, part.gap }) catch return error.OutOfMemory;
        w.writeAll("</hp:colPr>") catch return error.OutOfMemory;
        return out.toOwnedSlice();
    }
    return std.fmt.allocPrint(a, "<hp:colPr xmlns:hp=\"{s}\" id=\"\" type=\"NEWSPAPER\" layout=\"LEFT\" colCount=\"{d}\" sameSz=\"1\" sameGap=\"{d}\">{s}</hp:colPr>", .{ uri, value.count, value.gap, if (value.line == .solid) line else "" });
}

/// Saved files give every memo the same field number.
const memo_field = 623209829;

fn memoBegin(w: *std.Io.Writer, value: values.Values, id: Identity, author: []const u8, command: []const u8) !void {
    const time = value.memo.?.calendar();
    try w.print("<hp:ctrl xmlns:hp=\"{s}\"><hp:fieldBegin id=\"{d}\" type=\"MEMO\" name=\"\" editable=\"1\" dirty=\"1\" zorder=\"{d}\" fieldid=\"{d}\">", .{ uri, id.object, id.z_order, memo_field });
    try w.print("<hp:parameters cnt=\"7\" name=\"\"><hp:integerParam name=\"Prop\">0</hp:integerParam><hp:stringParam name=\"Command\">{s}</hp:stringParam><hp:stringParam name=\"ID\">memo{d}</hp:stringParam><hp:integerParam name=\"Number\">{d}</hp:integerParam><hp:stringParam name=\"Author\">{s}</hp:stringParam><hp:stringParam name=\"MemoShapeIDRef\">65535</hp:stringParam>", .{ command, id.z_order, id.z_order, author });
    try w.print("<hp:stringParam name=\"CreateDateTime\">{d:0>4}-{d:0>2}-{d:0>2}T{d:0>2}:{d:0>2}:{d:0>2}Z</hp:stringParam></hp:parameters>", .{ time[0], time[1], time[2], time[3], time[4], time[5] });
    try w.writeAll("<hp:subList id=\"\" textDirection=\"HORIZONTAL\" lineWrap=\"BREAK\" vertAlign=\"TOP\" linkListIDRef=\"0\" linkListNextIDRef=\"0\" textWidth=\"0\" textHeight=\"0\" hasTextRef=\"0\" hasNumRef=\"0\">");
    try paragraph(w, id.paragraph, value.resources.?);
    try w.writeAll("</hp:subList></hp:fieldBegin></hp:ctrl>");
}

/// Every field that asks for its text has this number, the letters of its control in HWP5.
const click_field = 0x25636c6b;

fn clickBegin(a: std.mem.Allocator, field: values.ClickField, id: u32, limit: usize) ![]u8 {
    const encode = @import("../xml/text_writer.zig").encode;
    const command = try @import("named_field_create.zig").commandValue(a, .{ .direction = field.guide, .memo = field.help });
    defer a.free(command);
    const name = try @import("../xml/attribute_writer.zig").encode(a, field.name, limit);
    defer a.free(name);
    const command_xml = try encode(a, command, limit);
    defer a.free(command_xml);
    const guide = try encode(a, field.guide, limit);
    defer a.free(guide);
    const help = try encode(a, field.help, limit);
    defer a.free(help);
    return std.fmt.allocPrint(a, "<hp:ctrl xmlns:hp=\"{s}\"><hp:fieldBegin id=\"{d}\" type=\"CLICK_HERE\" name=\"{s}\" editable=\"1\" dirty=\"{d}\" zorder=\"-1\" fieldid=\"{d}\"><hp:parameters cnt=\"{d}\" name=\"\"><hp:integerParam name=\"Prop\">9</hp:integerParam><hp:stringParam name=\"Command\" xml:space=\"preserve\">{s}</hp:stringParam><hp:stringParam name=\"Direction\">{s}</hp:stringParam>{s}{s}{s}</hp:parameters></hp:fieldBegin></hp:ctrl>", .{
        uri,                             id,                                             name,
        @intFromBool(field.length != 0), click_field,                                    @as(u8, if (help.len == 0) 3 else 4),
        command_xml,                     guide,                                          if (help.len == 0) "" else "<hp:stringParam name=\"HelpState\">",
        help,                            if (help.len == 0) "" else "</hp:stringParam>",
    });
}

const cross_reference = 0x25787266;

fn referenceBegin(a: std.mem.Allocator, reference: values.Reference, id: u32, limit: usize) ![]u8 {
    const encode = @import("../xml/text_writer.zig").encode;
    const command = try reference.command(a);
    defer a.free(command);
    const command_xml = try encode(a, command, limit);
    defer a.free(command_xml);
    const path = try reference.path(a);
    defer a.free(path);
    const path_xml = try encode(a, path, limit);
    defer a.free(path_xml);
    return std.fmt.allocPrint(a, "<hp:ctrl xmlns:hp=\"{s}\"><hp:fieldBegin id=\"{d}\" type=\"CROSSREF\" name=\"\" editable=\"0\" dirty=\"0\" zorder=\"-1\" fieldid=\"{d}\"><hp:parameters cnt=\"8\" name=\"\"><hp:booleanParam name=\"Fiexde\">1</hp:booleanParam><hp:integerParam name=\"Prop\">0</hp:integerParam><hp:stringParam name=\"Command\">{s}</hp:stringParam><hp:stringParam name=\"RefPath\">{s}</hp:stringParam><hp:stringParam name=\"RefType\">TARGET_{s}</hp:stringParam><hp:stringParam name=\"RefContentType\">OBJECT_TYPE_{s}</hp:stringParam><hp:booleanParam name=\"RefHyperLink\">{s}</hp:booleanParam><hp:stringParam name=\"RefOpenType\">HWPHYPERLINK_JUMP_CURRENTTAB</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl>", .{
        uri,                                     id, cross_reference, command_xml, path_xml,
        switch (reference.object) {
            .table => "TABLE",
            .picture => "FIGURE",
            .equation => "EQUATION",
            .footnote => "FOOTNOTE",
            .endnote => "ENDNOTE",
            .outline => "OUTLINE",
            .bookmark => "BOOKMARK",
        },
        switch (reference.content) {
            .page => "PAGE",
            .number => "NUMBER",
            .text => "CONTENTS",
            .position => "UPDOWNPOS",
        },
        if (reference.link) "true" else "false",
    });
}
/// The number of a field is the letters of its control in HWP5.
fn resultNumber(field: values.ResultField) u32 {
    return switch (field.field) {
        .formula => 0x25666d75,
        .doc_date => 0x25646474,
    };
}
fn resultBegin(a: std.mem.Allocator, field: values.ResultField, id: u32, limit: usize) ![]u8 {
    const encode = @import("../xml/text_writer.zig").encode;
    const expression = try encode(a, field.expression, limit);
    defer a.free(expression);
    if (field.field == .doc_date) return std.fmt.allocPrint(a, "<hp:ctrl xmlns:hp=\"{s}\"><hp:fieldBegin id=\"{d}\" type=\"DOC_DATE\" name=\"\" editable=\"0\" dirty=\"0\" zorder=\"-1\" fieldid=\"{d}\"><hp:parameters cnt=\"2\" name=\"\"><hp:stringParam name=\"DateNation\">KOR</hp:stringParam><hp:stringParam name=\"DateFormat\">{s}</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl>", .{ uri, id, resultNumber(field), expression });
    const line = try field.command(a);
    defer a.free(line);
    const command = try encode(a, line, limit);
    defer a.free(command);
    const format = try encode(a, field.format, limit);
    defer a.free(format);
    const text = try encode(a, field.text, limit);
    defer a.free(text);
    return std.fmt.allocPrint(a, "<hp:ctrl xmlns:hp=\"{s}\"><hp:fieldBegin id=\"{d}\" type=\"FORMULA\" name=\"\" editable=\"0\" dirty=\"0\" zorder=\"-1\" fieldid=\"{d}\"><hp:parameters cnt=\"5\" name=\"\"><hp:integerParam name=\"Prop\">8</hp:integerParam><hp:stringParam name=\"Command\">{s}</hp:stringParam><hp:stringParam name=\"Formula\">{s}</hp:stringParam><hp:stringParam name=\"ResultFormat\">{s}</hp:stringParam><hp:stringParam name=\"LastResult\">{s}</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl>", .{ uri, id, resultNumber(field), command, expression, format, text });
}

fn fieldEnd(a: std.mem.Allocator, id: u32, number: u32) ![]u8 {
    return std.fmt.allocPrint(a, "<hp:ctrl xmlns:hp=\"{s}\"><hp:fieldEnd beginIDRef=\"{d}\" fieldid=\"{d}\"/></hp:ctrl>", .{ uri, id, number });
}

pub const CaptionNumber = struct { label: []const u8, kind: []const u8, number: u32 };

/// The caption of an object with this width. One space stands behind the number, where typing goes on.
pub fn caption(a: std.mem.Allocator, value: values.Caption, numbered: CaptionNumber, width: u32, paragraph_id: u32, resources: values.Resources) ![]u8 {
    var side: [8]u8 = undefined;
    return std.fmt.allocPrint(a, "<hp:caption xmlns:hp=\"{s}\" side=\"{s}\" fullSz=\"0\" width=\"{d}\" gap=\"{d}\" lastWidth=\"{d}\"><hp:subList id=\"\" textDirection=\"HORIZONTAL\" lineWrap=\"BREAK\" vertAlign=\"TOP\" linkListIDRef=\"0\" linkListNextIDRef=\"0\" textWidth=\"0\" textHeight=\"0\" hasTextRef=\"0\" hasNumRef=\"0\"><hp:p id=\"{d}\" paraPrIDRef=\"{d}\" styleIDRef=\"{d}\" pageBreak=\"0\" columnBreak=\"0\" merged=\"0\"><hp:run charPrIDRef=\"{d}\"><hp:t>{s} </hp:t><hp:ctrl><hp:autoNum num=\"{d}\" numType=\"{s}\"><hp:autoNumFormat type=\"DIGIT\" userChar=\"\" prefixChar=\"\" suffixChar=\"\" supscript=\"0\"/></hp:autoNum></hp:ctrl><hp:t> </hp:t></hp:run></hp:p></hp:subList></hp:caption>", .{
        uri,                  std.ascii.upperString(&side, @tagName(value.side)),
        values.Caption.width, values.Caption.gap,
        width,                paragraph_id,
        resources.paragraph,  resources.style,
        resources.character,  numbered.label,
        numbered.number,      numbered.kind,
    });
}

pub const MemoEnd = struct {
    /// Only this text names the placeholder.
    name: []const u8,
    placeholder: []const u8,
    end: []const u8,
    pub fn deinit(self: MemoEnd, a: std.mem.Allocator) void {
        a.free(self.name);
        a.free(self.placeholder);
        a.free(self.end);
    }
};

/// The end of a field around text, and a bookmark that keeps its place.
pub fn fieldPair(a: std.mem.Allocator, kind: values.Kind, id: u32) !MemoEnd {
    const name = try std.fmt.allocPrint(a, "hwpjs-memo-end-{d}", .{id});
    errdefer a.free(name);
    const placeholder = try std.fmt.allocPrint(a, "<hp:ctrl xmlns:hp=\"{s}\"><hp:bookmark name=\"{s}\"/></hp:ctrl>", .{ uri, name });
    errdefer a.free(placeholder);
    return .{
        .name = name,
        .placeholder = placeholder,
        .end = try fieldEnd(a, id, if (kind == .memo) memo_field else click_field),
    };
}

/// The words of the format are the names in capitals.
fn upper(name: []const u8, buffer: *[24]u8) []const u8 {
    return std.ascii.upperString(buffer, name);
}

fn drawing(w: *std.Io.Writer, value: values.Values, id: Identity) !void {
    const box = value.box.?;
    const look = box.look;
    var names: [4][24]u8 = undefined;
    const tag = switch (value.kind) {
        .rectangle, .textbox => "rect",
        .ellipse => "ellipse",
        .line => "line",
        .triangle, .diamond, .polygon => "polygon",
        .curve => "curve",
        .arc => "arc",
        else => unreachable,
    };
    try w.print("<hp:{s} xmlns:hp=\"{s}\" xmlns:hc=\"{s}\" id=\"{d}\" zOrder=\"{d}\" numberingType=\"PICTURE\" textWrap=\"{s}\" textFlow=\"BOTH_SIDES\" lock=\"0\" dropcapstyle=\"None\" href=\"\" groupLevel=\"0\" instid=\"{d}\"", .{ tag, uri, core_uri, id.object, id.z_order, if (box.in_line) "SQUARE" else upper(@tagName(box.look.wrap), &names[0]), id.instance });
    switch (value.kind) {
        .rectangle, .textbox => try w.print(" ratio=\"{d}\">", .{box.corner}),
        .ellipse => try w.writeAll(" intervalDirty=\"0\" hasArcPr=\"0\" arcType=\"NORMAL\">"),
        .line => try w.writeAll(" isReverseHV=\"0\">"),
        .triangle, .diamond, .polygon, .curve => try w.writeAll(">"),
        .arc => try w.writeAll(" type=\"NORMAL\">"),
        else => unreachable,
    }
    const stored = values.stored(box);
    const scaled = stored.scale[0] != 1 or stored.scale[1] != 1;
    // An unscaled drawing has no current size of its own.
    try w.print("<hp:offset x=\"0\" y=\"0\"/><hp:orgSz width=\"{d}\" height=\"{d}\"/><hp:curSz width=\"{d}\" height=\"{d}\"/><hp:flip horizontal=\"0\" vertical=\"0\"/><hp:rotationInfo angle=\"0\" centerX=\"{d}\" centerY=\"{d}\" rotateimage=\"1\"/><hp:renderingInfo>", .{ stored.width, stored.height, if (scaled) box.width else 0, if (scaled) box.height else 0, box.width / 2, box.height / 2 });
    for ([_][]const u8{ "transMatrix", "scaMatrix", "rotMatrix" }, [_][2]f64{ .{ 1, 1 }, stored.scale, .{ 1, 1 } }) |name, scale| {
        try w.print("<hc:{s} e1=\"{d}\" e2=\"0\" e3=\"0\" e4=\"0\" e5=\"{d}\" e6=\"0\"/>", .{ name, scale[0], scale[1] });
    }
    try w.print("</hp:renderingInfo><hp:lineShape color=\"#{X:0>6}\" width=\"{d}\" style=\"{s}\" endCap=\"FLAT\" headStyle=\"{s}\" tailStyle=\"{s}\" headfill=\"1\" tailfill=\"1\" headSz=\"MEDIUM_MEDIUM\" tailSz=\"MEDIUM_MEDIUM\" outlineStyle=\"NORMAL\" alpha=\"0\"/>", .{ look.line_color, look.line_width, @import("line_style_values.zig").exchanged(upper(@tagName(look.line_style), &names[0])), if (box.starts()) "ARROW" else "NORMAL", if (box.ends()) "ARROW" else "NORMAL" });
    if (!values.open(value.kind, box)) if (look.fill) |color| try w.print("<hc:fillBrush><hc:winBrush faceColor=\"#{X:0>6}\" hatchColor=\"#000000\" alpha=\"0\"/></hc:fillBrush>", .{color});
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
        .arc => {
            const arc = values.arc(box);
            for ([_][]const u8{ "center", "ax1", "ax2" }, [_][2]u32{ arc.center, arc.ends[0], arc.ends[1] }) |name, point| try w.print("<hc:{s} x=\"{d}\" y=\"{d}\"/>", .{ name, point[0], point[1] });
        },
        .triangle, .diamond, .polygon => {
            var corners: [5][2]u32 = undefined;
            for (values.polygon(value.kind, box, &corners)) |point| try w.print("<hc:pt x=\"{d}\" y=\"{d}\"/>", .{ point[0], point[1] });
        },
        .curve => {
            const points = box.points.?;
            for (points[0 .. points.len - 1], points[1..]) |from, to| try w.print("<hp:seg type=\"CURVE\" x1=\"{d}\" y1=\"{d}\" x2=\"{d}\" y2=\"{d}\"/>", .{ from[0], from[1], to[0], to[1] });
        },
        .line => try w.print("<hc:startPt x=\"0\" y=\"{d}\"/><hc:endPt x=\"{d}\" y=\"{d}\"/>", .{ if (box.rising) height else 0, width, if (box.rising) 0 else height }),
        else => unreachable,
    }
    try w.print("<hp:sz width=\"{d}\" widthRelTo=\"ABSOLUTE\" height=\"{d}\" heightRelTo=\"ABSOLUTE\" protect=\"0\"/>", .{ box.width, box.height });
    if (box.in_line) {
        try w.writeAll("<hp:pos treatAsChar=\"1\" affectLSpacing=\"0\" flowWithText=\"1\" allowOverlap=\"0\" holdAnchorAndSO=\"0\" vertRelTo=\"PARA\" horzRelTo=\"PARA\" vertAlign=\"TOP\" horzAlign=\"LEFT\" vertOffset=\"0\" horzOffset=\"0\"/>");
    } else {
        try w.print("<hp:pos treatAsChar=\"0\" affectLSpacing=\"0\" flowWithText=\"0\" allowOverlap=\"1\" holdAnchorAndSO=\"0\" vertRelTo=\"{s}\" horzRelTo=\"{s}\" vertAlign=\"{s}\" horzAlign=\"{s}\" vertOffset=\"{d}\" horzOffset=\"{d}\"/>", .{ upper(@tagName(look.down), &names[0]), upper(@tagName(look.across), &names[1]), upper(@tagName(look.down_from), &names[2]), upper(@tagName(look.across_from), &names[3]), box.y, box.x });
    }
    try w.print("<hp:outMargin left=\"0\" right=\"0\" top=\"0\" bottom=\"0\"/></hp:{s}>", .{tag});
}
