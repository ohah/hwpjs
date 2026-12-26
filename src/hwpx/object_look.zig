//! The light of a picture and the shadow of a shape.
const model = @import("../model/section_rewrite.zig");
const fields = @import("table_xml_fields.zig");
const Work = @import("section_rewrite.zig").Work;
const uri = @import("document_xml.zig").paragraph_uri;
const colors = @import("source_color_profile.zig");
const core_uri = @import("document_xml.zig").core_uri;
const kinds = @import("drawing_paint_values.zig").shadow_types;

pub fn picture(w: *Work, request: model.Request) !void {
    const node = try target(w, request);
    if (!fields.childIs(w.tree, node, "pic")) return error.UnsupportedObjectLook;
    const image = core(w, node, "img") orelse return error.UnsupportedObjectLook;
    try w.add(try w.tag(image, &.{ "bright", "contrast", "effect" }, .{ try w.print("{d}", .{request.x}), try w.print("{d}", .{request.y}), ([_][]const u8{ "REAL_PIC", "GRAY_SCALE", "BLACK_WHITE" })[@intCast(request.value)] }));
}
pub fn fixSize(w: *Work, request: model.Request) !void {
    try w.unlocked(request.node);
    try w.add(try w.tag(try w.need(request.node, "sz"), &.{"protect"}, .{if (request.value == 0) "0" else "1"}));
}
/// The object itself or one inside a group. The protection of the group holds for both.
fn target(w: *const Work, request: model.Request) !usize {
    try w.unlocked(request.node);
    const node = request.inside orelse return request.node;
    try w.unlocked(node);
    return node;
}
/// The line of a shape, which every drawing of the format has.
fn outline(w: *Work, node: usize) !usize {
    for ([_][]const u8{ "rect", "ellipse", "line", "arc", "polygon", "curve" }) |name| {
        if (fields.childIs(w.tree, node, name)) break;
    } else return error.UnsupportedObjectLook;
    return w.need(node, "lineShape");
}
fn core(w: *const Work, node: usize, name: []const u8) ?usize {
    var next = w.tree.elements[node].first_child;
    while (next) |at| : (next = w.tree.elements[at].next_sibling) if (w.tree.elements[at].is(core_uri, name)) return at;
    return null;
}
pub fn line(w: *Work, request: model.Request) !void {
    const names = [_][]const u8{ "NONE", "SOLID", "DOT", "DASH", "DASH_DOT", "DASH_DOT_DOT" };
    try w.add(try w.tag(try outline(w, try target(w, request)), &.{ "color", "width", "style" }, .{
        try colors.encode(w.a, w.colors, .line_color, request.color),
        try w.print("{d}", .{request.width}),
        @import("line_style_values.zig").exchanged(names[@intCast(request.value)]),
    }));
}
pub fn fill(w: *Work, request: model.Request) !void {
    const node = try target(w, request);
    const before = try outline(w, node);
    const brush = switch (model.fillOf(request.value)) {
        .none => "",
        .solid => try w.print("<hc:fillBrush xmlns:hc=\"{s}\"><hc:winBrush faceColor=\"{s}\" hatchColor=\"#000000\" alpha=\"0\"/></hc:fillBrush>", .{ core_uri, try colors.encode(w.a, w.colors, .win_brush_face_color, request.color) }),
        .hatch => |style| try w.print("<hc:fillBrush xmlns:hc=\"{s}\"><hc:winBrush faceColor=\"{s}\" hatchColor=\"{s}\" hatchStyle=\"{s}\" alpha=\"0\"/></hc:fillBrush>", .{ core_uri, try colors.encode(w.a, w.colors, .win_brush_face_color, request.color), try colors.encode(w.a, w.colors, .win_brush_hatch_color, request.second), @tagName(style) }),
        .gradient => |kind| try w.print("<hc:fillBrush xmlns:hc=\"{s}\"><hc:gradation type=\"{s}\" angle=\"{d}\" centerX=\"{d}\" centerY=\"{d}\" step=\"{d}\" colorNum=\"2\" stepCenter=\"50\" alpha=\"0\"><hc:color value=\"{s}\"/><hc:color value=\"{s}\"/></hc:gradation></hc:fillBrush>", .{ core_uri, @tagName(kind), request.width, request.x, request.y, model.gradient_step, try colors.encode(w.a, w.colors, .gradation_color_value, request.color), try colors.encode(w.a, w.colors, .gradation_color_value, request.second) }),
    };
    if (core(w, node, "fillBrush")) |at| {
        try w.add(w.whole(at, brush));
    } else if (brush.len != 0) try w.add(w.after(before, brush));
}
/// Hangul spells the parallel shadows this way in the files it saves.
const parallel = [_][]const u8{ "PARELLEL_LEFTTOP", "PARELLEL_RIGHTTOP", "PARELLEL_LEFTBOTTOM", "PARELLEL_RIGHTBOTTOM" };
pub fn shadow(w: *Work, request: model.Request) !void {
    const node = try target(w, request);
    const before = try outline(w, node);
    const values = .{ if (request.value >= 1 and request.value <= parallel.len) parallel[@intCast(request.value - 1)] else kinds[@intCast(request.value)], try colors.encode(w.a, w.colors, .line_color, request.color), try w.print("{d}", .{request.x}), try w.print("{d}", .{request.y}) };
    if (w.child(node, "shadow")) |at| return w.add(try w.tag(at, &.{ "type", "color", "offsetX", "offsetY" }, values));
    // It follows the line and the fill.
    try w.add(w.after(core(w, node, "fillBrush") orelse before, try w.print("<hp:shadow xmlns:hp=\"{s}\" type=\"{s}\" color=\"{s}\" offsetX=\"{s}\" offsetY=\"{s}\" alpha=\"0\"/>", .{ uri, values[0], values[1], values[2], values[3] })));
}
