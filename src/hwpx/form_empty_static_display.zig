//! Prove a static combo face without fabricating an editable text leaf.
const std = @import("std");
const doc = @import("document_xml.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const editor = @import("editor_session.zig");
const attributes = @import("xml_part_attributes.zig");
const gaps = @import("element_whitespace_gaps.zig");
const xml = @import("../xml/root.zig");

const Profile = enum { empty, first_item };
const Value = xml.attribute_value.Value;
const max_default_bytes = 4096;

pub fn read(a: std.mem.Allocator, session: *const editor.Session, section_index: usize, node: usize) !bool {
    return (try observe(a, session, section_index, node, .empty)) != null;
}

pub fn readDefault(a: std.mem.Allocator, session: *const editor.Session, section_index: usize, node: usize) !?[]u8 {
    const source = (try observe(a, session, section_index, node, .first_item)) orelse return null;
    return decodeDefault(a, source);
}

fn decodeDefault(a: std.mem.Allocator, source: Value) !?[]u8 {
    const decoded = source.toUtf8(a, max_default_bytes) catch |err| switch (err) {
        error.LimitExceeded => return null,
        else => return err,
    };
    errdefer a.free(decoded);
    const utf8 = try std.unicode.Utf8View.init(decoded);
    var scalars = utf8.iterator();
    var has_text = false;
    while (scalars.nextCodepoint()) |cp| {
        if (cp < 0x20 or (cp >= 0x7f and cp <= 0x9f) or cp == 0x2028 or cp == 0x2029) {
            a.free(decoded);
            return null;
        }
        has_text = has_text or cp != ' ';
    }
    if (!has_text) {
        a.free(decoded);
        return null;
    }
    return decoded;
}

fn observe(a: std.mem.Allocator, session: *const editor.Session, section_index: usize, node: usize, profile: Profile) !?Value {
    if (section_index >= session.sections.len) return error.InvalidSectionIndex;
    const part = &session.sections[section_index];
    const tree = &part.tree;
    if (node >= tree.elements.len) return error.InvalidFormNode;
    if (@import("run_anchor.zig").kind(tree, node) != .combo_box) return null;
    const run = tree.elements[node].parent.?;
    const paragraph = tree.elements[run].parent.?;
    const section = tree.elements[paragraph].parent orelse return null;
    if (tree.elements[section].parent != null or !tree.elements[section].is(doc.section_uri, "sec")) return null;
    const value = (try payload(a, tree, node, profile)) orelse return null;

    var current = try @import("display_current_paragraphs.zig").read(a, part, session.options);
    defer current.deinit(a);
    const host = @import("protected_display_host.zig");
    const ordinal = host.currentAnchorOrdinal(current.paragraphs, part.first_paragraph, paragraph, node) catch |err| switch (err) {
        error.MissingCurrentParagraphDisplayHost, error.AmbiguousParagraphDisplayHost => return null,
        else => return err,
    };
    _ = host.anchorPosition(a, tree, &current.paragraphs[ordinal - part.first_paragraph], node) catch |err| switch (err) {
        error.MissingProtectedDisplayAnchor, error.UnsupportedJoinedParagraphLocations, error.UnsupportedInlineControl, error.UnsupportedTextPositionProjection, error.MissingTextSite => return null,
        else => return err,
    };
    return value;
}

fn payload(a: std.mem.Allocator, tree: *const Tree, node: usize, profile: Profile) !?Value {
    if (!gaps.empty(tree, node)) return null;
    if (!try exactAttributes(a, tree, node, &.{
        "listBoxRows", "listBoxWidth", "editEnable", "selectedValue",   "name",
        "foreColor",   "backColor",    "groupName",  "tabStop",         "editable",
        "tabOrder",    "enabled",      "drawFrame",  "borderTypeIDRef", "printable",
        "command",
    })) return null;
    if (!try isEmptyAttribute(a, tree, node, "selectedValue") or
        !try isEmptyAttribute(a, tree, node, "command")) return null;

    const children = [_]struct { name: []const u8, attrs: []const []const u8 }{
        .{ .name = "formCharPr", .attrs = &.{ "charPrIDRef", "followContext", "autoSz", "wordWrap" } },
        .{ .name = "listItem", .attrs = &.{ "displayText", "value" } },
        .{ .name = "sz", .attrs = &.{ "width", "widthRelTo", "height", "heightRelTo", "protect" } },
        .{ .name = "pos", .attrs = &.{ "treatAsChar", "affectLSpacing", "flowWithText", "allowOverlap", "holdAnchorAndSO", "vertRelTo", "horzRelTo", "vertAlign", "horzAlign", "vertOffset", "horzOffset" } },
        .{ .name = "outMargin", .attrs = &.{ "left", "right", "top", "bottom" } },
    };
    var child = tree.elements[node].first_child;
    var item_value: ?Value = null;
    for (children) |spec| {
        const index = child orelse return null;
        const element = tree.elements[index];
        if (!element.is(doc.paragraph_uri, spec.name) or element.first_child != null or !gaps.empty(tree, index)) return null;
        if (!try exactAttributes(a, tree, index, spec.attrs)) return null;
        if (std.mem.eql(u8, spec.name, "listItem")) {
            if (!try isEmptyAttribute(a, tree, index, "displayText")) return null;
            const value = (try tree.attributeValue(a, index, "", "value")) orelse return null;
            switch (profile) {
                .empty => {
                    const raw = value.borrowedNormalizedUtf8() orelse return null;
                    if (raw.len != 0) return null;
                },
                .first_item => if (value.text.raw.len == 0) return null,
            }
            item_value = value;
        }
        child = element.next_sibling;
    }
    if (child != null) return null;
    const layout = try @import("form_source_layout.zig").read(a, tree, node);
    const geometry = layout.geometry;
    // HWP stores the visible combo text in the only list item on conversion.
    // A fixed inline box can be relative to the column or the paragraph.
    const column = std.meta.eql(layout.position.relations, [4]?u32{ 2, 2, 0, 0 });
    const paragraph = std.meta.eql(layout.position.relations, [4]?u32{ 2, 3, 0, 0 });
    const frame = switch (profile) {
        .empty => column and layout.character.auto_size == false,
        .first_item => if (layout.character.auto_size) |auto|
            column or (!auto and paragraph)
        else
            false,
    };
    const supported = frame and geometry.treat_as_character == true and
        geometry.width_relative == 4 and geometry.height_relative == 2 and
        (geometry.width orelse 0) > 0 and (geometry.height orelse 0) > 0 and
        geometry.horizontal_offset == 0 and geometry.vertical_offset == 0 and
        std.meta.eql(layout.position.flags, [4]?bool{ false, true, true, false }) and
        std.meta.eql(layout.flow.outside_margins, [4]?i64{ 0, 0, 0, 0 }) and
        layout.character.id != null and layout.character.follow_context == false and
        layout.character.word_wrap == false and
        layout.sizeProtected == false;
    return if (supported) item_value else null;
}

fn exactAttributes(a: std.mem.Allocator, tree: *const Tree, node: usize, names: []const []const u8) !bool {
    var tag = try attributes.parseStartTag(a, tree, node);
    defer tag.deinit(a);
    var seen: u32 = 0;
    for (tag.attributes) |attribute| {
        if (try xml.namespaces.isDeclaration(attribute.name)) continue;
        const name = try xml.qname.parse(attribute.name);
        if (name.prefix != null) return false;
        const slot = for (names, 0..) |expected, i| {
            if (name.local.equals(expected, false)) break i;
        } else return false;
        const bit = @as(u32, 1) << @as(u5, @intCast(slot));
        if (seen & bit != 0) return false;
        seen |= bit;
    }
    return @popCount(seen) == names.len;
}

fn isEmptyAttribute(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !bool {
    const value = try tree.attributeValue(a, node, "", name) orelse return false;
    const decoded = value.borrowedNormalizedUtf8() orelse return false;
    return decoded.len == 0;
}

test "HWPX exact fixed empty combo display leaves legacy text read unavailable" {
    const a = std.testing.allocator;
    const paths = [_][]const u8{
        "reference/rhwp/samples/hwpx/form-02.hwpx",
        "reference/rhwp/samples/hwpx/form-01.hwpx",
    };
    for (paths, 0..) |path, i| {
        const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(4_000_000));
        defer a.free(bytes);
        var session = try editor.open(a, bytes, .{});
        defer session.deinit();
        try std.testing.expectEqual(i == 0, try read(a, &session, 0, 59));
        try std.testing.expectError(error.MissingFormText, session.formText(0, 59));
        try std.testing.expect(!try read(a, &session, 0, 88));
        try std.testing.expectError(error.InvalidSectionIndex, read(a, &session, 1, 59));
        try std.testing.expectError(error.InvalidFormNode, read(a, &session, 0, std.math.maxInt(usize)));
    }
}

test "HWPX static combo proof refuses competing display sources and layout" {
    const a = std.testing.allocator;
    const prefix =
        "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph' xmlns:x='urn:foreign'>" ++
        "<p:p><p:run><p:comboBox listBoxRows='10' listBoxWidth='0' editEnable='1' selectedValue='' name='ComboBox' foreColor='#000000' backColor='#E7E1CB' groupName='' tabStop='1' editable='1' tabOrder='3' enabled='1' borderTypeIDRef='5' drawFrame='1' printable='1' command=''>" ++
        "<p:formCharPr charPrIDRef='0' followContext='0' autoSz='0' wordWrap='0'/>";
    const suffix =
        "<p:sz width='9921' widthRelTo='ABSOLUTE' height='1984' heightRelTo='ABSOLUTE' protect='0'/>" ++
        "<p:pos treatAsChar='1' affectLSpacing='0' flowWithText='1' allowOverlap='1' holdAnchorAndSO='0' vertRelTo='PARA' horzRelTo='COLUMN' vertAlign='TOP' horzAlign='LEFT' vertOffset='0' horzOffset='0'/>" ++
        "<p:outMargin left='0' right='0' top='0' bottom='0'/></p:comboBox></p:run></p:p></s:sec>";
    const empty = "<p:listItem displayText='' value=''/>";
    const entries = [_][]const u8{
        empty,
        "",
        empty ++ empty,
        "<p:listItem displayText='' value='season'/>",
        "<p:listItem displayText='season' value=''/>",
        "<p:listItem displayText='' value='' x:value=''/>",
        "<p:listItem displayText='' value=''><p:t/></p:listItem>",
        "<x:listItem displayText='' value=''/>",
        empty ++ "<p:text/>",
        empty ++ "<p:text>Authored</p:text>",
        empty ++ "<x:text/>",
        "<p:listItem displayText='' value='season'/>" ++ empty,
        "<p:listItem displayText='' value='season'/><p:text/>",
        "<p:listItem displayText='' value='season&#10;weather'/>",
        "<p:listItem displayText='' value=' &#32; '/>",
    };
    for (entries, 0..) |items, i| {
        const bytes = try std.mem.concat(a, u8, &.{ prefix, items, suffix });
        defer a.free(bytes);
        var tree = try @import("xml_part_tree.zig").parse(a, bytes, .section, 0, 0, .{});
        defer tree.deinit(a);
        try std.testing.expectEqual(i == 0, (try payload(a, &tree, 3, .empty)) != null);

        const auto_bytes = try std.mem.replaceOwned(u8, a, bytes, "autoSz='0'", "autoSz='1'");
        defer a.free(auto_bytes);
        var auto_tree = try @import("xml_part_tree.zig").parse(a, auto_bytes, .section, 0, 0, .{});
        defer auto_tree.deinit(a);
        const fixed_bytes = try std.mem.replaceOwned(u8, a, bytes, "horzRelTo='COLUMN'", "horzRelTo='PARA'");
        defer a.free(fixed_bytes);
        var fixed_tree = try @import("xml_part_tree.zig").parse(a, fixed_bytes, .section, 0, 0, .{});
        defer fixed_tree.deinit(a);
        for ([_]*const Tree{ &auto_tree, &tree, &fixed_tree }) |candidate| {
            const result = if (try payload(a, candidate, 3, .first_item)) |value| try decodeDefault(a, value) else null;
            defer if (result) |text| a.free(text);
            if (i == 3) {
                try std.testing.expectEqualStrings("season", result orelse return error.MissingComboDefault);
            } else {
                try std.testing.expect(result == null);
            }
        }
    }
}

test "HWPX auto-size static combo reads the paired Hancom first item without changing legacy text" {
    const a = std.testing.allocator;
    const paths = [_][]const u8{
        "reference/rhwp/samples/hwpx/form-01.hwpx",
        "reference/rhwp/samples/hwpx/form-02.hwpx",
    };
    for (paths, 0..) |path, i| {
        const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(4_000_000));
        defer a.free(bytes);
        var session = try editor.open(a, bytes, .{});
        defer session.deinit();
        const result = try readDefault(a, &session, 0, 59);
        defer if (result) |text| a.free(text);
        if (i == 0) {
            try std.testing.expectEqualStrings("계절 선택", result.?);
        } else {
            try std.testing.expect(result == null);
        }
        try std.testing.expectError(error.MissingFormText, session.formText(0, 59));
    }
}
