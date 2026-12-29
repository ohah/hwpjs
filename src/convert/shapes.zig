//! 그리기 개체, 그림, 묶음, OLE.
const std = @import("std");
const Out = @import("xml_out.zig").Out;
const names = @import("names.zig");
const fills = @import("fill.zig");
const objects = @import("objects.zig");
const Writer = @import("body.zig").Writer;
const Reader = @import("../binary/reader.zig").Reader;
const common = @import("../hwp5/body/object_common.zig");
const component = @import("../hwp5/body/shape_component.zig");
const Point = @import("../hwp5/body/shape_point.zig").Point;
const id = @import("../hwp5/body/control_rules.zig").id;

const Kind = enum { line, connector, rectangle, ellipse, arc, polygon, curve, picture, group, ole, video };
fn kindOf(name: u32) ?Kind {
    const table = .{
        .{ "$lin", Kind.line },  .{ "$col", Kind.connector }, .{ "$rec", Kind.rectangle }, .{ "$ell", Kind.ellipse },
        .{ "$arc", Kind.arc },   .{ "$pol", Kind.polygon },   .{ "$cur", Kind.curve },     .{ "$pic", Kind.picture },
        .{ "$con", Kind.group }, .{ "$ole", Kind.ole },       .{ "$vid", Kind.video },
    };
    inline for (table) |row| if (id(row[0]) == name) return row[1];
    return null;
}

pub fn write(writer: *Writer, node: usize, value: common.Properties) anyerror!void {
    const at = writer.child(node, component.tag) orelse return error.MissingShapeComponent;
    const chart = try chartOf(writer, at) orelse return shape(writer, node, at, value, 0);
    const shared = writer.shared;
    try shared.charts.append(shared.a, chart);
    // 새 한글은 차트로, 옛 한글은 OLE로 읽는다.
    try writer.out.raw("<hp:switch><hp:case hp:required-namespace=\"http://www.hancom.co.kr/hwpml/2016/ooxmlchart\">");
    try objects.opening(writer.out, "chart", value);
    try writer.out.print(" chartIDRef=\"Chart/chart{d}.xml\">", .{shared.charts.items.len});
    try objects.placement(writer, node, value);
    try writer.out.raw("</hp:chart></hp:case><hp:default>");
    try shape(writer, node, at, value, 0);
    try writer.out.raw("</hp:default></hp:switch>");
}
fn chartOf(writer: *Writer, node: usize) !?[]const u8 {
    const layout = @import("../hwp5/body/ole.zig");
    const at = writer.child(node, layout.tag) orelse return null;
    const value = layout.Properties.parseKnown(writer.payload(at)) catch return null;
    return @import("root.zig").chart(writer.shared.a, writer.shared.source, writer.shared.table, value.bin_data_id);
}

/// 묶음 안의 개체는 자기 자리가 없고 묶음이 보이는 대로 놓인다.
const inside: common.Properties = .{ .flags = 1 << 21, .offset_y = 0, .offset_x = 0, .size_offset = 0, .width = 0, .height = 0, .z_order = 0, .margins = @splat(0), .instance_id = 0, .prevent_page_break = 0, .description_utf16 = null, .extra = &.{} };

fn shape(writer: *Writer, control: ?usize, node: usize, value: common.Properties, depth: usize) anyerror!void {
    if (depth > 32) return error.ShapeDepthLimit;
    const out = writer.out;
    const layout: component.Layout = if (control != null) .double_id else .single_id;
    const data = try component.Component.parse(writer.payload(node), layout);
    const kind = kindOf(data.id) orelse return writer.lose(.unknown_object);
    if (kind == .video) return writer.lose(.video);
    const name: []const u8 = switch (kind) {
        .line => "line",
        .connector => "connectLine",
        .rectangle => "rect",
        .ellipse => "ellipse",
        .arc => "arc",
        .polygon => "polygon",
        .curve => "curve",
        .picture => "pic",
        .group => "container",
        .ole => "ole",
        .video => unreachable,
    };
    try objects.opening(out, name, value);
    try out.print(" href=\"\" groupLevel=\"{d}\"", .{data.group_count});
    switch (kind) {
        .picture => try picture(writer, node, data),
        .ole => try ole(writer, node, data, value.instance_id),
        .group => try group(writer, node, data, depth),
        else => try drawing(writer, node, data, kind),
    }
    if (control) |owner| {
        const placement = if (kind == .rectangle or kind == .polygon)
            writer.shared.inline_shadows.restore(value, writer.payload(owner), writer.payload(node), data.extra)
        else
            value;
        try objects.placement(writer, owner, placement);
    }
    if (kind != .ole) try @import("shape_parameters.zig").toXml(writer, control, node);
    try out.print("</hp:{s}>", .{name});
}

/// 처음 크기, 지금 크기, 뒤집기, 돌림, 변환 행렬.
const FrameKind = enum { ordinary, picture };

fn frame(out: *Out, data: component.Component, kind: FrameKind) !void {
    try out.print("<hp:offset x=\"{d}\" y=\"{d}\"/><hp:orgSz width=\"{d}\" height=\"{d}\"/><hp:curSz width=\"{d}\" height=\"{d}\"/><hp:flip horizontal=\"{d}\" vertical=\"{d}\"/>", .{
        @as(u32, @bitCast(data.offset_x)), @as(u32, @bitCast(data.offset_y)), data.original_width, data.original_height, resized(data.current_width, data.original_width), resized(data.current_height, data.original_height), @intFromBool(data.horizontalFlip()), @intFromBool(data.verticalFlip()),
    });
    try out.print("<hp:rotationInfo angle=\"{d}\" centerX=\"{d}\" centerY=\"{d}\" rotateimage=\"{d}\"/><hp:renderingInfo>", .{ data.rotation_angle, data.rotation_x, data.rotation_y, data.attributes >> 19 & 1 });
    try matrix(out, "transMatrix", data.rendering.translation, false);
    for (0..data.rendering.pairs.count()) |index| {
        const pair = data.rendering.pairs.get(index).?;
        try matrix(out, "scaMatrix", pair.scale, kind == .picture);
        try matrix(out, "rotMatrix", pair.rotation, false);
    }
    try out.raw("</hp:renderingInfo>");
}
/// 처음 크기 그대로인 개체의 지금 크기는 0으로 적는다.
fn resized(current: u32, original: u32) u32 {
    return if (current == original) 0 else current;
}
fn matrix(out: *Out, name: []const u8, value: @import("../hwp5/body/rendering.zig").Matrix, picture_scale: bool) !void {
    try out.print("<hc:{s}", .{name});
    for (0..6) |index| {
        try out.print(" e{d}=\"", .{index + 1});
        const entry = value.value(index).?;
        if (picture_scale and (index == 0 or index == 4))
            try pictureScale(out, entry)
        else
            try out.number(entry);
        try out.raw("\"");
    }
    try out.raw("/>");
}

// Rounding a scale factor before multiplying by the image dimensions
// shifts sample positions. Keep the shortest round-trippable decimal
// within the same numeric and 64-byte bounds as the matrix reader.
fn pictureScale(out: *Out, value: f64) !void {
    if (value == 0 or !std.math.isFinite(value) or @abs(value) > 1e15) return out.number(value);
    var buffer: [384]u8 = undefined;
    const text = try std.fmt.bufPrint(&buffer, "{d}", .{value});
    if (text.len > 64) return out.number(value);
    try out.raw(text);
}

test "picture scale round trips without rounding positions or widening other matrix fields" {
    var out: Out = .{ .a = std.testing.allocator };
    defer out.deinit();
    const sx: f64 = 21845.0 / 72000.0;
    const sy: f64 = 12452.0 / 46080.0;
    const Matrix = @import("../hwp5/body/rendering.zig").Matrix;
    const m: Matrix = .{ .bits = @bitCast([6]f64{ sx, 0, sx, 0, sy, -0.0 }) };
    try matrix(&out, "scaMatrix", m, true);
    try std.testing.expectEqualStrings("<hc:scaMatrix e1=\"0.3034027777777778\" e2=\"0\" e3=\"0.303403\" e4=\"0\" e5=\"0.27022569444444444\" e6=\"0\"/>", out.list.items);
    out.list.clearRetainingCapacity();
    try matrix(&out, "scaMatrix", m, false);
    try std.testing.expect(std.mem.indexOf(u8, out.list.items, " e1=\"0.303403\"") != null);
    for ([_]f64{ -0.0, 1e-100, 1e16, std.math.inf(f64), std.math.nan(f64) }) |edge| {
        out.list.clearRetainingCapacity();
        try pictureScale(&out, edge);
        try std.testing.expectEqualStrings("0", out.list.items);
    }
}

const Line = struct { color: u32, width: i32, attributes: @import("../hwp5/body/line_attributes.zig").Attributes, outline: u8 = 0, alpha: u8 = 0 };
fn lineShape(out: *Out, line: Line) !void {
    const value = line.attributes;
    try out.raw("<hp:lineShape color=\"");
    try out.color(line.color);
    try out.print("\" width=\"{d}\" style=\"{s}\" endCap=\"{s}\" headStyle=\"{s}\" tailStyle=\"{s}\" headfill=\"{d}\" tailfill=\"{d}\" headSz=\"{s}\" tailSz=\"{s}\" outlineStyle=\"{s}\" alpha=\"{d}\"/>", .{
        line.width,                                           names.at(&names.lines, value.lineType()),         names.at(&names.caps, value.lineEnd()),
        names.arrow(value.startArrow(), value.startFilled()), names.arrow(value.endArrow(), value.endFilled()), @intFromBool(value.startFilled()),
        @intFromBool(value.endFilled()),                      names.at(&names.arrow_sizes, value.startSize()),  names.at(&names.arrow_sizes, value.endSize()),
        names.at(&names.outline_styles, line.outline),        line.alpha,
    });
}

fn drawing(writer: *Writer, node: usize, data: component.Component, kind: Kind) anyerror!void {
    const out = writer.out;
    const style = @import("../hwp5/body/drawing_style.zig").Style;
    // 뒤에 붙는 정보는 문서 버전이 아니라 레코드가 가진 만큼 읽는다.
    const parsed = style.parseWithTail(data.extra, .observed13, .alpha_shadow_metadata) catch
        style.parseWithTail(data.extra, .observed13, .alpha_shadow) catch
        style.parseWithTail(data.extra, .observed13, .fill_only) catch null;
    const known = if (parsed) |value| switch (value.tail) {
        .known => |tail| tail,
        else => null,
    } else null;
    const metadata = if (known) |tail| tail.metadata else null;
    try out.print(" instid=\"{d}\"", .{if (metadata) |value| value.instance_id else 0});
    const bytes = if (tagOf(kind)) |tag| if (writer.child(node, tag)) |at| writer.payload(at) else null else null;
    const own = bytes orelse return error.MissingShapeGeometry;
    try attributes(out, kind, own, data);
    try out.raw(">");
    try frame(out, data, .ordinary);
    if (parsed) |value| {
        const border = value.border;
        try lineShape(out, .{
            .color = border.color,
            .width = border.width,
            .attributes = border.attributes,
            .outline = border.outline,
            .alpha = if (metadata) |more| more.lineAlpha() else 0,
        });
        try fills.write(out, value.fill, if (known) |tail| tail.alpha else null, writer.shared.losses);
        if (known) |tail| {
            try out.print("<hp:shadow type=\"{s}\" color=\"", .{names.at(&names.shape_shadows, tail.shadow.kind)});
            try out.color(tail.shadow.color);
            try out.print("\" offsetX=\"{d}\" offsetY=\"{d}\" alpha=\"{d}\"/>", .{ tail.shadow.offset_x, tail.shadow.offset_y, if (metadata) |more| more.shadow_alpha else 0 });
        } else try out.raw("<hp:shadow type=\"NONE\" color=\"#B2B2B2\" offsetX=\"0\" offsetY=\"0\" alpha=\"0\"/>");
    }
    try textBox(writer, node);
    try geometry(out, kind, own);
}

fn tagOf(kind: Kind) ?u10 {
    return switch (kind) {
        .line, .connector => 78,
        .rectangle => 79,
        .ellipse => 80,
        .arc => 81,
        .polygon => 82,
        .curve => 83,
        else => null,
    };
}

fn attributes(out: *Out, kind: Kind, bytes: []const u8, data: component.Component) !void {
    switch (kind) {
        .line => {
            const line = try @import("../hwp5/body/shape_line.zig").Line.parse(bytes);
            try out.print(" isReverseHV=\"{d}\"", .{line.attributes & 1});
        },
        .connector => {
            const line = try @import("../hwp5/body/shape_connector.zig").Connector.parse(bytes);
            try out.print(" type=\"{s}\"", .{names.at(&names.connectors, line.kind_raw)});
        },
        .rectangle => {
            const box = try @import("../hwp5/body/shape_rectangle.zig").Rectangle.parse(bytes, .observed_points);
            try out.print(" ratio=\"{d}\"", .{box.round_rate});
        },
        .ellipse => {
            const round = try @import("../hwp5/body/shape_ellipse.zig").Ellipse.parse(bytes);
            try out.print(" intervalDirty=\"{d}\" hasArcPr=\"{d}\" arcType=\"{s}\"", .{ @intFromBool(round.needsIntervalUpdate()), @intFromBool(round.isArc()), names.at(&names.arcs, round.arcKindRaw()) });
        },
        .arc => {
            const value = try arc(bytes);
            try out.print(" type=\"{s}\"", .{names.at(&names.arcs, value.headerRaw())});
        },
        else => {},
    }
    _ = data;
}
/// 앞의 값은 문서에 따라 한 바이트이거나 네 바이트다.
fn arc(bytes: []const u8) !@import("../hwp5/body/shape_arc.zig").Arc {
    return @import("../hwp5/body/shape_arc.zig").Arc.parse(bytes, if (bytes.len == 25) .reference_u8 else .specified_u32);
}

fn point(out: *Out, name: []const u8, value: Point) !void {
    try out.print("<hc:{s} x=\"{d}\" y=\"{d}\"/>", .{ name, value.x, value.y });
}
fn geometry(out: *Out, kind: Kind, bytes: []const u8) !void {
    switch (kind) {
        .line => {
            const line = try @import("../hwp5/body/shape_line.zig").Line.parse(bytes);
            try point(out, "startPt", .{ .x = line.start_x, .y = line.start_y });
            try point(out, "endPt", .{ .x = line.end_x, .y = line.end_y });
        },
        .connector => {
            const line = try @import("../hwp5/body/shape_connector.zig").Connector.parse(bytes);
            try out.print("<hp:startPt x=\"{d}\" y=\"{d}\" subjectIDRef=\"{d}\" subjectIdx=\"{d}\"/><hp:endPt x=\"{d}\" y=\"{d}\" subjectIDRef=\"{d}\" subjectIdx=\"{d}\"/>", .{
                line.start.x, line.start.y, line.start_subject_id, line.start_subject_index, line.end.x, line.end.y, line.end_subject_id, line.end_subject_index,
            });
            if (line.points.count() == 0) return;
            try out.raw("<hp:controlPoints>");
            for (0..line.points.count()) |index| {
                const row = line.points.get(index).?;
                try out.print("<hp:point x=\"{d}\" y=\"{d}\" type=\"{d}\"/>", .{ row.position.x, row.position.y, row.kind_raw });
            }
            try out.raw("</hp:controlPoints>");
        },
        .rectangle => {
            const box = try @import("../hwp5/body/shape_rectangle.zig").Rectangle.parse(bytes, .observed_points);
            for ([_][]const u8{ "pt0", "pt1", "pt2", "pt3" }, box.points) |name, value| try point(out, name, value);
        },
        .ellipse => {
            const round = try @import("../hwp5/body/shape_ellipse.zig").Ellipse.parse(bytes);
            for ([_][]const u8{ "center", "ax1", "ax2", "start1", "end1", "start2", "end2" }, [_]Point{ round.center, round.axis1, round.axis2, round.start1, round.end1, round.start2, round.end2 }) |name, value| try point(out, name, value);
        },
        .arc => {
            const value = try arc(bytes);
            try point(out, "center", value.center);
            try point(out, "ax1", value.axis1);
            try point(out, "ax2", value.axis2);
        },
        .polygon => {
            const value = try @import("../hwp5/body/shape_polygon.zig").Polygon.parse(bytes, .observed_i32_points);
            for (0..value.points.count()) |index| try point(out, "pt", value.points.get(index).?);
        },
        .curve => {
            const value = try @import("../hwp5/body/shape_curve.zig").Curve.parse(bytes, .observed_i32_points);
            for (value.segments, 0..) |kind_raw, index| {
                const from = value.points.get(index).?;
                const to = value.points.get(index + 1).?;
                try out.print("<hp:seg type=\"{s}\" x1=\"{d}\" y1=\"{d}\" x2=\"{d}\" y2=\"{d}\"/>", .{ if (kind_raw == 0) @as([]const u8, "LINE") else @as([]const u8, "CURVE"), from.x, from.y, to.x, to.y });
            }
        },
        else => {},
    }
}

/// 도형 바로 아래의 목록은 글상자의 글이다.
fn textBox(writer: *Writer, node: usize) anyerror!void {
    const list = writer.nextList(node, node + 1) orelse return;
    const view = try writer.tree.nodes[list].record.value.list_header.view(.observed8);
    const text = try @import("../hwp5/body/drawing_text_properties.zig").Properties.parse(view.extra);
    try writer.out.print("<hp:drawText lastWidth=\"{d}\" name=\"\" editable=\"{d}\">", .{ text.last_width, view.attributes >> 19 & 1 });
    try writer.list(node, list, .{});
    try writer.out.print("<hp:textMargin left=\"{d}\" right=\"{d}\" top=\"{d}\" bottom=\"{d}\"/></hp:drawText>", .{ text.margins[0], text.margins[1], text.margins[2], text.margins[3] });
}

fn group(writer: *Writer, node: usize, data: component.Component, depth: usize) anyerror!void {
    const out = writer.out;
    const info = @import("../hwp5/body/group_info.zig").Info;
    const members = info.parse(data.extra, .with_instance) catch null;
    try out.print(" instid=\"{d}\">", .{if (members) |value| value.instance_id orelse 0 else 0});
    try frame(out, data, .ordinary);
    var at = node + 1;
    while (at < writer.tree.nodes[node].subtree_end) : (at = writer.tree.nodes[at].subtree_end) {
        if (writer.tree.nodes[at].record.framing.tag == component.tag) try shape(writer, null, at, inside, depth + 1);
    }
}

fn picture(writer: *Writer, node: usize, data: component.Component) anyerror!void {
    const out = writer.out;
    const layout = @import("../hwp5/body/shape_picture.zig");
    const at = writer.child(node, layout.tag) orelse return error.MissingPicture;
    const bytes = writer.payload(at);
    const value = layout.Picture.parse(bytes, .interleaved, .with_instance78) catch
        layout.Picture.parse(bytes, .interleaved, .with_opacity74) catch
        try layout.Picture.parse(bytes, .interleaved, .base73);
    try usePicture(writer, value.image.bin_data_id);
    // For $pic, bit 24 belongs to the image, independently of flips
    // and the color effect stored on the picture record.
    try out.print(" instid=\"{d}\" reverse=\"{d}\">", .{ value.instance_id orelse 0, data.attributes >> 24 & 1 });
    try frame(out, data, .picture);
    // A zero-width solid border prints as a hairline. Only NONE disables it.
    if (value.borderAttributes().lineType() != 0) try lineShape(out, .{ .color = value.border_color, .width = value.border_width, .attributes = value.borderAttributes() });
    const rows = writer.shared.table.binaries.items;
    const ordinal = value.image.bin_data_id;
    const linked = ordinal != 0 and ordinal <= rows.len and rows[ordinal - 1].data == .link;
    var reader: Reader = .{ .bytes = value.extra };
    const Tail = @import("../hwp5/body/picture_tail.zig").Tail;
    const tail = Tail.read(&reader, .with_alpha9) catch Tail.read(&reader, .dimensions8) catch Tail.read(&reader, null) catch null;
    const alpha = if (tail) |found| if (found.properties) |size| size.alphaByte() orelse 0 else 0 else 0;
    if (linked) try fills.picture(out, value.image, alpha);
    try out.raw("<hp:imgRect>");
    for ([_][]const u8{ "pt0", "pt1", "pt2", "pt3" }, 0..) |name, index| try point(out, name, value.points.get(index).?);
    try out.print("</hp:imgRect><hp:imgClip left=\"{d}\" right=\"{d}\" top=\"{d}\" bottom=\"{d}\"/><hp:inMargin left=\"{d}\" right=\"{d}\" top=\"{d}\" bottom=\"{d}\"/>", .{
        value.crop[0], value.crop[2], value.crop[1], value.crop[3], value.margins[0], value.margins[1], value.margins[2], value.margins[3],
    });
    // 0은 크기를 적지 않은 것이다. 그대로 옮기면 그림이 크기를 잃는다.
    if (tail) |found| if (found.properties) |size| if (linked or (size.width != 0 and size.height != 0)) try out.print("<hp:imgDim dimwidth=\"{d}\" dimheight=\"{d}\"/>", .{ size.width, size.height });
    if (!linked) try fills.picture(out, value.image, alpha);
    if (tail) |found| return @import("effects.zig").write(out, found.effects);
    if (value.extra.len != 0) try writer.lose(.picture_effect);
    try out.raw("<hp:effects/>");
}

/// 없는 그림이나 밖에 연결한 그림은 안내한다.
fn usePicture(writer: *Writer, ordinal: u16) !void {
    const rows = writer.shared.table.binaries.items;
    if (ordinal == 0 or ordinal > rows.len) return writer.lose(.missing_binary);
}

fn ole(writer: *Writer, node: usize, data: component.Component, object_id: u32) anyerror!void {
    const out = writer.out;
    const layout = @import("../hwp5/body/ole.zig");
    const at = writer.child(node, layout.tag) orelse return error.MissingOle;
    const value = try layout.Properties.parseKnown(writer.payload(at));
    if (value.bin_data_id != 0 and value.bin_data_id <= writer.shared.ole.len) {
        writer.shared.ole[value.bin_data_id - 1] = true;
    } else try writer.lose(.missing_binary);
    const kinds = [_][]const u8{ "UNKNOWN", "EMBEDDED", "LINK", "STATIC", "EQUATION" };
    const aspects = [_][]const u8{ "CONTENT", "CONTENT", "THUMB_NAIL", "CONTENT", "ICON", "CONTENT", "CONTENT", "CONTENT", "DOC_PRINT" };
    const equation = value.objectKind() == 4;
    // Generate the local equation ID using the relation observed in Hancom
    // drawings. A generated ID alone never certifies the source slot.
    const instance = if (equation and object_id >= 0x40000000 and object_id < 0x80000000) object_id - 0x3fffffff else 0;
    try out.print(" instid=\"{d}\" objectType=\"{s}\" binaryItemIDRef=\"", .{ instance, names.at(&kinds, value.objectKind() orelse 0) });
    if (value.bin_data_id != 0) try out.print("ole{d}", .{value.bin_data_id});
    try out.print("\" hasMoniker=\"{d}\" drawAspect=\"{s}\" eqBaseLine=\"{d}\">", .{
        @intFromBool(value.hasMoniker()), names.at(&aspects, value.drawingAspect()), value.baselineRaw(),
    });
    try frame(out, data, .ordinary);
    try out.print("<hc:extent x=\"{d}\" y=\"{d}\"/>", .{ value.extent_x, value.extent_y });
    try lineShape(out, .{ .color = value.border_color, .width = value.border_thickness, .attributes = value.borderAttributes() });
}
