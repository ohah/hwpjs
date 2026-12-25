//! Reads and writes the border and the background of the pages of a section. Hangul keeps three
//! definitions and draws the one for both pages.
const std = @import("std");
const editor = @import("editor_session.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const Change = @import("xml_source_writer.zig").Change;
const model = @import("../model/page_border.zig");
const resources = @import("border_fill_resource_patch.zig");
const fields = @import("table_xml_fields.zig");
const attributes = @import("xml_scalar_attributes_upsert.zig");
const uri = @import("document_xml.zig").paragraph_uri;

const Place = struct { border: usize, offset: usize, visibility: ?usize, order: u32 };

fn child(tree: *const Tree, parent: usize, name: []const u8) ?usize {
    var next = tree.elements[parent].first_child;
    while (next) |node| : (next = tree.elements[node].next_sibling) if (fields.childIs(tree, node, name)) return node;
    return null;
}

fn token(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) ![]const u8 {
    const raw = try tree.attributeValue(a, node, "", name) orelse return "";
    return std.mem.trim(u8, raw.borrowedNormalizedUtf8() orelse return "", " \t\r\n");
}

fn find(a: std.mem.Allocator, tree: *const Tree) !Place {
    var order: u32 = 0;
    for (tree.elements, 0..) |element, node| {
        if (!element.is(uri, "pageBorderFill")) continue;
        defer order += 1;
        if (!std.mem.eql(u8, try token(a, tree, node, "type"), "BOTH")) continue;
        const section = element.parent orelse continue;
        if (!tree.elements[section].is(uri, "secPr")) continue;
        return .{ .border = node, .offset = child(tree, node, "offset") orelse return error.MissingPageBorder, .visibility = child(tree, section, "visibility"), .order = order };
    }
    return error.MissingPageBorder;
}

fn pagesOf(text: []const u8) model.Pages {
    return if (std.mem.eql(u8, text, "HIDE_FIRST")) .not_first else if (std.mem.eql(u8, text, "SHOW_FIRST")) .first_only else .all;
}

pub fn read(a: std.mem.Allocator, session: *const editor.Session, section: usize) !model.Observed {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    const tree = &session.sections[section].tree;
    const place = try find(a, tree);
    const area = try token(a, tree, place.border, "fillArea");
    var out: model.Observed = .{
        .section = section,
        // The name of this value is the other way round.
        .basis = if (std.mem.eql(u8, try token(a, tree, place.border, "textBorder"), "CONTENT")) .paper else .page,
        .offsets = undefined,
        .header = std.mem.eql(u8, try token(a, tree, place.border, "headerInside"), "1"),
        .footer = std.mem.eql(u8, try token(a, tree, place.border, "footerInside"), "1"),
        .fill_area = if (std.mem.eql(u8, area, "PAGE")) .page else if (std.mem.eql(u8, area, "BORDER")) .border else .paper,
        .border_pages = if (place.visibility) |node| pagesOf(try token(a, tree, node, "border")) else .all,
        .fill_pages = if (place.visibility) |node| pagesOf(try token(a, tree, node, "fill")) else .all,
    };
    for (&out.offsets, fields.margin_names) |*offset, side| offset.* = std.math.cast(i32, try fields.optionalUnsigned(a, tree, place.offset, side, 4096) orelse 0) orelse 0;
    const id = try fields.optionalUnsigned(a, tree, place.border, "borderFillIDRef", 4096) orelse 0;
    const header = if (session.original_header) |*value| value else return out;
    const node = resources.sourceNode(a, header, id) catch |err| switch (err) {
        error.MissingBorderFillId => return out,
        else => return err,
    };
    const fill = try @import("border_fill_xml_patch.zig").observe(a, header, node, try @import("table_cell_background_session.zig").profile(session));
    out.edges = fill.edges;
    out.background = fill.background;
    return out;
}

pub const Written = struct { bytes: []u8, order: u32 };

/// `before` is the package that `current` was opened from.
pub fn write(a: std.mem.Allocator, before: []const u8, current: *const editor.Session, section: usize, value: model.Values, options: editor.Options) !Written {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    const limit = options.max_xml_bytes;
    const tree = &current.sections[section].tree;
    const place = try find(own, tree);
    var id = try fields.optionalUnsigned(own, tree, place.border, "borderFillIDRef", 4096) orelse 0;
    var header: ?@import("../zip/replace_writer.zig").Replacement = null;
    if (@import("../model/border_fill_patch.zig").has(value.patch(true))) {
        var document = try @import("package.zig").inspectDocument(own, before, .{});
        const source = try document.readHeaderTree(own, .{ .tree = .{ .max_xml_bytes = limit } });
        const known = resources.sourceNode(own, &source, id) catch |err| switch (err) {
            error.MissingBorderFillId => null,
            else => return err,
        };
        const result = try resources.write(own, &source, if (known == null) resources.first_id else id, value.patch(known != null), limit, try @import("table_cell_background_session.zig").profile(current));
        id = result.id;
        header = .{ .entry_index = document.manifest.items[source.item_index].entry_index orelse return error.ExternalHeaderXml, .bytes = result.bytes };
    }
    const number = struct {
        fn text(allocator: std.mem.Allocator, raw: u32) ![]const u8 {
            return std.fmt.allocPrint(allocator, "{d}", .{raw});
        }
    }.text;
    const flag = struct {
        fn text(on: bool) []const u8 {
            return if (on) "1" else "0";
        }
    }.text;
    const o = value.offsets;
    var changes: std.ArrayList(Change) = .empty;
    try change(own, &changes, tree, place.border, try attributes.write(own, tree, place.border, &.{ "borderFillIDRef", "textBorder", "headerInside", "footerInside", "fillArea" }, .{
        try number(own, id),
        if (value.basis == .paper) "CONTENT" else "PAPER",
        flag(value.header),
        flag(value.footer),
        switch (value.fill_area) {
            .paper => "PAPER",
            .page => "PAGE",
            .border => "BORDER",
        },
    }, limit));
    try change(own, &changes, tree, place.offset, try attributes.write(own, tree, place.offset, &.{ "left", "right", "top", "bottom" }, .{ try number(own, o.left), try number(own, o.right), try number(own, o.top), try number(own, o.bottom) }, limit));
    const pages: []const u8 = switch (value.pages) {
        .all => "SHOW_ALL",
        .not_first => "HIDE_FIRST",
        .first_only => "SHOW_FIRST",
    };
    if (place.visibility) |node| {
        try change(own, &changes, tree, node, try attributes.write(own, tree, node, &.{ "border", "fill" }, .{ pages, pages }, limit));
    } else if (value.pages != .all) return error.MissingPageBorder;
    std.mem.sort(Change, changes.items, {}, struct {
        fn inOrder(_: void, left: Change, right: Change) bool {
            return left.start < right.start;
        }
    }.inOrder);
    const xml = try @import("xml_source_writer.zig").write(own, tree.source, changes.items, limit);
    const replaced = [_]@import("../zip/replace_writer.zig").Replacement{ .{ .entry_index = current.sections[section].entry_index, .bytes = xml }, header orelse undefined };
    return .{ .bytes = try @import("../zip/replace_writer.zig").write(a, before, replaced[0..if (header == null) 1 else 2], .{ .max_output_bytes = options.max_output_bytes }), .order = place.order };
}

fn change(a: std.mem.Allocator, changes: *std.ArrayList(Change), tree: *const Tree, node: usize, tag: []const u8) !void {
    const span = tree.elements[node].start_tag;
    try changes.append(a, .{ .start = span.start, .end = span.end, .text = "", .serialized_xml = tag });
}
