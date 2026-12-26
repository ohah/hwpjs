//! Divides a section before one of its paragraphs. The new section takes the settings and the columns
//! that hold there. Files keep the names of their sections in order, so the ones behind it move on by one name.
const std = @import("std");
const editor = @import("editor_session.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const writer = @import("xml_source_writer.zig");
const package_add = @import("package_image_add.zig");
const fields = @import("table_xml_fields.zig");
const document_xml = @import("document_xml.zig");
const xml_module = @import("../xml/root.zig");
const uri = document_xml.paragraph_uri;
const opf_uri = "http://www.idpf.org/2007/opf/";
const xml_limit = 16 * 1024 * 1024;

const Ends = struct {
    source: []const u8,
    manifest: ?usize = null,
    spine: ?usize = null,
    fn tag(raw: *anyopaque, value: xml_module.tags.Tag, scope: *const xml_module.namespaces.State, depth: usize) anyerror!void {
        const self: *Ends = @ptrCast(@alignCast(raw));
        if (depth != 2 or value.kind != .end) return;
        const at = @intFromPtr(value.raw.ptr) - @intFromPtr(self.source.ptr);
        const element = @import("xml_attributes.zig").element;
        if (try element(value, scope, opf_uri, "manifest")) self.manifest = at;
        if (try element(value, scope, opf_uri, "spine")) self.spine = at;
    }
};

/// The definitions that hold at a paragraph of the body.
fn definitions(own: std.mem.Allocator, tree: *const Tree, paragraph: usize) ![]const u8 {
    var section: ?usize = null;
    var column: ?usize = null;
    for (tree.elements[0..paragraph], 0..) |element, node| {
        if (element.is(uri, "secPr")) section = node;
        if (!element.is(uri, "colPr")) continue;
        // Cells and boxes have definitions of their own.
        const owner = try @import("paragraph_site_owner.zig").ancestor(tree, node);
        const parent = tree.elements[owner].parent orelse continue;
        if (tree.elements[parent].parent == null) column = node;
    }
    const secpr = section orelse return error.MissingSectionSettings;
    const columns = column orelse return error.MissingColumnDefinition;
    const run = tree.elements[secpr].parent orelse return error.MissingSectionSettings;
    const ctrl = tree.elements[columns].parent orelse return error.MissingColumnDefinition;
    const character = try fields.optionalUnsigned(own, tree, run, "charPrIDRef", 4096) orelse 0;
    // Both come from this part, whose root names their prefixes.
    return std.fmt.allocPrint(own, "<hp:run xmlns:hp=\"{s}\" charPrIDRef=\"{d}\">{s}{s}</hp:run>", .{ uri, character, tree.source[tree.elements[secpr].start_tag.start..tree.elements[secpr].end], tree.source[tree.elements[ctrl].start_tag.start..tree.elements[ctrl].end] });
}

pub fn write(a: std.mem.Allocator, before: []const u8, current: *const editor.Session, section: usize, paragraph: usize, options: editor.Options) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    const limit = options.max_xml_bytes;
    const tree = &current.sections[section].tree;
    const root = tree.elements[paragraph].parent orelse return error.UnsupportedControlInsertOwner;
    if (tree.elements[root].parent != null) return error.UnsupportedControlInsertOwner;
    const first = tree.elements[root].first_child orelse return error.UnsupportedControlInsertOwner;
    // A section holds a paragraph at least.
    if (first == paragraph) return error.EmptySectionBeforeBreak;
    const at = tree.elements[paragraph].start_tag;
    const end = (tree.elements[root].end_tag orelse return error.UnsupportedControlInsertOwner).start;
    // The paragraph begins the page of its section already.
    var tag: []const u8 = tree.source[at.start..at.end];
    for ([_][]const u8{ "pageBreak", "columnBreak" }) |name| {
        const set = try fields.optionalUnsigned(own, tree, paragraph, name, 4096) orelse 0;
        if (set == 0) continue;
        tag = try @import("xml_scalar_attributes_upsert.zig").write(own, tree, paragraph, &.{ "pageBreak", "columnBreak" }, .{ "0", "0" }, limit);
        break;
    }
    if (std.mem.endsWith(u8, tag, "/>")) return error.UnsupportedControlInsertOwner;
    const left = try std.mem.concat(own, u8, &.{ tree.source[0..at.start], tree.source[end..] });
    const right = try std.mem.concat(own, u8, &.{ tree.source[0..tree.elements[first].start_tag.start], tag, try definitions(own, tree, paragraph), tree.source[at.end..] });
    var document = try @import("package.zig").inspectDocument(own, before, .{});
    const entries = document.archive.entries;
    // Every line of both parts gets another place.
    const cache = @import("page_settings_layout_cache.zig");
    var parts: std.ArrayList(package_add.Part) = .empty;
    var carried: []const u8 = undefined;
    for (section..current.sections.len) |index| {
        const own_bytes = if (index == section) try cache.remove(own, left, index, tree.item_index, limit) else carried;
        try parts.append(own, .{ .name = entries[current.sections[index].entry_index].name, .bytes = own_bytes });
        carried = if (index == section) try cache.remove(own, right, index, tree.item_index, limit) else current.sections[index].tree.source;
    }
    // The header counts the sections.
    var header = try document.readHeaderTree(own, .{ .tree = .{ .max_xml_bytes = limit } });
    const head = header.elements[0].start_tag;
    const count = try @import("xml_scalar_attributes_upsert.zig").write(own, &header, 0, &.{"secCnt"}, .{try std.fmt.allocPrint(own, "{d}", .{current.sections.len + 1})}, limit);
    try parts.append(own, .{
        .name = entries[document.manifest.items[header.item_index].entry_index orelse return error.ExternalHeaderXml].name,
        .bytes = try writer.write(own, header.source, &.{.{ .start = head.start, .end = head.end, .text = "", .serialized_xml = count }}, limit),
    });
    var names: std.StringHashMapUnmanaged(void) = .empty;
    for (entries) |entry| try names.put(own, entry.name, {});
    for (document.manifest.items) |item| try names.put(own, item.id, {});
    var number = current.sections.len;
    const id, const path = while (true) : (number += 1) {
        const id = try std.fmt.allocPrint(own, "section{d}", .{number});
        const path = try std.fmt.allocPrint(own, "Contents/section{d}.xml", .{number});
        if (!names.contains(id) and !names.contains(path)) break .{ id, path };
    };
    const entry = document.archive.find(document.container.path) orelse return error.MissingContentManifest;
    const opf = try document.archive.decode(entry, xml_limit);
    var ends: Ends = .{ .source = opf };
    _ = try document_xml.visitBytes(own, opf, xml_limit, .{}, .{ .context = &ends, .on_tag = Ends.tag });
    const item = try std.fmt.allocPrint(own, "<opf:item xmlns:opf=\"{s}\" id=\"{s}\" href=\"{s}\" media-type=\"application/xml\"/>", .{ opf_uri, id, path });
    const reference = try std.fmt.allocPrint(own, "<opf:itemref xmlns:opf=\"{s}\" idref=\"{s}\" linear=\"yes\"/>", .{ opf_uri, id });
    const manifest = ends.manifest orelse return error.MissingContentManifest;
    const spine = ends.spine orelse return error.MissingContentManifest;
    if (spine <= manifest) return error.MissingContentManifest;
    return package_add.write(a, own, &document, parts.items, .{
        .id = id,
        .file = .{ .name = path, .bytes = carried },
        .manifest = .{ .name = document.container.path, .bytes = try writer.write(own, opf, &.{
            .{ .start = manifest, .end = manifest, .text = "", .serialized_xml = item },
            .{ .start = spine, .end = spine, .text = "", .serialized_xml = reference },
        }, xml_limit) },
    }, options.max_output_bytes);
}
