//! A new caption for the object at a place in a paragraph.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const Session = @import("editor_session.zig").Session;
const Change = @import("xml_source_writer.zig").Change;
const values = @import("../model/control_insertion.zig");
const anchors = @import("run_anchor.zig");
const fields = @import("table_xml_fields.zig");
const uri = @import("document_xml.zig").paragraph_uri;

pub const Place = struct { section: usize, paragraph: usize, unit: u32, text: []const u8 };
const Kind = struct { number: []const u8, label: []const u8 };

fn kindOf(kind: anchors.Kind) !Kind {
    return switch (kind) {
        .table => .{ .number = "TABLE", .label = "표" },
        .equation => .{ .number = "EQUATION", .label = "수식" },
        .picture, .rectangle, .ellipse, .polygon, .line, .connector_line, .container, .ole => .{ .number = "PICTURE", .label = "그림" },
        else => error.UnsupportedCaptionOwner,
    };
}

/// Every object takes one unit of the text, so their order in it finds the element.
fn objectAt(tree: *const Tree, place: Place) !usize {
    var ordinal: usize = 0;
    var unit: u32 = 0;
    var points = (std.unicode.Utf8View.init(place.text) catch return error.InvalidTextPosition).iterator();
    while (points.nextCodepoint()) |point| {
        if (unit >= place.unit) {
            if (unit != place.unit or point != 0xfffc) return error.MissingCaptionOwner;
            break;
        }
        ordinal += @intFromBool(point == 0xfffc);
        unit += if (point > 0xffff) 2 else 1;
    } else return error.MissingCaptionOwner;
    var run = tree.elements[place.paragraph].first_child;
    while (run) |index| : (run = tree.elements[index].next_sibling) {
        if (!fields.childIs(tree, index, "run")) continue;
        var child = tree.elements[index].first_child;
        while (child) |node| : (child = tree.elements[node].next_sibling) {
            if (anchors.kind(tree, node) == null) continue;
            if (ordinal == 0) return node;
            ordinal -= 1;
        }
    }
    return error.MissingCaptionOwner;
}

fn childOf(tree: *const Tree, parent: usize, name: []const u8) ?usize {
    var child = tree.elements[parent].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling) if (fields.childIs(tree, node, name)) return node;
    return null;
}

/// Hangul counts every object of a kind, with a caption or without.
fn numberOf(a: std.mem.Allocator, session: *const Session, section: usize, object: usize, kind: []const u8) !u32 {
    var last: u32 = 0;
    for (session.sections[0 .. section + 1], 0..) |*part, index| for (part.tree.elements, 0..) |element, node| {
        const own = index == section and node == object;
        if (index == section and node > object) break;
        if (element.is(uri, "newNum") and try named(a, &part.tree, node, "numType", kind)) {
            last = (fields.optionalUnsigned(a, &part.tree, node, "num", 4096) catch null orelse continue) -| 1;
        } else if (own or try named(a, &part.tree, node, "numberingType", kind)) last +|= 1;
    };
    return last;
}

fn named(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8, expected: []const u8) !bool {
    const raw = try tree.attributeValue(a, node, "", name) orelse return false;
    return std.mem.eql(u8, raw.borrowedNormalizedUtf8() orelse return false, expected);
}

/// New bytes of the section, and the place of the caption among those of its section.
pub const Written = struct { xml: []u8, order: u32 };

pub fn write(a: std.mem.Allocator, session: *const Session, place: Place, value: values.Caption, resources: values.Resources, paragraph_id: u32, limit: usize) !Written {
    const tree = &session.sections[place.section].tree;
    const object = try objectAt(tree, place);
    const kind = try kindOf(anchors.kind(tree, object).?);
    if (childOf(tree, object, "caption") != null) return error.ControlCaptionExists;
    const at = tree.elements[childOf(tree, object, "outMargin") orelse return error.UnsupportedCaptionOwner].end;
    const size = childOf(tree, object, "sz") orelse return error.UnsupportedCaptionOwner;
    const width = try fields.optionalUnsigned(a, tree, size, "width", 4096) orelse return error.UnsupportedCaptionOwner;
    const number = try numberOf(a, session, place.section, object, kind.number);
    const fragment = try @import("control_insert_xml.zig").caption(a, value, .{ .label = kind.label, .kind = kind.number, .number = number }, width, paragraph_id, resources);
    defer a.free(fragment);
    var order: u32 = 0;
    for (tree.elements) |element| order += @intFromBool(element.is(uri, "caption") and element.start_tag.start < at);
    // The line that holds the object gets another height.
    const cache = if (childOf(tree, place.paragraph, "linesegarray")) |node| tree.elements[node] else null;
    var changes = [_]Change{ .{ .start = at, .end = at, .text = "", .serialized_xml = fragment }, undefined };
    if (cache) |element| changes[1] = .{ .start = element.start_tag.start, .end = element.end, .text = "", .serialized_xml = "" };
    return .{ .xml = try @import("xml_source_writer.zig").write(a, tree.source, changes[0..if (cache == null) 1 else 2], limit), .order = order };
}
