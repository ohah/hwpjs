//! Insert a new table as part of the document source. Its cells are ordinary
//! source cells at once, so every table command and object command accepts them.
//! History parks the previous document, like the other object insertions.
const std = @import("std");
const editor = @import("editor_session.zig");
const initial = @import("created_table_initial_text.zig");
const fields = @import("table_xml_fields.zig");
pub const Request = initial.Request;
/// The TABLE element and the document paragraph number of its first cell.
pub const Placed = struct { table_node: u32 = 0, paragraph: u32 = 0 };

/// `before` holds the current document with every pending value written.
pub fn prepare(a: std.mem.Allocator, before: []const u8, request: *const Request, options: editor.Options, placed: *Placed) !editor.Session {
    var current = try editor.open(a, before, options);
    defer current.deinit();
    // Numbers of the new cells must be free in the written document.
    var table = try initial.create(&current, request);
    defer table.deinit(a);
    const identity = table.instance_id;
    if (!try @import("created_table_session.zig").stage(&current, request.section, request.paragraph, request.unit, &table)) return error.InvalidCreatedTableCommand;
    const bytes = try current.save();
    defer a.free(bytes);
    var candidate = try editor.open(a, bytes, options);
    errdefer candidate.deinit();
    if (candidate.sections.len != current.sections.len) return error.SourceBindingMismatch;
    placed.* = try locate(a, &candidate, request.section, identity);
    return candidate;
}

fn locate(a: std.mem.Allocator, session: *const editor.Session, index: usize, identity: u32) !Placed {
    const section = &session.sections[index];
    const tree = &section.tree;
    var table: ?usize = null;
    for (tree.elements, 0..) |_, node| {
        if (!fields.childIs(tree, node, "tbl")) continue;
        if (try fields.optionalUnsigned(a, tree, node, "id", 4096) != identity) continue;
        if (table != null) return error.SourceBindingMismatch;
        table = node;
    }
    const owner = table orelse return error.SourceBindingMismatch;
    // A new table changes the cell around it, so a protected cell refuses it.
    var ancestor = tree.elements[owner].parent;
    while (ancestor) |around| : (ancestor = tree.elements[around].parent) {
        if (!fields.childIs(tree, around, "tc")) continue;
        if (try tree.attributeValue(a, around, "", "protect")) |raw| {
            if (try fields.boolean(a, raw, 4096)) return error.ProtectedCell;
        }
    }
    const cell = try @import("source_table_cell_styles.zig").find(a, tree, owner, 0, 0) orelse return error.SourceBindingMismatch;
    var view = try @import("display_current_paragraphs.zig").read(a, section, session.options);
    defer view.deinit(a);
    for (view.paragraphs, section.first_paragraph..) |paragraph, number| {
        const list = tree.elements[paragraph.template_element].parent orelse continue;
        if (tree.elements[list].parent == cell) return .{
            .table_node = std.math.cast(u32, owner) orelse return error.LimitExceeded,
            .paragraph = std.math.cast(u32, number) orelse return error.LimitExceeded,
        };
    }
    return error.SourceBindingMismatch;
}
