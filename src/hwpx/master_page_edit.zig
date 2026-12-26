//! Master pages of a section. Each is a part of its own that the settings of the section name.
const std = @import("std");
const editor = @import("editor_session.zig");
const package = @import("package.zig");
const part_tree = @import("xml_part_tree.zig");
const Tree = part_tree.Tree;
const writer = @import("xml_source_writer.zig");
const Change = writer.Change;
const fields = @import("table_xml_fields.zig");
const attributes = @import("xml_scalar_attributes_upsert.zig");
const document_xml = @import("document_xml.zig");
const xml_module = @import("../xml/root.zig");
const store = @import("../zip/store_writer.zig");
const model = @import("../model/master_page.zig");
const uri = document_xml.paragraph_uri;
const opf_uri = "http://www.idpf.org/2007/opf/";
const xml_limit = 16 * 1024 * 1024;
const total_limit = 128 * 1024 * 1024;

const Reference = struct { node: usize, id: []const u8 };
const Found = struct { reference: Reference, item: usize, entry: usize, tree: Tree };

fn settings(tree: *const Tree) !usize {
    for (tree.elements, 0..) |element, node| if (element.is(uri, "secPr")) return node;
    return error.MissingSectionSettings;
}

fn text(own: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) ![]const u8 {
    const raw = try tree.attributeValue(own, node, "", name) orelse return "";
    return raw.toUtf8(own, 4096);
}

fn references(own: std.mem.Allocator, tree: *const Tree) ![]const Reference {
    var out: std.ArrayList(Reference) = .empty;
    var next = tree.elements[try settings(tree)].first_child;
    while (next) |node| : (next = tree.elements[node].next_sibling)
        if (tree.elements[node].is(uri, "masterPage")) try out.append(own, .{ .node = node, .id = try text(own, tree, node, "idRef") });
    return out.items;
}

fn open(own: std.mem.Allocator, document: *const package.Document, reference: Reference) !?Found {
    for (document.manifest.items, 0..) |item, index| {
        if (!std.mem.eql(u8, item.id, reference.id)) continue;
        const entry = item.entry_index orelse return null;
        const bytes = try document.archive.decode(document.archive.entries[entry], xml_limit);
        const tree = try part_tree.parse(own, bytes, .master_page, 0, index, .{ .max_xml_bytes = xml_limit });
        return .{ .reference = reference, .item = index, .entry = entry, .tree = tree };
    }
    return null;
}

fn pagesOf(own: std.mem.Allocator, tree: *const Tree) !?model.Pages {
    const name = try text(own, tree, 0, "type");
    inline for (.{ .{ "BOTH", .both }, .{ "EVEN", .even }, .{ "ODD", .odd } }) |pair|
        if (std.mem.eql(u8, name, pair[0])) return pair[1];
    return null;
}

/// Of a line in letters of this shape, with the space that most paragraphs have between lines.
fn lineHeight(own: std.mem.Allocator, header: *const Tree, character: u32) !u32 {
    for (header.elements, 0..) |element, node| {
        if (!element.is(document_xml.head_uri, "charPr") or try fields.optionalUnsigned(own, header, node, "id", 4096) != character) continue;
        return (try fields.optionalUnsigned(own, header, node, "height", 4096) orelse 1000) *| 8 / 5;
    }
    return 1600;
}

const Piece = union(enum) { words: usize, number: usize, other };
/// What the runs of a paragraph hold, in order.
fn pieces(own: std.mem.Allocator, tree: *const Tree, paragraph: usize) ![]const Piece {
    var out: std.ArrayList(Piece) = .empty;
    var run = tree.elements[paragraph].first_child;
    while (run) |node| : (run = tree.elements[node].next_sibling) {
        if (!tree.elements[node].is(uri, "run")) continue;
        var child = tree.elements[node].first_child;
        while (child) |inner| : (child = tree.elements[inner].next_sibling) {
            const element = tree.elements[inner];
            if (element.is(uri, "t")) {
                // Tabs and breaks between the words keep their paragraph as it is.
                try out.append(own, if (element.first_child == null) .{ .words = inner } else .other);
                continue;
            }
            const control = if (element.is(uri, "ctrl")) element.first_child else null;
            const number = if (control) |one| tree.elements[one].is(uri, "autoNum") and tree.elements[one].next_sibling == null and std.mem.eql(u8, try text(own, tree, one, "numType"), "PAGE") else false;
            try out.append(own, if (number) .{ .number = inner } else .other);
        }
    }
    return out.items;
}

fn words(own: std.mem.Allocator, tree: *const Tree, node: usize) ![]const u8 {
    const element = tree.elements[node];
    const end = element.end_tag orelse return "";
    return @import("document_info.zig").plain(own, tree.source[element.start_tag.end..end.start]);
}

fn alignmentOf(own: std.mem.Allocator, header: *const Tree, id: u32) !model.Alignment {
    for (header.elements, 0..) |element, node| {
        if (!element.is(document_xml.head_uri, "align")) continue;
        const shape = element.parent orelse continue;
        if (!header.elements[shape].is(document_xml.head_uri, "paraPr") or try fields.optionalUnsigned(own, header, shape, "id", 4096) != id) continue;
        const name = try text(own, header, node, "horizontal");
        if (std.mem.eql(u8, name, "CENTER")) return .center;
        if (std.mem.eql(u8, name, "RIGHT")) return .right;
        return .left;
    }
    return .left;
}

fn verticalName(position: model.Position) []const u8 {
    return switch (position) {
        .top => "TOP",
        .center => "CENTER",
        .bottom => "BOTTOM",
    };
}

const Frame = struct { list: usize, position: model.Position };
/// The box of lines that this file writes: as wide as the body, without a look of its own, and all
/// that the page holds.
fn frameOf(own: std.mem.Allocator, tree: *const Tree) !?Frame {
    const outer = for (tree.elements, 0..) |element, node| {
        if (element.parent == 0 and element.is(uri, "subList")) break node;
    } else return null;
    const paragraph = tree.elements[outer].first_child orelse return null;
    if (tree.elements[paragraph].next_sibling != null) return null;
    const run = tree.elements[paragraph].first_child orelse return null;
    if (tree.elements[run].next_sibling != null) return null;
    const box = tree.elements[run].first_child orelse return null;
    if (tree.elements[box].next_sibling != null or !tree.elements[box].is(uri, "rect")) return null;
    var list: ?usize = null;
    var position: ?model.Position = null;
    var next = tree.elements[box].first_child;
    while (next) |node| : (next = tree.elements[node].next_sibling) {
        const element = tree.elements[node];
        if (element.is(document_xml.core_uri, "fillBrush")) return null;
        if (element.is(uri, "lineShape") and !std.mem.eql(u8, try text(own, tree, node, "style"), "NONE")) return null;
        if (element.is(uri, "drawText")) if (element.first_child) |inner| if (tree.elements[inner].is(uri, "subList")) {
            list = inner;
        };
        if (!element.is(uri, "pos")) continue;
        for ([_][2][]const u8{ .{ "vertRelTo", "PAPER" }, .{ "horzRelTo", "PAGE" } }) |pair| if (!std.mem.eql(u8, try text(own, tree, node, pair[0]), pair[1])) return null;
        const vertical = try text(own, tree, node, "vertAlign");
        for (std.enums.values(model.Position)) |one| if (std.mem.eql(u8, vertical, verticalName(one))) {
            position = one;
        };
    }
    return .{ .list = list orelse return null, .position = position orelse return null };
}

fn observe(own: std.mem.Allocator, header: ?*const Tree, tree: *const Tree, pages: model.Pages) !model.Observed {
    var lines: std.ArrayList([]const u8) = .empty;
    var texts: std.ArrayList(model.Text) = .empty;
    var plain = true;
    var alignment: ?model.Alignment = null;
    const frame = try frameOf(own, tree);
    var list: ?usize = if (frame) |one| one.list else null;
    var order: u32 = 0;
    for (tree.elements, 0..) |element, node| {
        if (element.parent == 0 and frame == null) {
            if (!element.is(uri, "subList") or list != null) {
                plain = false;
                continue;
            }
            list = node;
            continue;
        }
        if (!element.is(uri, "p")) continue;
        defer order += 1;
        // The paragraph that holds the box has no words.
        if (frame) |one| if (node < one.list) continue;
        const own_line = element.parent == list;
        if (!own_line) plain = false;
        var line: std.ArrayList(u8) = .empty;
        var fixed = false;
        for (try pieces(own, tree, node)) |piece| switch (piece) {
            .words => |at| try line.appendSlice(own, try words(own, tree, at)),
            .number => {
                fixed = true;
                try line.appendSlice(own, model.page_number);
            },
            .other => {
                fixed = true;
                if (own_line) plain = false;
            },
        };
        if (line.items.len != 0 and !fixed) try texts.append(own, .{ .index = order, .text = line.items });
        if (!own_line) continue;
        try lines.append(own, line.items);
        if (alignment == null) if (header) |shapes| {
            alignment = try alignmentOf(own, shapes, try fields.optionalUnsigned(own, tree, node, "paraPrIDRef", 4096) orelse 0);
        };
    }
    return .{ .pages = pages, .lines = if (plain) lines.items else null, .alignment = alignment orelse .left, .position = if (frame) |one| one.position else .top, .texts = texts.items };
}

/// Everything belongs to `own`, an arena.
pub fn read(own: std.mem.Allocator, session: *const editor.Session, section: usize) ![]const model.Observed {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    const document = try package.inspectDocument(own, session.source, .{});
    var out: std.ArrayList(model.Observed) = .empty;
    for (try references(own, &session.sections[section].tree)) |reference| {
        const found = try open(own, &document, reference) orelse continue;
        const pages = try pagesOf(own, &found.tree) orelse continue;
        try out.append(own, try observe(own, if (session.original_header) |*header| header else null, &found.tree, pages));
    }
    return out.items;
}

/// Changes with what the master pages of the document are. Zero without any.
pub fn stamp(a: std.mem.Allocator, session: *const editor.Session) !u32 {
    var archive = try @import("../zip/archive.zig").open(a, session.source, .{});
    defer archive.deinit();
    var hash: std.hash.Crc32 = .init();
    var some = false;
    for (archive.entries) |entry| {
        if (!@import("masterpage_parts.zig").isPartHref(entry.name)) continue;
        some = true;
        hash.update(entry.name);
        hash.update(std.mem.asBytes(&entry.crc32));
    }
    return if (some) @max(hash.final(), 1) else 0;
}

const Area = struct { width: u32 = 0, height: u32 = 0, top: u32 = 0, bottom: u32 = 0 };
/// The size of the body, which is what the list of a master page is as large as, and the room
/// above the header and below the footer.
fn areaOf(own: std.mem.Allocator, tree: *const Tree, section: usize) !Area {
    var next = tree.elements[section].first_child;
    while (next) |node| : (next = tree.elements[node].next_sibling) {
        if (!tree.elements[node].is(uri, "pagePr")) continue;
        const width = try fields.optionalUnsigned(own, tree, node, "width", 4096) orelse 0;
        const height = try fields.optionalUnsigned(own, tree, node, "height", 4096) orelse 0;
        const turned = std.mem.eql(u8, try text(own, tree, node, "landscape"), "NARROWLY");
        var area: Area = if (turned) .{ .width = height, .height = width } else .{ .width = width, .height = height };
        const margin = tree.elements[node].first_child orelse return area;
        for ([_][]const u8{ "left", "right", "gutter" }) |name| area.width -|= try fields.optionalUnsigned(own, tree, margin, name, 4096) orelse 0;
        for ([_][]const u8{ "top", "bottom", "header", "footer" }) |name| area.height -|= try fields.optionalUnsigned(own, tree, margin, name, 4096) orelse 0;
        area.top = try fields.optionalUnsigned(own, tree, margin, "top", 4096) orelse 0;
        area.bottom = try fields.optionalUnsigned(own, tree, margin, "bottom", 4096) orelse 0;
        return area;
    }
    return .{};
}

/// Those that Hancom Office gives every part, whose readers look for some of them.
const name_spaces = names: {
    var out: []const u8 = "";
    for ([_][2][]const u8{
        .{ "ha", "http://www.hancom.co.kr/hwpml/2011/app" },
        .{ "hp", uri },
        .{ "hp10", "http://www.hancom.co.kr/hwpml/2016/paragraph" },
        .{ "hs", "http://www.hancom.co.kr/hwpml/2011/section" },
        .{ "hc", document_xml.core_uri },
        .{ "hh", document_xml.head_uri },
        .{ "hhs", "http://www.hancom.co.kr/hwpml/2011/history" },
        .{ "hm", "http://www.hancom.co.kr/hwpml/2011/master-page" },
        .{ "hpf", "http://www.hancom.co.kr/schema/2011/hpf" },
        .{ "dc", "http://purl.org/dc/elements/1.1/" },
        .{ "opf", opf_uri },
        .{ "ooxmlchart", "http://www.hancom.co.kr/hwpml/2016/ooxmlchart" },
        .{ "hwpunitchar", "http://www.hancom.co.kr/hwpml/2016/HwpUnitChar" },
        .{ "epub", "http://www.idpf.org/2007/ops" },
        .{ "config", "urn:oasis:names:tc:opendocument:xmlns:config:1.0" },
    }) |pair| out = out ++ " xmlns:" ++ pair[0] ++ "=\"" ++ pair[1] ++ "\"";
    break :names out;
};
const number_xml = "<hp:ctrl><hp:autoNum num=\"1\" numType=\"PAGE\"><hp:autoNumFormat type=\"DIGIT\" userChar=\"\" prefixChar=\"\" suffixChar=\"\" supscript=\"0\"/></hp:autoNum></hp:ctrl>";

const Resources = @import("../model/control_insertion.zig").Resources;
const list_end = " linkListIDRef=\"0\" linkListNextIDRef=\"0\" textWidth=\"{d}\" textHeight=\"{d}\" hasTextRef=\"0\" hasNumRef=\"0\">";
const paragraph_xml = "<hp:p id=\"0\" paraPrIDRef=\"{d}\" styleIDRef=\"{d}\" pageBreak=\"0\" columnBreak=\"0\" merged=\"0\"><hp:run charPrIDRef=\"{d}\">";

/// The lines stand in a box above the header, in the middle of the paper or below the footer, where
/// the text of the page is not.
fn openFrame(w: *std.Io.Writer, value: model.Values, area: Area, height: u32, ids: [2]u32, resources: Resources) !void {
    try w.print(paragraph_xml, .{ resources.paragraph, resources.style, resources.character });
    try w.print("<hp:rect id=\"{d}\" zOrder=\"0\" numberingType=\"PICTURE\" textWrap=\"BEHIND_TEXT\" textFlow=\"BOTH_SIDES\" lock=\"0\" dropcapstyle=\"None\" href=\"\" groupLevel=\"0\" instid=\"{d}\" ratio=\"0\"><hp:offset x=\"0\" y=\"0\"/><hp:orgSz width=\"{2d}\" height=\"{3d}\"/><hp:curSz width=\"0\" height=\"0\"/><hp:flip horizontal=\"0\" vertical=\"0\"/><hp:rotationInfo angle=\"0\" centerX=\"{4d}\" centerY=\"{5d}\" rotateimage=\"1\"/>", .{ ids[0], ids[1], area.width, height, area.width / 2, height / 2 });
    try w.writeAll("<hp:renderingInfo><hc:transMatrix e1=\"1\" e2=\"0\" e3=\"0\" e4=\"0\" e5=\"1\" e6=\"0\"/><hc:scaMatrix e1=\"1\" e2=\"0\" e3=\"0\" e4=\"0\" e5=\"1\" e6=\"0\"/><hc:rotMatrix e1=\"1\" e2=\"0\" e3=\"0\" e4=\"0\" e5=\"1\" e6=\"0\"/></hp:renderingInfo><hp:lineShape color=\"#000000\" width=\"33\" style=\"NONE\" endCap=\"FLAT\" headStyle=\"NORMAL\" tailStyle=\"NORMAL\" headfill=\"1\" tailfill=\"1\" headSz=\"MEDIUM_MEDIUM\" tailSz=\"MEDIUM_MEDIUM\" outlineStyle=\"NORMAL\" alpha=\"0\"/><hp:shadow type=\"NONE\" color=\"#000000\" offsetX=\"0\" offsetY=\"0\" alpha=\"0\"/>");
    try w.print("<hp:drawText lastWidth=\"{d}\" name=\"\" editable=\"0\"><hp:subList id=\"\" textDirection=\"HORIZONTAL\" lineWrap=\"BREAK\" vertAlign=\"{s}\"" ++ list_end, .{ area.width, verticalName(value.position), @as(u32, 0), @as(u32, 0) });
}
fn closeFrame(w: *std.Io.Writer, value: model.Values, area: Area, height: u32) !void {
    const distance = switch (value.position) {
        .top => area.top -| height,
        .center => 0,
        .bottom => area.bottom -| height,
    };
    try w.print("</hp:subList><hp:textMargin left=\"0\" right=\"0\" top=\"0\" bottom=\"0\"/></hp:drawText><hc:pt0 x=\"0\" y=\"0\"/><hc:pt1 x=\"{0d}\" y=\"0\"/><hc:pt2 x=\"{0d}\" y=\"{1d}\"/><hc:pt3 x=\"0\" y=\"{1d}\"/><hp:sz width=\"{0d}\" widthRelTo=\"ABSOLUTE\" height=\"{1d}\" heightRelTo=\"ABSOLUTE\" protect=\"0\"/><hp:pos treatAsChar=\"0\" affectLSpacing=\"0\" flowWithText=\"0\" allowOverlap=\"1\" holdAnchorAndSO=\"0\" vertRelTo=\"PAPER\" horzRelTo=\"PAGE\" vertAlign=\"{2s}\" horzAlign=\"LEFT\" vertOffset=\"{3d}\" horzOffset=\"0\"/><hp:outMargin left=\"0\" right=\"0\" top=\"0\" bottom=\"0\"/></hp:rect></hp:run></hp:p>", .{ area.width, height, verticalName(value.position), distance });
}

fn create(own: std.mem.Allocator, id: []const u8, value: model.Values, area: Area, line_height: u32, ids: [2]u32, resources: Resources) ![]const u8 {
    const height = @max(1, @min(area.height, line_height *| @as(u32, @intCast(value.lines.?.len))));
    var out: std.Io.Writer.Allocating = .init(own);
    const w = &out.writer;
    w.print("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\" ?><masterPage" ++ name_spaces ++ " id=\"{s}\" type=\"{s}\" pageNumber=\"0\" pageDuplicate=\"0\" pageFront=\"0\"><hp:subList id=\"\" textDirection=\"HORIZONTAL\" lineWrap=\"BREAK\" vertAlign=\"TOP\"" ++ list_end, .{
        id,
        switch (value.pages) {
            .both => "BOTH",
            .even => "EVEN",
            .odd => "ODD",
        },
        area.width,
        area.height,
    }) catch return error.OutOfMemory;
    openFrame(w, value, area, height, ids, resources) catch return error.OutOfMemory;
    for (value.lines.?) |line| {
        w.print(paragraph_xml, .{ resources.paragraph, resources.style, resources.character }) catch return error.OutOfMemory;
        var parts = std.mem.splitSequence(u8, line, model.page_number);
        var first = true;
        while (parts.next()) |part| {
            if (!first) w.writeAll(number_xml) catch return error.OutOfMemory;
            first = false;
            if (part.len != 0) w.print("<hp:t>{s}</hp:t>", .{try @import("../xml/text_writer.zig").encode(own, part, xml_limit)}) catch return error.OutOfMemory;
        }
        w.writeAll("</hp:run></hp:p>") catch return error.OutOfMemory;
    }
    closeFrame(w, value, area, height) catch return error.OutOfMemory;
    w.writeAll("</hp:subList></masterPage>") catch return error.OutOfMemory;
    return out.written();
}

/// The words of paragraphs that are there. Everything beside them stays.
fn reworded(own: std.mem.Allocator, tree: *const Tree, texts: []const model.Text) ![]const u8 {
    var changes: std.ArrayList(Change) = .empty;
    var order: u32 = 0;
    var done: usize = 0;
    for (tree.elements, 0..) |element, node| {
        if (!element.is(uri, "p")) continue;
        defer order += 1;
        const new = for (texts) |one| {
            if (one.index == order) break one.text;
        } else continue;
        var written = false;
        for (try pieces(own, tree, node)) |piece| {
            const at = switch (piece) {
                .words => |at| at,
                else => return error.UnsupportedMasterPageText,
            };
            const end = tree.elements[at].end_tag orelse continue;
            const encoded = if (written) "" else try @import("../xml/text_writer.zig").encode(own, new, xml_limit);
            written = true;
            try changes.append(own, .{ .start = tree.elements[at].start_tag.end, .end = end.start, .text = "", .serialized_xml = encoded });
        }
        if (!written) return error.UnsupportedMasterPageText;
        done += 1;
        // The lines that were saved belong to the old words.
        var child = element.first_child;
        while (child) |one| : (child = tree.elements[one].next_sibling)
            if (tree.elements[one].is(uri, "linesegarray")) try changes.append(own, .{ .start = tree.elements[one].start_tag.start, .end = tree.elements[one].end, .text = "", .serialized_xml = "" });
    }
    if (done != texts.len) return error.UnsupportedMasterPageText;
    std.mem.sort(Change, changes.items, {}, struct {
        fn inOrder(_: void, left: Change, right: Change) bool {
            return left.start < right.start;
        }
    }.inOrder);
    return writer.write(own, tree.source, changes.items, xml_limit);
}

const Manifest = struct {
    a: std.mem.Allocator,
    source: []const u8,
    id: []const u8,
    item: ?[2]usize = null,
    inside: bool = false,
    end: ?usize = null,
    fn tag(raw: *anyopaque, value: xml_module.tags.Tag, scope: *const xml_module.namespaces.State, depth: usize) anyerror!void {
        const self: *Manifest = @ptrCast(@alignCast(raw));
        const names = @import("xml_attributes.zig");
        const at = @intFromPtr(value.raw.ptr) - @intFromPtr(self.source.ptr);
        if (depth == 2 and value.kind == .end and try names.element(value, scope, opf_uri, "manifest")) self.end = at;
        if (depth != 3 or !try names.element(value, scope, opf_uri, "item")) return;
        if (value.kind == .end) {
            if (self.inside) self.item.?[1] = at + value.raw.len;
            self.inside = false;
            return;
        }
        const id = try names.attribute(self.a, value, scope, "id", 4096) orelse return;
        if (!std.mem.eql(u8, id, self.id)) return;
        self.item = .{ at, at + value.raw.len };
        self.inside = value.kind == .start;
    }
};

const Part = struct { name: []const u8, bytes: ?[]const u8 };

/// The package with these parts in place of the old ones. One without bytes goes, and one with a new
/// name comes behind the others.
fn repack(a: std.mem.Allocator, own: std.mem.Allocator, before: []const u8, document: *const package.Document, parts: []const Part, limit: usize) ![]u8 {
    // The other files stay as they are packed when none comes or goes.
    var same: std.ArrayList(@import("../zip/replace_writer.zig").Replacement) = .empty;
    for (parts) |part| {
        const bytes = part.bytes orelse break;
        const index = for (document.archive.entries, 0..) |entry, index| {
            if (std.mem.eql(u8, part.name, entry.name)) break index;
        } else break;
        try same.append(own, .{ .entry_index = index, .bytes = bytes });
    } else return @import("../zip/replace_writer.zig").write(a, before, same.items, .{ .max_output_bytes = limit });
    var sources: std.ArrayList(store.Source) = .empty;
    var total: usize = 0;
    entries: for (document.archive.entries) |entry| {
        const bytes = for (parts) |part| {
            if (std.mem.eql(u8, part.name, entry.name)) break part.bytes orelse continue :entries;
        } else try document.archive.decode(entry, total_limit -| total);
        total += bytes.len;
        if (total > total_limit) return error.LimitExceeded;
        try sources.append(own, .{ .name = entry.name, .bytes = bytes });
    }
    for (parts) |part| if (document.archive.find(part.name) == null) try sources.append(own, .{ .name = part.name, .bytes = part.bytes.? });
    return store.write(a, sources.items, .{ .max_output_bytes = limit });
}

/// `before` is the package that `current` was opened from.
pub fn write(a: std.mem.Allocator, before: []const u8, current: *const editor.Session, section: usize, value: model.Values, options: editor.Options) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    const limit = options.max_xml_bytes;
    const document = try package.inspectDocument(own, before, .{});
    const tree = &current.sections[section].tree;
    const owner = try settings(tree);
    const refs = try references(own, tree);
    const found: ?Found = for (refs) |reference| {
        const one = try open(own, &document, reference) orelse continue;
        if (try pagesOf(own, &one.tree) == value.pages) break one;
    } else null;
    // Sections that were one share what is behind their pages. A change is for this one alone.
    var shared = false;
    if (found) |one| for (current.sections, 0..) |*other, index| {
        if (index == section) continue;
        for (try references(own, &other.tree)) |reference| shared = shared or std.mem.eql(u8, reference.id, one.reference.id);
    };
    var parts: std.ArrayList(Part) = .empty;
    var inside: std.ArrayList(Change) = .empty;
    const opf_name = document.container.path;
    const opf = try document.archive.decode(document.archive.find(opf_name) orelse return error.MissingContentManifest, xml_limit);
    var manifest: Manifest = .{ .a = own, .source = opf, .id = if (found) |one| one.reference.id else "" };
    _ = try document_xml.visitBytes(own, opf, xml_limit, .{}, .{ .context = &manifest, .on_tag = Manifest.tag });

    if (value.remove) {
        const one = found orelse return error.MissingMasterPage;
        try count(own, &inside, tree, owner, refs.len - 1, limit);
        const gone = tree.elements[one.reference.node];
        try inside.append(own, .{ .start = gone.start_tag.start, .end = gone.end, .text = "", .serialized_xml = "" });
        if (!shared) {
            const item = manifest.item orelse return error.MissingContentManifest;
            try parts.append(own, .{ .name = document.archive.entries[one.entry].name, .bytes = null });
            try parts.append(own, .{ .name = opf_name, .bytes = try writer.write(own, opf, &.{.{ .start = item[0], .end = item[1], .text = "", .serialized_xml = "" }}, xml_limit) });
        }
    } else {
        const kept = found != null and !shared;
        var names: std.StringHashMapUnmanaged(void) = .empty;
        for (document.archive.entries) |entry| try names.put(own, entry.name, {});
        for (document.manifest.items) |item| try names.put(own, item.id, {});
        var number: usize = 0;
        const id, const path = if (kept) .{ found.?.reference.id, document.archive.entries[found.?.entry].name } else while (true) : (number += 1) {
            const id = try std.fmt.allocPrint(own, "masterpage{d}", .{number});
            const path = try std.fmt.allocPrint(own, "Contents/masterpage{d}.xml", .{number});
            if (!names.contains(id) and !names.contains(path)) break .{ id, path };
        };
        const bytes = if (value.texts) |texts| try reworded(own, &(found orelse return error.MissingMasterPage).tree, texts) else lines: {
            const header = try document.readHeaderTree(own, .{ .tree = .{ .max_xml_bytes = limit } });
            var resources = try @import("control_style_resources.zig").read(own, &header, .textbox);
            if (try alignmentOf(own, &header, resources.paragraph) != value.alignment) {
                const shapes = try @import("numbering_definition.zig").List.read(own, &header, "paraProperties", "paraPr", 0);
                const shape = for (header.elements, 0..) |element, node| {
                    if (element.parent == shapes.node and element.is(document_xml.head_uri, "paraPr") and try fields.optionalUnsigned(own, &header, node, "id", 4096) == resources.paragraph) break node;
                } else return error.MissingParagraphShapeReference;
                resources.paragraph = shapes.next;
                const clone = try @import("paragraph_resource_clone.zig").write(own, &header, shape, shapes.next, switch (value.alignment) {
                    .left => .LEFT,
                    .center => .CENTER,
                    .right => .RIGHT,
                }, limit);
                var changes: std.ArrayList(Change) = .empty;
                try shapes.add(own, &changes, &header, clone, 1, limit);
                try parts.append(own, .{ .name = document.archive.entries[document.manifest.items[header.item_index].entry_index orelse return error.ExternalHeaderXml].name, .bytes = try writer.write(own, header.source, changes.items, limit) });
            }
            const ids = try @import("inline_object_insert.zig").nextPackageIds(own, &document, 2, limit, options.max_output_bytes);
            break :lines try create(own, id, value, try areaOf(own, tree, owner), try lineHeight(own, &header, resources.character), .{ ids[0], ids[1] }, resources);
        };
        try parts.append(own, .{ .name = path, .bytes = bytes });
        if (!kept) {
            const end = manifest.end orelse return error.MissingContentManifest;
            const item = try std.fmt.allocPrint(own, "<opf:item xmlns:opf=\"{s}\" id=\"{s}\" href=\"{s}\" media-type=\"application/xml\"/>", .{ opf_uri, id, path });
            try parts.append(own, .{ .name = opf_name, .bytes = try writer.write(own, opf, &.{.{ .start = end, .end = end, .text = "", .serialized_xml = item }}, xml_limit) });
            const reference = try std.fmt.allocPrint(own, "<hp:masterPage xmlns:hp=\"{s}\" idRef=\"{s}\"/>", .{ uri, id });
            if (found) |one| {
                const old = tree.elements[one.reference.node];
                try inside.append(own, .{ .start = old.start_tag.start, .end = old.end, .text = "", .serialized_xml = reference });
            } else {
                try count(own, &inside, tree, owner, refs.len + 1, limit);
                const at = try behind(tree, owner);
                try inside.append(own, .{ .start = at, .end = at, .text = "", .serialized_xml = reference });
            }
        }
    }
    if (inside.items.len != 0)
        try parts.append(own, .{ .name = document.archive.entries[current.sections[section].entry_index].name, .bytes = try writer.write(own, tree.source, inside.items, limit) });
    return repack(a, own, before, &document, parts.items, options.max_output_bytes);
}

/// Only the shows of a presentation come behind the master pages.
fn behind(tree: *const Tree, owner: usize) !usize {
    var next = tree.elements[owner].first_child;
    while (next) |node| : (next = tree.elements[node].next_sibling)
        if (tree.elements[node].is(uri, "presentation")) return tree.elements[node].start_tag.start;
    return (tree.elements[owner].end_tag orelse return error.MissingSectionSettings).start;
}

fn count(own: std.mem.Allocator, changes: *std.ArrayList(Change), tree: *const Tree, owner: usize, value: usize, limit: usize) !void {
    const span = tree.elements[owner].start_tag;
    const tag = try attributes.write(own, tree, owner, &.{"masterPageCnt"}, .{try std.fmt.allocPrint(own, "{d}", .{value})}, limit);
    try changes.append(own, .{ .start = span.start, .end = span.end, .text = "", .serialized_xml = tag });
}
