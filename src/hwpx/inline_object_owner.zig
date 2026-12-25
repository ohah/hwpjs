//! Physical inline object admission. Display owner strings grant no permission.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const names = @import("document_xml.zig");

pub fn validate(a: std.mem.Allocator, tree: *const Tree, paragraph: usize) !void {
    const parent = tree.elements[paragraph].parent orelse return error.UnsupportedInlineObjectOwner;
    if (tree.elements[parent].parent == null and tree.elements[parent].is(names.section_uri, "sec")) return;
    // Require the complete physical cell path, including ancestors of nested
    // tables. A matching descendant name below an opaque wrapper is insufficient.
    // A table can also stand in the text of a box, a header or a footer.
    if (!@import("source_table_grid_owner_path.zig").holdsText(tree, paragraph) and
        !@import("text_list_owner.zig").inKnownLists(tree, paragraph)) return error.UnsupportedInlineObjectOwner;
    if ((try @import("table_display_owner.zig").resolve(a, tree, paragraph)) == null) return error.UnsupportedInlineObjectOwner;
    var node: ?usize = parent;
    while (node) |index| : (node = tree.elements[index].parent) {
        const field: ?[]const u8 = if (tree.elements[index].is(names.paragraph_uri, "tc")) "protect" else if (tree.elements[index].is(names.paragraph_uri, "tbl")) "lock" else null;
        if (field) |key| if (try tree.attributeValue(a, index, "", key)) |value| {
            const text = try value.toUtf8(a, 4096);
            defer a.free(text);
            if (try @import("xml_values.zig").boolean(text)) return error.ProtectedInlineObjectOwner;
        };
    }
}

/// Fields also stand in the text of notes, headers, footers and text boxes.
pub fn validateText(a: std.mem.Allocator, tree: *const Tree, paragraph: usize) !void {
    validate(a, tree, paragraph) catch |err| {
        if (err != error.UnsupportedInlineObjectOwner or !@import("source_table_grid_owner_path.zig").holdsField(tree, paragraph)) return err;
    };
}

/// A note, a header, a footer, a text box or a caption lays out this text by
/// itself. No cell grows with it.
pub fn standsApart(tree: *const Tree, paragraph: usize) bool {
    const paths = @import("source_table_grid_owner_path.zig");
    return (!paths.holdsText(tree, paragraph) or inCaption(tree, paragraph)) and paths.holdsField(tree, paragraph);
}

fn inCaption(tree: *const Tree, paragraph: usize) bool {
    const list = tree.elements[paragraph].parent orelse return false;
    const owner = tree.elements[list].parent orelse return false;
    return fields.childIs(tree, owner, "caption");
}

const fields = @import("table_xml_fields.zig");
const unsupported = error.UnsupportedInlineObjectOwner;
const protected = error.ProtectedInlineObjectOwner;
pub const Cell = struct {
    table: usize,
    list: usize,
    host: usize,
    row: u32,
    column: u32,
    row_span: u32,
    column_span: u32,
    horizontal_break: bool,
};

/// Content changes preserve layout ownership. Check the physical chain even
/// for nested tables, without imposing the deletion-only inline/grid profile.
pub fn contentProtected(a: std.mem.Allocator, tree: *const Tree, object: usize) !bool {
    if (object >= tree.elements.len) return error.SourceBindingMismatch;
    var next: ?usize = object;
    while (next) |node| : (next = tree.elements[node].parent) {
        const element = tree.elements[node];
        if (node == object or element.is(names.paragraph_uri, "tbl")) {
            const flags = try @import("object_geometry_owner.zig").protection(a, tree, node);
            if (flags.locked or flags.size) return true;
        } else if (try tree.attributeValue(a, node, "", "lock")) |raw| {
            if (try fields.boolean(a, raw, 4096)) return true;
        }
        if (element.is(names.paragraph_uri, "tc")) {
            const raw = try tree.attributeValue(a, node, "", "protect") orelse return unsupported;
            if (try fields.boolean(a, raw, 4096)) return true;
        }
    }
    return false;
}

/// Changing an existing object has to bind both the cell and its owning
/// body line. A physical table path alone cannot authorize a mutation.
pub fn changeCell(a: std.mem.Allocator, tree: *const Tree, paragraph: usize) !Cell {
    try @import("source_table_grid_owner_path.zig").admitCacheParagraph(tree, paragraph);
    const owner = try @import("table_display_owner.zig").resolve(a, tree, paragraph) orelse return unsupported;
    const list = owner.list_node;
    const table = owner.table_node;
    if (@import("run_anchor.zig").kind(tree, table) != .table) return unsupported;
    _ = try @import("source_table_grid.zig").coveredCellCount(a, tree, table, owner.rows, owner.columns, 4096);
    var missing: usize = 0;
    var duplicate: usize = 0;
    const size = fields.uniqueChild(tree, table, "sz", &missing, &duplicate) orelse return unsupported;
    const pos = fields.uniqueChild(tree, table, "pos", &missing, &duplicate) orelse return unsupported;
    if (duplicate != 0 or !try fields.boolean(a, try tree.attributeValue(a, pos, "", "treatAsChar") orelse return unsupported, 4096)) return unsupported;
    for ([_]usize{ table, owner.cell_node, size }, [_][]const u8{ "lock", "protect", "protect" }) |item, key| {
        const raw = try tree.attributeValue(a, item, "", key) orelse return unsupported;
        if (try fields.boolean(a, raw, 4096)) return protected;
    }
    var attrs = try @import("para_list_attributes.zig").readTree(a, tree, list, 4096);
    defer attrs.deinit(a);
    if (attrs.other_attributes != 0 or attrs.unknown_enums != 0 or attrs.get(.metatag) != null or
        (attrs.get(.id) orelse return unsupported).len != 0) return unsupported;
    inline for (.{ .link_list_id_ref, .link_list_next_id_ref, .has_text_ref, .has_num_ref }) |field| {
        if (!std.mem.eql(u8, attrs.get(field) orelse return unsupported, "0")) return unsupported;
    }
    const host = tree.elements[tree.elements[table].parent.?].parent.?;
    const section = tree.elements[host].parent orelse return unsupported;
    if (tree.elements[section].parent != null or !tree.elements[section].is(names.section_uri, "sec")) return unsupported;
    var next: ?usize = list;
    while (next) |ancestor| : (next = tree.elements[ancestor].parent) {
        if ((try @import("object_geometry_owner.zig").protection(a, tree, ancestor)).locked) return protected;
    }
    try @import("source_grid_line_cache.zig").validate(a, tree, host);
    return .{
        .table = table,
        .list = list,
        .host = host,
        .row = owner.cell.row.?,
        .column = owner.cell.column.?,
        .row_span = owner.cell.row_span.?,
        .column_span = owner.cell.column_span.?,
        .horizontal_break = std.mem.eql(u8, attrs.get(.text_direction) orelse "", "HORIZONTAL") and
            std.mem.eql(u8, attrs.get(.line_wrap) orelse "", "BREAK"),
    };
}

pub fn verifySavedCell(source: *const Tree, paragraph: usize, cell: ?Cell, saved: *const Tree, saved_paragraph: usize, saved_cell: ?Cell) !void {
    if (cell) |live| {
        const current = saved_cell orelse return error.SourceBindingMismatch;
        // A spanning cell is one physical list. A move or resize must not
        // silently rebind the captured object to a different logical range.
        if (live.row != current.row or live.column != current.column or
            live.row_span != current.row_span or live.column_span != current.column_span)
            return error.SourceBindingMismatch;
        try @import("source_table_grid_owner_path.zig").verify(source, paragraph, saved, saved_paragraph);
    } else if (saved_cell != null) return error.SourceBindingMismatch;
}
