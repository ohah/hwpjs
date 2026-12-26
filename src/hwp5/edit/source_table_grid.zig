//! Private source-section candidate for complete table grids. Surviving cells keep
//! their text, pictures, charts and equations. New cells start empty.
//! This is not a Session command. Caller owns document-wide IDs, reflow and commit.
const std = @import("std");
const Version = @import("../version.zig").Version;
const body = @import("../body/reader.zig");
const Tree = @import("../body/tree.zig").Tree;
const framing = @import("../record_writer.zig");
const mapping = @import("../../model/table_grid_edit_plan.zig");
const zones = @import("source_table_zones.zig");
const objects = @import("cell_object_host.zig");
const blank = @import("source_grid_fresh_text.zig");
pub const Request = struct {
    table_node: usize,
    expected_rows: u32,
    expected_columns: u32,
    command: ?mapping.Command = null,
    split: ?@import("source_table_cell_split.zig").Request = null,
    /// Explicit schema selection. Never inferred from record length/version.
    layout: body.list_header.Layout,
    new_paragraph_ids: []const u32 = &.{},
};
pub const Limits = struct { max_bytes: usize = 64 * 1024 * 1024, max_records: usize = 1_000_000, max_cells: usize = 100_000 };
pub const Cell = struct { group: @import("../body/list_groups.zig").Group, header: usize, last_header: usize, runs: usize, value: body.Cell };
pub const CaptionGroup = struct { header: usize, end: usize };

/// Source is immutable on all failures. Returned bytes are allocator-owned.
pub fn prepare(a: std.mem.Allocator, source: []const u8, version: Version, request: Request, limits: Limits) ![]u8 {
    if (request.split != null) return @import("source_table_cell_split_writer.zig").prepare(a, source, version, request, limits);
    const command = request.command orelse return error.InvalidSourceTableGridOperation;
    if (source.len > limits.max_bytes) return error.LimitExceeded;
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    var tree = try @import("source_tree.zig").parse(scratch, source, version, .{ .max_records = limits.max_records });
    defer tree.deinit(scratch);
    if (request.table_node >= tree.nodes.len or tree.nodes[request.table_node].record.value != .table) return error.InvalidSourceTableGridTarget;
    const marker = tree.nodes[request.table_node];
    const table = marker.record.value.table;
    if (table.row_count != request.expected_rows or table.column_count != request.expected_columns) return error.SourceBindingMismatch;
    const plan = try mapping.create(table.row_count, table.column_count, command, limits.max_cells);
    if (plan.rows > 65535 or plan.columns > 65535) return error.LimitExceeded;
    if (table.extra.len != 0 or !zones.admits(table)) return error.UnsupportedSourceTableGrid;
    const owner = marker.parent orelse return error.InvalidSourceTableGridTarget;
    const control = tree.nodes[owner];
    if (control.record.value != .control_header or control.record.value.control_header.id != @import("../body/control_rules.zig").table_id) return error.InvalidSourceTableGridTarget;
    const host = control.parent orelse return error.InvalidSourceTableGridTarget;
    const common = try body.object_common.parseControl(control.record.value.control_header);
    if (!body.object_common.hasAbsoluteDimensions(common.flags) or common.width == 0 or common.height == 0) return error.UnsupportedSourceTableGrid;
    var groups = try @import("../body/list_groups.zig").Groups.build(scratch, tree);
    defer groups.deinit(scratch);
    var lists: @import("../body/table_list_index.zig").Index = .{ .tree = tree };
    defer lists.deinit(scratch);
    var caption: ?CaptionGroup = null;
    const old_count = @as(usize, table.row_count) * table.column_count;
    const cells_buffer = try scratch.alloc(Cell, old_count);
    const present = try scratch.alloc(bool, old_count);
    @memset(present, false);
    var found: usize = 0;
    for (groups.items) |group| {
        if (group.parent_node != owner) continue;
        const role = try lists.get(scratch, owner, group.header_node);
        if (role.table_node != request.table_node) return error.UnsupportedSourceTableGrid;
        if (role.kind == .caption) {
            if (caption != null) return error.UnsupportedSourceTableGrid;
            caption = try validateCaptionGroup(tree, group, request.table_node, request.layout);
            continue;
        }
        if (group.header_node < request.table_node or group.paragraph_count == 0 or group.intervening_records != 0) return error.UnsupportedSourceTableGrid;
        const list = tree.nodes[group.header_node].record.value.list_header;
        // The source-grid writer supports only positive official INT16 counts.
        // The shared parser/Groups retain their wider raw preservation policy.
        if (list.signedCount() <= 0) return error.UnsupportedSourceTableGrid;
        const view = try list.view(request.layout);
        // Refuse the whole edit before cloning templates or deleting any cell.
        if (body.CellAttributes.fromList(view).isProtected()) return error.UnsupportedSourceTableGrid;
        const cell = try body.Cell.parse(view.extra);
        if (!try @import("source_grid_cell_extension.zig").known(cell, version, request.layout) or cell.row_span == 0 or cell.column_span == 0 or cell.row >= table.row_count or cell.column >= table.column_count) return error.UnsupportedSourceTableGrid;
        if (cell.width == 0 or cell.height == 0) return error.UnsupportedSourceTableGrid;
        const index = @as(usize, cell.row) * table.column_count + cell.column;
        if (found != 0) {
            const previous = cells_buffer[found - 1].value;
            if (index <= @as(usize, previous.row) * table.column_count + previous.column) return error.UnsupportedSourceTableGrid;
        }
        if (present[index]) return error.InvalidSourceTableGrid;
        present[index] = true;
        var paragraph = group.begin;
        var first_runs: ?usize = null;
        var last_header = paragraph;
        while (paragraph < group.end) {
            const runs = try retainedRuns(tree, paragraph, group.end);
            if (first_runs == null) first_runs = runs;
            last_header = paragraph;
            paragraph = tree.nodes[paragraph].subtree_end;
        }
        cells_buffer[found] = .{ .group = group, .header = group.begin, .last_header = last_header, .runs = first_runs orelse return error.UnsupportedSourceTableGrid, .value = cell };
        found += 1;
    }
    const cells = cells_buffer[0..found];
    if (common.hasCaption() != (caption != null)) return error.UnsupportedSourceTableGrid;
    try validateAncestors(tree, groups.items, host, request.layout);
    const spans = @import("../../model/source_table_span_grid.zig");
    const input = try scratch.alloc(spans.Cell, cells.len);
    for (cells, 0..) |c, i| input[i] = .{ .row = c.value.row, .column = c.value.column, .row_span = c.value.row_span, .column_span = c.value.column_span, .width = c.value.width, .height = c.value.height };
    const geometry_api = @import("source_table_row_geometry.zig");
    const geometry: geometry_api.Geometry = geometry_api.prepare(scratch, table.row_count, table.column_count, input, common.width, common.height, command, limits.max_cells) catch |err| switch (err) {
        error.InvalidSourceSpanGrid => return error.UnsupportedSourceTableGrid,
        error.UnsupportedSourceSpanGeometry, error.ConflictingSourceTableTracks, error.AmbiguousSourceTableTracks => stored: {
            const kept = spans.prepareStored(scratch, table.row_count, table.column_count, input, common.width, common.height, command, limits.max_cells) catch |reason| return switch (reason) {
                error.InvalidSourceSpanGrid, error.UnsupportedSourceSpanGeometry => error.UnsupportedSourceTableGrid,
                else => reason,
            };
            break :stored .{ .shape = kept, .frame_height = kept.height, .input_track_height = null, .independent_frame = true };
        },
        else => return err,
    };
    const shape = geometry.shape;
    // The text of a memo stands outside the table, so it cannot go with its cell here.
    const stays = try scratch.alloc(bool, cells.len);
    @memset(stays, false);
    for (shape.cells) |output| if (!output.fresh) {
        stays[output.source] = true;
    };
    const rules = @import("../body/control_rules.zig");
    for (cells, stays) |cell, kept| if (!kept) for (tree.nodes[cell.group.begin..cell.group.end]) |node| {
        if (node.record.value != .control_header) continue;
        const id = node.record.value.control_header.id;
        if (id == rules.id("%%me") or id == rules.id("%unk")) return error.UnsupportedSourceTableGrid;
    };
    for (shape.cells) |output| {
        if (output.fresh) continue;
        // The stored height is only a minimum. A narrower cell must still hold its objects.
        const cell = cells[output.source];
        if (output.cell.width < cell.value.width) try objects.requireWidth(tree, table, request.layout, cell.group, output.cell.width);
    }
    if (table.cell_spacing != 0) return error.UnsupportedSourceTableGrid;
    var row_cursor: usize = 0;
    for (0..table.rows.count()) |r| {
        var count: usize = 0;
        while (row_cursor < cells.len and cells[row_cursor].value.row == r) : (row_cursor += 1) count += 1;
        if (table.rows.get(r).?.size != count) return error.UnsupportedSourceTableGrid;
    }
    if (row_cursor != cells.len) return error.UnsupportedSourceTableGrid;
    // Every direct sibling belongs to the proven caption, TABLE or cell groups.
    var child = owner + 1;
    var cell_cursor: usize = 0;
    while (child < control.subtree_end) {
        if (caption) |owned| if (child == owned.header) {
            child = owned.end;
            continue;
        };
        if (child == request.table_node) {
            child = tree.nodes[child].subtree_end;
            continue;
        }
        if (cell_cursor >= cells.len or cells[cell_cursor].group.header_node != child) return error.UnsupportedSourceTableGrid;
        child = cells[cell_cursor].group.end;
        cell_cursor += 1;
    }
    if (cell_cursor != cells.len) return error.InvalidSourceTableGrid;
    if (request.new_paragraph_ids.len != plan.inserted_count) return error.InvalidTableParagraphIds;
    var ids: std.AutoHashMap(u32, void) = .init(scratch);
    defer ids.deinit();
    for (tree.nodes) |node| if (node.record.value == .header) {
        try ids.put(node.record.value.header.instance_id, {});
    };
    for (request.new_paragraph_ids) |id| {
        if (id == 0 or (try ids.getOrPut(id)).found_existing) return error.InvalidTableParagraphIds;
    }
    var out: std.ArrayList(u8) = .empty;
    defer out.deinit(scratch);
    try append(scratch, &out, source[0..control.record.framing.offset], limits.max_bytes);
    const ctrl = try scratch.dupe(u8, control.record.framing.payload);
    std.mem.writeInt(u32, ctrl[4 + common.size_offset ..][0..4], shape.width, .little);
    std.mem.writeInt(u32, ctrl[8 + common.size_offset ..][0..4], geometry.frame_height, .little);
    try framing.append(scratch, &out, 71, control.record.framing.level, ctrl, limits.max_bytes);
    // The typed caption lives before TABLE even when its displayed side is BOTTOM.
    // Preserve its complete source span and physical sibling order, not its text alone.
    const prefix = out.items.len;
    try append(scratch, &out, source[recordEnd(tree, owner + 1, source.len)..marker.record.framing.offset], limits.max_bytes);
    if (caption) |owned| {
        const record = tree.nodes[owned.header].record.framing;
        const payload = out.items[prefix + record.raw.len - record.payload.len ..][0..record.payload.len];
        resizeCaption(payload[if (request.layout == .spec6) 6 else 8..], common, shape.width);
    }
    var payload: std.ArrayList(u8) = .empty;
    defer payload.deinit(scratch);
    try payload.appendSlice(scratch, marker.record.framing.payload[0..18]);
    std.mem.writeInt(u16, payload.items[4..6], @intCast(plan.rows), .little);
    std.mem.writeInt(u16, payload.items[6..8], @intCast(plan.columns), .little);
    var row_bytes: [2]u8 = undefined;
    var output_cursor: usize = 0;
    for (0..shape.rows) |r| {
        var count: u16 = 0;
        while (output_cursor < shape.cells.len and shape.cells[output_cursor].cell.row == r) : (output_cursor += 1) count += 1;
        std.mem.writeInt(u16, &row_bytes, count, .little);
        try payload.appendSlice(scratch, &row_bytes);
    }
    try zones.appendCommand(scratch, &payload, table, marker.record.framing.payload[18 + @as(usize, table.row_count) * 2 ..], command);
    try framing.append(scratch, &out, 77, marker.record.framing.level, payload.items, limits.max_bytes);
    var fresh: usize = 0;
    for (shape.cells) |output| {
        const value = output.cell;
        const prior: ?usize = if (output.fresh) null else output.source;
        const template = cells[output.source];
        const list_record = tree.nodes[template.group.header_node].record.framing;
        const list_bytes = try scratch.dupe(u8, list_record.payload);
        const base: usize = if (request.layout == .spec6) 6 else 8;
        std.mem.writeInt(u16, list_bytes[base..][0..2], @intCast(value.column), .little);
        std.mem.writeInt(u16, list_bytes[base + 2 ..][0..2], @intCast(value.row), .little);
        std.mem.writeInt(u16, list_bytes[base + 4 ..][0..2], @intCast(value.column_span), .little);
        std.mem.writeInt(u16, list_bytes[base + 6 ..][0..2], @intCast(value.row_span), .little);
        @import("source_grid_cell_extension.zig").writeWidth(list_bytes[base..], value.width);
        std.mem.writeInt(u32, list_bytes[base + 12 ..][0..4], value.height, .little);
        if (prior == null) {
            const count = try @import("paragraph_list_count.zig").read(tree, template.group.header_node);
            var encoded: [4]u8 = undefined;
            const bytes = try count.encode(&encoded, 0, count.value - 1);
            @memcpy(list_bytes[0..bytes.len], bytes);
        }
        try framing.append(scratch, &out, 72, list_record.level, list_bytes, limits.max_bytes);
        if (prior != null) {
            const start = tree.nodes[template.header].record.framing.offset;
            const end = recordEnd(tree, template.group.end, source.len);
            try append(scratch, &out, source[start..end], limits.max_bytes);
        } else {
            const header_record = tree.nodes[template.header].record.framing;
            const header = try blank.header(scratch, tree, template.header, template.last_header, request.new_paragraph_ids[fresh]);
            fresh += 1;
            try framing.append(scratch, &out, 66, header_record.level, header, limits.max_bytes);
            try blank.append(scratch, &out, header_record.level + 1, &.{ 13, 0 }, limits.max_bytes);
            try framing.append(scratch, &out, 68, header_record.level + 1, tree.nodes[template.runs].record.framing.payload[0..8], limits.max_bytes);
        }
    }
    try append(scratch, &out, source[recordEnd(tree, control.subtree_end, source.len)..], limits.max_bytes);
    var verified = try @import("source_tree.zig").parse(scratch, out.items, version, .{ .max_records = limits.max_records });
    defer verified.deinit(scratch);
    var verified_groups = try @import("../body/list_groups.zig").Groups.build(scratch, verified);
    defer verified_groups.deinit(scratch);
    const output = try @import("source_grid_line_cache.zig").write(a, out.items, version, limits.max_bytes);
    errdefer a.free(output);
    if (geometry.independent_frame) {
        var table_ordinal: usize = 0;
        for (tree.nodes[0..request.table_node]) |node| if (node.record.value == .table) {
            table_ordinal += 1;
        };
        try verifyIndependentRowOutput(scratch, output, version, request.layout, table_ordinal, shape, geometry.frame_height, limits);
    }
    return output;
}
fn verifyIndependentRowOutput(scratch: std.mem.Allocator, bytes: []const u8, version: Version, layout: body.list_header.Layout, table_ordinal: usize, expected: @import("../../model/source_table_span_grid.zig").Plan, frame_height: u32, limits: Limits) !void {
    var tree = try @import("source_tree.zig").parse(scratch, bytes, version, .{ .max_records = limits.max_records });
    defer tree.deinit(scratch);
    // Known paragraph caches before TABLE may be retired during serialization.
    // Preserve the physical TABLE ordinal instead of reusing a stale node index.
    var ordinal: usize = 0;
    var target: ?usize = null;
    for (tree.nodes, 0..) |node, index| {
        if (node.record.value != .table) continue;
        if (ordinal == table_ordinal) target = index;
        ordinal += 1;
    }
    const table_node = target orelse return error.SourceBindingMismatch;
    const marker = tree.nodes[table_node];
    if (marker.record.value.table.row_count != expected.rows or marker.record.value.table.column_count != expected.columns) return error.SourceBindingMismatch;
    const owner = marker.parent orelse return error.SourceBindingMismatch;
    const control = tree.nodes[owner];
    if (control.record.value != .control_header or control.record.value.control_header.id != @import("../body/control_rules.zig").table_id) return error.SourceBindingMismatch;
    const common = try body.object_common.parseControl(control.record.value.control_header);
    if (common.width != expected.width or common.height != frame_height) return error.SourceBindingMismatch;
    var groups = try @import("../body/list_groups.zig").Groups.build(scratch, tree);
    defer groups.deinit(scratch);
    var lists: @import("../body/table_list_index.zig").Index = .{ .tree = tree };
    defer lists.deinit(scratch);
    var index: usize = 0;
    for (groups.items) |group| {
        if (group.parent_node != owner) continue;
        const role = try lists.get(scratch, owner, group.header_node);
        if (role.table_node != table_node) return error.SourceBindingMismatch;
        if (role.kind == .caption) continue;
        if (index >= expected.cells.len) return error.SourceBindingMismatch;
        const view = try tree.nodes[group.header_node].record.value.list_header.view(layout);
        const cell = try body.Cell.parse(view.extra);
        const wanted = expected.cells[index].cell;
        // Exact serialized ownership and dimensions bind the already-proved
        // output interval equations; frame height is checked independently.
        if (cell.row != wanted.row or cell.column != wanted.column or cell.row_span != wanted.row_span or cell.column_span != wanted.column_span or cell.width != wanted.width or cell.height != wanted.height) return error.SourceBindingMismatch;
        index += 1;
    }
    if (index != expected.cells.len) return error.SourceBindingMismatch;
}
/// The text of a caption above or below a table is as wide as the table. It
/// includes the outer margins when flag 4 is set.
fn resizeCaption(caption: []u8, common: body.object_common.Properties, width: u32) void {
    const value = body.Caption.parse(caption) catch return;
    if (value.flags & 3 < 2) return;
    const margins: i64 = if (value.flags & 4 != 0) @as(i64, common.margins[0]) + common.margins[1] else 0;
    if (value.max_text_width != @as(i64, common.width) + margins) return;
    std.mem.writeInt(u32, caption[10..14], std.math.cast(u32, @as(i64, width) + margins) orelse return, .little);
}
pub fn validateCaptionGroup(tree: Tree, group: @import("../body/list_groups.zig").Group, table: usize, layout: body.list_header.Layout) !CaptionGroup {
    const list = tree.nodes[group.header_node].record.value.list_header;
    if (group.memo != null or list.signedCount() <= 0 or group.paragraph_count == 0 or group.header_node >= table or group.begin >= table or group.intervening_records != 1) return error.UnsupportedSourceTableGrid;
    const view = try list.view(layout);
    if ((view.unknown orelse 0) != 0 or (view.attributes & ~@as(u32, 0x7f)) != 0 or view.direction() > 2 or view.wrapping() > 2 or view.alignment() > 2) return error.UnsupportedSourceTableGrid;
    const value = try body.Caption.parse(view.extra);
    // Versions 5.0.3.0 and later append eight zero bytes.
    if ((value.extra.len != 0 and !std.mem.eql(u8, value.extra, &@as([8]u8, @splat(0)))) or (value.flags & ~@as(u32, 7)) != 0) return error.UnsupportedSourceTableGrid;
    var paragraph = group.begin;
    var count: usize = 0;
    while (paragraph < table) {
        // Hangul writes one automatic table number and a line cache here.
        _ = try @import("source_grid_paragraph.zig").inspect(tree, paragraph, table, true, .validated_cache);
        paragraph = tree.nodes[paragraph].subtree_end;
        count += 1;
    }
    if (paragraph != table or count != group.paragraph_count) return error.UnsupportedSourceTableGrid;
    return .{ .header = group.header_node, .end = table };
}
pub fn validateAncestors(tree: Tree, groups: []const @import("../body/list_groups.zig").Group, selected: usize, layout: body.list_header.Layout) !void {
    var host = selected;
    var depth: usize = 0;
    while (tree.nodes[host].parent) |owner| {
        depth += 1;
        if (depth > 64) return error.LimitExceeded;
        const place = @import("text_list_owner.zig").find(tree, host) orelse return error.UnsupportedSourceTableGrid;
        var found: ?usize = null;
        for (groups) |group| if (group.parent_node == owner and host >= group.begin and host < group.end) {
            if (found != null) return error.UnsupportedSourceTableGrid;
            found = group.header_node;
        };
        const list = tree.nodes[found orelse return error.UnsupportedSourceTableGrid].record.value.list_header;
        if (list.signedCount() <= 0) return error.UnsupportedSourceTableGrid;
        // Only a cell can be protected or carry a size of its own.
        if (place.kind == .table) {
            const view = try list.view(layout);
            if (body.CellAttributes.fromList(view).isProtected()) return error.UnsupportedSourceTableGrid;
            const cell = try body.Cell.parse(view.extra);
            if (!try @import("source_grid_cell_extension.zig").known(cell, tree.version orelse return error.SourceBindingMismatch, layout) or cell.row_span == 0 or cell.column_span == 0) return error.UnsupportedSourceTableGrid;
        }
        host = place.host;
    }
}

fn recordEnd(tree: Tree, index: usize, length: usize) usize {
    return if (index == tree.nodes.len) length else tree.nodes[index].record.framing.offset;
}
fn append(a: std.mem.Allocator, out: *std.ArrayList(u8), bytes: []const u8, limit: usize) !void {
    if (out.items.len > limit or bytes.len > limit - out.items.len) return error.LimitExceeded;
    try out.appendSlice(a, bytes);
}

/// Surviving cells are copied byte for byte and a deleted cell takes its content
/// with it. Each control only needs one proven record subtree for its marker in
/// the text.
pub fn retainedRuns(tree: Tree, paragraph: usize, end: usize) !usize {
    const result = @import("source_grid_paragraph.zig").inspect(tree, paragraph, end, false, .retained_picture_cache) catch |err| switch (err) {
        error.UnsupportedSourceTableGrid => return (try keptRuns(tree, paragraph, end)) orelse err,
        else => return err,
    };
    return result.runs;
}

/// Nested tables, column settings, drawings, numbers, notes, memos and links do not
/// depend on the cell address. Formulas and unknown controls do or might, so they refuse.
fn keptRuns(tree: Tree, paragraph: usize, end: usize) !?usize {
    const rules = @import("../body/control_rules.zig");
    const node = tree.nodes[paragraph];
    if (node.record.value != .header or node.subtree_end > end) return null;
    const header = node.record.value.header;
    if ((header.merge_tracking orelse 0) != 0 or header.extra.len != 0) return null;
    const parts = try @import("../body/paragraph_children.zig").collect(tree, paragraph);
    try @import("source_grid_line_cache.zig").validate(tree, paragraph);
    const text = parts.text_node orelse return null;
    if (tree.nodes[text].record.framing.payload.len != @as(usize, header.characterUnits()) * 2) return null;
    const bytes = tree.nodes[text].record.framing.payload;
    var direct = paragraph + 1;
    var runs: ?usize = null;
    var tokens = try body.text.Iterator.init(bytes);
    var fields: usize = 0;
    var mask: u32 = 0;
    while (try tokens.next()) |token| {
        if (token.value != .control) continue;
        const control = token.value.control;
        if (control.code != 13) mask |= @as(u32, 1) << @intCast(control.code);
        if (control.code == 4) {
            if (fields == 0) return null;
            fields -= 1;
            continue;
        }
        if (control.kind != .extended) continue;
        while (direct < node.subtree_end and tree.nodes[direct].record.value != .control_header) : (direct = tree.nodes[direct].subtree_end) {}
        if (direct == node.subtree_end) return null;
        const start = tree.nodes[direct].record.value.control_header;
        const written = std.mem.readInt(u32, control.data[0..4], .little);
        // Hangul writes the header of a memo field under the id of an unknown field.
        const id = switch (@import("../body/control_identity.zig").resolve(written, start.id, control.code, start.properties) catch return null) {
            .exact => start.id,
            .observed_memo => written,
            else => return null,
        };
        if (rules.expectedCode(id) != control.code) return null;
        switch (id) {
            rules.table_id, rules.column_id, rules.drawing_id, rules.equation_id, rules.id("atno"), rules.id("nwno"), rules.id("bokm") => {},
            rules.id("fn  "), rules.id("en  "), rules.id("tcmt"), rules.id("idxm"), rules.id("tcps"), rules.id("tdut") => {},
            rules.id("%hlk"), rules.id("%clk"), rules.id("%%me"), rules.id("%bmk"), rules.id("%xrf"), rules.id("%dte"), rules.id("%ddt"), rules.id("%pat"), rules.id("%mmg"), rules.id("%usr"), rules.id("%smr") => fields += 1,
            else => return null,
        }
        direct = tree.nodes[direct].subtree_end;
    }
    // Bit 13 only records a table that this library inserted into its host.
    if (fields != 0 or header.control_mask & ~@as(u32, 1 << 13) != mask) return null;
    var child = paragraph + 1;
    while (child < node.subtree_end) : (child = tree.nodes[child].subtree_end) switch (tree.nodes[child].record.value) {
        .text, .line_segments => {},
        .control_header => if (child >= direct) return null,
        .char_runs => runs = child,
        else => if (tree.nodes[child].record.framing.tag != 70) return null,
    };
    const found = runs orelse return null;
    const values = tree.nodes[found].record.value.char_runs;
    if (values.count() == 0 or values.count() != header.char_shape_count) return null;
    var previous: u32 = 0;
    for (0..values.count()) |i| {
        const start = values.get(i).?.start;
        if ((i == 0 and start != 0) or (i != 0 and start <= previous)) return null;
        try @import("plain_text_content.zig").boundary(bytes, start);
        previous = start;
    }
    return found;
}
