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
const pictures = @import("border_fill_picture.zig");
const picture = pictures.picture;
const token = pictures.token;
const replace = @import("../zip/replace_writer.zig");
const uri = @import("document_xml.zig").paragraph_uri;

const Profile = @import("source_color_profile.zig").Profile;

const Place = struct { border: usize, offset: usize, visibility: ?usize, order: u32 };

fn child(tree: *const Tree, parent: usize, name: []const u8) ?usize {
    var next = tree.elements[parent].first_child;
    while (next) |node| : (next = tree.elements[node].next_sibling) if (fields.childIs(tree, node, name)) return node;
    return null;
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

/// Where a section takes its first definitions. Not every program writes them, and our new
/// documents had none either.
const Vacancy = struct { at: usize, visibility: ?usize };
fn vacancy(tree: *const Tree) !Vacancy {
    for (tree.elements, 0..) |element, node| {
        if (!element.is(uri, "secPr")) continue;
        var at: ?usize = null;
        for ([_][]const u8{ "endNotePr", "footNotePr", "pagePr", "lineNumberShape", "visibility", "grid", "startNum" }) |name| {
            at = tree.elements[child(tree, node, name) orelse continue].end;
            break;
        }
        return .{ .at = at orelse break, .visibility = child(tree, node, "visibility") };
    }
    return error.MissingPageBorder;
}

/// The definitions of a section that had none, one each for both, the even and the odd pages.
fn definitions(own: std.mem.Allocator, id: u32, value: model.Values) ![]const u8 {
    const o = value.offsets;
    var out: std.ArrayList(u8) = .empty;
    for ([_][]const u8{ "BOTH", "EVEN", "ODD" }) |name| try out.print(own, "<hp:pageBorderFill xmlns:hp=\"{s}\" type=\"{s}\" borderFillIDRef=\"{d}\" textBorder=\"{s}\" headerInside=\"{d}\" footerInside=\"{d}\" fillArea=\"{s}\"><hp:offset left=\"{d}\" right=\"{d}\" top=\"{d}\" bottom=\"{d}\"/></hp:pageBorderFill>", .{
        uri,                        name,                       id,                        basisText(value.basis),
        @intFromBool(value.header), @intFromBool(value.footer), areaText(value.fill_area), o.left,
        o.right,                    o.top,                      o.bottom,
    });
    return out.items;
}
fn basisText(basis: model.Basis) []const u8 {
    return if (basis == .paper) "CONTENT" else "PAPER";
}
fn areaText(area: model.FillArea) []const u8 {
    return switch (area) {
        .paper => "PAPER",
        .page => "PAGE",
        .border => "BORDER",
    };
}

fn pagesOf(text: []const u8) model.Pages {
    return if (std.mem.eql(u8, text, "HIDE_FIRST")) .not_first else if (std.mem.eql(u8, text, "SHOW_FIRST")) .first_only else .all;
}

pub fn read(a: std.mem.Allocator, session: *const editor.Session, section: usize) !model.Observed {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    const tree = &session.sections[section].tree;
    const place = find(a, tree) catch |err| {
        if (err != error.MissingPageBorder) return err;
        _ = try vacancy(tree);
        return .{ .section = section, .basis = .page, .offsets = @splat(1417), .header = false, .footer = false, .fill_area = .paper, .border_pages = .all, .fill_pages = .all };
    };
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
    out.image = image(a, header, node, try @import("table_cell_background_session.zig").profile(session)) catch null;
    return out;
}

fn signed(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !i64 {
    const text = try token(a, tree, node, name);
    return if (text.len == 0) 0 else std.fmt.parseInt(i64, text, 10);
}

fn image(a: std.mem.Allocator, tree: *const Tree, resource: usize, profile: Profile) !?model.Image {
    const found = picture(tree, resource) orelse return null;
    const effect = try token(a, tree, found.image, "effect");
    const gray = std.mem.eql(u8, effect, "GRAY_SCALE");
    if (!gray and !std.mem.eql(u8, effect, "REAL_PIC")) return null;
    if (try signed(a, tree, found.image, "alpha") != 0) return null;
    return .{
        .mode = std.meta.stringToEnum(model.ImageMode, try token(a, tree, found.brush, "mode")) orelse return null,
        .brightness = try signed(a, tree, found.image, "bright"),
        .contrast = try signed(a, tree, found.image, "contrast"),
        .gray = gray,
        .color = try pictures.around(a, tree, found, profile),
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
    const found = picture(&header, try resources.sourceNode(a, &header, id)) orelse return error.MissingBackgroundImage;
    const links = @import("binary_reference_links.zig");
    var index = try links.Index.init(a, document.manifest);
    defer index.deinit(a);
    const target = links.resolve(&index, document.manifest, try token(a, &header, found.image, "binaryItemIDRef"));
    if (target.state != .embedded) return error.MissingBackgroundImage;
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
    const place: ?Place = find(own, tree) catch |err| switch (err) {
        error.MissingPageBorder => null,
        else => return err,
    };
    const free: ?Vacancy = if (place == null) try vacancy(tree) else null;
    var id = if (place) |own_place| try fields.optionalUnsigned(own, tree, own_place.border, "borderFillIDRef", 4096) orelse 0 else 0;
    const made = if ((try value.fill(true, .{ .picture = true })).has()) try pictures.make(own, before, current, id, value, limit) else null;
    if (made) |resource| id = resource.id;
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
    if (place) |found| {
        try change(own, &changes, tree, found.border, try attributes.write(own, tree, found.border, &.{ "borderFillIDRef", "textBorder", "headerInside", "footerInside", "fillArea" }, .{
            try number(own, id),
            basisText(value.basis),
            flag(value.header),
            flag(value.footer),
            areaText(value.fill_area),
        }, limit));
        try change(own, &changes, tree, found.offset, try attributes.write(own, tree, found.offset, &.{ "left", "right", "top", "bottom" }, .{ try number(own, o.left), try number(own, o.right), try number(own, o.top), try number(own, o.bottom) }, limit));
    } else try changes.append(own, .{ .start = free.?.at, .end = free.?.at, .text = "", .serialized_xml = try definitions(own, if (id == 0) resources.first_id else id, value) });
    const pages: []const u8 = switch (value.pages) {
        .all => "SHOW_ALL",
        .not_first => "HIDE_FIRST",
        .first_only => "SHOW_FIRST",
    };
    if (if (place) |found| found.visibility else free.?.visibility) |node| {
        try change(own, &changes, tree, node, try attributes.write(own, tree, node, &.{ "border", "fill" }, .{ pages, pages }, limit));
    } else if (value.pages != .all) return error.MissingPageBorder;
    std.mem.sort(Change, changes.items, {}, struct {
        fn inOrder(_: void, left: Change, right: Change) bool {
            return left.start < right.start;
        }
    }.inOrder);
    const xml = try @import("xml_source_writer.zig").write(own, tree.source, changes.items, limit);
    const replaced: replace.Replacement = .{ .entry_index = current.sections[section].entry_index, .bytes = xml };
    const bytes = if (made) |resource|
        try resource.write(a, own, before, replaced, options.max_output_bytes)
    else
        try replace.write(a, before, &.{replaced}, .{ .max_output_bytes = options.max_output_bytes });
    return .{ .bytes = bytes, .order = if (place) |found| found.order else 0 };
}

fn change(a: std.mem.Allocator, changes: *std.ArrayList(Change), tree: *const Tree, node: usize, tag: []const u8) !void {
    const span = tree.elements[node].start_tag;
    try changes.append(a, .{ .start = span.start, .end = span.end, .text = "", .serialized_xml = tag });
}
