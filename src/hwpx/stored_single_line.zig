//! Optional line measurements of an unedited, one-line HWPX body paragraph.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const hp = @import("document_xml.zig").paragraph_uri;
const fields = @import("table_xml_fields.zig");
const names = @import("line_segments.zig").field_names;

pub const Line = struct {
    height: u32,
    spacing: u32,
    width: u32,
};

fn plainRun(tree: *const Tree, run: usize) bool {
    var child = tree.elements[run].first_child;
    while (child) |i| : (child = tree.elements[i].next_sibling) {
        const element = tree.elements[i];
        if (element.is(hp, "secPr")) continue;
        if (element.is(hp, "ctrl")) {
            const col = element.first_child orelse return false;
            if (!tree.elements[col].is(hp, "colPr") or tree.elements[col].next_sibling != null) return false;
        } else if (!element.is(hp, "t") or element.first_child != null) return false;
    }
    return true;
}

/// The stored absolute y position is not an instruction to move the cursor.
/// Unusable caches are common after edits. Leave the measured flow intact.
pub fn read(a: std.mem.Allocator, tree: *const Tree, paragraph: usize) !?Line {
    var child = tree.elements[paragraph].first_child;
    var segment: ?usize = null;
    while (child) |i| : (child = tree.elements[i].next_sibling) {
        const element = tree.elements[i];
        if (element.is(hp, "run")) {
            if (!plainRun(tree, i)) return null;
            continue;
        }
        if (segment != null or !element.is(hp, "linesegarray")) return null;
        const one = element.first_child orelse return null;
        const line = tree.elements[one];
        if (!line.is(hp, "lineseg") or line.first_child != null or line.next_sibling != null) return null;
        segment = one;
    }
    const node = segment orelse return null;
    var raw: [names.len]?@import("../xml/root.zig").attribute_value.Value = @splat(null);
    try tree.unprefixedAttributeValues(a, node, &names, &raw);
    var values: [names.len]u32 = undefined;
    for (raw, &values) |attribute, *value| {
        value.* = fields.unsigned(a, attribute orelse return null, 64) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => return null,
        };
    }
    const textpos, _, const height, const text_height, const baseline, const spacing, const x, const width, const flags = values;
    // These are the first and last segments of a text line, on the entire column.
    if (textpos != 0 or x != 0 or width == 0 or flags != 0x60000) return null;
    if (height == 0 or text_height != height or baseline == 0 or baseline > height) return null;
    if (width > std.math.maxInt(i32) or height > std.math.maxInt(i32) or spacing > std.math.maxInt(i32)) return null;
    return .{ .height = height, .spacing = spacing, .width = width };
}
