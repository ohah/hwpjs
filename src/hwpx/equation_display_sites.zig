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

pub const Site = struct {
    source: sources.Site,
    paragraph: ?usize = null,
    anchor_unit: ?usize = null,
    error_name: ?[]const u8 = null,
    inline_print_source: bool = false,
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
    }
    return rows;
}

// This certifies the original inline placement profile. Paint coverage and
// the approximation of Hancom math metrics are checked by the print host.
fn inlinePrintSource(a: std.mem.Allocator, tree: *const Tree, equation: usize, paragraph: usize) !bool {
    const section = tree.elements[paragraph].parent orelse return false;
    if (tree.elements[section].parent != null or !tree.elements[section].is(names.section_uri, "sec")) return false;
    if (!gaps.empty(tree, equation)) return false;
    if (((try fields.optionalUnsigned(a, tree, equation, "groupLevel", 32)) orelse 0) != 0) return false;

    const children = [_][]const u8{ "sz", "pos", "outMargin", "script", "shapeComment" };
    var seen: [children.len]bool = @splat(false);
    var child = tree.elements[equation].first_child;
    while (child) |index| : (child = tree.elements[index].next_sibling) {
        const element = tree.elements[index];
        const slot = for (children, 0..) |name, i| {
            if (element.is(names.paragraph_uri, name)) break i;
        } else return false;
        if (seen[slot] or element.first_child != null or (slot < 3 and !gaps.empty(tree, index))) return false;
        seen[slot] = true;
        if (slot == 1 and !try inlinePosition(a, tree, index)) return false;
    }
    return seen[1] and seen[3];
}

fn inlinePosition(a: std.mem.Allocator, tree: *const Tree, index: usize) !bool {
    const expected = [_]struct { name: []const u8, value: []const u8 }{
        .{ .name = "treatAsChar", .value = "1" },
        .{ .name = "affectLSpacing", .value = "1" },
        .{ .name = "flowWithText", .value = "1" },
        .{ .name = "allowOverlap", .value = "0" },
        .{ .name = "holdAnchorAndSO", .value = "0" },
        .{ .name = "vertRelTo", .value = "PARA" },
        .{ .name = "horzRelTo", .value = "COLUMN" },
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
            if (try fields.boolean(a, attribute.value, 32) != (slot < 3)) return false;
        } else {
            const value = try attribute.value.toUtf8(a, 32);
            defer a.free(value);
            if (!std.mem.eql(u8, expected[slot].value, value)) return false;
        }
    }
    for (seen) |present| if (!present) return false;
    return true;
}
