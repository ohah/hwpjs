//! The light of a picture and the shadow of a shape.
const model = @import("../model/section_rewrite.zig");
const fields = @import("table_xml_fields.zig");
const Work = @import("section_rewrite.zig").Work;
const uri = @import("document_xml.zig").paragraph_uri;
const kinds = @import("drawing_paint_values.zig").shadow_types;

pub fn picture(w: *Work, request: model.Request) !void {
    if (!fields.childIs(w.tree, request.node, "pic")) return error.UnsupportedObjectLook;
    try w.unlocked(request.node);
    // The image itself is an element of another namespace.
    var next = w.tree.elements[request.node].first_child;
    const image = while (next) |at| : (next = w.tree.elements[at].next_sibling) {
        if (w.tree.elements[at].is("http://www.hancom.co.kr/hwpml/2011/core", "img")) break at;
    } else return error.UnsupportedObjectLook;
    try w.add(try w.tag(image, &.{ "bright", "contrast", "effect" }, .{ try w.print("{d}", .{request.x}), try w.print("{d}", .{request.y}), ([_][]const u8{ "REAL_PIC", "GRAY_SCALE", "BLACK_WHITE" })[@intCast(request.value)] }));
}
pub fn fixSize(w: *Work, request: model.Request) !void {
    try w.unlocked(request.node);
    try w.add(try w.tag(try w.need(request.node, "sz"), &.{"protect"}, .{if (request.value == 0) "0" else "1"}));
}
pub fn shadow(w: *Work, request: model.Request) !void {
    const node = request.node;
    for ([_][]const u8{ "rect", "ellipse", "line", "arc", "polygon", "curve" }) |name| {
        if (fields.childIs(w.tree, node, name)) break;
    } else return error.UnsupportedObjectLook;
    try w.unlocked(node);
    const values = .{ kinds[@intCast(request.value)], try w.print("#{X:0>6}", .{request.color}), try w.print("{d}", .{request.x}), try w.print("{d}", .{request.y}) };
    if (w.child(node, "shadow")) |at| return w.add(try w.tag(at, &.{ "type", "color", "offsetX", "offsetY" }, values));
    // It follows the line and the fill.
    var before = try w.need(node, "lineShape");
    var next = w.tree.elements[before].next_sibling;
    while (next) |at| : (next = w.tree.elements[at].next_sibling) {
        if (!w.tree.elements[at].is("http://www.hancom.co.kr/hwpml/2011/core", "fillBrush")) continue;
        before = at;
        break;
    }
    try w.add(w.after(before, try w.print("<hp:shadow xmlns:hp=\"{s}\" type=\"{s}\" color=\"{s}\" offsetX=\"{s}\" offsetY=\"{s}\" alpha=\"0\"/>", .{ uri, values[0], values[1], values[2], values[3] })));
}
