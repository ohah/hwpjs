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
const core_uri = @import("document_xml.zig").core_uri;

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
    // One that is kept in a way that nothing here knows stays out.
    out.image = image(a, header, node) catch null;
    return out;
}

const Picture = struct { brush: usize, image: usize, base: ?usize };

fn picture(tree: *const Tree, resource: usize) ?Picture {
    const brush = coreChild(tree, resource, "fillBrush") orelse return null;
    const own = coreChild(tree, brush, "imgBrush") orelse return null;
    return .{ .brush = own, .image = coreChild(tree, own, "img") orelse return null, .base = coreChild(tree, brush, "winBrush") };
}

fn coreChild(tree: *const Tree, parent: usize, name: []const u8) ?usize {
    var next = tree.elements[parent].first_child;
    while (next) |node| : (next = tree.elements[node].next_sibling) if (tree.elements[node].is(core_uri, name)) return node;
    return null;
}

fn signed(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !i64 {
    const text = try token(a, tree, node, name);
    return if (text.len == 0) 0 else std.fmt.parseInt(i64, text, 10);
}

fn image(a: std.mem.Allocator, tree: *const Tree, resource: usize) !?model.Image {
    const found = picture(tree, resource) orelse return null;
    const effect = try token(a, tree, found.image, "effect");
    const gray = std.mem.eql(u8, effect, "GRAY_SCALE");
    if (!gray and !std.mem.eql(u8, effect, "REAL_PIC")) return null;
    if (try signed(a, tree, found.image, "alpha") != 0) return null;
    const face = if (found.base) |base| try token(a, tree, base, "faceColor") else "";
    return .{
        .mode = std.meta.stringToEnum(model.ImageMode, try token(a, tree, found.brush, "mode")) orelse return null,
        .brightness = try signed(a, tree, found.image, "bright"),
        .contrast = try signed(a, tree, found.image, "contrast"),
        .gray = gray,
        .color = if (face.len == 7 and face[0] == '#') try std.fmt.parseInt(u32, face[1..], 16) else null,
    };
}

/// The file of the picture behind the pages of a section.
pub fn imageBytes(a: std.mem.Allocator, session: *const editor.Session, section: usize, max_bytes: usize) ![]u8 {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    var document = try @import("package.zig").inspectDocument(a, session.source, .{});
    defer document.deinit(a);
    var header = try document.readHeaderTree(a, .{});
    defer header.deinit(a);
    const tree = &session.sections[section].tree;
    const id = try fields.optionalUnsigned(a, tree, (try find(a, tree)).border, "borderFillIDRef", 4096) orelse 0;
    const found = picture(&header, try resources.sourceNode(a, &header, id)) orelse return error.MissingPageBackgroundImage;
    const links = @import("binary_reference_links.zig");
    var index = try links.Index.init(a, document.manifest);
    defer index.deinit(a);
    const target = links.resolve(&index, document.manifest, try token(a, &header, found.image, "binaryItemIDRef"));
    if (target.state != .embedded) return error.MissingPageBackgroundImage;
    return @import("embedded_image_source_bytes.zig").read(document.archive, document.manifest, target.item_index.?, max_bytes);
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
