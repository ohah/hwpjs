//! Floating drawings and pictures that become one object, and a group that becomes its members again.
const std = @import("std");
const model = @import("../model/section_rewrite.zig");
const writer = @import("xml_source_writer.zig");
const fields = @import("table_xml_fields.zig");
const orders = @import("object_order.zig");
const Work = @import("section_rewrite.zig").Work;
const Tree = @import("xml_part_tree.zig").Tree;
const uri = @import("document_xml.zig").paragraph_uri;
const kinds = [_][]const u8{ "rect", "ellipse", "line", "arc", "polygon", "curve", "pic", "container" };

fn known(w: *const Work, node: usize) bool {
    for (kinds) |name| if (fields.childIs(w.tree, node, name)) return true;
    return false;
}
/// The objects of a group, not those in the text of a box.
pub fn next(w: *const Work, node: ?usize) ?usize {
    var at = node;
    while (at) |value| : (at = w.tree.elements[value].next_sibling) if (known(w, value)) return value;
    return null;
}

pub fn group(w: *Work, request: model.Request) !void {
    const Entry = struct { member: model.Member, order: i32, size: [2]u32 };
    var entries: std.ArrayList(Entry) = .empty;
    var size = [2]i64{ 0, 0 };
    for (request.members) |member| {
        if (!known(w, member.node)) return error.UnsupportedGroupObject;
        try w.unlocked(member.node);
        if (try w.distance(member.node) == null) return error.UnsupportedInlineGroup;
        if (w.child(member.node, "caption") != null) return error.UnsupportedGroupCaption;
        _ = try w.host(member.node);
        const box = try w.need(member.node, "sz");
        const own = [2]u32{ try w.unsigned(box, "width"), try w.unsigned(box, "height") };
        size = .{ @max(size[0], @as(i64, member.x) + own[0]), @max(size[1], @as(i64, member.y) + own[1]) };
        try entries.append(w.a, .{ .member = member, .order = try w.signed(member.node, "zOrder"), .size = own });
    }
    if (size[0] > std.math.maxInt(i32) or size[1] > std.math.maxInt(i32)) return error.LimitExceeded;
    const anchor = entries.items[0];
    std.sort.block(Entry, entries.items, {}, struct {
        fn less(_: void, left: Entry, right: Entry) bool {
            return left.order < right.order;
        }
    }.less);
    var children: std.ArrayList(u8) = .empty;
    for (entries.items) |entry| {
        var changes: std.ArrayList(writer.Change) = .empty;
        try enter(w, &changes, entry.member.node, .{ entry.member.x, entry.member.y }, true);
        try children.appendSlice(w.a, try w.part(entry.member.node, &changes));
    }
    const first = anchor.member.node;
    const distance = (try w.distance(first)).?;
    const pos = try w.relocate(distance, .{ anchor.size[0], anchor.size[1] }, .{ -@as(i64, anchor.member.x), -@as(i64, anchor.member.y) }, size);
    var place: std.ArrayList(writer.Change) = .empty;
    try place.append(w.a, pos);
    const one = try w.matrices(model.identity, &.{.{ model.identity, model.identity }});
    const xml = try w.print("<hp:container xmlns:hp=\"{s}\" id=\"{d}\" zOrder=\"{d}\" numberingType=\"PICTURE\" textWrap=\"{s}\" textFlow=\"{s}\" lock=\"0\" dropcapstyle=\"None\" href=\"\" groupLevel=\"0\" instid=\"{d}\"><hp:offset x=\"0\" y=\"0\"/><hp:orgSz width=\"{d}\" height=\"{d}\"/><hp:curSz width=\"{d}\" height=\"{d}\"/><hp:flip horizontal=\"0\" vertical=\"0\"/><hp:rotationInfo angle=\"0\" centerX=\"{d}\" centerY=\"{d}\" rotateimage=\"1\"/>{s}{s}<hp:sz width=\"{d}\" widthRelTo=\"ABSOLUTE\" height=\"{d}\" heightRelTo=\"ABSOLUTE\" protect=\"0\"/>{s}{s}</hp:container>", .{
        uri,            try w.id(), entries.items[entries.items.len - 1].order, try w.text(first, "textWrap") orelse "TOP_AND_BOTTOM", try w.text(first, "textFlow") orelse "BOTH_SIDES",                         try w.id(), size[0], size[1], size[0], size[1], @divTrunc(size[0], 2), @divTrunc(size[1], 2), one,
        children.items, size[0],    size[1],                                    try w.part(distance.pos, &place),                      if (w.child(first, "outMargin")) |margin| w.tree.sourceOf(margin) else "",
    });
    for (entries.items) |entry| {
        try w.add(w.whole(entry.member.node, if (entry.member.node == first) xml else ""));
        try w.flow(entry.member.node);
    }
}
/// Every object below gets one more pair of matrices, because it is one level deeper.
fn enter(w: *const Work, changes: *std.ArrayList(writer.Change), node: usize, at: [2]i32, top: bool) !void {
    const level = try w.print("{d}", .{(try w.signed(node, "groupLevel")) + 1});
    try changes.append(w.a, if (top) try w.tag(node, &.{ "zOrder", "numberingType", "groupLevel" }, .{ "0", "NONE", level }) else try w.tag(node, &.{"groupLevel"}, .{level}));
    const offset = try w.need(node, "offset");
    try changes.append(w.a, try w.tag(offset, &.{ "x", "y" }, .{ try w.wrapped(try std.math.add(i32, try w.signed(offset, "x"), at[0])), try w.wrapped(try std.math.add(i32, try w.signed(offset, "y"), at[1])) }));
    const rendering = try w.rendering(node);
    var translation = rendering.translation;
    for (0..2) |axis| translation[axis * 3 + 2] += @floatFromInt(at[axis]);
    try changes.append(w.a, w.whole(rendering.node, try w.matrices(translation, try std.mem.concat(w.a, model.Pair, &.{ &.{.{ model.identity, model.identity }}, rendering.pairs }))));
    if (top) try w.remove(changes, node, &.{ "sz", "pos", "outMargin", "shapeComment", "label", "metaTag", "parameterset" });
    if (!fields.childIs(w.tree, node, "container")) return;
    var child = next(w, w.tree.elements[node].first_child);
    while (child) |value| : (child = next(w, w.tree.elements[value].next_sibling)) try enter(w, changes, value, at, false);
}

fn memberCount(w: *const Work, node: usize) u32 {
    var count: u32 = 0;
    var child = next(w, w.tree.elements[node].first_child);
    while (child) |value| : (child = next(w, w.tree.elements[value].next_sibling)) count += 1;
    return count;
}
/// The members need places of their own between the group and the objects above it.
pub fn raise(a: std.mem.Allocator, tree: *const Tree, node: usize, limit: usize) ![]const u8 {
    if (!fields.childIs(tree, node, "container")) return error.InvalidGroupTarget;
    const w: Work = .{ .a = a, .tree = tree, .limit = limit, .ids = &.{}, .order = 0 };
    const count = memberCount(&w, node);
    if (count == 0) return error.UnsupportedObjectStructure;
    const items = try orders.above(a, tree, node, count - 1);
    return if (items.len == 0) tree.source else orders.write(a, tree, items, limit);
}
pub fn ungroup(w: *Work, node: usize) !void {
    try w.unlocked(node);
    const distance = try w.distance(node) orelse return error.UnsupportedInlineGroup;
    if (w.child(node, "caption") != null) return error.UnsupportedGroupCaption;
    _ = try w.host(node);
    const box = try w.need(node, "sz");
    const outer = [2]i64{ try w.unsigned(box, "width"), try w.unsigned(box, "height") };
    const margin = if (w.child(node, "outMargin")) |value| w.tree.sourceOf(value) else "";
    const outside = try turnOf(w, node);
    var order = try w.signed(node, "zOrder");
    var out: std.ArrayList(u8) = .empty;
    var child = next(w, w.tree.elements[node].first_child);
    while (child) |value| : (child = next(w, w.tree.elements[value].next_sibling)) {
        const rendering = try w.rendering(value);
        const original = try w.need(value, "orgSz");
        const bounds = try model.bounds(try model.compose(rendering.translation, rendering.pairs), .{ @floatFromInt(try w.unsigned(original, "width")), @floatFromInt(try w.unsigned(original, "height")) });
        const at = [2]i64{ whole(bounds[0]), whole(bounds[1]) };
        const size = [2]i64{ whole(bounds[2]) - at[0], whole(bounds[3]) - at[1] };
        var changes: std.ArrayList(writer.Change) = .empty;
        try changes.append(w.a, try w.tag(value, &.{ "id", "zOrder", "numberingType", "textWrap", "textFlow", "groupLevel" }, .{
            try w.print("{d}", .{try w.id()}), try w.print("{d}", .{order}), "PICTURE", try w.text(node, "textWrap") orelse "TOP_AND_BOTTOM", try w.text(node, "textFlow") orelse "BOTH_SIDES", "0",
        }));
        try leave(w, &changes, value, rendering, .{ bounds[0], bounds[1] });
        const turn = model.together(outside, try turnOf(w, value));
        if (w.child(value, "flip")) |mirror|
            try changes.append(w.a, try w.tag(mirror, &.{ "horizontal", "vertical" }, .{ if (turn.flip[0]) "1" else "0", if (turn.flip[1]) "1" else "0" }));
        if (w.child(value, "rotationInfo")) |info|
            try changes.append(w.a, try w.tag(info, &.{ "angle", "centerX", "centerY" }, .{ try w.print("{d}", .{turn.angle}), try w.print("{d}", .{@divTrunc(size[0], 2)}), try w.print("{d}", .{@divTrunc(size[1], 2)}) }));
        var place: std.ArrayList(writer.Change) = .empty;
        try place.append(w.a, try w.relocate(distance, outer, at, size));
        const end = (w.tree.elements[value].end_tag orelse return error.UnsupportedObjectStructure).start;
        try changes.append(w.a, .{ .start = end, .end = end, .text = "", .serialized_xml = try w.print("<hp:sz xmlns:hp=\"{s}\" width=\"{d}\" widthRelTo=\"ABSOLUTE\" height=\"{d}\" heightRelTo=\"ABSOLUTE\" protect=\"0\"/>{s}{s}", .{ uri, size[0], size[1], try w.part(distance.pos, &place), margin }) });
        try out.appendSlice(w.a, try w.part(value, &changes));
        order += 1;
    }
    try w.add(w.whole(node, out.items));
    try w.flow(node);
}
fn turnOf(w: *const Work, node: usize) !model.Turn {
    const mirror = w.child(node, "flip");
    return .{
        .angle = if (w.child(node, "rotationInfo")) |info| try w.signed(info, "angle") else 0,
        .flip = if (mirror) |at| .{ try w.yes(at, "horizontal"), try w.yes(at, "vertical") } else .{ false, false },
    };
}
fn whole(value: f64) i64 {
    return @intFromFloat(@round(value));
}
fn leave(w: *const Work, changes: *std.ArrayList(writer.Change), node: usize, rendering: @import("section_rewrite.zig").Rendering, origin: [2]f64) !void {
    const alone = try model.leave(rendering.translation, rendering.pairs, origin);
    const pairs = try w.a.dupe(model.Pair, rendering.pairs[1..]);
    pairs[0] = alone.pair;
    try changes.append(w.a, w.whole(rendering.node, try w.matrices(alone.translation, pairs)));
    try changes.append(w.a, try w.tag(try w.need(node, "offset"), &.{ "x", "y" }, .{ try w.wrapped(@intCast(whole(alone.translation[2]))), try w.wrapped(@intCast(whole(alone.translation[5]))) }));
    if (!fields.childIs(w.tree, node, "container")) return;
    var child = next(w, w.tree.elements[node].first_child);
    while (child) |value| : (child = next(w, w.tree.elements[value].next_sibling)) {
        const level = (try w.signed(value, "groupLevel")) - 1;
        try changes.append(w.a, try w.tag(value, &.{"groupLevel"}, .{try w.print("{d}", .{level})}));
        try leave(w, changes, value, try w.rendering(value), origin);
    }
}
