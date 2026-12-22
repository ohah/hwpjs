//! An unsaved table has no source record, only an anchor in body text. When the
//! section below it is rewritten, the table keeps its identity and moves with
//! the same body paragraph.
const std = @import("std");
const model = @import("../../model/document.zig");
const Values = @import("created_table_values.zig").Values;
const anchors = @import("created_table_anchor.zig");
const mismatch = error.SourceBindingMismatch;

/// One control taken out of a body paragraph, in units of the old text.
pub const Removed = struct { paragraph: usize, unit: u32 };

/// Cells can be added, removed or merged. Only body paragraphs keep their order.
pub fn inBody(a: std.mem.Allocator, tables: *const Values, section: *const model.Section) !bool {
    for (tables.entries) |entry| {
        const index = try anchors.resolve(a, section, entry.anchor);
        if (section.paragraphs[index].parent_node != null) return false;
    }
    return true;
}

/// Copy the tables and bind each one to the same body paragraph of the new section.
pub fn body(a: std.mem.Allocator, tables: *const Values, before: *const model.Section, after: *const model.Section, removed: ?Removed, limit: usize) !Values {
    var result = try tables.clone(a, limit);
    errdefer result.deinit(a);
    if (result.entries.len == 0) return result;
    const old = try bodyParagraphs(a, before);
    defer a.free(old);
    const new = try bodyParagraphs(a, after);
    defer a.free(new);
    if (old.len != new.len) return mismatch;
    for (result.entries) |*entry| {
        const index = try anchors.resolve(a, before, entry.anchor);
        const ordinal = std.mem.indexOfScalar(usize, old, index) orelse return mismatch;
        const next = new[ordinal];
        if (before.paragraphs[index].instance_id != after.paragraphs[next].instance_id) return mismatch;
        var unit = entry.anchor.unit;
        if (removed) |cut| if (cut.paragraph == index) {
            unit = try @import("../../model/protected_point_splice.zig").unit(unit, cut.unit, 8, 0);
        };
        entry.anchor = try anchors.capture(a, after, next, unit);
    }
    return result;
}

/// Paragraph numbers these tables will write. New source cells must not reuse them.
pub fn paragraphIds(a: std.mem.Allocator, tables: *const Values) ![]u32 {
    var count: usize = 0;
    for (tables.entries) |entry| count += entry.value.table.cells.len;
    const ids = try a.alloc(u32, count);
    var next: usize = 0;
    for (tables.entries) |entry| for (entry.value.table.cells) |cell| {
        ids[next] = cell.paragraph_id;
        next += 1;
    };
    return ids;
}

fn bodyParagraphs(a: std.mem.Allocator, section: *const model.Section) ![]usize {
    var rows: std.ArrayList(usize) = .empty;
    errdefer rows.deinit(a);
    for (section.paragraphs, 0..) |p, index| if (p.parent_node == null) try rows.append(a, index);
    return rows.toOwnedSlice(a);
}
