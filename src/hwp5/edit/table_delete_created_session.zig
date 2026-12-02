//! Same-session generated table deletion never rewrites an original table.
const std = @import("std");
const model = @import("../../model/document.zig");
const TableValues = @import("created_table_values.zig");
const Ticket = @import("../../model/history_mutation_epoch.zig").Ticket;

pub const Target = struct {
    section: u32,
    identity: u64,
    instance_id: u32,
    anchor: TableValues.Anchor,
};
pub const Observation = struct { target: Target, binding: Ticket };

pub fn validateDependencies(a: std.mem.Allocator, document: *const model.Document, tables: []const TableValues.Values, section: usize, owner: usize) !void {
    if (tables.len != document.sections.len or section >= tables.len or owner >= tables[section].entries.len)
        return error.SourceBindingMismatch;
    const removed = &tables[section].entries[owner];
    var cells: std.AutoHashMap(u32, void) = .init(a);
    defer cells.deinit();
    try cells.ensureTotalCapacity(@intCast(removed.value.table.cells.len));
    for (removed.value.table.cells) |cell| {
        if (cell.paragraph_id == 0 or (try cells.getOrPut(cell.paragraph_id)).found_existing)
            return error.InvalidTableParagraphIds;
    }
    for (document.sections) |part| for (part.paragraphs) |paragraph| {
        if (cells.contains(paragraph.instance_id)) return error.UnsupportedTableDeletionReference;
    };
    for (tables, 0..) |part, part_index| for (part.entries, 0..) |entry, index| {
        if (part_index == section and index == owner) continue;
        switch (entry.anchor.host) {
            .generated_instance => |id| if (cells.contains(id)) return error.UnsupportedTableDeletionReference,
            .original_node => {},
        }
    };
}

pub fn cloneSurvivors(a: std.mem.Allocator, source: *const TableValues.Values, owner: usize, limit: usize) !TableValues.Values {
    if (owner >= source.entries.len) return error.InvalidCreatedTableIdentity;
    _ = try source.byteSize(limit);
    const entries = try a.alloc(TableValues.Entry, source.entries.len - 1);
    var initialized: usize = 0;
    errdefer {
        for (entries[0..initialized]) |*entry| entry.value.deinit(a);
        a.free(entries);
    }
    for (source.entries, 0..) |entry, index| {
        if (index == owner) continue;
        entries[initialized] = .{ .anchor = entry.anchor, .value = try entry.value.clone(a, limit) };
        initialized += 1;
    }
    return .{ .entries = entries };
}
