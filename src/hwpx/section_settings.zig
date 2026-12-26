//! Reads and writes the start number of a section and what its first page hides.
const std = @import("std");
const editor = @import("editor_session.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const Change = @import("xml_source_writer.zig").Change;
const fields = @import("table_xml_fields.zig");
const attributes = @import("xml_scalar_attributes_upsert.zig");
const model = @import("../model/section_settings.zig");
const token = @import("border_fill_picture.zig").token;
const uri = @import("document_xml.zig").paragraph_uri;

const Place = struct { section: usize, start: usize, visibility: usize };
fn find(tree: *const Tree) !Place {
    for (tree.elements, 0..) |element, section| {
        if (!element.is(uri, "secPr")) continue;
        var start: ?usize = null;
        var visibility: ?usize = null;
        var next = element.first_child;
        while (next) |node| : (next = tree.elements[node].next_sibling) {
            if (fields.childIs(tree, node, "startNum")) start = node;
            if (fields.childIs(tree, node, "visibility")) visibility = node;
        }
        return .{ .section = section, .start = start orelse return error.MissingSectionSettings, .visibility = visibility orelse return error.MissingSectionSettings };
    }
    return error.MissingSectionSettings;
}

fn on(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !bool {
    const text = try token(a, tree, node, name);
    return std.mem.eql(u8, text, "1") or std.mem.eql(u8, text, "true");
}

pub fn read(a: std.mem.Allocator, session: *const editor.Session, section: usize) !model.Observed {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    const tree = &session.sections[section].tree;
    const place = try find(tree);
    const node = place.visibility;
    return .{
        .section = section,
        .page_start = try fields.optionalUnsigned(a, tree, place.start, "page", 4096) orelse 0,
        .hide_first = .{
            .header = try on(a, tree, node, "hideFirstHeader"),
            .footer = try on(a, tree, node, "hideFirstFooter"),
            .master_page = try on(a, tree, node, "hideFirstMasterPage"),
            .border = std.mem.eql(u8, try token(a, tree, node, "border"), "HIDE_FIRST"),
            .fill = std.mem.eql(u8, try token(a, tree, node, "fill"), "HIDE_FIRST"),
            .page_number = try on(a, tree, node, "hideFirstPageNum"),
        },
        .hide_empty_line = try on(a, tree, node, "hideFirstEmptyLine"),
        .outline = try fields.optionalUnsigned(a, tree, place.section, "outlineShapeIDRef", 4096) orelse 0,
    };
}

fn flag(value: bool) []const u8 {
    return if (value) "1" else "0";
}
/// One that shows on the first page only goes on doing so until it is hidden there.
fn pages(hidden: bool, now: []const u8) []const u8 {
    if (hidden) return "HIDE_FIRST";
    return if (std.mem.eql(u8, now, "SHOW_FIRST")) "SHOW_FIRST" else "SHOW_ALL";
}

pub fn write(a: std.mem.Allocator, before: []const u8, current: *const editor.Session, section: usize, value: model.Values, options: editor.Options) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    const limit = options.max_xml_bytes;
    const tree = &current.sections[section].tree;
    const place = try find(tree);
    const now = try read(own, current, section);
    const hidden = value.hide_first orelse now.hide_first;
    var changes: [3]Change = undefined;
    const tags = [_]struct { node: usize, xml: []const u8 }{
        .{ .node = place.section, .xml = try attributes.write(own, tree, place.section, &.{"outlineShapeIDRef"}, .{try std.fmt.allocPrint(own, "{d}", .{value.outline orelse now.outline})}, limit) },
        .{ .node = place.start, .xml = try attributes.write(own, tree, place.start, &.{"page"}, .{try std.fmt.allocPrint(own, "{d}", .{value.page_start orelse now.page_start})}, limit) },
        .{ .node = place.visibility, .xml = try attributes.write(own, tree, place.visibility, &.{ "hideFirstHeader", "hideFirstFooter", "hideFirstMasterPage", "border", "fill", "hideFirstPageNum", "hideFirstEmptyLine" }, .{
            flag(hidden.header),
            flag(hidden.footer),
            flag(hidden.master_page),
            pages(hidden.border, try token(own, tree, place.visibility, "border")),
            pages(hidden.fill, try token(own, tree, place.visibility, "fill")),
            flag(hidden.page_number),
            flag(value.hide_empty_line orelse now.hide_empty_line),
        }, limit) },
    };
    for (&changes, tags) |*change, tag| {
        const span = tree.elements[tag.node].start_tag;
        change.* = .{ .start = span.start, .end = span.end, .text = "", .serialized_xml = tag.xml };
    }
    if (changes[1].start > changes[2].start) std.mem.swap(Change, &changes[1], &changes[2]);
    const xml = try @import("xml_source_writer.zig").write(own, tree.source, &changes, limit);
    return @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = current.sections[section].entry_index, .bytes = xml }}, .{ .max_output_bytes = options.max_output_bytes });
}
