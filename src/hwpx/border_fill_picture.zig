//! The picture in the fill of a borderFill, behind a page or in a cell.
const std = @import("std");
const editor = @import("editor_session.zig");
const package = @import("package.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const Profile = @import("source_color_profile.zig").Profile;
const model = @import("../model/page_border.zig");
const resources = @import("border_fill_resource_patch.zig");
const package_image = @import("package_image_add.zig");
const replace = @import("../zip/replace_writer.zig");
const xml_attribute = @import("../xml/attribute_writer.zig");
const core_uri = @import("document_xml.zig").core_uri;

pub const Picture = struct { brush: usize, image: usize, base: ?usize };

pub fn picture(tree: *const Tree, resource: usize) ?Picture {
    const brush = coreChild(tree, resource, "fillBrush") orelse return null;
    const own = coreChild(tree, brush, "imgBrush") orelse return null;
    return .{ .brush = own, .image = coreChild(tree, own, "img") orelse return null, .base = coreChild(tree, brush, "winBrush") };
}

fn coreChild(tree: *const Tree, parent: usize, name: []const u8) ?usize {
    var next = tree.elements[parent].first_child;
    while (next) |node| : (next = tree.elements[node].next_sibling) if (tree.elements[node].is(core_uri, name)) return node;
    return null;
}

pub fn token(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) ![]const u8 {
    const raw = try tree.attributeValue(a, node, "", name) orelse return "";
    return std.mem.trim(u8, raw.borrowedNormalizedUtf8() orelse return "", " \t\r\n");
}

/// The color around a picture.
pub fn around(a: std.mem.Allocator, tree: *const Tree, found: Picture, profile: Profile) !?u32 {
    const base = found.base orelse return null;
    return @import("source_color_profile.zig").decode(profile, .win_brush_face_color, try token(a, tree, base, "faceColor"));
}

fn present(a: std.mem.Allocator, header: *const Tree, node: usize, profile: Profile) !model.Present {
    if (picture(header, node)) |found| return .{ .picture = true, .color = try around(a, header, found, profile) };
    const now = try @import("border_fill_xml_patch.zig").observeSelected(a, header, node, profile, @splat(false), true);
    const background = now.background orelse return .{};
    return .{ .color = if (background == .solid) background.solid.color else null };
}

/// The brush of a picture: a new file as it is, or the present one with everything that it has.
fn brushOf(own: std.mem.Allocator, header: *const Tree, node: ?usize, added: ?[]const u8, mode: ?model.ImageMode) ![]u8 {
    const form = "<imgBrush xmlns=\"{s}\" mode=\"{s}\"><img binaryItemIDRef=\"{s}\" bright=\"{s}\" contrast=\"{s}\" effect=\"{s}\" alpha=\"{s}\"/></imgBrush>";
    if (added) |id| return std.fmt.allocPrint(own, form, .{ core_uri, @tagName(mode.?), id, "0", "0", "REAL_PIC", "0" });
    const found = picture(header, node orelse return error.MissingBackgroundImage) orelse return error.MissingBackgroundImage;
    var values: [6][]const u8 = undefined;
    for (&values, [_][]const u8{ "mode", "binaryItemIDRef", "bright", "contrast", "effect", "alpha" }, 0..) |*value, name, index|
        value.* = try xml_attribute.encode(own, try token(own, header, if (index == 0) found.brush else found.image, name), 4096);
    return std.fmt.allocPrint(own, form, .{ core_uri, if (mode) |way| @tagName(way) else values[0], values[1], values[2], values[3], values[4], values[5] });
}

/// Puts the brush behind the color of the resource with this number, which is the last child.
fn withPicture(own: std.mem.Allocator, header: []const u8, item_index: usize, id: u32, brush: []const u8, limit: usize) ![]u8 {
    var tree = try @import("header_tree.zig").parse(own, header, item_index, .{ .max_xml_bytes = limit });
    const node = try resources.sourceNode(own, &tree, id);
    const fill = coreChild(&tree, node, "fillBrush");
    const end = tree.elements[fill orelse node].end_tag orelse return error.MissingBorderFillEndTag;
    const text = if (fill != null) brush else try std.fmt.allocPrint(own, "<fillBrush xmlns=\"{s}\">{s}</fillBrush>", .{ core_uri, brush });
    return @import("xml_source_writer.zig").write(own, header, &.{.{ .start = end.start, .end = end.start, .text = "", .serialized_xml = text }}, limit);
}

/// A new resource, and the file of its picture when that is new.
pub const Made = struct {
    id: u32,
    document: package.Document,
    header: replace.Replacement,
    added: ?package_image.Added,

    /// The package with this resource and another text of one section.
    pub fn write(self: *const Made, a: std.mem.Allocator, own: std.mem.Allocator, before: []const u8, section: replace.Replacement, limit: usize) ![]u8 {
        const file = self.added orelse return replace.write(a, before, &.{ section, self.header }, .{ .max_output_bytes = limit });
        const entries = self.document.archive.entries;
        const parts = [_]package_image.Part{
            .{ .name = entries[section.entry_index].name, .bytes = section.bytes },
            .{ .name = entries[self.header.entry_index].name, .bytes = self.header.bytes },
        };
        return package_image.write(a, own, &self.document, &parts, file, limit);
    }
};

/// `own` is an arena. `id` names the resource that the new one takes the rest from.
pub fn make(own: std.mem.Allocator, before: []const u8, current: *const editor.Session, id: u32, value: model.Values, limit: usize) !Made {
    const document = try package.inspectDocument(own, before, .{});
    const source = try document.readHeaderTree(own, .{ .tree = .{ .max_xml_bytes = limit } });
    const known = resources.sourceNode(own, &source, id) catch |err| switch (err) {
        error.MissingBorderFillId => null,
        else => return err,
    };
    const profile = try @import("table_cell_background_session.zig").profile(current);
    const fill = try value.fill(known != null, if (known) |node| try present(own, &source, node, profile) else .{});
    const result = try resources.write(own, &source, if (known == null) resources.first_id else id, fill.patch, limit, profile);
    const added = if (fill.picture == .new) try package_image.prepare(own, &document, try model.decodeFile(own, value.image.file.data)) else null;
    const bytes = if (fill.picture == .new or fill.picture == .kept)
        try withPicture(own, result.bytes, source.item_index, result.id, try brushOf(own, &source, known, if (added) |file| file.id else null, value.image.way()), limit)
    else
        result.bytes;
    return .{
        .id = result.id,
        .document = document,
        .header = .{ .entry_index = document.manifest.items[source.item_index].entry_index orelse return error.ExternalHeaderXml, .bytes = bytes },
        .added = added,
    };
}
