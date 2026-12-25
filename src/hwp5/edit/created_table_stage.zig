//! Atomic native staging; current paragraph/cell projection is a later layer.
const std = @import("std");
const model = @import("../../model/document.zig");
const values = @import("created_table_values.zig");
const records = @import("created_table_records.zig");
pub const Edit = struct {
    section: usize,
    paragraph: usize,
    unit: u32,
    table: *const @import("../../model/created_table.zig").Table,
    options: records.Options,
    /// Set when the table becomes part of the section source at once.
    placed: ?*Placed = null,
};
/// The TABLE record and the section paragraph of the first cell.
pub const Placed = struct { table_node: u32 = 0, paragraph: u32 = 0 };

/// Find a table that this section already holds as records. Its first cell
/// starts with TABLE, LIST_HEADER and the paragraph that carries a planned number.
pub fn locate(section: *const model.Section, table: *const @import("../../model/created_table.zig").Table) !Placed {
    const mismatch = error.SourceBindingMismatch;
    const basis = section.rebased_source orelse return mismatch;
    var found: ?usize = null;
    for (section.paragraphs, 0..) |paragraph, index| {
        if (paragraph.instance_id != table.cells[0].paragraph_id) continue;
        if (found != null) return mismatch;
        found = index;
    }
    const paragraph = found orelse return mismatch;
    const node = section.paragraphs[paragraph].source_node orelse return mismatch;
    if (node < 2) return mismatch;
    var it = @import("../record.zig").Iterator.init(basis.bytes, .{});
    for (0..node - 2) |_| _ = try it.next() orelse return mismatch;
    for ([_]u10{ 77, 72, 66 }) |tag| if ((try it.next() orelse return mismatch).tag != tag) return mismatch;
    return .{ .table_node = node - 2, .paragraph = std.math.cast(u32, paragraph) orelse return error.LimitExceeded };
}

/// A new table changes the cell around it, so a protected cell refuses it.
pub fn requireOpenCell(a: std.mem.Allocator, section: *const model.Section, version: @import("../version.zig").Version, placed: Placed) !void {
    const basis = section.rebased_source orelse return error.SourceBindingMismatch;
    var tree = try @import("source_tree.zig").parse(a, basis.bytes, version, .{});
    defer tree.deinit(a);
    if (placed.table_node >= tree.nodes.len) return error.SourceBindingMismatch;
    const control = tree.nodes[placed.table_node].parent orelse return error.SourceBindingMismatch;
    const host = tree.nodes[control].parent orelse return error.SourceBindingMismatch;
    if (try @import("text_list_owner.zig").inProtectedCell(tree, host)) return error.ProtectedCell;
}

pub fn apply(a: std.mem.Allocator, sources: []const []const u8, document: *const model.Document, pending: []values.Values, version: @import("../version.zig").Version, edit: Edit, resources: records.Resources, limits: records.Limits) !void {
    if (edit.section >= document.sections.len or pending.len != document.sections.len or sources.len != document.sections.len) return error.InvalidSection;
    const section = &document.sections[edit.section];
    if (edit.paragraph >= section.paragraphs.len) return error.InvalidParagraph;
    const unit = try @import("outside_field.zig").unit(a, section.paragraphs[edit.paragraph], edit.unit);
    const anchor = try @import("created_table_anchor.zig").capture(a, section, edit.paragraph, unit);
    try @import("created_table_ids.zig").validate(a, sources, version, document, pending, edit.table, 2_000_000);
    var value = try @import("created_table_value.zig").Value.initClone(a, edit.table, edit.options, limits.max_bytes);
    defer value.deinit(a);
    var candidate = try pending[edit.section].clone(a, limits.max_bytes);
    defer candidate.deinit(a);
    try candidate.append(a, anchor, &value, limits.max_cells, limits.max_bytes);
    const output = try @import("created_table_section.zig").write(a, sources[edit.section], section.*, &candidate, version, resources, limits);
    defer a.free(output);
    std.mem.swap(values.Values, &pending[edit.section], &candidate);
}
