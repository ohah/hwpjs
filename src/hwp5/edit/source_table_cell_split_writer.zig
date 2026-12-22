//! Source-table subdivision, sharing the ordinary paragraph eligibility
//! and serializers with source_table_grid. Scratch state never outlives prepare.
const std = @import("std");
const grid = @import("source_table_grid.zig");
const geom = @import("source_table_cell_split_geometry.zig");
const Tree = @import("../body/tree.zig").Tree;
const framing = @import("../record_writer.zig");
const zones = @import("source_table_zones.zig");
fn recordEnd(tree: Tree, index: usize, length: usize) usize {
    return if (index == tree.nodes.len) length else tree.nodes[index].record.framing.offset;
}
fn append(a: std.mem.Allocator, out: *std.ArrayList(u8), bytes: []const u8, limit: usize) !void {
    if (out.items.len > limit or bytes.len > limit - out.items.len) return error.LimitExceeded;
    try out.appendSlice(a, bytes);
}
pub fn prepare(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version, request: grid.Request, limits: grid.Limits) ![]u8 {
    if (source.len > limits.max_bytes) return error.LimitExceeded;
    if (request.command != null or request.split == null) return error.InvalidSourceTableGridOperation;
    const division = request.split.?;
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    const inventory = try @import("source_table_plain_grid.zig").inspect(scratch, source, version, request, limits);
    const tree = inventory.tree;
    const marker = inventory.marker;
    const control = inventory.control;
    const common = inventory.common;
    const cells = inventory.cells;
    const table = marker.record.value.table;
    const requested = inventory.split_plan.?;
    const selected = for (cells, 0..) |cell, index| {
        if (cell.value.row == division.row and cell.value.column == division.column) break index;
    } else return error.InvalidSourceTableCellSplitTarget;
    const plan = try geom.create(scratch, inventory.metadata, table.row_count, table.column_count, common.width, common.height, selected, division, limits.max_cells);
    // Only the divided cell becomes narrower. Others keep their objects.
    for (plan.starts) |entry| if (entry) |cell| if (cell.template == selected and !cell.blank)
        try @import("cell_object_host.zig").requireWidth(tree, table, request.layout, cells[selected].group, cell.width);
    if (request.new_paragraph_ids.len != requested.inserted_count) return error.InvalidTableParagraphIds;
    var ids: std.AutoHashMap(u32, void) = .init(scratch);
    for (tree.nodes) |node| {
        geom.observe("id_records", 1);
        if (node.record.value == .header) try ids.put(node.record.value.header.instance_id, {});
    }
    for (request.new_paragraph_ids) |id| if (id == 0 or (try ids.getOrPut(id)).found_existing) return error.InvalidTableParagraphIds;
    var out: std.ArrayList(u8) = .empty;
    try append(scratch, &out, source[0..marker.record.framing.offset], limits.max_bytes);
    var payload: std.ArrayList(u8) = .empty;
    try payload.appendSlice(scratch, marker.record.framing.payload[0..18]);
    std.mem.writeInt(u16, payload.items[4..6], @intCast(plan.rows), .little);
    std.mem.writeInt(u16, payload.items[6..8], @intCast(plan.columns), .little);
    for (plan.row_cells) |count| {
        var bytes: [2]u8 = undefined;
        std.mem.writeInt(u16, &bytes, count, .little);
        try payload.appendSlice(scratch, &bytes);
    }
    const lines: @import("../../model/table_zone_lines.zig").Lines = .{ .rows = plan.old_rows, .columns = plan.old_columns };
    try zones.append(scratch, &payload, table, marker.record.framing.payload[18 + @as(usize, table.row_count) * 2 ..], .{ .starts = lines, .ends = lines });
    try framing.append(scratch, &out, 77, marker.record.framing.level, payload.items, limits.max_bytes);
    var fresh: usize = 0;
    for (plan.starts) |entry| {
        const cell = entry orelse continue;
        geom.observe("emitted_cells", 1);
        const template = cells[cell.template];
        const list = tree.nodes[template.group.header_node].record.framing;
        const bytes = try scratch.dupe(u8, list.payload);
        const base: usize = if (request.layout == .spec6) 6 else 8;
        std.mem.writeInt(u16, bytes[base..][0..2], @intCast(cell.column), .little);
        std.mem.writeInt(u16, bytes[base + 2 ..][0..2], @intCast(cell.row), .little);
        std.mem.writeInt(u16, bytes[base + 4 ..][0..2], @intCast(cell.column_span), .little);
        std.mem.writeInt(u16, bytes[base + 6 ..][0..2], @intCast(cell.row_span), .little);
        @import("source_grid_cell_extension.zig").writeWidth(bytes[base..], cell.width);
        std.mem.writeInt(u32, bytes[base + 12 ..][0..4], cell.height, .little);
        if (cell.blank) {
            const count = try @import("paragraph_list_count.zig").read(tree, template.group.header_node);
            var encoded: [4]u8 = undefined;
            const rewritten = try count.encode(&encoded, 0, count.value - 1);
            @memcpy(bytes[0..rewritten.len], rewritten);
        }
        try framing.append(scratch, &out, 72, list.level, bytes, limits.max_bytes);
        if (!cell.blank) {
            // Only the divided cell has new line widths. Others keep their caches.
            if (cell.template == selected)
                try @import("source_grid_line_cache.zig").appendUncached(scratch, &out, tree, template.header, template.group.end, limits.max_bytes)
            else
                try append(scratch, &out, source[tree.nodes[template.header].record.framing.offset..recordEnd(tree, template.group.end, source.len)], limits.max_bytes);
        } else {
            const original = tree.nodes[template.header].record.framing;
            const header = try @import("source_grid_fresh_text.zig").header(scratch, tree, template.header, template.last_header, request.new_paragraph_ids[fresh]);
            fresh += 1;
            try framing.append(scratch, &out, 66, original.level, header, limits.max_bytes);
            try framing.append(scratch, &out, 67, original.level + 1, &.{ 13, 0 }, limits.max_bytes);
            try framing.append(scratch, &out, 68, original.level + 1, tree.nodes[template.runs].record.framing.payload[0..8], limits.max_bytes);
        }
    }
    if (fresh != request.new_paragraph_ids.len) return error.InvalidTableParagraphIds;
    try append(scratch, &out, source[recordEnd(tree, control.subtree_end, source.len)..], limits.max_bytes);
    var verified = try @import("source_tree.zig").parse(scratch, out.items, version, .{ .max_records = limits.max_records });
    defer verified.deinit(scratch);
    var verified_groups = try @import("../body/list_groups.zig").Groups.build(scratch, verified);
    defer verified_groups.deinit(scratch);
    return a.dupe(u8, out.items);
}
