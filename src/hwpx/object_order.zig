//! Values of `zOrder`. One edit can raise the objects above the moved one as well.
const std = @import("std");
const model = @import("../model/object_order.zig");
const editor = @import("editor_session.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const writer = @import("xml_source_writer.zig");
const fields = @import("table_xml_fields.zig");
const uri = @import("document_xml.zig").paragraph_uri;

/// An object outside a group. A chart has the switch that holds both of its forms.
const Object = struct { node: usize, first: usize, order: i32, floating: bool };

fn order(a: std.mem.Allocator, tree: *const Tree, node: usize) !?i32 {
    const raw = try tree.attributeValue(a, node, "", "zOrder") orelse return null;
    const text = try raw.toUtf8(a, 4096);
    defer a.free(text);
    return std.fmt.parseInt(i32, std.mem.trim(u8, text, " \t\r\n"), 10) catch error.InvalidObjectOrder;
}
fn floats(a: std.mem.Allocator, tree: *const Tree, node: usize) !bool {
    var child = tree.elements[node].first_child;
    while (child) |at| : (child = tree.elements[at].next_sibling) if (tree.elements[at].is(uri, "pos")) {
        const raw = try tree.attributeValue(a, at, "", "treatAsChar") orelse return true;
        return !(try fields.boolean(a, raw, 4096));
    };
    return false;
}
fn holder(tree: *const Tree, node: usize) ?usize {
    var result = node;
    var next = tree.elements[node].parent;
    while (next) |at| : (next = tree.elements[at].parent) {
        if (tree.elements[at].is(uri, "container")) return null;
        if (tree.elements[at].is(uri, "switch") and result == node) result = at;
        if (tree.elements[at].is(uri, "run")) break;
    }
    return result;
}
fn collect(a: std.mem.Allocator, tree: *const Tree) ![]Object {
    var output: std.ArrayList(Object) = .empty;
    errdefer output.deinit(a);
    for (tree.elements, 0..) |element, node| {
        if (!std.mem.eql(u8, element.name.uri, uri)) continue;
        const value = try order(a, tree, node) orelse continue;
        const owner = holder(tree, node) orelse continue;
        if (output.getLastOrNull()) |last| if (last.node == owner) continue;
        try output.append(a, .{ .node = owner, .first = node, .order = value, .floating = try floats(a, tree, node) });
    }
    return output.toOwnedSlice(a);
}
fn find(objects: []const Object, node: usize) ?usize {
    for (objects, 0..) |object, index| if (object.node == node) return index;
    return null;
}
/// An edit can number the nodes of a source anew. The place among its objects stays.
pub fn ordinal(a: std.mem.Allocator, tree: *const Tree, node: usize) !?usize {
    const objects = try collect(a, tree);
    defer a.free(objects);
    return find(objects, node);
}
pub fn count(a: std.mem.Allocator, tree: *const Tree) !usize {
    const objects = try collect(a, tree);
    defer a.free(objects);
    return objects.len;
}
/// New values that leave `room` places above an object.
pub fn above(a: std.mem.Allocator, tree: *const Tree, node: usize, room: u32) ![]model.Item {
    const objects = try collect(a, tree);
    defer a.free(objects);
    const own = objects[find(objects, node) orelse return error.InvalidObjectOrderTarget].order;
    var items: std.ArrayList(model.Item) = .empty;
    errdefer items.deinit(a);
    if (room != 0) for (objects) |object| if (object.order > own)
        try items.append(a, .{ .node = object.node, .order = try std.math.add(i32, object.order, std.math.cast(i32, room) orelse return error.LimitExceeded) });
    return items.toOwnedSlice(a);
}
pub fn nodeAt(a: std.mem.Allocator, tree: *const Tree, place: usize) !?usize {
    const objects = try collect(a, tree);
    defer a.free(objects);
    return if (place < objects.len) objects[place].node else null;
}
/// Another text or picture changes no object of the source, so that both sources list the same ones.
pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, request: model.Request, options: editor.Options) !?editor.Session {
    if (request.section >= session.sections.len) return error.InvalidObjectOrderTarget;
    const here = try collect(a, &session.sections[request.section].tree);
    defer a.free(here);
    var saved = try editor.open(a, before, options);
    defer saved.deinit();
    const tree = &saved.sections[request.section].tree;
    const objects = try collect(a, tree);
    defer a.free(objects);
    if (here.len != objects.len) return error.StaleObjectOrderTarget;
    for (here, objects) |left, right| if (left.order != right.order or left.floating != right.floating) return error.StaleObjectOrderTarget;
    const target = find(here, request.node) orelse return error.InvalidObjectOrderTarget;
    if (!objects[target].floating) return error.InvalidObjectOrderTarget;
    if ((try @import("object_geometry_owner.zig").protection(a, tree, objects[target].first)).locked) return error.ObjectOrderReadOnly;
    var items: std.ArrayList(model.Item) = .empty;
    defer items.deinit(a);
    for (objects) |object| if (object.floating) try items.append(a, .{ .node = object.node, .order = object.order });
    var saved_request = request;
    saved_request.node = objects[target].node;
    if (request.past) |node| saved_request.past = objects[find(here, node) orelse return error.InvalidObjectOrderTarget].node;
    const changes = try model.plan(a, items.items, saved_request);
    defer a.free(changes);
    if (changes.len == 0) return null;
    const edited = try write(a, tree, changes, options.max_xml_bytes);
    defer a.free(edited);
    const package = try @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = saved.sections[request.section].entry_index, .bytes = edited }}, .{ .max_output_bytes = options.max_output_bytes });
    defer a.free(package);
    return try editor.open(a, package, options);
}
pub fn write(a: std.mem.Allocator, tree: *const Tree, changes: []const model.Item, limit: usize) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    var values: std.AutoHashMapUnmanaged(usize, i32) = .empty;
    for (changes) |change| try values.put(scratch, change.node, change.order);
    var edits: std.ArrayList(writer.Change) = .empty;
    for (tree.elements, 0..) |element, node| {
        if (!std.mem.eql(u8, element.name.uri, uri) or try order(scratch, tree, node) == null) continue;
        const value = values.get(holder(tree, node) orelse continue) orelse continue;
        const text = try std.fmt.allocPrint(scratch, "{d}", .{value});
        const tag = try @import("xml_scalar_attributes_upsert.zig").write(scratch, tree, node, &.{"zOrder"}, .{text}, limit);
        try edits.append(scratch, .{ .start = element.start_tag.start, .end = element.start_tag.end, .text = "", .serialized_xml = tag });
    }
    return writer.write(a, tree.source, edits.items, limit);
}

test "HWPX object order reaches both forms of a chart and leaves groups and lines of text alone" {
    const a = std.testing.allocator;
    var tree = try @import("xml_part_tree.zig").parse(a, "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'><p:p><p:run>" ++
        "<p:rect zOrder='0'><p:pos treatAsChar='0'/></p:rect><p:pic zOrder='1'><p:pos treatAsChar='1'/></p:pic>" ++
        "<p:container zOrder='2'><p:rect zOrder='5'/><p:pos treatAsChar='0'/></p:container>" ++
        "<p:switch><p:case><p:chart zOrder='3'><p:pos treatAsChar='0'/></p:chart></p:case><p:default><p:ole zOrder='3'><p:pos treatAsChar='0'/></p:ole></p:default></p:switch>" ++
        "</p:run></p:p></s:sec>", .section, 0, 0, .{});
    defer tree.deinit(a);
    const objects = try collect(a, &tree);
    defer a.free(objects);
    try std.testing.expectEqual(@as(usize, 4), objects.len);
    try std.testing.expect(objects[0].floating and !objects[1].floating and objects[2].floating and objects[3].floating);
    try std.testing.expect(tree.elements[objects[3].node].is(uri, "switch"));
    const edited = try write(a, &tree, &.{ .{ .node = objects[3].node, .order = 7 }, .{ .node = objects[2].node, .order = 8 } }, 1 << 20);
    defer a.free(edited);
    try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, edited, "zOrder='7'"));
    try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, edited, "zOrder='8'"));
    try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, edited, "zOrder='5'"));
}
