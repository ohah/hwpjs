//! Source equation identity mapped to current protected paragraph coordinates.
const std = @import("std");
const editor = @import("editor_session.zig");
const sources = @import("equation_script_sources.zig");
const host = @import("protected_display_host.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const names = @import("document_xml.zig");
const xml = @import("../xml/root.zig");
const attributes = @import("xml_part_attributes.zig");
const gaps = @import("element_whitespace_gaps.zig");
const fields = @import("table_xml_fields.zig");

pub const FloatingPrintSource = struct {
    width: u32,
    height: u32,
    margins: [4]u32,
};

/// Where the body holds a formula beside its text (0), between two lines (1), behind the text (2) or in
/// front of it (3).
pub const FloatingPlace = struct {
    width: u32,
    height: u32,
    margins: [4]u32,
    x: i32,
    y: i32,
    /// What the distances are measured from and the sides they go to: vertRelTo, horzRelTo, vertAlign and horzAlign.
    relations: [4]u32,
    wrap: u32,
    order: i32,
};

pub const CellPrintSource = struct {
    table_node: usize,
    list_node: usize,
};

pub const Site = struct {
    source: sources.Site,
    paragraph: ?usize = null,
    anchor_unit: ?usize = null,
    error_name: ?[]const u8 = null,
    inline_print_source: bool = false,
    cell_inline_print_source: ?CellPrintSource = null,
    floating_print_source: ?FloatingPrintSource = null,
    floating_place: ?FloatingPlace = null,
};

pub fn read(a: std.mem.Allocator, session: *const editor.Session, section: usize) ![]Site {
    const original = try sources.read(a, session, section);
    defer a.free(original);
    if (original.len == 0) return a.alloc(Site, 0);
    const part = &session.sections[section];
    var current = try @import("display_current_paragraphs.zig").read(a, part, session.options);
    defer current.deinit(a);
    const rows = try a.alloc(Site, original.len);
    errdefer a.free(rows);
    for (original, rows) |source, *row| {
        row.* = .{ .source = source };
        // Keep unavailable source diagnostics without guessing a visible host.
        if (source.issue != null) continue;
        const run = part.tree.elements[source.node].parent orelse return error.InvalidPartTree;
        const template = part.tree.elements[run].parent orelse return error.InvalidPartTree;
        const paragraph = host.currentAnchorOrdinal(current.paragraphs, part.first_paragraph, template, source.node) catch |err| switch (err) {
            error.MissingCurrentParagraphDisplayHost, error.AmbiguousParagraphDisplayHost => {
                row.error_name = @errorName(err);
                continue;
            },
            else => return err,
        };
        row.paragraph = paragraph;
        row.anchor_unit = host.anchorPosition(a, &part.tree, &current.paragraphs[paragraph - part.first_paragraph], source.node) catch |err| switch (err) {
            error.MissingProtectedDisplayAnchor, error.UnsupportedJoinedParagraphLocations, error.UnsupportedInlineControl, error.UnsupportedTextPositionProjection, error.MissingTextSite => {
                row.error_name = @errorName(err);
                continue;
            },
            else => return err,
        };
        row.inline_print_source = inlinePrintSource(a, &part.tree, source.node, template) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => false,
        };
        if (!row.inline_print_source) {
            row.cell_inline_print_source = cellInlinePrintSource(a, &part.tree, source.node, template) catch |err| switch (err) {
                error.OutOfMemory => return err,
                else => null,
            };
        }
        row.floating_place = floatingPlace(a, &part.tree, source.node, template) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => null,
        };
        if (!row.inline_print_source and row.cell_inline_print_source == null) {
            row.floating_print_source = floatingPrintSource(a, &part.tree, source.node, template) catch |err| switch (err) {
                error.OutOfMemory => return err,
                else => null,
            };
        }
    }
    return rows;
}

// This certifies the inline placement profiles. Paint coverage and
// the approximation of Hancom math metrics are checked by the print host.
fn inlinePrintSource(a: std.mem.Allocator, tree: *const Tree, equation: usize, paragraph: usize) !bool {
    const section = tree.elements[paragraph].parent orelse return false;
    if (tree.elements[section].parent != null or !tree.elements[section].is(names.section_uri, "sec")) return false;
    return inlineProfile(a, tree, equation, false);
}

fn paragraphParent(tree: *const Tree, node: usize, local: []const u8) ?usize {
    const parent = tree.elements[node].parent orelse return null;
    return if (tree.elements[parent].is(names.paragraph_uri, local)) parent else null;
}

// Only a direct cell paragraph under a top-level body table can supply this
// binding. The Reader must independently join the current cell and page box.
pub fn cellInlinePrintSource(a: std.mem.Allocator, tree: *const Tree, equation: usize, paragraph: usize) !?CellPrintSource {
    const list = paragraphParent(tree, paragraph, "subList") orelse return null;
    const cell = paragraphParent(tree, list, "tc") orelse return null;
    const row = paragraphParent(tree, cell, "tr") orelse return null;
    const table = paragraphParent(tree, row, "tbl") orelse return null;
    const run = paragraphParent(tree, table, "run") orelse return null;
    const body = paragraphParent(tree, run, "p") orelse return null;
    const section = tree.elements[body].parent orelse return null;
    if (tree.elements[section].parent != null or !tree.elements[section].is(names.section_uri, "sec")) return null;
    for ([_][]const u8{ "linkListIDRef", "linkListNextIDRef", "hasTextRef", "hasNumRef" }) |key| {
        if ((try fields.optionalUnsigned(a, tree, list, key, 32) orelse return null) != 0) return null;
    }
    // A projected list can hide unknown siblings. Only direct paragraphs
    // have an ordinal that the saved document can verify again.
    if (!gaps.empty(tree, list)) return null;
    var child = tree.elements[list].first_child;
    while (child) |index| : (child = tree.elements[index].next_sibling) {
        if (!fields.childIs(tree, index, "p")) return null;
    }
    if (!try inlineProfile(a, tree, equation, true)) return null;
    return .{ .table_node = table, .list_node = list };
}

fn inlineProfile(a: std.mem.Allocator, tree: *const Tree, equation: usize, in_cell: bool) !bool {
    if (!gaps.empty(tree, equation)) return false;
    if (((try fields.optionalUnsigned(a, tree, equation, "groupLevel", 32)) orelse 0) != 0) return false;

    const nodes = printChildren(tree, equation) orelse return false;
    const position = nodes[1] orelse return false;
    const script = nodes[3] orelse return false;
    if (!in_cell and try printPosition(a, tree, position, .inline_object)) return true;

    // The editor writes a spacing, paragraph-relative object with a
    // zero outer margin. Keep those choices coupled to the writer's
    // fixed frame and metadata, separate from imported non-spacing math.
    const size = nodes[0] orelse return false;
    const margins = nodes[2] orelse return false;
    const created = try printPosition(a, tree, position, .created_inline);
    if (!created and (in_cell or !try printPosition(a, tree, position, .paragraph_inline))) return false;
    if (!(size < position and position < margins and margins < script)) return false;
    if (!try fixedInlineRoot(a, tree, equation, created)) return false;
    const frame = try absoluteFrame(a, tree, size, margins) orelse return false;
    if (created) {
        if (nodes[4] != null or frame.width > std.math.maxInt(i32) or frame.height > std.math.maxInt(i32)) return false;
        if (!std.mem.allEqual(u32, &frame.margins, 0)) return false;
    } else if (!std.mem.eql(u32, &frame.margins, &.{ 56, 56, 0, 0 })) return false;
    if (nodes[4]) |comment| {
        if (comment <= margins or comment >= script or !try knownAttributes(a, tree, comment, &.{}, true)) return false;
        // Only the observed plain description is covered, never a caption.
        if (!std.mem.eql(u8, leafText(tree, comment), "수식입니다.")) return false;
    }
    const text = leafText(tree, script);
    if (std.mem.trim(u8, text, " \t\r\n").len == 0 or std.mem.findScalar(u8, text, '<') != null) return false;
    var tag = try attributes.parseStartTag(a, tree, script);
    defer tag.deinit(a);
    if (tag.attributes.len == 0) return true;
    if (tag.attributes.len != 1 or !tag.attributes[0].name.equals("xml:space", false)) return false;
    return std.mem.eql(u8, tag.attributes[0].value.borrowedNormalizedUtf8() orelse return false, "preserve");
}

const print_children = [_][]const u8{ "sz", "pos", "outMargin", "script", "shapeComment" };

fn printChildren(tree: *const Tree, equation: usize) ?[print_children.len]?usize {
    var nodes: [print_children.len]?usize = @splat(null);
    var child = tree.elements[equation].first_child;
    while (child) |index| : (child = tree.elements[index].next_sibling) {
        const element = tree.elements[index];
        const slot = for (print_children, 0..) |name, i| {
            if (element.is(names.paragraph_uri, name)) break i;
        } else return null;
        if (nodes[slot] != null or element.first_child != null or (slot < 3 and !gaps.empty(tree, index))) return null;
        nodes[slot] = index;
    }
    return nodes;
}

fn leafText(tree: *const Tree, node: usize) []const u8 {
    const item = tree.elements[node];
    const end = item.end_tag orelse return "";
    return tree.source[item.start_tag.end..end.start];
}

fn fixedInlineRoot(a: std.mem.Allocator, tree: *const Tree, equation: usize, created: bool) !bool {
    const keys = [_][]const u8{
        "id",       "zOrder", "baseLine",     "textColor", "baseUnit", "numberingType", "textWrap",
        "textFlow", "lock",   "dropcapstyle", "version",   "lineMode", "font",
    };
    if (!try knownAttributes(a, tree, equation, &keys, true)) return false;
    var values: [keys.len]?xml.attribute_value.Value = undefined;
    try tree.unprefixedAttributeValues(a, equation, &keys, &values);
    const id = try fields.unsigned(a, values[0] orelse return false, 32);
    const order = try fields.unsigned(a, values[1] orelse return false, 32);
    const baseline = try fields.unsigned(a, values[2] orelse return false, 32);
    // Keep the new profile to positive IDs, nonnegative signed stacking
    // order and a positive in-frame percentage. Other sites stay readable.
    if (id == 0 or order > std.math.maxInt(i32) or baseline == 0 or baseline > 100) return false;
    if (created and order != 0) return false;
    // The color editor replaces only the six digits. Require its exact XML
    // representation without tying the placement proof to a particular RGB.
    const color = (values[3] orelse return false).borrowedNormalizedUtf8() orelse return false;
    if (@import("../model/rgb_color.zig").xml(color) == null) return false;
    const unit = values[4] orelse return false;
    if (created) {
        const n = try fields.unsigned(a, unit, 32);
        if (n == 0 or n > std.math.maxInt(i32)) return false;
    } else if (!std.mem.eql(u8, unit.borrowedNormalizedUtf8() orelse return false, "1000")) return false;
    const expected = [_][]const u8{
        "EQUATION", "SQUARE", "BOTH_SIDES", "0", "None", "Equation Version 60", "CHAR", "HYhwpEQ",
    };
    for (values[5..], expected) |entry, literal| {
        const value = entry orelse return false;
        if (!std.mem.eql(u8, value.borrowedNormalizedUtf8() orelse return false, literal)) return false;
    }
    return true;
}

const PrintPlacement = enum { inline_object, paragraph_inline, created_inline, floating };

fn printPosition(a: std.mem.Allocator, tree: *const Tree, index: usize, placement: PrintPlacement) !bool {
    const expected = [_]struct { name: []const u8, value: []const u8 }{
        .{ .name = "treatAsChar", .value = if (placement == .floating) "0" else "1" },
        .{ .name = "affectLSpacing", .value = if (placement == .inline_object or placement == .created_inline) "1" else "0" },
        .{ .name = "flowWithText", .value = "1" },
        .{ .name = "allowOverlap", .value = "0" },
        .{ .name = "holdAnchorAndSO", .value = "0" },
        .{ .name = "vertRelTo", .value = "PARA" },
        .{ .name = "horzRelTo", .value = if (placement == .inline_object) "COLUMN" else "PARA" },
        .{ .name = "vertAlign", .value = "TOP" },
        .{ .name = "horzAlign", .value = "LEFT" },
        .{ .name = "vertOffset", .value = "0" },
        .{ .name = "horzOffset", .value = "0" },
    };
    var tag = try attributes.parseStartTag(a, tree, index);
    defer tag.deinit(a);
    var seen: [expected.len]bool = @splat(false);
    for (tag.attributes) |attribute| {
        if (try xml.namespaces.isDeclaration(attribute.name)) continue;
        const name = try xml.qname.parse(attribute.name);
        if (name.prefix != null) return false;
        const slot = for (expected, 0..) |field, i| {
            if (name.local.equals(field.name, false)) break i;
        } else return false;
        if (seen[slot]) return false;
        seen[slot] = true;
        if (slot < 5) {
            const enabled = expected[slot].value[0] == '1';
            if (try fields.boolean(a, attribute.value, 32) != enabled) return false;
        } else {
            const value = try attribute.value.toUtf8(a, 32);
            defer a.free(value);
            if (!std.mem.eql(u8, expected[slot].value, value)) return false;
        }
    }
    for (seen) |present| if (!present) return false;
    return true;
}

// Placement proof only. The consumer must independently certify the math
// primitives, page, source frame, and successful front-layer paint.
fn floatingPrintSource(a: std.mem.Allocator, tree: *const Tree, equation: usize, paragraph: usize) !?FloatingPrintSource {
    const section = tree.elements[paragraph].parent orelse return null;
    if (tree.elements[section].parent != null or !tree.elements[section].is(names.section_uri, "sec")) return null;
    if (!gaps.empty(tree, equation)) return null;
    if (!try attributeEquals(a, tree, equation, "textWrap", "IN_FRONT_OF_TEXT")) return null;
    if (!try attributeEquals(a, tree, equation, "textFlow", "BOTH_SIDES")) return null;
    if (!try attributeEquals(a, tree, equation, "numberingType", "EQUATION")) return null;
    if (((try fields.optionalUnsigned(a, tree, equation, "groupLevel", 32)) orelse 0) != 0) return null;
    if (!try knownAttributes(a, tree, equation, &.{
        "id",           "zOrder",     "numberingType", "textWrap",  "textFlow", "lock",
        "dropcapstyle", "version",    "baseLine",      "textColor", "baseUnit", "lineMode",
        "font",         "groupLevel",
    }, false)) return null;

    const nodes = printChildren(tree, equation) orelse return null;
    const size = nodes[0] orelse return null;
    const position = nodes[1] orelse return null;
    const margins = nodes[2] orelse return null;
    if (nodes[3] == null or !try printPosition(a, tree, position, .floating)) return null;
    return absoluteFrame(a, tree, size, margins);
}

fn floatingPlace(a: std.mem.Allocator, tree: *const Tree, equation: usize, paragraph: usize) !?FloatingPlace {
    const section = tree.elements[paragraph].parent orelse return null;
    if (tree.elements[section].parent != null or !tree.elements[section].is(names.section_uri, "sec")) return null;
    const wrap: u32 = for ([_][]const u8{ "SQUARE", "TOP_AND_BOTTOM", "BEHIND_TEXT", "IN_FRONT_OF_TEXT" }, 0..) |name, value| {
        if (try attributeEquals(a, tree, equation, "textWrap", name)) break @intCast(value);
    } else return null;
    var nodes: [3]usize = undefined;
    for ([_][]const u8{ "sz", "pos", "outMargin" }, &nodes) |name, *node| {
        var missing: usize = 0;
        var duplicate: usize = 0;
        node.* = fields.uniqueChild(tree, equation, name, &missing, &duplicate) orelse return null;
    }
    if (!try attributeEquals(a, tree, nodes[1], "treatAsChar", "0") or
        !try attributeEquals(a, tree, nodes[0], "widthRelTo", "ABSOLUTE") or
        !try attributeEquals(a, tree, nodes[0], "heightRelTo", "ABSOLUTE")) return null;
    var result: FloatingPlace = .{
        .width = (try fields.optionalUnsigned(a, tree, nodes[0], "width", 32)) orelse return null,
        .height = (try fields.optionalUnsigned(a, tree, nodes[0], "height", 32)) orelse return null,
        .margins = undefined,
        .x = try distance(a, tree, nodes[1], "horzOffset"),
        .y = try distance(a, tree, nodes[1], "vertOffset"),
        .relations = undefined,
        .wrap = wrap,
        .order = @bitCast((try fields.optionalUnsigned(a, tree, equation, "zOrder", 32)) orelse return null),
    };
    if (result.width == 0 or result.height == 0) return null;
    for ([_][]const u8{ "left", "right", "top", "bottom" }, &result.margins) |name, *value|
        value.* = (try fields.optionalUnsigned(a, tree, nodes[2], name, 32)) orelse 0;
    const values = try @import("picture_position_values.zig").readEquation(a, tree, equation);
    for (values.relations, &result.relations) |value, *relation| relation.* = value orelse return null;
    return result;
}
/// Files write negative distances as large numbers too.
fn distance(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !i32 {
    const attribute = (try tree.attributeValue(a, node, "", name)) orelse return 0;
    const text = try attribute.toUtf8(a, 32);
    defer a.free(text);
    const value = try std.fmt.parseInt(i64, std.mem.trim(u8, text, " "), 10);
    return @bitCast(std.math.cast(u32, value) orelse @as(u32, @bitCast(std.math.cast(i32, value) orelse return error.InvalidEquationPlace)));
}

/// Horizontal space occupied by an inline equation, independent of its
/// paragraph host and of the stricter print ownership checks.
pub const InlineFrame = struct {
    margins: [2]u16,
    affect_line_spacing: ?bool,
};

pub fn inlineFrame(a: std.mem.Allocator, tree: *const Tree, equation: usize) !?InlineFrame {
    const nodes = printChildren(tree, equation) orelse return null;
    const position = nodes[1] orelse return null;
    if (nodes[3] == null or ((try fields.optionalUnsigned(a, tree, equation, "groupLevel", 32)) orelse 0) != 0) return null;
    const inline_flag = try tree.attributeValue(a, position, "", "treatAsChar") orelse return null;
    if (!try fields.boolean(a, inline_flag, 32)) return null;
    const frame = try absoluteFrame(a, tree, nodes[0] orelse return null, nodes[2] orelse return null) orelse return null;
    const m = frame.margins;
    if (m[0] > std.math.maxInt(i16) or m[1] > std.math.maxInt(i16) or m[2] != 0 or m[3] != 0) return null;
    const spacing = if (try tree.attributeValue(a, position, "", "affectLSpacing")) |value|
        fields.boolean(a, value, 32) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => null,
        }
    else
        null;
    return .{ .margins = .{ @intCast(m[0]), @intCast(m[1]) }, .affect_line_spacing = spacing };
}

fn absoluteFrame(a: std.mem.Allocator, tree: *const Tree, size: usize, margins: usize) !?FloatingPrintSource {
    if (!try knownAttributes(a, tree, size, &.{ "width", "height", "widthRelTo", "heightRelTo", "protect" }, true)) return null;
    if (!try attributeEquals(a, tree, size, "widthRelTo", "ABSOLUTE") or
        !try attributeEquals(a, tree, size, "heightRelTo", "ABSOLUTE")) return null;
    const protected = (try tree.attributeValue(a, size, "", "protect")) orelse return null;
    if (try fields.boolean(a, protected, 32)) return null;
    const width = (try fields.optionalUnsigned(a, tree, size, "width", 32)) orelse return null;
    const height = (try fields.optionalUnsigned(a, tree, size, "height", 32)) orelse return null;
    if (width == 0 or height == 0) return null;
    const margin_names = [_][]const u8{ "left", "right", "top", "bottom" };
    if (!try knownAttributes(a, tree, margins, &margin_names, true)) return null;
    var result: FloatingPrintSource = .{ .width = width, .height = height, .margins = undefined };
    for (margin_names, &result.margins) |name, *value| {
        value.* = (try fields.optionalUnsigned(a, tree, margins, name, 32)) orelse return null;
    }
    return result;
}

fn attributeEquals(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8, expected: []const u8) !bool {
    const attribute = (try tree.attributeValue(a, node, "", name)) orelse return false;
    const value = try attribute.toUtf8(a, 32);
    defer a.free(value);
    return std.mem.eql(u8, value, expected);
}

fn knownAttributes(a: std.mem.Allocator, tree: *const Tree, node: usize, allowed: []const []const u8, required_all: bool) !bool {
    var tag = try attributes.parseStartTag(a, tree, node);
    defer tag.deinit(a);
    var seen: u32 = 0;
    for (tag.attributes) |attribute| {
        if (try xml.namespaces.isDeclaration(attribute.name)) continue;
        const name = try xml.qname.parse(attribute.name);
        if (name.prefix != null) return false;
        const slot = for (allowed, 0..) |entry, i| {
            if (name.local.equals(entry, false)) break i;
        } else return false;
        const bit = @as(u32, 1) << @as(u5, @intCast(slot));
        if (seen & bit != 0) return false;
        seen |= bit;
    }
    return !required_all or @popCount(seen) == allowed.len;
}
