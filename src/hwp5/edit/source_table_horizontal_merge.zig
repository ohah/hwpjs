//! Merge one rectangular range of a source table. Surviving records retain their
//! original framing. The merged cell keeps the paragraphs of its first cell and,
//! after them, those of every other selected cell that has content. Its paragraphs
//! lose their line caches. Other cells keep theirs. The caller resolves the border
//! resource of the merged cell (merged_cell_border.zig).
const std = @import("std");
const grid = @import("source_table_grid.zig");
const plain_grid = @import("source_table_plain_grid.zig");
const lines = @import("source_grid_line_cache.zig");
const Version = @import("../version.zig").Version;
const Header = @import("../body/reader.zig").Header;

pub const Selection = struct { row: u16, first_column: u16, last_column: u16, last_row: ?u16 = null, border_fill_id: ?u16 = null };
const border_fill_offset = 24;

fn append(a: std.mem.Allocator, out: *std.ArrayList(u8), bytes: []const u8, limit: usize) !void {
    if (bytes.len > limit -| out.items.len) return error.LimitExceeded;
    try out.appendSlice(a, bytes);
}

fn isEmpty(tree: @import("../body/tree.zig").Tree, cell: grid.Cell) !bool {
    if (cell.group.paragraph_count != 1) return false;
    const parts = try @import("../body/paragraph_children.zig").collect(tree, cell.header);
    const text = if (parts.text_node) |node| tree.nodes[node].record.framing.payload else &.{};
    return text.len == 0 or std.mem.eql(u8, text, &.{ 13, 0 });
}

pub fn prepare(a: std.mem.Allocator, source: []const u8, version: Version, request: grid.Request, selection: Selection, limits: grid.Limits) ![]u8 {
    if (request.command != null or request.split != null or request.new_paragraph_ids.len != 0) return error.InvalidSourceTableGridOperation;
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    const before = try plain_grid.inspect(scratch, source, version, request, limits);
    const tree = before.tree;
    const table = before.marker.record.value.table;
    const last_row = selection.last_row orelse selection.row;
    if (selection.row > last_row or last_row >= table.row_count or selection.first_column > selection.last_column or
        selection.last_column >= table.column_count or
        (selection.row == last_row and selection.first_column == selection.last_column)) return error.InvalidSourceTableCellMerge;
    const links = try @import("../body/control_links.zig").Links.build(scratch, tree);
    const owner = before.marker.parent.?;
    for (links.items) |link| {
        if (link.control_node == owner and link.identity == .exact) break;
    } else return error.InvalidSourceTableGridTarget;
    const column_span = selection.last_column - selection.first_column + 1;
    const row_span = last_row - selection.row + 1;
    // Hangul can store different heights in one row or widths in one column. The
    // merged cell covers the largest selected cell of each track.
    const widths = try scratch.alloc(u32, column_span);
    const heights = try scratch.alloc(u32, row_span);
    @memset(widths, 0);
    @memset(heights, 0);
    // A merged cell inside the selection fills several places and gives no size of one track.
    const area = @as(usize, column_span) * row_span;
    var filled: usize = 0;
    var spans = false;
    const row_widths = try scratch.alloc(u32, row_span);
    const column_heights = try scratch.alloc(u32, column_span);
    @memset(row_widths, 0);
    @memset(column_heights, 0);
    const removed_in_rows = try scratch.alloc(u16, row_span);
    @memset(removed_in_rows, 0);
    const covered = try scratch.alloc(bool, before.cells.len);
    @memset(covered, false);
    var removed: usize = 0;
    var first_index: ?usize = null;
    // The cells whose paragraphs the merged cell keeps, in the order of the table.
    var kept: std.ArrayList(grid.Cell) = .empty;
    var paragraphs: usize = 0;
    for (before.cells, 0..) |cell, index| {
        const value = cell.value;
        if (value.row > last_row) break;
        if (value.row < selection.row or value.column < selection.first_column or value.column > selection.last_column) continue;
        const left = value.column - selection.first_column;
        const top = value.row - selection.row;
        if (value.column_span == 0 or value.row_span == 0 or value.column_span > column_span - left or value.row_span > row_span - top)
            return error.UnsupportedSourceTableGrid;
        filled += @as(usize, value.column_span) * value.row_span;
        if (value.column_span != 1 or value.row_span != 1) spans = true;
        for (row_widths[top..][0..value.row_span]) |*total| total.* = std.math.add(u32, total.*, value.width) catch return error.UnsupportedSourceTableGrid;
        for (column_heights[left..][0..value.column_span]) |*total| total.* = std.math.add(u32, total.*, value.height) catch return error.UnsupportedSourceTableGrid;
        widths[left] = @max(widths[left], value.width);
        heights[top] = @max(heights[top], value.height);
        if (value.row == selection.row and value.column == selection.first_column) {
            first_index = index;
        } else {
            if (first_index == null) return error.UnsupportedSourceTableGrid;
            if (tree.nodes[cell.group.header_node].subtree_end != cell.group.header_node + 1) return error.UnsupportedSourceTableGrid;
            covered[index] = true;
            removed += 1;
            removed_in_rows[top] += 1;
            // An empty cell leaves nothing behind.
            if (try isEmpty(tree, cell)) continue;
        }
        try kept.append(scratch, cell);
        paragraphs += cell.group.paragraph_count;
    }
    // The inventory proves exact, non-overlapping grid coverage. A span entering
    // the selection from outside would leave at least one selected anchor absent.
    if (first_index == null or removed == 0 or filled != area) return error.UnsupportedSourceTableGrid;
    if (paragraphs > std.math.maxInt(i16)) return error.LimitExceeded;
    var output: std.ArrayList(u8) = .empty;
    var cursor: usize = 0;
    for (before.cells, 0..) |cell, index| {
        const start = tree.nodes[cell.group.header_node].record.framing.offset;
        const end = if (cell.group.end == tree.nodes.len) source.len else tree.nodes[cell.group.end].record.framing.offset;
        if (index == first_index.?) {
            try append(scratch, &output, source[cursor..tree.nodes[cell.group.begin].record.framing.offset], limits.max_bytes);
            for (kept.items, 0..) |part, position| {
                try lines.appendUncached(scratch, &output, tree, part.group.begin, part.last_header, limits.max_bytes);
                const record = tree.nodes[part.last_header].record.framing;
                const at = output.items.len + record.raw.len - record.payload.len + Header.character_count_offset;
                try lines.appendUncached(scratch, &output, tree, part.last_header, part.group.end, limits.max_bytes);
                // Bit 31 marks the last paragraph of a list.
                const units = std.mem.readInt(u32, output.items[at..][0..4], .little) & 0x7fffffff;
                const last: u32 = if (position + 1 == kept.items.len) 0x80000000 else 0;
                std.mem.writeInt(u32, output.items[at..][0..4], units | last, .little);
            }
            cursor = end;
        } else if (covered[index]) {
            try append(scratch, &output, source[cursor..start], limits.max_bytes);
            cursor = end;
        }
    }
    try append(scratch, &output, source[cursor..], limits.max_bytes);
    const out = try a.dupe(u8, output.items);
    errdefer a.free(out);

    const table_record = before.marker.record.framing;
    const count_offset = table_record.offset + table_record.raw.len - table_record.payload.len + 18;
    for (selection.row..@as(usize, last_row) + 1) |row| {
        const row_at = count_offset + row * 2;
        std.mem.writeInt(u16, out[row_at..][0..2], table.rows.get(row).?.size - removed_in_rows[row - selection.row], .little);
    }
    const list_record = tree.nodes[before.cells[first_index.?].group.header_node].record.framing;
    const list_prefix: usize = if (request.layout == .observed8) 8 else 6;
    const cell_at = list_record.offset + list_record.raw.len - list_record.payload.len + list_prefix;
    var width: u32 = 0;
    var height: u32 = 0;
    if (spans) {
        for (row_widths) |value| width = @max(width, value);
        for (column_heights) |value| height = @max(height, value);
    } else {
        for (widths) |value| width = std.math.add(u32, width, value) catch return error.UnsupportedSourceTableGrid;
        for (heights) |value| height = std.math.add(u32, height, value) catch return error.UnsupportedSourceTableGrid;
    }
    std.mem.writeInt(u16, out[cell_at - list_prefix ..][0..2], @intCast(paragraphs), .little);
    std.mem.writeInt(u16, out[cell_at + 4 ..][0..2], column_span, .little);
    std.mem.writeInt(u16, out[cell_at + 6 ..][0..2], row_span, .little);
    @import("source_grid_cell_extension.zig").writeWidth(out[cell_at..][0 .. list_record.payload.len - list_prefix], width);
    std.mem.writeInt(u32, out[cell_at + 12 ..][0..4], height, .little);
    const border = selection.border_fill_id orelse before.cells[first_index.?].value.border_fill_id;
    std.mem.writeInt(u16, out[cell_at + border_fill_offset ..][0..2], border, .little);

    const after = try plain_grid.inspect(scratch, out, version, request, limits);
    if (after.cells.len != before.cells.len - removed) return error.OutputValidationFailed;
    if (after.cells[first_index.?].group.paragraph_count != paragraphs) return error.OutputValidationFailed;
    const merged = after.cells[first_index.?].value;
    if (merged.row != selection.row or
        merged.column != selection.first_column or merged.column_span != column_span or merged.row_span != row_span or
        merged.width != width or merged.height != height or merged.border_fill_id != border) return error.OutputValidationFailed;
    return out;
}
