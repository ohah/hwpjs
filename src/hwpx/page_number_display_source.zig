//! Page-number source facts from the live editor trees; layout owns the page mapping.
const std = @import("std");
const editor = @import("editor_session.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const xml = @import("document_xml.zig");
const settings = @import("section_direct_settings.zig");
const controls = @import("number_controls.zig");
const values = @import("xml_values.zig");

const Owner = struct { sourceNode: usize, paragraph: ?usize = null };
const Position = struct {
    sourceNode: usize,
    paragraph: ?usize,
    position: []const u8,
    format: []const u8,
    sideChar: []const u8,
};
const PageHiding = struct {
    hidePageNum: bool,
    hideHeader: bool,
    hideFooter: bool,
    hideBorder: bool = false,
    hideFill: bool = false,
    hideMasterPage: bool = false,
};
const Control = struct {
    sourceNode: usize,
    paragraph: ?usize,
    kind: enum { hide, restart },
    value: union(enum) { hide: PageHiding, restart: u32 },

    pub fn jsonStringify(self: Control, out: anytype) !void {
        try out.beginObject();
        try out.objectField("sourceNode");
        try out.write(self.sourceNode);
        try out.objectField("paragraph");
        try out.write(self.paragraph);
        try out.objectField("kind");
        try out.write(self.kind);
        try out.objectField("value");
        switch (self.value) {
            .hide => |flags| {
                try out.write(flags.hidePageNum);
                try out.objectField("hideHeader");
                try out.write(flags.hideHeader);
                try out.objectField("hideFooter");
                try out.write(flags.hideFooter);
                if (flags.hideBorder) {
                    try out.objectField("hideBorder");
                    try out.write(true);
                }
                if (flags.hideFill) {
                    try out.objectField("hideFill");
                    try out.write(true);
                }
                if (flags.hideMasterPage) {
                    try out.objectField("hideMasterPage");
                    try out.write(true);
                }
            },
            .restart => |page| try out.write(page),
        }
        try out.endObject();
    }
};
const Section = struct {
    section: usize,
    startPage: u32 = 0,
    parity: []const u8 = "BOTH",
    hideFirst: bool = false,
    position: ?Position = null,
    /// The ones after it, each from its own page on.
    laterPositions: []const Position = &.{},
    controls: []const Control = &.{},
};
const Packet = struct {
    version: u8 = 1,
    initialPage: u32 = 1,
    charShapeId: ?u32 = null,
    /// The leading number of the version of Hancom Office that wrote the file.
    applicationMajor: ?u32 = null,
    sections: []const Section,
};
const max_controls = 20000;

fn normalize(raw: []const u8) []const u8 {
    return std.mem.trim(u8, raw, " \t\r\n");
}

fn bodyOwner(tree: *const Tree, node: usize, needs_ctrl: bool) !usize {
    const parent = tree.elements[node].parent orelse return error.UnsupportedHwpxPageControlOwner;
    const run = if (needs_ctrl) blk: {
        if (!tree.elements[parent].is(xml.paragraph_uri, "ctrl")) return error.UnsupportedHwpxPageControlOwner;
        break :blk tree.elements[parent].parent orelse return error.UnsupportedHwpxPageControlOwner;
    } else parent;
    if (!tree.elements[run].is(xml.paragraph_uri, "run")) return error.UnsupportedHwpxPageControlOwner;
    const paragraph = tree.elements[run].parent orelse return error.UnsupportedHwpxPageControlOwner;
    if (!tree.elements[paragraph].is(xml.paragraph_uri, "p")) return error.UnsupportedHwpxPageControlOwner;
    if (tree.elements[paragraph].parent == 0) return paragraph;
    // A section belongs to the body. Page controls in a table cell or a text box
    // act on the page that holds the object, so its body paragraph stands for them.
    if (!needs_ctrl) return error.UnsupportedHwpxPageControlOwner;
    var body = paragraph;
    while (tree.elements[body].parent) |parent_index| {
        if (parent_index == 0) break;
        if (parent_index >= body) return error.UnsupportedHwpxPageControlOwner;
        body = parent_index;
    }
    if (!tree.elements[body].is(xml.paragraph_uri, "p")) return error.UnsupportedHwpxPageControlOwner;
    return body;
}

// A footer can carry its own inline PAGE followed by the position metadata.
// This is not a position declaration on the body paragraph that owns the footer.
fn pairedFooterPosition(a: std.mem.Allocator, tree: *const Tree, node: usize) !bool {
    const elements = tree.elements;
    const ctrl = elements[node].parent orelse return false;
    const run = elements[ctrl].parent orelse return false;
    const paragraph = elements[run].parent orelse return false;
    const list = elements[paragraph].parent orelse return false;
    const footer = elements[list].parent orelse return false;
    const uri = xml.paragraph_uri;
    if (!elements[footer].is(uri, "footer") or !elements[list].is(uri, "subList") or
        elements[list].first_child != paragraph or elements[paragraph].next_sibling != null or
        elements[run].next_sibling != null or elements[run].first_child != ctrl or
        elements[ctrl].next_sibling != null or elements[ctrl].first_child != node or
        elements[node].next_sibling != null or elements[node].first_child != null) return false;
    const first = elements[paragraph].first_child orelse return false;
    if (!elements[first].is(uri, "run") or elements[first].next_sibling != run) return false;
    const anchor = elements[first].first_child orelse return false;
    if (!elements[anchor].is(uri, "ctrl") or elements[anchor].next_sibling != null) return false;
    const field = elements[anchor].first_child orelse return false;
    if (!elements[field].is(uri, "autoNum") or elements[field].next_sibling != null or
        elements[field].first_child != null) return false;
    const kind = (try attr(a, tree, field, "numType")) orelse return false;
    defer a.free(kind);
    return std.mem.eql(u8, normalize(kind), "PAGE");
}

const Owners = std.AutoHashMapUnmanaged(usize, usize);

fn currentOwner(section: *const editor.Section, cache: *?Owners, a: std.mem.Allocator, node: usize) !Owner {
    const current = section.structure_values orelse return .{ .sourceNode = node };
    if (cache.* == null) {
        var index: Owners = .empty;
        for (current.paragraphs, 0..) |paragraph, ordinal| {
            if (paragraph.source_ordinal == null or paragraph.generated_id != null) continue;
            const entry = try index.getOrPut(a, paragraph.template_element);
            if (entry.found_existing) return error.AmbiguousHwpxPageControlOwner;
            entry.value_ptr.* = section.first_paragraph + ordinal - 1;
        }
        cache.* = index;
    }
    return .{ .sourceNode = node, .paragraph = cache.*.?.get(node) orelse return error.MissingHwpxPageControlOwner };
}

fn attr(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !?[]const u8 {
    const value = (try tree.attributeValue(a, node, "", name)) orelse return null;
    return try value.toUtf8(a, 4096);
}

fn hidingFlag(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !bool {
    const raw = (try attr(a, tree, node, name)) orelse return false;
    defer a.free(raw);
    return values.boolean(raw);
}

fn pageHidingAt(a: std.mem.Allocator, tree: *const Tree, node: usize) !PageHiding {
    return .{
        .hidePageNum = try hidingFlag(a, tree, node, "hidePageNum"),
        .hideHeader = try hidingFlag(a, tree, node, "hideHeader"),
        .hideFooter = try hidingFlag(a, tree, node, "hideFooter"),
        .hideBorder = try hidingFlag(a, tree, node, "hideBorder"),
        .hideFill = try hidingFlag(a, tree, node, "hideFill"),
        .hideMasterPage = try hidingFlag(a, tree, node, "hideMasterPage"),
    };
}

// A table pasted into a section may retain its own section metadata.
// Its start number and visibility apply to neither the body nor later pages.
fn inBodyTableCell(tree: *const Tree, node: usize) bool {
    var current = node;
    for ([_][]const u8{ "run", "p", "subList", "tc", "tr", "tbl", "run", "p" }) |name| {
        const parent = tree.elements[current].parent orelse return false;
        if (parent >= current or !tree.elements[parent].is(xml.paragraph_uri, name)) return false;
        current = parent;
    }
    return tree.elements[current].parent == 0;
}

fn sectionPacket(a: std.mem.Allocator, scratch: std.mem.Allocator, source: *const editor.Section, ordinal: usize, remaining: *usize) !Section {
    const tree = &source.tree;
    if (tree.part_kind != .section or tree.section_ordinal != ordinal or tree.elements.len == 0)
        return error.InvalidPartKind;
    var result: Section = .{ .section = ordinal };
    var seen_start = false;
    var seen_visibility = false;
    var found_sec_pr: ?usize = null;
    var page_controls: std.ArrayList(Control) = .empty;
    var later: std.ArrayList(Position) = .empty;
    var owners: ?Owners = null;
    for (tree.elements, 0..) |element, node| {
        if (element.is(xml.paragraph_uri, "secPr")) {
            if (found_sec_pr != null and inBodyTableCell(tree, node)) continue;
            _ = try bodyOwner(tree, node, false);
            if (found_sec_pr != null) return error.UnsupportedHwpxPageSectionProperties;
            found_sec_pr = node;
        } else if (found_sec_pr != null and element.parent == found_sec_pr and
            (element.is(xml.paragraph_uri, "startNum") or element.is(xml.paragraph_uri, "visibility")))
        {
            const start = element.is(xml.paragraph_uri, "startNum");
            var item = try settings.itemAt(scratch, tree, node, if (start) .start_num else .visibility);
            defer item.deinit(scratch);
            if (start) {
                if (seen_start) return error.AmbiguousHwpxPageStart;
                seen_start = true;
                if (item.get(.page)) |raw| result.startPage = try values.unsigned32(raw);
                if (item.get(.page_starts_on)) |raw| result.parity = try a.dupe(u8, normalize(raw));
            } else {
                if (seen_visibility) return error.AmbiguousHwpxPageVisibility;
                seen_visibility = true;
                if (item.get(.hide_first_page_num)) |raw| result.hideFirst = try values.boolean(raw);
            }
        } else if (element.is(xml.paragraph_uri, "pageNum")) {
            const owner = try currentOwner(source, &owners, a, try bodyOwner(tree, node, true));
            if (remaining.* == 0) return error.LimitExceeded;
            remaining.* -= 1;
            const fields = try controls.pageAt(scratch, a, tree, node);
            if (fields.pos_known == false or fields.format_known == false)
                return error.UnsupportedHwpxPageNumberPosition;
            const side = fields.get(.side_char) orelse "-";
            const unicode = try std.unicode.Utf8View.init(side);
            var scalars = unicode.iterator();
            var count: usize = 0;
            while (scalars.nextCodepoint()) |codepoint| {
                count += 1;
                if (count > 16 or codepoint < 32 or codepoint == 127) return error.InvalidHwpxPageNumberSideChar;
            }
            const position: Position = .{
                .sourceNode = owner.sourceNode,
                .paragraph = owner.paragraph,
                .position = normalize(fields.get(.pos) orelse "TOP_LEFT"),
                .format = normalize(fields.get(.format_type) orelse "DIGIT"),
                .sideChar = side,
            };
            if (std.mem.eql(u8, position.position, "BOTTOM_CENTER") and std.mem.eql(u8, position.format, "DIGIT") and
                std.mem.eql(u8, position.sideChar, "-") and try pairedFooterPosition(scratch, tree, node)) continue;
            if (result.position == null) result.position = position else try later.append(a, position);
        } else if (element.is(xml.paragraph_uri, "newNum")) {
            const raw_kind = (try attr(scratch, tree, node, "numType")) orelse continue;
            defer scratch.free(raw_kind);
            if (!std.mem.eql(u8, normalize(raw_kind), "PAGE")) continue;
            const owner = try currentOwner(source, &owners, a, try bodyOwner(tree, node, true));
            if (remaining.* == 0) return error.LimitExceeded;
            remaining.* -= 1;
            const restart = (try controls.restartAt(scratch, a, tree, node)).num orelse 1;
            if (restart < 0) return error.InvalidHwpxPageNumberValue;
            try page_controls.append(a, .{ .sourceNode = owner.sourceNode, .paragraph = owner.paragraph, .kind = .restart, .value = .{ .restart = @intCast(restart) } });
        } else if (element.is(xml.paragraph_uri, "pageHiding")) {
            const owner = try currentOwner(source, &owners, a, try bodyOwner(tree, node, true));
            if (!@import("retained_page_hiding.zig").settingSupported(tree, node))
                return error.UnsupportedHwpxPageHiding;
            if (remaining.* == 0) return error.LimitExceeded;
            remaining.* -= 1;
            const hide = try pageHidingAt(scratch, tree, node);
            try page_controls.append(a, .{ .sourceNode = owner.sourceNode, .paragraph = owner.paragraph, .kind = .hide, .value = .{ .hide = hide } });
        } else if (element.is(xml.paragraph_uri, "pageNumCtrl")) {
            _ = try bodyOwner(tree, node, true);
            if (try attr(scratch, tree, node, "pageStartsOn")) |raw| {
                defer scratch.free(raw);
                if (!std.mem.eql(u8, normalize(raw), "BOTH")) return error.UnsupportedHwpxPageNumberParity;
            }
        }
    }
    result.controls = page_controls.items;
    result.laterPositions = later.items;
    return result;
}

fn pageNumberStyle(a: std.mem.Allocator, header: *const Tree) !?u32 {
    var result: ?u32 = null;
    var local: ?usize = null;
    var ambiguous = false;
    for (header.elements, 0..) |element, node| {
        if (!element.is(xml.head_uri, "style")) continue;
        const parent = element.parent orelse continue;
        if (!header.elements[parent].is(xml.head_uri, "styles")) continue;
        const name = (try attr(a, header, node, "engName")) orelse continue;
        defer a.free(name);
        // Some older documents only name the paragraph style in Korean.
        if (name.len == 0) {
            const kind = (try attr(a, header, node, "type")) orelse continue;
            defer a.free(kind);
            if (!std.mem.eql(u8, kind, "PARA")) continue;
            const label = (try attr(a, header, node, "name")) orelse continue;
            defer a.free(label);
            if (!std.mem.eql(u8, label, "쪽번호")) continue;
            if (local != null) ambiguous = true;
            local = node;
            continue;
        }
        if (!std.mem.eql(u8, name, "Page Number")) continue;
        const shape = (try attr(a, header, node, "charPrIDRef")) orelse continue;
        defer a.free(shape);
        if (result != null) return error.AmbiguousHwpxPageNumberStyle;
        result = try values.unsigned32(shape);
    }
    if (result != null or ambiguous) return result;
    const shape = (try attr(a, header, local orelse return null, "charPrIDRef")) orelse return null;
    defer a.free(shape);
    return try values.unsigned32(shape);
}

/// How the number is placed depends on the writer. An unreadable version is an unknown one.
fn applicationMajor(a: std.mem.Allocator, session: *const editor.Session) !?u32 {
    var archive = @import("../zip/archive.zig").open(a, session.source, .{}) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return null,
    };
    defer archive.deinit();
    var version = @import("version_xml.zig").read(a, archive, 65536, 1024) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return null,
    };
    defer version.deinit(a);
    const text = std.mem.trim(u8, version.app_version orelse return null, " \t\r\n");
    var end: usize = 0;
    while (end < text.len and std.ascii.isDigit(text[end])) end += 1;
    return std.fmt.parseInt(u32, text[0..end], 10) catch null;
}

pub fn encode(a: std.mem.Allocator, session: *const editor.Session) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const owned = arena.allocator();
    const sections = try owned.alloc(Section, session.sections.len);
    var remaining: usize = max_controls;
    var has_position = false;
    for (session.sections, sections, 0..) |*section, *dto, ordinal| {
        dto.* = try sectionPacket(owned, a, section, ordinal, &remaining);
        if (dto.position) |position| has_position = has_position or !std.mem.eql(u8, position.position, "NONE");
        for (dto.laterPositions) |position| has_position = has_position or !std.mem.eql(u8, position.position, "NONE");
    }
    const header = if (session.original_header) |*tree| tree else return error.MissingHwpxPageNumberHeader;
    if (session.original_header_source.ptr != session.source.ptr or
        session.original_header_source.len != session.source.len) return error.SourceBindingMismatch;
    const start = try @import("page_number_source.zig").headerStart(a, header);
    return std.json.Stringify.valueAlloc(a, Packet{
        .sections = sections,
        .initialPage = start orelse 1,
        .charShapeId = if (has_position) try pageNumberStyle(a, header) else null,
        .applicationMajor = if (has_position) try applicationMajor(a, session) else null,
    }, .{});
}

test "page controls in a table cell belong to the body paragraph that holds the table" {
    const a = std.testing.allocator;
    var tree = try @import("xml_part_tree.zig").parse(a, "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'><p:p><p:run><p:t>first</p:t></p:run></p:p><p:p><p:run><p:tbl><p:tr><p:tc><p:subList><p:p><p:run><p:ctrl><p:pageHiding hidePageNum='1'/></p:ctrl></p:run></p:p></p:subList></p:tc></p:tr></p:tbl></p:run></p:p></s:sec>", .section, 0, 0, .{});
    defer tree.deinit(a);
    var control: ?usize = null;
    var body: ?usize = null;
    for (tree.elements, 0..) |element, node| {
        if (element.is(xml.paragraph_uri, "pageHiding")) control = node;
        if (element.is(xml.paragraph_uri, "p") and element.parent == 0) body = node;
    }
    try std.testing.expectEqual(body.?, try bodyOwner(&tree, control.?, true));
    // A section definition never moves out of the body.
    try std.testing.expectError(error.UnsupportedHwpxPageControlOwner, bodyOwner(&tree, tree.elements[control.?].parent.?, false));
}

test "page hiding display packet preserves owner and additive area flags" {
    const a = std.testing.allocator;
    const prefix = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'><p:p><p:run><p:ctrl>";
    const suffix = "</p:ctrl><p:t/></p:run></p:p></s:sec>";
    const cases = [_]struct { leaf: []const u8, json: []const u8 }{
        .{
            .leaf = "<p:pageHiding hideHeader='1' hideFooter='0' hidePageNum='true'/>",
            .json = "{\"sourceNode\":1,\"paragraph\":7,\"kind\":\"hide\",\"value\":true,\"hideHeader\":true,\"hideFooter\":false}",
        },
        .{
            .leaf = "<p:pageHiding hideFooter='true'/>",
            .json = "{\"sourceNode\":1,\"paragraph\":7,\"kind\":\"hide\",\"value\":false,\"hideHeader\":false,\"hideFooter\":true}",
        },
        .{
            .leaf = "<p:pageHiding/>",
            .json = "{\"sourceNode\":1,\"paragraph\":7,\"kind\":\"hide\",\"value\":false,\"hideHeader\":false,\"hideFooter\":false}",
        },
    };
    for (cases) |case| {
        const bytes = try std.mem.concat(a, u8, &.{ prefix, case.leaf, suffix });
        defer a.free(bytes);
        var tree = try @import("xml_part_tree.zig").parse(a, bytes, .section, 0, 0, .{});
        defer tree.deinit(a);
        const node = 4;
        try std.testing.expect(@import("retained_page_hiding.zig").settingSupported(&tree, node));
        const control: Control = .{
            .sourceNode = try bodyOwner(&tree, node, true),
            .paragraph = 7,
            .kind = .hide,
            .value = .{ .hide = try pageHidingAt(a, &tree, node) },
        };
        const json = try std.json.Stringify.valueAlloc(a, control, .{});
        defer a.free(json);
        try std.testing.expectEqualStrings(case.json, json);
    }

    const restart: Control = .{ .sourceNode = 1, .paragraph = null, .kind = .restart, .value = .{ .restart = 9 } };
    const json = try std.json.Stringify.valueAlloc(a, restart, .{});
    defer a.free(json);
    try std.testing.expectEqualStrings("{\"sourceNode\":1,\"paragraph\":null,\"kind\":\"restart\",\"value\":9}", json);
}

test "cell section properties leave the body page number and first page flags intact" {
    const a = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const prefix = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'><p:p><p:run>";
    const body = "<p:secPr><p:startNum page='7'/><p:visibility hideFirstPageNum='0'/></p:secPr><p:ctrl><p:pageNum pos='BOTTOM_CENTER' formatType='DIGIT' sideChar='-'/></p:ctrl>";
    const cell = "<p:tbl><p:tr><p:tc><p:subList><p:p><p:run><p:secPr><p:startNum page='30'/><p:visibility hideFirstPageNum='1'/></p:secPr></p:run></p:p></p:subList></p:tc></p:tr></p:tbl>";
    const suffix = "</p:run></p:p></s:sec>";
    const cases = [_]struct { data: []const u8, rejection: ?anyerror = null }{
        .{ .data = body ++ cell ++ cell },
        .{ .data = body ++ cell ++ body, .rejection = error.UnsupportedHwpxPageSectionProperties },
        .{ .data = body ++ "<p:subList><p:p><p:run><p:secPr/></p:run></p:p></p:subList>", .rejection = error.UnsupportedHwpxPageControlOwner },
        .{ .data = cell, .rejection = error.UnsupportedHwpxPageControlOwner },
    };
    for (cases) |case| {
        const input = try std.mem.concat(a, u8, &.{ prefix, case.data, suffix });
        defer a.free(input);
        var tree = try @import("xml_part_tree.zig").parse(a, input, .section, 0, 0, .{});
        defer tree.deinit(a);
        const source: editor.Section = .{ .tree = tree, .sites = .{ .items = &.{} }, .locations = &.{}, .entry_index = 0, .first_paragraph = 1, .last_paragraph = 1 };
        var remaining: usize = 2;
        const packet = sectionPacket(arena.allocator(), a, &source, 0, &remaining);
        if (case.rejection) |err| {
            try std.testing.expectError(err, packet);
            continue;
        }
        const result = try packet;
        try std.testing.expectEqual(@as(u32, 7), result.startPage);
        try std.testing.expect(!result.hideFirst);
        try std.testing.expectEqualStrings("BOTTOM_CENTER", result.position.?.position);
        try std.testing.expectEqual(@as(usize, 1), result.position.?.sourceNode);
        try std.testing.expectEqual(@as(usize, 1), remaining);
    }
}
