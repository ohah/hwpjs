//! Style, paragraph shape and character shape of a new text box, header or footer.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const xml = @import("document_xml.zig");
const values = @import("../model/control_insertion.zig");
const fields = @import("table_xml_fields.zig");

pub fn read(a: std.mem.Allocator, header: *const Tree, kind: values.Kind) !values.Resources {
    const names = kind.styleNames();
    var first: ?values.Resources = null;
    for (header.elements, 0..) |element, node| {
        if (!element.is(xml.head_uri, "style")) continue;
        const parent = element.parent orelse continue;
        if (!header.elements[parent].is(xml.head_uri, "styles")) continue;
        const id = (try fields.optionalUnsigned(a, header, node, "id", 4096)) orelse continue;
        const paragraph = (try fields.optionalUnsigned(a, header, node, "paraPrIDRef", 4096)) orelse continue;
        const character = (try fields.optionalUnsigned(a, header, node, "charPrIDRef", 4096)) orelse continue;
        // A character style cannot name the style of a paragraph.
        if (try equals(a, header, node, "type", "CHAR")) continue;
        const found: values.Resources = .{ .paragraph = paragraph, .character = character, .style = id };
        if (try equals(a, header, node, "name", names[0]) or try equals(a, header, node, "engName", names[1])) return found;
        if (first == null or id < first.?.style) first = found;
    }
    return first orelse error.MissingControlInsertStyle;
}

fn equals(a: std.mem.Allocator, header: *const Tree, node: usize, name: []const u8, expected: []const u8) !bool {
    const raw = try header.attributeValue(a, node, "", name) orelse return false;
    const text = try raw.toUtf8(a, 4096);
    defer a.free(text);
    return std.mem.eql(u8, std.mem.trim(u8, text, " \t\r\n"), expected);
}
