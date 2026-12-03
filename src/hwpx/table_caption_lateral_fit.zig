//! Prove both lateral reservations fit the same single body column.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const geometry = @import("table_geometry_values.zig");
const captions = @import("table_caption_values.zig");
const unsupported = error.UnsupportedTableCaptionLateralFit;

fn directChild(tree: *const Tree, parent: usize, name: []const u8) !usize {
    var missing: usize = 0;
    var duplicate: usize = 0;
    const node = fields.uniqueChild(tree, parent, name, &missing, &duplicate) orelse return unsupported;
    if (duplicate != 0) return unsupported;
    return node;
}

fn bodyRun(tree: *const Tree, run: usize) bool {
    if (!fields.childIs(tree, run, "run")) return false;
    const paragraph = tree.elements[run].parent orelse return false;
    if (!fields.childIs(tree, paragraph, "p")) return false;
    const section = tree.elements[paragraph].parent orelse return false;
    return tree.elements[section].parent == null and tree.elements[section].is(@import("document_xml.zig").section_uri, "sec");
}

pub fn validate(a: std.mem.Allocator, tree: *const Tree, node: usize, g: geometry.Values, c: captions.Values) !void {
    if (g.horizontal_relative != 2 or g.horizontal_alignment != 0 or g.geometry.horizontal_offset != 0 or
        g.vertical_relative != 2 or g.vertical_alignment != 0 or g.geometry.vertical_offset != 0 or g.allow_overlap != false or
        g.affect_line_spacing != false or g.hold_anchor != false or
        c.full_size != false or c.line_wrap != 0 or (c.vertical_alignment orelse 3) > 2)
        return unsupported;
    const declared = g.geometry.width orelse return unsupported;
    const width = std.math.cast(u32, c.width orelse return unsupported) orelse return unsupported;
    const gap = std.math.cast(u32, c.gap orelse return unsupported) orelse return unsupported;
    if (width == 0 or width > std.math.maxInt(i32) or c.last_width != width) return unsupported;

    const out = g.out_margin orelse return unsupported;
    const margin_left = std.math.cast(u32, out[0] orelse return unsupported) orelse return unsupported;
    if (out[1] != @as(i64, margin_left)) return unsupported;
    if (try fields.optionalUnsigned(a, tree, node, "rowCnt", 4096) != 1 or
        try fields.optionalUnsigned(a, tree, node, "colCnt", 4096) != 1 or
        try fields.optionalUnsigned(a, tree, node, "cellSpacing", 4096) != 0)
        return unsupported;
    const row = try directChild(tree, node, "tr");
    const cell = try directChild(tree, row, "tc");
    const size = try directChild(tree, cell, "cellSz");
    const span = try directChild(tree, cell, "cellSpan");
    if (try fields.optionalUnsigned(a, tree, size, "width", 4096) != declared or
        try fields.optionalUnsigned(a, tree, span, "rowSpan", 4096) != 1 or
        try fields.optionalUnsigned(a, tree, span, "colSpan", 4096) != 1) return unsupported;

    // The inventory routines index the input slice from zero. The shallow view
    // retains the original XML and ownership while inspecting this one section.
    var section = tree.*;
    section.section_ordinal = 0;
    var pages = try @import("page_geometry.zig").inspect(a, &.{section}, .{ .max_pages = 2 });
    defer pages.deinit(a);
    if (pages.pages.len != 1) return unsupported;
    const page = pages.pages[0];
    const definition = tree.elements[page.element_index].parent orelse return unsupported;
    const page_run = tree.elements[definition].parent orelse return unsupported;
    if (definition >= node or !bodyRun(tree, page_run)) return unsupported;
    for (tree.elements, 0..) |_, i| {
        if (i != definition and fields.childIs(tree, i, "secPr")) return unsupported;
    }
    if (page.orientation != .widely or page.gutter_type != .left_only or page.duplicate_margins != 0)
        return unsupported;
    const margins = page.margin orelse return unsupported;
    const left = margins.left orelse return unsupported;
    const right = margins.right orelse return unsupported;
    if (left != right or margins.gutter != 0) return unsupported;
    var columns = try @import("column_definitions.zig").inspect(a, &.{section}, .{ .max_columns = 2 });
    defer columns.deinit();
    if (columns.columns.len != 1) return unsupported;
    const column = columns.columns[0];
    const control = column.parent_element_index;
    const column_run = tree.elements[control].parent orelse return unsupported;
    if (column.element_index >= node or !fields.childIs(tree, control, "ctrl") or !bodyRun(tree, column_run) or
        !std.mem.eql(u8, column.attributes.get(.type) orelse "", "NEWSPAPER") or
        !std.mem.eql(u8, column.attributes.get(.layout) orelse "", "LEFT")) return unsupported;
    if (column.attributes.col_count != 1 or column.attributes.same_sz != true or column.attributes.same_gap != 0 or
        column.direct_children != 0 or column.attributes.other_attributes != 0) return unsupported;
    const reserved = @max(@as(u64, margin_left), @as(u64, width) + gap);
    const required = @as(u64, left) + right + declared + reserved + margin_left;
    if (required >= (page.width orelse return unsupported)) return unsupported;
}
