//! A merged cell keeps the outline of the cells it replaces. Its border resource
//! comes from the first cell, so its right and bottom edges are copied from the
//! first row's last cell and the last row's first cell.
const std = @import("std");
const Version = @import("../version.zig").Version;
const Edit = @import("source_table_grid_session.zig").Edit;

pub const Resolved = struct {
    /// Border resource of the merged cell.
    id: u16,
    /// DocInfo with one new resource. Null when the document already has it.
    docinfo: ?[]u8 = null,

    pub fn deinit(self: *Resolved, a: std.mem.Allocator) void {
        if (self.docinfo) |bytes| a.free(bytes);
    }
};

const stroke_bytes = 6;
fn stroke(comptime edge: usize) [2]usize {
    const start = 2 + edge * stroke_bytes;
    return .{ start, start + stroke_bytes };
}
// The stored order is left, right, top, bottom.
const right = stroke(1);
const bottom = stroke(3);

/// Null keeps the border of the first cell: the outline already matches, or a
/// selected cell has no resource that can be copied. The merge itself reports
/// an invalid selection.
pub fn resolve(a: std.mem.Allocator, info: []const u8, section: []const u8, version: Version, edit: Edit, limit: usize) !?Resolved {
    const selection = edit.merge orelse return null;
    const last_row = selection.last_row orelse selection.row;
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    const tree = try @import("source_tree.zig").parse(scratch, section, version, .{});
    if (edit.table_node >= tree.nodes.len or tree.nodes[edit.table_node].record.value != .table) return null;
    var first: u16 = 0;
    var end_of_row: u16 = 0;
    var end_of_column: u16 = 0;
    var lists = @import("../body/table_lists.zig").Iterator.init(tree, tree.nodes[edit.table_node].parent orelse return null) catch return null;
    while (lists.next()) |entry| {
        if (entry.kind != .cell) continue;
        const view = try tree.nodes[entry.node].record.value.list_header.view(edit.layout);
        const cell = try @import("../body/table_cell.zig").Cell.parse(view.extra);
        if (cell.row == selection.row and cell.column == selection.first_column) first = cell.border_fill_id;
        if (cell.row == selection.row and cell.column == selection.last_column) end_of_row = cell.border_fill_id;
        if (cell.row == last_row and cell.column == selection.first_column) end_of_column = cell.border_fill_id;
    }
    if (first == 0 or end_of_row == 0 or end_of_column == 0) return null;
    if (first == end_of_row and first == end_of_column) return null;
    const resources = try @import("cell_background_write.zig").resourceIndex(scratch, info, version, limit);
    const base = try resources.resource(first);
    const payload = try scratch.dupe(u8, base.payload);
    for ([_]struct { u16, [2]usize }{ .{ end_of_row, right }, .{ end_of_column, bottom } }) |part| {
        const source = (try resources.resource(part[0])).payload;
        const range = part[1];
        if (payload.len < range[1] or source.len < range[1]) return null;
        @memcpy(payload[range[0]..range[1]], source[range[0]..range[1]]);
    }
    if (std.mem.eql(u8, payload, base.payload)) return null;
    // Child records belong to one resource and have no known copy rule.
    if (base.children) return null;
    for (resources.resources, 1..) |resource, id|
        if (!resource.children and std.mem.eql(u8, resource.payload, payload)) return .{ .id = @intCast(id) };
    if (resources.resources.len >= std.math.maxInt(u16)) return error.InvalidBorderFillReference;
    const at = resources.insertion orelse return error.MissingBorderFillReference;
    const count_at = resources.mapping orelse return error.MissingIdMappings;
    var output: std.ArrayList(u8) = .empty;
    try output.appendSlice(scratch, info[0..at]);
    try @import("../record_writer.zig").append(scratch, &output, 20, 1, payload, limit);
    try output.appendSlice(scratch, info[at..]);
    if (output.items.len > limit) return error.LimitExceeded;
    const id: u16 = @intCast(resources.resources.len + 1);
    std.mem.writeInt(i32, output.items[count_at..][0..4], id, .little);
    return .{ .id = id, .docinfo = try a.dupe(u8, output.items) };
}
