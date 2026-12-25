//! Adds a style with the shapes of a paragraph, or gives those shapes to a style that is there. The
//! paragraph takes the style. Paragraphs that look like a changed style go on looking like it, and
//! what was formatted by hand stays.
const std = @import("std");
const editor = @import("editor_session.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const Change = @import("xml_source_writer.zig").Change;
const Replacement = @import("../zip/replace_writer.zig").Replacement;
const Values = @import("../model/paragraph_style_definition.zig").Values;
const attributes = @import("xml_scalar_attributes_upsert.zig");
const fields = @import("table_xml_fields.zig");
const xml = @import("document_xml.zig");

const Shapes = struct { paragraph: u32, character: u32 };

fn unsigned(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !?u32 {
    return fields.optionalUnsigned(a, tree, node, name, 4096);
}

fn number(a: std.mem.Allocator, value: u32) ![]const u8 {
    return std.fmt.allocPrint(a, "{d}", .{value});
}

/// The first run with text says how the letters look.
fn shapesOf(a: std.mem.Allocator, tree: *const Tree, paragraph: usize) !Shapes {
    var chosen: ?usize = null;
    var run = tree.elements[paragraph].first_child;
    find: while (run) |node| : (run = tree.elements[node].next_sibling) {
        if (!fields.childIs(tree, node, "run")) continue;
        if (chosen == null) chosen = node;
        var child = tree.elements[node].first_child;
        while (child) |text| : (child = tree.elements[text].next_sibling) if (fields.childIs(tree, text, "t") and tree.elements[text].end_tag != null and tree.elements[text].end_tag.?.start > tree.elements[text].start_tag.end) {
            chosen = node;
            break :find;
        };
    }
    return .{
        .paragraph = try unsigned(a, tree, paragraph, "paraPrIDRef") orelse return error.MissingParagraphShapeReference,
        .character = try unsigned(a, tree, chosen orelse return error.MissingTextRun, "charPrIDRef") orelse return error.MissingTextRun,
    };
}

fn replace(a: std.mem.Allocator, changes: *std.ArrayList(Change), tree: *const Tree, node: usize, tag: []const u8) !void {
    const span = tree.elements[node].start_tag;
    try changes.append(a, .{ .start = span.start, .end = span.end, .text = "", .serialized_xml = tag });
}

fn finish(a: std.mem.Allocator, tree: *const Tree, changes: []Change, limit: usize) ![]u8 {
    std.mem.sort(Change, changes, {}, struct {
        fn before(_: void, left: Change, right: Change) bool {
            return left.start < right.start;
        }
    }.before);
    return @import("xml_source_writer.zig").write(a, tree.source, changes, limit);
}

/// `before` is the package that `current` was opened from.
pub fn write(a: std.mem.Allocator, before: []const u8, current: *const editor.Session, section: usize, paragraph: usize, value: Values, options: editor.Options) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    const limit = options.max_xml_bytes;
    const target = &current.sections[section].tree;
    const shapes = try shapesOf(own, target, paragraph);

    var document = try @import("package.zig").inspectDocument(own, before, .{});
    const header = try document.readHeaderTree(own, .{ .tree = .{ .max_xml_bytes = limit } });
    var list: ?usize = null;
    var last: usize = 0;
    var count: u32 = 0;
    var next: u32 = 0;
    var known: ?usize = null;
    for (header.elements, 0..) |element, node| {
        if (element.is(xml.head_uri, "styles")) {
            if (list != null) return error.UnsupportedStyleList;
            list = node;
        }
        if (list == null or element.parent != list or !element.is(xml.head_uri, "style")) continue;
        last = node;
        count += 1;
        const id = try unsigned(own, &header, node, "id") orelse return error.UnsupportedStyleList;
        next = @max(next, id +| 1);
        if (value.id == id) known = node;
        if (value.id == null) if (try header.attributeValue(own, node, "", "name")) |name| if (std.mem.eql(u8, try name.toUtf8(own, 4096), value.name)) return error.StyleNameExists;
    }
    if (count == 0) return error.MissingControlInsertStyle;

    var definitions: std.ArrayList(Change) = .empty;
    var old: ?Shapes = null;
    const id = value.id orelse next;
    if (value.id != null) {
        const node = known orelse return error.InvalidStyleReference;
        const kind = try header.attributeValue(own, node, "", "type");
        if (kind == null or !std.mem.eql(u8, try kind.?.toUtf8(own, 4096), "PARA")) return error.InvalidStyleReference;
        old = .{ .paragraph = try unsigned(own, &header, node, "paraPrIDRef") orelse return error.InvalidStyleReference, .character = try unsigned(own, &header, node, "charPrIDRef") orelse return error.InvalidStyleReference };
        try replace(own, &definitions, &header, node, try attributes.write(own, &header, node, &.{ "paraPrIDRef", "charPrIDRef" }, .{ try number(own, shapes.paragraph), try number(own, shapes.character) }, limit));
    } else {
        const element = header.elements[last];
        const tag = header.source[element.start_tag.start + 1 .. element.start_tag.end];
        const name = try @import("../xml/attribute_writer.zig").encode(own, value.name, limit);
        try definitions.append(own, .{ .start = element.end, .end = element.end, .text = "", .serialized_xml = try std.fmt.allocPrint(own, "<{s} id=\"{d}\" type=\"PARA\" name=\"{s}\" engName=\"\" paraPrIDRef=\"{d}\" charPrIDRef=\"{d}\" nextStyleIDRef=\"{d}\" langID=\"1042\" lockForm=\"0\"/>", .{ tag[0..std.mem.indexOfAny(u8, tag, " \t\r\n/>").?], id, name, shapes.paragraph, shapes.character, id }) });
        try replace(own, &definitions, &header, list.?, try attributes.write(own, &header, list.?, &.{"itemCnt"}, .{try number(own, count + 1)}, limit));
    }
    var replacements: std.ArrayList(Replacement) = .empty;
    try replacements.append(own, .{ .entry_index = document.manifest.items[header.item_index].entry_index orelse return error.ExternalHeaderXml, .bytes = try finish(own, &header, definitions.items, limit) });

    for (current.sections, 0..) |*part, index| {
        const tree = &part.tree;
        var changes: std.ArrayList(Change) = .empty;
        for (tree.elements, 0..) |element, node| {
            if (!element.is(xml.paragraph_uri, "p")) continue;
            const own_paragraph = index == section and node == paragraph;
            const follows = old != null and try unsigned(own, tree, node, "styleIDRef") == id;
            const reshaped = follows and try unsigned(own, tree, node, "paraPrIDRef") == old.?.paragraph and old.?.paragraph != shapes.paragraph;
            var looks = reshaped;
            if (own_paragraph) {
                try replace(own, &changes, tree, node, try attributes.write(own, tree, node, &.{"styleIDRef"}, .{try number(own, id)}, limit));
            } else if (reshaped) {
                try replace(own, &changes, tree, node, try attributes.write(own, tree, node, &.{"paraPrIDRef"}, .{try number(own, shapes.paragraph)}, limit));
            }
            if (!follows or own_paragraph) continue;
            var child = element.first_child;
            while (child) |run| : (child = tree.elements[run].next_sibling) {
                if (!fields.childIs(tree, run, "run") or old.?.character == shapes.character) continue;
                if (try unsigned(own, tree, run, "charPrIDRef") != old.?.character) continue;
                looks = true;
                try replace(own, &changes, tree, run, try attributes.write(own, tree, run, &.{"charPrIDRef"}, .{try number(own, shapes.character)}, limit));
            }
            if (!looks) continue;
            // Its lines were measured with the old shapes.
            child = element.first_child;
            while (child) |cache| : (child = tree.elements[cache].next_sibling) if (fields.childIs(tree, cache, "linesegarray")) try changes.append(own, .{ .start = tree.elements[cache].start_tag.start, .end = tree.elements[cache].end, .text = "", .serialized_xml = "" });
        }
        if (changes.items.len != 0) try replacements.append(own, .{ .entry_index = part.entry_index, .bytes = try finish(own, tree, changes.items, limit) });
    }
    return @import("../zip/replace_writer.zig").write(a, before, replacements.items, .{ .max_output_bytes = options.max_output_bytes });
}
