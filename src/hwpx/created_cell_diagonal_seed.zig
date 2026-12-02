//! Authored default-grid resource cohort for a generated HWPX cell.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const head = @import("document_xml.zig").head_uri;
const gaps = @import("element_whitespace_gaps.zig");

fn attributeCount(a: std.mem.Allocator, tree: *const Tree, node: usize) !usize {
    var tag = try @import("xml_part_attributes.zig").parseStartTag(a, tree, node);
    defer tag.deinit(a);
    var count: usize = 0;
    for (tag.attributes) |attribute| {
        if (!try @import("../xml/root.zig").namespaces.isDeclaration(attribute.name)) count += 1;
    }
    return count;
}

fn hasAttribute(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8, expected: []const u8) !bool {
    const value = (try tree.attributeValue(a, node, "", name)) orelse return false;
    const text = try value.toUtf8(a, 64);
    defer a.free(text);
    return std.mem.eql(u8, text, expected);
}

/// The verified blank resource contains only four known edges. A partial
/// diagonal pair, existing stroke or opaque child remains on the strict path.
pub fn matches(a: std.mem.Allocator, tree: *const Tree, node: usize) !bool {
    const element = tree.elements[node];
    if (!element.is(head, "borderFill") or !gaps.empty(tree, node) or
        try attributeCount(a, tree, node) != 5 or
        (try tree.attributeValue(a, node, "", "id")) == null or
        !try hasAttribute(a, tree, node, "centerLine", "NONE")) return false;
    for ([_][]const u8{ "threeD", "shadow", "breakCellSeparateLine" }) |name|
        if (!try hasAttribute(a, tree, node, name, "0")) return false;

    var child = element.first_child;
    const first = child orelse return false;
    const solid = try hasAttribute(a, tree, first, "type", "SOLID");
    const style = if (solid) "SOLID" else "NONE";
    const width = if (solid) "0.12 mm" else "0.1 mm";
    for ([_][]const u8{ "leftBorder", "rightBorder", "topBorder", "bottomBorder" }) |name| {
        const index = child orelse return false;
        const edge = tree.elements[index];
        if (!edge.is(head, name) or edge.first_child != null or !gaps.empty(tree, index) or
            try attributeCount(a, tree, index) != 3 or
            !try hasAttribute(a, tree, index, "type", style) or
            !try hasAttribute(a, tree, index, "width", width) or
            !try hasAttribute(a, tree, index, "color", "#000000")) return false;
        child = edge.next_sibling;
    }
    return child == null;
}

pub fn initialize(a: std.mem.Allocator, tree: *const Tree, node: usize, limit: usize) !?[]u8 {
    if (!try matches(a, tree, node)) return null;
    const at = tree.elements[tree.elements[node].first_child.?].start_tag.start;
    return try @import("xml_source_writer.zig").write(a, tree.source, &.{.{
        .start = at,
        .end = at,
        .text = "",
        .serialized_xml = "<slash xmlns=\"" ++ head ++ "\" type=\"NONE\" Crooked=\"0\" isCounter=\"0\"/>" ++
            "<backSlash xmlns=\"" ++ head ++ "\" type=\"NONE\" Crooked=\"0\" isCounter=\"0\"/>",
    }}, limit);
}
