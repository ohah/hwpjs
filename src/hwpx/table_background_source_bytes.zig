//! Resolve a source cell's header brush image without inventing a picture node.
const std = @import("std");
const editor = @import("editor_session.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const zip = @import("../zip/archive.zig");
const manifest = @import("content_manifest.zig");
const borders = @import("table_border_sources.zig");
const links = @import("fill_brush_image_links.zig");

/// A rectangle's section element, kept distinct from cell, bullet and page keys.
pub const first_rectangle: usize = 0xe0000000;

pub fn read(a: std.mem.Allocator, session: *const editor.Session, section: usize, list_node: usize, max_bytes: usize) ![]u8 {
    // No element has this number. It asks for the picture behind the pages.
    if (list_node == std.math.maxInt(u32)) return @import("page_border.zig").imageBytes(a, session, section, max_bytes);
    const bullets = @import("bullet_picture.zig");
    if (list_node >= bullets.first_node) return bullets.read(a, session, list_node - bullets.first_node, max_bytes);
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    // There is no background-image edit intent. The preserved header remains authoritative.
    var document = try @import("package.zig").inspectDocument(a, session.source, .{});
    defer document.deinit(a);
    if (list_node >= first_rectangle)
        return readRectangle(a, document.archive, document.manifest, &session.sections[section].tree, list_node - first_rectangle, max_bytes);
    var header = try document.readHeaderTree(a, .{});
    defer header.deinit(a);
    return readTrees(a, document.archive, document.manifest, &session.sections[section].tree, &header, list_node, max_bytes);
}

pub fn readTrees(a: std.mem.Allocator, archive: zip.Archive, items: manifest.Manifest, section: *const Tree, header: *const Tree, list_node: usize, max_bytes: usize) ![]u8 {
    var report = try borders.readTrees(a, section, header);
    defer report.deinit(a);
    var selected: ?borders.Cell = null;
    for (report.cells) |cell| {
        if (cell.list_node != list_node) continue;
        if (selected != null) return error.AmbiguousTableBackgroundCell;
        selected = cell;
    }
    // A block of cells with a picture behind it is asked for by its own element.
    const zone_style = for (report.zones) |zone| {
        if (zone.zone_node == list_node) break zone.style_index;
    } else null;
    const style = report.styles[
        if (selected) |cell| cell.style_index orelse return error.MissingTableBackgroundStyle else zone_style orelse return error.MissingTableBackgroundCell
    ];
    const fill = style.fill_report orelse return error.MissingTableBackgroundImage;
    if (fill.brushes.len != 1) return error.AmbiguousTableBackgroundImage;
    const brush = fill.brushes[0];
    if (brush.part_kind != .header or brush.section_ordinal != null or brush.parent_element_index != style.node or brush.element_index != style.fill_node)
        return error.InvalidTableBackgroundOwner;
    var images = try links.inspect(a, items, &fill, .{});
    defer images.deinit(a);
    if (images.sites.len == 0) return error.MissingTableBackgroundImage;
    if (images.sites.len != 1) return error.AmbiguousTableBackgroundImage;
    const image = images.sites[0];
    if (image.brush_index != 0 or image.part_kind != .header or image.section_ordinal != null) return error.InvalidTableBackgroundOwner;
    switch (image.target.state) {
        .embedded => {},
        .external => return error.ExternalTableBackgroundImage,
        .absent, .empty, .missing => return error.MissingTableBackgroundImage,
    }
    return @import("embedded_image_source_bytes.zig").read(archive, items, image.target.item_index orelse return error.InvalidImageLinkReport, max_bytes);
}

pub fn readRectangle(a: std.mem.Allocator, archive: zip.Archive, items: manifest.Manifest, section: *const Tree, node: usize, max_bytes: usize) ![]u8 {
    const xml = @import("document_xml.zig");
    const child = @import("paragraph_display_children.zig").child;
    const binary = @import("binary_reference_links.zig");
    if (node >= section.elements.len or !section.elements[node].is(xml.paragraph_uri, "rect"))
        return error.InvalidRectangleOwner;
    var current = node;
    for ([_][]const u8{ "fillBrush", "imgBrush", "img" }) |name| {
        current = (try child(a, section, current, xml.core_uri, name)) orelse return error.MissingRectangleImage;
    }
    const reference = (try section.attributeValue(a, current, "", "binaryItemIDRef")) orelse return error.MissingRectangleImage;
    const name = try reference.toUtf8(a, 4096);
    defer a.free(name);
    var index = try binary.Index.init(a, items);
    defer index.deinit(a);
    const target = binary.resolve(&index, items, name);
    if (target.state == .external) return error.ExternalRectangleImage;
    if (target.state != .embedded) return error.MissingRectangleImage;
    return @import("embedded_image_source_bytes.zig").read(archive, items, target.item_index orelse return error.InvalidImageLinkReport, max_bytes);
}

test {
    _ = @import("table_background_source_bytes_tests.zig");
}
