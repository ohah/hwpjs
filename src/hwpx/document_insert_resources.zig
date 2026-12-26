//! Fonts, shapes, styles, numbers and files that the text of another HWPX document names.
//! One that this document has already is shared, and the others come along under a free number.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const Tag = @import("../xml/root.zig").tags.Tag;
const package = @import("package.zig");
const names = @import("document_xml.zig");
const qname = @import("../xml/root.zig").qname;
const namespaces = @import("../xml/root.zig").namespaces;
const encode = @import("../xml/attribute_writer.zig").encode;
const Part = @import("package_image_add.zig").Part;
const hh = names.head_uri;
const opf_uri = "http://www.idpf.org/2007/opf/";

pub const Edit = struct { start: usize, end: usize, text: []const u8 };

/// Part of the source with these edits. Edits at one place stay in their order.
pub fn compose(a: std.mem.Allocator, source: []const u8, from: usize, to: usize, edits: []Edit, limit: usize) ![]u8 {
    std.mem.sort(Edit, edits, {}, struct {
        fn less(_: void, left: Edit, right: Edit) bool {
            return left.start < right.start;
        }
    }.less);
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    var at = from;
    for (edits) |edit| {
        if (edit.start < at or edit.end < edit.start or edit.end > to) return error.InvalidSourceSpan;
        try append(a, &out, source[at..edit.start], limit);
        try append(a, &out, edit.text, limit);
        at = edit.end;
    }
    try append(a, &out, source[at..to], limit);
    return out.toOwnedSlice(a);
}
pub fn append(a: std.mem.Allocator, out: *std.ArrayList(u8), bytes: []const u8, limit: usize) !void {
    if (bytes.len > limit -| out.items.len) return error.LimitExceeded;
    try out.appendSlice(a, bytes);
}

/// The place of an attribute value in the source, without its quotes.
pub fn span(tree: *const Tree, raw: []const u8) Edit {
    const start = @intFromPtr(raw.ptr) - @intFromPtr(tree.source.ptr);
    return .{ .start = start, .end = start + raw.len, .text = "" };
}
pub fn attribute(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !?[]const u8 {
    const value = try tree.attributeValue(a, node, "", name) orelse return null;
    if (value.text.encoding != .utf8) return error.UnsupportedInsertEncoding;
    return value.text.raw;
}
pub fn number(raw: []const u8) ?u32 {
    return std.fmt.parseInt(u32, std.mem.trim(u8, raw, " \t\r\n"), 10) catch null;
}

const Kind = enum { border, character, tab, numbering, bullet, paragraph, style };
const group_names = [_][]const u8{ "borderFills", "charProperties", "tabProperties", "numberings", "bullets", "paraProperties", "styles" };
const entry_names = [_][]const u8{ "borderFill", "charPr", "tabPr", "numbering", "bullet", "paraPr", "style" };
const languages = [_][]const u8{ "HANGUL", "LATIN", "HANJA", "JAPANESE", "OTHER", "SYMBOL", "USER" };
const font_names = [_][]const u8{ "hangul", "latin", "hanja", "japanese", "other", "symbol", "user" };
const kinds = group_names.len;
const no_shape: u32 = 0xffffffff;

const List = struct {
    /// The group of this document and what stands in it.
    own: ?usize = null,
    count: u32 = 0,
    next: u32 = 0,
    known: std.StringHashMapUnmanaged(u32) = .empty,
    read: bool = false,
    theirs: std.AutoHashMapUnmanaged(u32, usize) = .empty,
    map: std.AutoHashMapUnmanaged(u32, u32) = .empty,
    added: std.ArrayList(u8) = .empty,
    added_count: u32 = 0,
};

/// Memory belongs to the arena `a`.
pub const Merge = struct {
    a: std.mem.Allocator,
    limit: usize,
    own: *const Tree,
    theirs: *const Tree,
    own_package: *const package.Document,
    their_package: *const package.Document,
    /// The groups, and after them the fonts of each language.
    lists: [kinds + languages.len]List = @splat(.{}),
    own_list: usize,
    taken: std.StringHashMapUnmanaged(void) = .empty,
    files: std.StringHashMapUnmanaged([]const u8) = .empty,
    items: std.ArrayList(u8) = .empty,
    parts: std.ArrayList(Part) = .empty,
    bytes: usize = 0,
    /// The donor writes the bytes of its colors in the other order.
    other_colors: bool = false,

    pub fn init(a: std.mem.Allocator, own: *const Tree, theirs: *const Tree, own_package: *const package.Document, their_package: *const package.Document, limit: usize) !Merge {
        var self: Merge = .{ .a = a, .limit = limit, .own = own, .theirs = theirs, .own_package = own_package, .their_package = their_package, .own_list = try refList(own) };
        for (own_package.archive.entries) |entry| try self.taken.put(a, entry.name, {});
        for (own_package.manifest.items) |item| try self.taken.put(a, item.id, {});
        try self.readGroups(own, self.own_list, true);
        try self.readGroups(theirs, try refList(theirs), false);
        return self;
    }

    fn readGroups(self: *Merge, tree: *const Tree, list: usize, own: bool) !void {
        var group = tree.elements[list].first_child;
        while (group) |node| : (group = tree.elements[node].next_sibling) {
            for (group_names, entry_names, 0..) |name, entry, index| {
                if (tree.elements[node].is(hh, name)) try self.readGroup(tree, node, entry, &self.lists[index], own);
            }
            if (!tree.elements[node].is(hh, "fontfaces")) continue;
            var face = tree.elements[node].first_child;
            while (face) |f| : (face = tree.elements[f].next_sibling) {
                const lang = try attribute(self.a, tree, f, "lang") orelse continue;
                for (languages, 0..) |name, index| {
                    if (std.mem.eql(u8, name, lang)) try self.readGroup(tree, f, "font", &self.lists[kinds + index], own);
                }
            }
        }
        self.lists[@backingInt(Kind.border)].next = @max(self.lists[@backingInt(Kind.border)].next, 1);
    }

    fn readGroup(self: *Merge, tree: *const Tree, group: usize, entry: []const u8, list: *List, own: bool) !void {
        if (own) {
            if (list.own != null) return error.UnsupportedInsertHeader;
            list.own = group;
        }
        var child = tree.elements[group].first_child;
        while (child) |node| : (child = tree.elements[node].next_sibling) {
            if (!tree.elements[node].is(hh, entry)) continue;
            const id = number(try attribute(self.a, tree, node, "id") orelse continue) orelse continue;
            if (own) {
                list.count += 1;
                list.next = @max(list.next, std.math.add(u32, id, 1) catch return error.LimitExceeded);
            } else {
                // The first of two with one number is the one that counts.
                const place = try list.theirs.getOrPut(self.a, id);
                if (!place.found_existing) place.value_ptr.* = node;
            }
        }
    }

    /// What the attribute of an element of the donor names here. Null keeps it.
    pub fn reference(self: *Merge, tree: *const Tree, node: usize, name: []const u8, raw: []const u8) anyerror!?[]const u8 {
        if (self.other_colors) if (try self.color(tree, node, name, raw)) |own| return own;
        const kind: Kind = if (std.mem.eql(u8, name, "charPrIDRef") or std.mem.eql(u8, name, "prIDRef")) .character else if (std.mem.eql(u8, name, "paraPrIDRef")) .paragraph else if (std.mem.eql(u8, name, "styleIDRef") or std.mem.eql(u8, name, "nextStyleIDRef")) .style else if (std.mem.eql(u8, name, "borderFillIDRef")) .border else if (std.mem.eql(u8, name, "tabPrIDRef")) .tab else if (std.mem.eql(u8, name, "idRef") and tree.elements[node].is(hh, "heading")) blk: {
            const way = try attribute(self.a, tree, node, "type") orelse return null;
            break :blk if (std.mem.eql(u8, way, "NUMBER")) .numbering else if (std.mem.eql(u8, way, "BULLET")) .bullet else return null;
        } else if (std.mem.eql(u8, name, "binaryItemIDRef")) {
            return try self.file(raw);
        } else if (std.mem.eql(u8, name, "chartIDRef")) {
            return try self.chart(raw);
        } else {
            if (tree.elements[node].is(hh, "fontRef")) for (font_names, 0..) |font, index| {
                if (std.mem.eql(u8, name, font)) return try self.text(try self.resolve(kinds + index, number(raw) orelse return null));
            };
            return null;
        };
        return try self.text(try self.resolve(@backingInt(kind), number(raw) orelse return null));
    }

    /// docs/source-color-policy.md lists the colors. Those of an equation stay as they are.
    fn color(self: *Merge, tree: *const Tree, node: usize, name: []const u8, raw: []const u8) !?[]const u8 {
        const stop = std.mem.eql(u8, name, "value") and tree.elements[node].is(names.core_uri, "color");
        const known = for ([_][]const u8{ "textColor", "shadeColor", "color", "faceColor", "hatchColor" }) |item| {
            if (std.mem.eql(u8, name, item)) break true;
        } else false;
        if (!stop and !known or tree.elements[node].is(names.paragraph_uri, "equation")) return null;
        const rgb = @import("../model/rgb_color.zig");
        return try rgb.format(self.a, rgb.hwp5(rgb.xml(raw) orelse return null));
    }

    fn text(self: *Merge, value: u32) ![]const u8 {
        return std.fmt.allocPrint(self.a, "{d}", .{value});
    }

    fn resolve(self: *Merge, index: usize, id: u32) anyerror!u32 {
        if (id == no_shape) return id;
        const list = &self.lists[index];
        if (list.map.get(id)) |known| return known;
        // Files name shapes that they do not have. The first one shows then.
        const node = list.theirs.get(id) orelse return 0;
        const style = index == @backingInt(Kind.style);
        if (style or index >= kinds) {
            // Styles go by their name and fonts by their face.
            const key = try attribute(self.a, self.theirs, node, if (style) "name" else "face") orelse "";
            if (!list.read) {
                list.read = true;
                if (list.own) |group| {
                    var child = self.own.elements[group].first_child;
                    while (child) |entry| : (child = self.own.elements[entry].next_sibling) {
                        const name = try attribute(self.a, self.own, entry, if (style) "name" else "face") orelse continue;
                        const own_id = number(try attribute(self.a, self.own, entry, "id") orelse continue) orelse continue;
                        const place = try list.known.getOrPut(self.a, name);
                        if (!place.found_existing) place.value_ptr.* = own_id;
                    }
                }
            }
            if (list.known.get(key)) |own_id| {
                try list.map.put(self.a, id, own_id);
                return own_id;
            }
        }
        if (style) {
            // A style can name itself as the next one.
            const added = try self.take(list, id);
            const edits = try self.content(node);
            try self.add(list, node, edits, added);
            return added;
        }
        const edits = try self.content(node);
        // Paragraphs with a number of another document start a list of their own.
        if (index < kinds and index != @backingInt(Kind.numbering)) {
            if (!list.read) {
                list.read = true;
                if (list.own) |group| {
                    var child = self.own.elements[group].first_child;
                    while (child) |entry| : (child = self.own.elements[entry].next_sibling) {
                        const raw = try attribute(self.a, self.own, entry, "id") orelse continue;
                        const own_id = number(raw) orelse continue;
                        var edit = [_]Edit{span(self.own, raw)};
                        const element = self.own.elements[entry];
                        const key = try compose(self.a, self.own.source, element.start_tag.start, element.end, &edit, self.limit);
                        const place = try list.known.getOrPut(self.a, key);
                        if (!place.found_existing) place.value_ptr.* = own_id;
                    }
                }
            }
            const element = self.theirs.elements[node];
            const same = try self.a.dupe(Edit, edits);
            const key = try compose(self.a, self.theirs.source, element.start_tag.start, element.end, same, self.limit);
            const place = try list.known.getOrPut(self.a, key);
            if (place.found_existing) {
                try list.map.put(self.a, id, place.value_ptr.*);
                return place.value_ptr.*;
            }
            place.value_ptr.* = list.next;
        }
        const added = try self.take(list, id);
        try self.add(list, node, edits, added);
        return added;
    }

    fn take(self: *Merge, list: *List, id: u32) !u32 {
        const added = list.next;
        list.next = std.math.add(u32, added, 1) catch return error.LimitExceeded;
        try list.map.put(self.a, id, added);
        return added;
    }

    /// Edits for everything that this resource names. The first empties its own number.
    fn content(self: *Merge, node: usize) ![]Edit {
        const tree = self.theirs;
        var edits: std.ArrayList(Edit) = .empty;
        try edits.append(self.a, span(tree, (try attribute(self.a, tree, node, "id")).?));
        const end = tree.elements[node].end;
        for (tree.elements[node..], node..) |element, index| {
            if (element.start_tag.start >= end) break;
            const fonts = element.is(hh, "fontRef");
            if (!fonts and !self.other_colors and std.mem.indexOf(u8, tree.source[element.start_tag.start..element.start_tag.end], "Ref=") == null) continue;
            var tag = try @import("xml_part_attributes.zig").parseStartTag(self.a, tree, index);
            defer tag.deinit(self.a);
            for (tag.attributes) |item| {
                const name = try local(item.name) orelse continue;
                var edit = span(tree, item.value.text.raw);
                edit.text = try self.reference(tree, index, name, item.value.text.raw) orelse continue;
                try edits.append(self.a, edit);
            }
        }
        return edits.items;
    }

    fn add(self: *Merge, list: *List, node: usize, edits: []Edit, id: u32) !void {
        const own = span(self.theirs, (try attribute(self.a, self.theirs, node, "id")).?);
        for (edits) |*edit| if (edit.start == own.start) {
            edit.text = try self.text(id);
        };
        const element = self.theirs.elements[node];
        try append(self.a, &list.added, try compose(self.a, self.theirs.source, element.start_tag.start, element.end, edits, self.limit), self.limit);
        list.added_count += 1;
    }

    /// A picture or an object file goes under a free name.
    fn file(self: *Merge, id: []const u8) ![]const u8 {
        if (id.len == 0) return id;
        if (self.files.get(id)) |known| return known;
        const item = for (self.their_package.manifest.items) |item| {
            if (std.mem.eql(u8, item.id, id)) break item;
        } else {
            // Nothing stands behind it, and the name could be that of a file here.
            try self.files.put(self.a, id, "");
            return "";
        };
        const base = std.mem.trimEnd(u8, item.id, "0123456789");
        const extension = std.fs.path.extension(item.href);
        var counter: usize = 1;
        const added, const path = while (true) : (counter += 1) {
            const name = try std.fmt.allocPrint(self.a, "{s}{d}", .{ if (base.len == 0) "image" else base, counter });
            const path = if (item.entry_index == null) item.href else try std.fmt.allocPrint(self.a, "BinData/{s}{s}", .{ name, extension });
            if (!self.taken.contains(name) and (item.entry_index == null or !self.taken.contains(path))) break .{ name, path };
        };
        try self.taken.put(self.a, added, {});
        if (item.entry_index) |entry| try self.part(path, entry);
        try self.manifest(added, path, item.media_type, item.entry_index != null);
        try self.files.put(self.a, id, added);
        return added;
    }

    /// A chart goes by the name of its file.
    fn chart(self: *Merge, path: []const u8) ![]const u8 {
        if (path.len == 0) return path;
        if (self.files.get(path)) |known| return known;
        const entry = for (self.their_package.archive.entries, 0..) |entry, index| {
            if (std.mem.eql(u8, entry.name, path)) break index;
        } else return error.UnsupportedInsertObject;
        var counter: usize = 1;
        const added = while (true) : (counter += 1) {
            const name = try std.fmt.allocPrint(self.a, "Chart/chart{d}.xml", .{counter});
            if (!self.taken.contains(name)) break name;
        };
        try self.part(added, entry);
        for (self.their_package.manifest.items) |item| if (item.entry_index == entry) {
            const id = while (true) : (counter += 1) {
                const id = try std.fmt.allocPrint(self.a, "chart{d}", .{counter});
                if (!self.taken.contains(id)) break id;
            };
            try self.taken.put(self.a, id, {});
            try self.manifest(id, added, item.media_type, true);
            break;
        };
        try self.files.put(self.a, path, added);
        return added;
    }

    fn part(self: *Merge, path: []const u8, entry: usize) !void {
        const bytes = try self.their_package.archive.decode(self.their_package.archive.entries[entry], self.limit -| self.bytes);
        self.bytes += bytes.len;
        try self.taken.put(self.a, path, {});
        try self.parts.append(self.a, .{ .name = path, .bytes = bytes });
    }

    fn manifest(self: *Merge, id: []const u8, path: []const u8, media_type: []const u8, embedded: bool) !void {
        const item = try std.fmt.allocPrint(self.a, "<item xmlns=\"{s}\" id=\"{s}\" href=\"{s}\" media-type=\"{s}\" isEmbeded=\"{d}\"/>", .{
            opf_uri, id, try encode(self.a, path, 4096), try encode(self.a, media_type, 4096), @intFromBool(embedded),
        });
        try self.items.appendSlice(self.a, item);
    }

    /// The header of this document with what was added.
    pub fn header(self: *Merge) ![]const u8 {
        const tree = self.own;
        var edits: std.ArrayList(Edit) = .empty;
        const declarations = try missingNamespaces(self.a, tree, self.theirs);
        if (declarations.len != 0) try edits.append(self.a, atOpening(tree, declarations));
        const list = tree.elements[self.own_list];
        const opening = tree.source[list.start_tag.start + 1 .. list.start_tag.end];
        const prefix = opening[0..(std.mem.indexOf(u8, opening, "refList") orelse return error.UnsupportedInsertHeader)];
        for (&self.lists, 0..) |*added, index| {
            if (added.added_count == 0) continue;
            const count = try std.math.add(u32, added.count, added.added_count);
            if (added.own) |group| {
                if (try attribute(self.a, tree, group, if (index < kinds) "itemCnt" else "fontCnt")) |raw| {
                    var edit = span(tree, raw);
                    edit.text = try self.text(count);
                    try edits.append(self.a, edit);
                }
                const element = tree.elements[group];
                if (element.end_tag) |end| {
                    try edits.append(self.a, .{ .start = end.start, .end = end.start, .text = added.added.items });
                } else {
                    const raw = tree.source[element.start_tag.start + 1 .. element.start_tag.end];
                    const name = raw[0 .. std.mem.indexOfAny(u8, raw, " \t\r\n/>") orelse return error.UnsupportedInsertHeader];
                    try edits.append(self.a, .{ .start = element.end - 2, .end = element.end, .text = try std.fmt.allocPrint(self.a, ">{s}</{s}>", .{ added.added.items, name }) });
                }
                continue;
            }
            if (index >= kinds) return error.UnsupportedInsertHeader;
            // The groups have an order of their own.
            const before = for (self.lists[index + 1 .. kinds]) |later| {
                if (later.own) |node| break tree.elements[node].start_tag.start;
            } else (list.end_tag orelse return error.UnsupportedInsertHeader).start;
            try edits.append(self.a, .{ .start = before, .end = before, .text = try std.fmt.allocPrint(self.a, "<{s}{s} itemCnt=\"{d}\">{s}</{s}{s}>", .{ prefix, group_names[index], count, added.added.items, prefix, group_names[index] }) });
        }
        if (edits.items.len == 0) return tree.source;
        return compose(self.a, tree.source, 0, tree.source.len, edits.items, self.limit);
    }
};

fn refList(tree: *const Tree) !usize {
    if (tree.elements[0].name.local.encoding != .utf8) return error.UnsupportedInsertEncoding;
    var child = tree.elements[0].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling) if (tree.elements[node].is(hh, "refList")) return node;
    return error.UnsupportedInsertHeader;
}

/// The name of a plain attribute.
pub fn local(name: anytype) !?[]const u8 {
    if (try namespaces.isDeclaration(name)) return null;
    const parsed = try qname.parse(name);
    return if (parsed.prefix == null) parsed.local.raw else null;
}

pub fn atOpening(tree: *const Tree, declarations: []const u8) Edit {
    const end = tree.elements[0].start_tag.end - 1;
    return .{ .start = end, .end = end, .text = declarations };
}

/// Prefixes that the text of the donor uses and this part does not know yet.
pub fn missingNamespaces(a: std.mem.Allocator, own: *const Tree, theirs: *const Tree) ![]const u8 {
    const parse = @import("xml_part_attributes.zig").parseStartTag;
    var mine = try parse(a, own, 0);
    defer mine.deinit(a);
    var other = try parse(a, theirs, 0);
    defer other.deinit(a);
    var out: std.ArrayList(u8) = .empty;
    for (other.attributes) |item| {
        if (!try namespaces.isDeclaration(item.name)) continue;
        const name = item.name.raw;
        const known = for (mine.attributes) |own_item| {
            if (std.mem.eql(u8, own_item.name.raw, name)) break own_item.value.text.raw;
        } else null;
        if (known) |uri| {
            if (std.mem.eql(u8, uri, item.value.text.raw)) continue;
            const used = if (std.mem.indexOfScalar(u8, name, ':')) |colon| std.mem.indexOf(u8, theirs.source, try std.fmt.allocPrint(a, "<{s}:", .{name[colon + 1 ..]})) != null else true;
            if (used) return error.IncompatibleInsertNamespace;
            continue;
        }
        if (std.mem.eql(u8, name, "xmlns")) return error.IncompatibleInsertNamespace;
        try out.appendSlice(a, try std.fmt.allocPrint(a, " {s}=\"{s}\"", .{ name, item.value.text.raw }));
    }
    return out.items;
}
