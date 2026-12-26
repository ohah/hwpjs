//! Original XML candidate only. No session, ABI, history or ZIP publication.
const std = @import("std");
const tree_mod = @import("xml_part_tree.zig");
const Tree = tree_mod.Tree;
const fields = @import("table_xml_fields.zig");
const writer = @import("xml_source_writer.zig");
const unsigned = @import("xml_unsigned_attributes_write.zig");
const plans = @import("../model/table_grid_edit_plan.zig");
const content_rules = @import("source_table_cell_content.zig");
pub const Command = plans.Command;
pub const Target = union(enum) { element: usize, span: tree_mod.Span };
pub const Request = struct {
    target: Target,
    expected_rows: u32,
    expected_columns: u32,
    command: Command,
    /// Caller must inventory ALL document parts. We additionally check this section.
    fresh_paragraph_ids: []const u32 = &.{},
    max_bytes: usize = 16 * 1024 * 1024,
    max_cells: usize = 4096,
};
pub const Cell = struct { row: u32, column: u32, row_span: u32, column_span: u32, node: usize, addr: usize, span: usize, size: usize, list: usize, paragraph: usize, width: u32, height: u32 };
pub const Grid = struct { rows: []usize, cells: []Cell, size: usize, width: u32, height: u32 };
fn number(a: std.mem.Allocator, t: *const Tree, node: usize, name: []const u8) !u32 {
    return try fields.optionalUnsigned(a, t, node, name, 4096) orelse error.InvalidSourceTableGrid;
}
fn child(t: *const Tree, node: usize, name: []const u8) !usize {
    var missing: usize = 0;
    var duplicate: usize = 0;
    return fields.uniqueChild(t, node, name, &missing, &duplicate) orelse error.UnsupportedSourceTableStructure;
}
fn childOptional(t: *const Tree, node: usize, name: []const u8) !?usize {
    var missing: usize = 0;
    var duplicate: usize = 0;
    const found = fields.uniqueChild(t, node, name, &missing, &duplicate);
    if (duplicate != 0) return error.UnsupportedSourceTableStructure;
    return found;
}
fn allowed(t: *const Tree, node: usize, names: []const []const u8) !void {
    var cursor = t.elements[node].first_child;
    while (cursor) |i| : (cursor = t.elements[i].next_sibling) {
        for (names) |name| {
            if (fields.childIs(t, i, name)) break;
        } else return error.UnsupportedSourceTableStructure;
    }
}
// Cloned shells may contain identities/references we cannot safely duplicate.
// Namespace declarations are lexical bindings and can be retained unchanged.
pub fn attributes(a: std.mem.Allocator, t: *const Tree, node: usize, names: []const []const u8) !void {
    return inspectAttributes(a, t, node, names, false);
}
fn rejectLocalNamespaces(a: std.mem.Allocator, t: *const Tree, node: usize) !void {
    return inspectAttributes(a, t, node, null, true);
}
fn inspectAttributes(a: std.mem.Allocator, t: *const Tree, node: usize, names: ?[]const []const u8, forbid_namespace: bool) !void {
    const e = t.elements[node];
    const raw = t.source[e.start_tag.start..e.start_tag.end];
    var input = try @import("../xml/input.zig").Input.init(raw, .utf8, .{ .max_bytes = raw.len, .max_characters = raw.len });
    const tag = try @import("../xml/tags.zig").parse(a, &input, .{ .max_bytes = raw.len });
    for (tag.attributes) |attr| {
        const name = attr.name.raw;
        if (std.mem.eql(u8, name, "xmlns") or std.mem.startsWith(u8, name, "xmlns:")) {
            if (forbid_namespace) return error.UnsupportedSourceTableAttributes;
            continue;
        }
        for (names orelse continue) |known| {
            if (std.mem.eql(u8, name, known)) break;
        } else return error.UnsupportedSourceTableAttributes;
    }
}
fn emptyId(a: std.mem.Allocator, t: *const Tree, node: usize) !void {
    if (try t.attributeValue(a, node, "", "id")) |v| {
        const id = try v.toUtf8(a, 4096);
        if (id.len != 0) return error.UnsupportedSourceTableStructure;
    }
}
fn zero(a: std.mem.Allocator, t: *const Tree, node: usize, names: []const []const u8) !void {
    for (names) |name| if (try t.attributeValue(a, node, "", name)) |v| {
        if (try fields.unsigned(a, v, 4096) != 0) return error.ProtectedSourceTable;
    };
}
pub fn select(t: *const Tree, target: Target) !usize {
    switch (target) {
        .element => |i| if (i < t.elements.len and fields.childIs(t, i, "tbl")) {
            return i;
        },
        .span => |s| for (t.elements, 0..) |e, i| {
            if (e.start_tag.start == s.start and e.end == s.end and fields.childIs(t, i, "tbl")) return i;
        },
    }
    return error.InvalidSourceTableTarget;
}
/// Text belongs to paragraphs. The table, its rows and its cells hold only white
/// space between their elements. Objects and captions keep their own content.
const ContentCheck = struct {
    a: std.mem.Allocator,
    tree: *const Tree,
    table: usize,
    limit: usize,
    fn onContent(raw: *anyopaque, event: Tree.ContentEvent) !void {
        const self: *ContentCheck = @ptrCast(@alignCast(raw));
        if (!self.structural(event.parent_index)) return;
        const decoded = try event.value.toUtf8(self.a, self.limit);
        for (decoded) |c| if (c != ' ' and c != '\t' and c != '\r' and c != '\n') return error.UnsupportedSourceTableStructure;
    }
    fn structural(self: *const ContentCheck, start: usize) bool {
        const t = self.tree;
        const root = t.elements[self.table];
        if (t.elements[start].start_tag.start < root.start_tag.start or t.elements[start].end > root.end) return false;
        var node = start;
        var depth: usize = 0;
        while (node != self.table) : (depth += 1) {
            const parent = t.elements[node].parent orelse return false;
            if (parent == self.table) for (kept_children) |name| {
                if (fields.childIs(t, node, name)) return false;
            };
            node = parent;
        }
        // Row, cell, list, paragraph and run.
        return depth <= 5;
    }
};
/// A list of paragraphs that no other list refers to.
fn inspectList(a: std.mem.Allocator, t: *const Tree, list: usize) !void {
    for ([_][]const u8{ "linkListIDRef", "linkListNextIDRef", "textWidth", "textHeight" }) |name| {
        if (try fields.optionalUnsigned(a, t, list, name, 4096)) |value| if (value != 0) return error.UnsupportedSourceTableStructure;
    }
    for ([_][]const u8{ "hasTextRef", "hasNumRef" }) |name| {
        if (try t.attributeValue(a, list, "", name)) |value| if (try fields.boolean(a, value, 4096)) return error.UnsupportedSourceTableStructure;
    }
    try allowed(t, list, &.{"p"});
    try attributes(a, t, list, &.{ "id", "metatag", "textDirection", "lineWrap", "vertAlign", "linkListIDRef", "linkListNextIDRef", "textWidth", "textHeight", "hasTextRef", "hasNumRef" });
    try emptyId(a, t, list);
}
/// The caption keeps its own text and objects.
fn inspectCaption(a: std.mem.Allocator, t: *const Tree, table: usize) !void {
    const value = (try @import("table_caption_values.zig").read(a, t, table)) orelse return;
    const list = value.list_node orelse return error.UnsupportedSourceTableStructure;
    try attributes(a, t, value.caption_node, &.{ "side", "fullSz", "width", "gap", "lastWidth" });
    try allowed(t, value.caption_node, &.{"subList"});
    try inspectList(a, t, list);
}

/// The text of a caption above or below a table is as wide as the table. It
/// includes the outer margins when `fullSz` is set.
fn resizeCaption(a: std.mem.Allocator, t: *const Tree, table: usize, changes: *std.ArrayList(writer.Change), before: u32, after: u32, limit: usize) !void {
    const value = (try @import("table_caption_values.zig").read(a, t, table)) orelse return;
    if (before == after or (value.side orelse return) < 2) return;
    var margins: i64 = 0;
    if (value.full_size == true) if (try childOptional(t, table, "outMargin")) |node| for ([_][]const u8{ "left", "right" }) |name| {
        if (try t.attributeValue(a, node, "", name)) |raw| margins += try fields.margin(a, raw, 4096);
    };
    if ((value.last_width orelse return) != before + margins) return;
    const width = std.math.cast(u32, after + margins) orelse return;
    try patch(a, t, changes, value.caption_node, &.{"lastWidth"}, .{width}, limit);
}

/// The complete grid of a table in the body text or in the cells of other tables.
pub fn inspectGrid(a: std.mem.Allocator, t: *const Tree, table: usize, rows: u32, cols: u32, limit: usize) !Grid {
    const grid = try inspect(a, t, table, rows, cols, limit);
    validateSpanGrid(a, t, table, rows, cols, grid.cells.len, limit) catch |err| {
        for (grid.cells) |cell| if (cell.row_span != 1 or cell.column_span != 1) return error.MergedSourceTable;
        return err;
    };
    return grid;
}

/// Paragraphs that leave their cell cannot depend on a namespace declared there.
pub fn requireMovable(a: std.mem.Allocator, t: *const Tree, grid: Grid) !void {
    for (grid.rows) |row| try rejectLocalNamespaces(a, t, row);
    for (grid.cells) |cell| for ([_]usize{ cell.node, cell.list }) |node| try rejectLocalNamespaces(a, t, node);
}

pub fn validateSpanGrid(a: std.mem.Allocator, t: *const Tree, table: usize, rows: u32, cols: u32, cells: usize, limit: usize) !void {
    if (try coveredCellCount(a, t, table, rows, cols, limit) != cells) return error.InvalidSourceTableGrid;
}

/// A merged cell is one physical owner of multiple slots. Edits that do not
/// change the grid can validate coverage without supplying a second inventory.
pub fn coveredCellCount(a: std.mem.Allocator, t: *const Tree, table: usize, rows: u32, cols: u32, limit: usize) !usize {
    if (try number(a, t, table, "rowCnt") != rows or try number(a, t, table, "colCnt") != cols)
        return error.InvalidSourceTableGrid;
    const report = try @import("table_geometry.zig").inspectElement(a, t, table, .{ .max_grid_slots = limit });
    if (report.rows != rows or report.cell_slots != report.grid_slots or report.uncovered_slots != 0 or
        report.overlaps != 0 or report.outside_grid != 0 or report.row_count_mismatch != 0 or
        report.row_address_mismatch != 0 or report.zero_span != 0 or report.missing_address != 0 or
        report.missing_coordinate != 0 or report.missing_span != 0 or report.missing_span_value != 0 or
        report.duplicate_address != 0 or report.duplicate_span != 0)
        return error.InvalidSourceTableGrid;
    return report.cells;
}

fn validateGridPlacement(t: *const Tree, selected: usize) !void {
    var table = selected;
    var depth: usize = 0;
    while (true) {
        depth += 1;
        if (depth > 64) return error.LimitExceeded;
        const run = t.elements[table].parent orelse return error.UnsupportedSourceTableStructure;
        const paragraph = t.elements[run].parent orelse return error.UnsupportedSourceTableStructure;
        if (!fields.childIs(t, run, "run") or !fields.childIs(t, paragraph, "p")) return error.UnsupportedSourceTableStructure;
        const parent = t.elements[paragraph].parent orelse return error.UnsupportedSourceTableStructure;
        if (parent == 0) return;
        table = (@import("text_list_owner.zig").find(t, paragraph) orelse return error.UnsupportedSourceTableStructure).object;
    }
}

const own_children = [_][]const u8{ "sz", "pos", "outMargin", "inMargin", "tr" };
/// These describe the whole table and keep their content. Only the caption width
/// and the zone bounds follow the grid.
const kept_children = [_][]const u8{ "caption", "cellzoneList", "shapeComment", "parameterset", "metaTag", "label" };

fn inspect(a: std.mem.Allocator, t: *const Tree, table: usize, rows: u32, cols: u32, limit: usize) !Grid {
    try validateGridPlacement(t, table);
    if (rows == 0 or cols == 0 or @as(u64, rows) * cols > limit) return error.LimitExceeded;
    if (try number(a, t, table, "rowCnt") != rows or try number(a, t, table, "colCnt") != cols) return error.StaleSourceTableGrid;
    var ancestor: ?usize = table;
    while (ancestor) |i| : (ancestor = t.elements[i].parent) {
        const e = t.elements[i];
        if (e.name.local.equals("switch", false) or e.name.local.equals("case", false) or e.name.local.equals("default", false)) return error.UnsupportedSourceTableStructure;
        try zero(a, t, i, &.{ "lock", "protect" });
    }
    var content = ContentCheck{ .a = a, .tree = t, .table = table, .limit = t.source.len };
    try t.visitContent(a, .{ .context = &content, .on_content = ContentCheck.onContent });
    // Preserve opaque table attributes but reject unhandled geometry/children.
    try zero(a, t, table, &.{"cellSpacing"});
    try allowed(t, table, &(own_children ++ kept_children));
    try inspectCaption(a, t, table);
    var direct = t.elements[table].first_child;
    while (direct) |i| : (direct = t.elements[i].next_sibling) {
        for (kept_children ++ .{"tr"}) |name| {
            if (fields.childIs(t, i, name)) break;
        } else try allowed(t, i, &.{});
    }
    const size = try child(t, table, "sz");
    try zero(a, t, size, &.{"protect"});
    for ([_][]const u8{ "widthRelTo", "heightRelTo" }) |name| {
        const raw = try t.attributeValue(a, size, "", name) orelse return error.UnsupportedSourceTableGeometry;
        const value = try raw.toUtf8(a, 4096);
        if (!std.mem.eql(u8, value, "ABSOLUTE")) return error.UnsupportedSourceTableGeometry;
    }
    const rs = try a.alloc(usize, rows);
    const cells = try a.alloc(Cell, @as(usize, rows) * cols);
    var r: usize = 0;
    var cell_count: usize = 0;
    var cursor = t.elements[table].first_child;
    while (cursor) |row| : (cursor = t.elements[row].next_sibling) {
        if (!fields.childIs(t, row, "tr")) continue;
        if (r == rows) return error.InvalidSourceTableGrid;
        rs[r] = row;
        try attributes(a, t, row, &.{});
        try allowed(t, row, &.{"tc"});
        var c: usize = 0;
        var previous_column: ?u32 = null;
        var next = t.elements[row].first_child;
        while (next) |cell| : (next = t.elements[cell].next_sibling) {
            if (c == cols) return error.InvalidSourceTableGrid;
            try attributes(a, t, cell, &.{ "name", "header", "hasMargin", "protect", "editable", "dirty", "borderFillIDRef" });
            try zero(a, t, cell, &.{"protect"});
            try allowed(t, cell, &.{ "subList", "cellAddr", "cellSpan", "cellSz", "cellMargin" });
            const addr = try child(t, cell, "cellAddr");
            const span = try child(t, cell, "cellSpan");
            const sz = try child(t, cell, "cellSz");
            const sub = try child(t, cell, "subList");
            try inspectList(a, t, sub);
            var paragraph = t.elements[sub].first_child orelse return error.UnsupportedSourceTableStructure;
            const first_paragraph = paragraph;
            while (true) {
                try content_rules.validateParagraph(t, paragraph);
                try @import("source_grid_line_cache.zig").validateText(a, t, paragraph);
                paragraph = t.elements[paragraph].next_sibling orelse break;
            }
            inline for (.{ .{ addr, &.{ "rowAddr", "colAddr" } }, .{ span, &.{ "rowSpan", "colSpan" } }, .{ sz, &.{ "width", "height" } } }) |item| {
                try attributes(a, t, item[0], item[1]);
                try allowed(t, item[0], &.{});
            }
            const margin = try childOptional(t, cell, "cellMargin");
            if (margin) |m| {
                try attributes(a, t, m, &.{ "left", "right", "top", "bottom" });
                try allowed(t, m, &.{});
            }
            const col_span = try number(a, t, span, "colSpan");
            const row_span = try number(a, t, span, "rowSpan");
            const row_index = try number(a, t, addr, "rowAddr");
            const column = try number(a, t, addr, "colAddr");
            if (row_index != r or column >= cols or cell_count == cells.len or
                (previous_column != null and previous_column.? >= column))
                return error.InvalidSourceTableGrid;
            previous_column = column;
            const w = try number(a, t, sz, "width");
            const h = try number(a, t, sz, "height");
            if (w == 0 or h == 0) return error.UnsupportedSourceTableGeometry;
            cells[cell_count] = .{ .row = row_index, .column = column, .row_span = row_span, .column_span = col_span, .node = cell, .addr = addr, .span = span, .size = sz, .list = sub, .paragraph = first_paragraph, .width = w, .height = h };
            cell_count += 1;
            c += 1;
        }
        r += 1;
    }
    if (r != rows) return error.InvalidSourceTableGrid;
    return .{
        .rows = rs,
        .cells = cells[0..cell_count],
        .size = size,
        .width = try number(a, t, size, "width"),
        .height = try number(a, t, size, "height"),
    };
}
pub fn patch(a: std.mem.Allocator, t: *const Tree, changes: *std.ArrayList(writer.Change), node: usize, comptime names: []const []const u8, values: [names.len]u32, limit: usize) !void {
    const s = t.elements[node].start_tag;
    try changes.append(a, .{ .start = s.start, .end = s.end, .text = "", .serialized_xml = try unsigned.write(a, t, node, names, values, limit) });
}
pub fn less(_: void, l: writer.Change, r: writer.Change) bool {
    return l.start < r.start;
}
pub fn fragment(a: std.mem.Allocator, t: *const Tree, node: usize, changes: []writer.Change, limit: usize, ordered: bool) ![]u8 {
    const e = t.elements[node];
    for (changes) |*c| {
        c.start -= e.start_tag.start;
        c.end -= e.start_tag.start;
    }
    if (!ordered) std.mem.sort(writer.Change, changes, {}, less);
    return writer.write(a, t.sourceOf(node), changes, limit);
}
/// Merged cells can cover a whole row, which is then stored without cells as
/// `<tr></tr>` or `<tr/>`. The second form has no place to insert before.
pub fn emptyRowContent(row: tree_mod.Element, cells: []const u8) writer.Change {
    if (row.end_tag) |end| return .{ .start = end.start, .end = end.start, .text = "", .serialized_xml = cells };
    return .{ .start = row.start_tag.start, .end = row.end, .text = "", .expand_empty_element = true, .serialized_content = cells };
}
fn cellXml(a: std.mem.Allocator, t: *const Tree, cell: Cell, value: @import("../model/source_table_span_grid.zig").Cell, fresh: ?u32, limit: usize) ![]u8 {
    var changes: std.ArrayList(writer.Change) = .empty;
    try patch(a, t, &changes, cell.addr, &.{ "rowAddr", "colAddr" }, .{ value.row, value.column }, limit);
    try patch(a, t, &changes, cell.span, &.{ "rowSpan", "colSpan" }, .{ value.row_span, value.column_span }, limit);
    try patch(a, t, &changes, cell.size, &.{ "width", "height" }, .{ value.width, value.height }, limit);
    if (fresh) |id| {
        const list = t.elements[cell.list];
        const end = list.end_tag orelse return error.UnsupportedSourceTableStructure;
        const blank = try content_rules.blankParagraph(a, t, cell.paragraph, id, limit);
        try changes.append(a, .{ .start = list.start_tag.end, .end = end.start, .text = "", .serialized_xml = blank });
        // The name identifies one cell.
        if (try t.attributeValue(a, cell.node, "", "name")) |name| if (name.raw.len > 2) {
            const start = @intFromPtr(name.raw.ptr) - @intFromPtr(t.source.ptr);
            try changes.append(a, .{ .start = start, .end = start + name.raw.len, .text = "", .serialized_xml = "\"\"" });
        };
    }
    return fragment(a, t, cell.node, changes.items, limit, false);
}
/// Source borrowed; caller owns successful bytes. Arena isolates all preparation
/// allocations; validation completes before the final owned copy is returned.
pub fn prepare(allocator: std.mem.Allocator, source: []const u8, request: Request) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(allocator);
    defer arena.deinit();
    const a = arena.allocator();
    var t = try @import("section_tree.zig").parse(a, source, 0, 0, .{ .max_xml_bytes = request.max_bytes });
    const table = try select(&t, request.target);
    try content_rules.validateFields(a, &t, table, request.max_bytes);
    if (t.elements[table].name.local.encoding != .utf8) return error.UnsupportedEditEncoding;
    const rows = request.expected_rows;
    const cols = request.expected_columns;

    const row_edit = request.command.rows();
    const g = try inspectGrid(a, &t, table, rows, cols, request.max_cells);
    const insertion = request.command.inserts();
    const index = switch (request.command) {
        inline else => |v| v,
    };
    const dimension = if (row_edit) rows else cols;
    if (index > dimension or (!insertion and index == dimension)) return error.InvalidSourceTableCommand;
    if (!insertion and dimension == 1) return error.LastSourceTableDimension;
    var merged = false;
    for (g.cells) |cell| {
        if (cell.row_span != 1 or cell.column_span != 1) {
            merged = true;
            break;
        }
    }
    // A cell can move to the start tag of another row.
    if (merged) for (g.rows) |row| try rejectLocalNamespaces(a, &t, row);
    const coordinate = try plans.create(rows, cols, request.command, request.max_cells);
    const spans = @import("../model/source_table_span_grid.zig");
    const input = try a.alloc(spans.Cell, g.cells.len);
    for (g.cells, 0..) |c, i| input[i] = .{ .row = c.row, .column = c.column, .row_span = c.row_span, .column_span = c.column_span, .width = c.width, .height = c.height };
    const plan = @import("../model/source_table_column_grid.zig").prepareSource(a, rows, cols, input, g.width, g.height, request.command, request.max_cells) catch |err| switch (err) {
        error.InvalidSourceSpanGrid => return error.InvalidSourceTableGrid,
        // The same rule as HWP5: stored sizes stay, and only the edited track moves.
        error.UnsupportedSourceSpanGeometry, error.ConflictingSourceTableTracks, error.AmbiguousSourceTableTracks => spans.prepareStored(a, rows, cols, input, g.width, g.height, request.command, request.max_cells) catch |reason| return switch (reason) {
            error.InvalidSourceSpanGrid => error.InvalidSourceTableGrid,
            error.UnsupportedSourceSpanGeometry => error.UnsupportedSourceTableGeometry,
            else => reason,
        },
        else => return err,
    };
    for (plan.cells) |output| {
        const cell = g.cells[output.source];
        if (!output.fresh and output.cell.width < cell.width) try content_rules.requireWidth(a, &t, table, cell.node, cell.list, output.cell.width);
    }
    if (request.fresh_paragraph_ids.len != coordinate.inserted_count) return error.InvalidTableParagraphIds;
    var ids: std.AutoHashMap(u32, void) = .init(a);
    for (t.elements, 0..) |_, i| if (fields.childIs(&t, i, "p")) {
        // Existing source metadata is not a global object identity.
        if (try fields.optionalUnsigned(a, &t, i, "id", 4096)) |id| try ids.put(id, {});
    };
    for (request.fresh_paragraph_ids) |id| if (id == 0 or (try ids.getOrPut(id)).found_existing) return error.InvalidTableParagraphIds;
    var changes: std.ArrayList(writer.Change) = .empty;
    try patch(a, &t, &changes, table, &.{ "rowCnt", "colCnt" }, .{ plan.rows, plan.columns }, request.max_bytes);
    try patch(a, &t, &changes, g.size, &.{ "width", "height" }, .{ plan.width, plan.height }, request.max_bytes);
    try resizeCaption(a, &t, table, &changes, g.width, plan.width, request.max_bytes);
    try @import("source_table_zones.zig").appendChanges(a, &t, table, try @import("../model/table_zone_lines.zig").command(a, rows, cols, request.command), &changes, request.max_bytes);
    const starts = try a.alloc(usize, rows + 1);
    var cursor: usize = 0;
    for (0..rows) |r| {
        starts[r] = cursor;
        while (cursor < g.cells.len and g.cells[cursor].row == r) cursor += 1;
    }
    starts[rows] = cursor;
    var output_rows: std.ArrayList([]u8) = .empty;
    var fresh: usize = 0;
    var cell_cursor: usize = 0;
    for (0..plan.rows) |r| {
        const sr = (try coordinate.templateIndex(@intCast(r), 0)) / cols;
        const row = g.rows[sr];
        var bytes: std.ArrayList(u8) = .empty;
        while (cell_cursor < plan.cells.len and plan.cells[cell_cursor].cell.row == r) : (cell_cursor += 1) {
            const c = plan.cells[cell_cursor];
            const id: ?u32 = if (c.fresh) request.fresh_paragraph_ids[fresh] else null;
            if (c.fresh) fresh += 1;
            try bytes.appendSlice(a, try cellXml(a, &t, g.cells[c.source], c.cell, id, request.max_bytes));
        }
        var row_changes: std.ArrayList(writer.Change) = .empty;
        for (g.cells[starts[sr]..starts[sr + 1]], 0..) |c, i| {
            const e = t.elements[c.node];
            try row_changes.append(a, .{ .start = e.start_tag.start, .end = e.end, .text = "", .serialized_xml = if (i == 0) bytes.items else "" });
        }
        if (starts[sr] == starts[sr + 1] and bytes.items.len != 0) {
            try row_changes.append(a, emptyRowContent(t.elements[row], bytes.items));
        }
        try output_rows.append(a, try fragment(a, &t, row, row_changes.items, request.max_bytes, true));
    }
    if (cell_cursor != plan.cells.len or fresh != plan.inserted_count) return error.InvalidSourceTableGrid;
    var destination: usize = 0;
    for (g.rows, 0..) |row, r| {
        var bytes: std.ArrayList(u8) = .empty;
        while (destination < output_rows.items.len) {
            const sr = (try coordinate.templateIndex(@intCast(destination), 0)) / cols;
            if (sr < r) return error.InvalidSourceTableGrid;
            if (sr != r) break;
            try bytes.appendSlice(a, output_rows.items[destination]);
            destination += 1;
        }
        const e = t.elements[row];
        try changes.append(a, .{ .start = e.start_tag.start, .end = e.end, .text = "", .serialized_xml = bytes.items });
    }
    if (destination != output_rows.items.len) return error.InvalidSourceTableGrid;
    std.mem.sort(writer.Change, changes.items, {}, less);
    const result = try writer.write(a, source, changes.items, request.max_bytes);
    var check = try @import("section_tree.zig").parse(a, result, 0, 0, .{ .max_xml_bytes = request.max_bytes });
    _ = try inspectGrid(a, &check, table, plan.rows, plan.columns, request.max_cells);
    return @import("source_grid_line_cache.zig").write(allocator, result, request.max_bytes);
}

/// Zero-based half-open rectangle, covering at least two complete physical cells.
pub const Rectangle = struct {
    top: u32,
    left: u32,
    bottom: u32,
    right: u32,

    pub fn validate(self: Rectangle, rows: u32, columns: u32, limit: usize) !void {
        if (@as(u64, rows) * columns > limit) return error.LimitExceeded;
        if (self.top >= self.bottom or self.left >= self.right or self.bottom > rows or self.right > columns or
            (@as(u64, self.bottom - self.top) * (self.right - self.left)) < 2)
            return error.InvalidSourceTableMergeRectangle;
    }
};

pub const MergeRequest = struct {
    target: Target,
    expected_rows: u32,
    expected_columns: u32,
    rectangle: Rectangle,
    max_bytes: usize = 16 * 1024 * 1024,
    max_cells: usize = 4096,
};

/// One paragraph without text or objects.
fn isEmptyCell(t: *const Tree, list: usize) bool {
    const paragraph = t.elements[list].first_child orelse return false;
    if (t.elements[paragraph].next_sibling != null) return false;
    var runs = t.elements[paragraph].first_child;
    while (runs) |run| : (runs = t.elements[run].next_sibling) {
        if (!fields.childIs(t, run, "run")) continue;
        var content = t.elements[run].first_child;
        while (content) |text| : (content = t.elements[text].next_sibling) {
            if (!fields.childIs(t, text, "t")) return false;
            const element = t.elements[text];
            if (element.end_tag) |end| if (end.start != element.start_tag.end) return false;
        }
    }
    return true;
}

pub fn prepareMerge(allocator: std.mem.Allocator, source: []const u8, request: MergeRequest) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const rows = request.expected_rows;
    const cols = request.expected_columns;
    const rect = request.rectangle;
    try rect.validate(rows, cols, request.max_cells);
    var tree = try @import("section_tree.zig").parse(a, source, 0, 0, .{ .max_xml_bytes = request.max_bytes });
    if (tree.xml_report.processing_instructions != 0) return error.UnsupportedSourceTableStructure;
    const table = try select(&tree, request.target);
    try content_rules.validateFields(a, &tree, table, request.max_bytes);
    if (tree.elements[table].name.local.encoding != .utf8) return error.UnsupportedEditEncoding;
    const grid = try inspectGrid(a, &tree, table, rows, cols, request.max_cells);
    try requireMovable(a, &tree, grid);
    // Merge moves existing paragraphs by source span. It neither invents IDs
    // nor resolves paragraph ownership through that optional attribute.
    for (tree.elements, 0..) |_, index| {
        if (!fields.childIs(&tree, index, "p")) continue;
        _ = try fields.optionalUnsigned(a, &tree, index, "id", 4096);
    }
    const slots = try a.alloc(Cell, @as(usize, rect.bottom - rect.top) * (rect.right - rect.left));
    var count: usize = 0;
    var filled: u64 = 0;
    var spans = false;
    for (grid.cells) |cell| {
        if (cell.row < rect.top or cell.row >= rect.bottom or cell.column < rect.left or cell.column >= rect.right) continue;
        if (cell.row_span > rect.bottom - cell.row or cell.column_span > rect.right - cell.column or count >= slots.len) return error.MergedSourceTable;
        filled += @as(u64, cell.row_span) * cell.column_span;
        if (cell.row_span != 1 or cell.column_span != 1) spans = true;
        slots[count] = cell;
        count += 1;
    }
    // An existing span entering from outside would leave a selected place without a cell.
    if (count < 2 or filled != slots.len) return error.MergedSourceTable;
    const selected = slots[0..count];
    const anchor = selected[0];
    // Hangul can store different heights in one row or widths in one column. The
    // merged cell covers the largest selected cell of each track, as in HWP5.
    var width: u32 = 0;
    var height: u32 = 0;
    // A merged cell gives no size of one track, so then the longest row and column count.
    if (spans) {
        for (rect.top..rect.bottom) |row| {
            var total: u32 = 0;
            for (selected) |cell| if (cell.row <= row and row < cell.row + cell.row_span) {
                total = std.math.add(u32, total, cell.width) catch return error.UnsupportedSourceTableGeometry;
            };
            width = @max(width, total);
        }
        for (rect.left..rect.right) |column| {
            var total: u32 = 0;
            for (selected) |cell| if (cell.column <= column and column < cell.column + cell.column_span) {
                total = std.math.add(u32, total, cell.height) catch return error.UnsupportedSourceTableGeometry;
            };
            height = @max(height, total);
        }
    } else {
        for (rect.left..rect.right) |column| {
            var track: u32 = 0;
            for (selected) |cell| if (cell.column == column) {
                track = @max(track, cell.width);
            };
            width = std.math.add(u32, width, track) catch return error.UnsupportedSourceTableGeometry;
        }
        for (rect.top..rect.bottom) |row| {
            var track: u32 = 0;
            for (selected) |cell| if (cell.row == row) {
                track = @max(track, cell.height);
            };
            height = std.math.add(u32, height, track) catch return error.UnsupportedSourceTableGeometry;
        }
    }

    const cache = @import("source_grid_line_cache.zig");
    var content: std.ArrayList(u8) = .empty;
    var changes: std.ArrayList(writer.Change) = .empty;
    for (selected[1..]) |donor| {
        const node = tree.elements[donor.node];
        try changes.append(a, .{ .start = node.start_tag.start, .end = node.end, .text = "", .serialized_xml = "" });
        // An empty cell leaves nothing behind.
        if (isEmptyCell(&tree, donor.list)) continue;
        try cache.appendListWithoutCaches(a, &tree, donor.list, &content, request.max_bytes);
    }
    var anchor_changes: std.ArrayList(writer.Change) = .empty;
    try cache.appendValidatedListRemovals(a, &tree, anchor.list, &anchor_changes);
    const append_at = (tree.elements[anchor.list].end_tag orelse return error.UnsupportedSourceTableStructure).start;
    try anchor_changes.append(a, .{ .start = append_at, .end = append_at, .text = "", .serialized_xml = content.items });
    try patch(a, &tree, &anchor_changes, anchor.span, &.{ "rowSpan", "colSpan" }, .{ rect.bottom - rect.top, rect.right - rect.left }, request.max_bytes);
    try patch(a, &tree, &anchor_changes, anchor.size, &.{ "width", "height" }, .{ width, height }, request.max_bytes);
    const anchor_xml = try fragment(a, &tree, anchor.node, anchor_changes.items, request.max_bytes, false);
    const anchor_node = tree.elements[anchor.node];
    var ordered: std.ArrayList(writer.Change) = .empty;
    try ordered.append(a, .{ .start = anchor_node.start_tag.start, .end = anchor_node.end, .text = "", .serialized_xml = anchor_xml });
    try ordered.appendSlice(a, changes.items);
    const result = try writer.write(a, source, ordered.items, request.max_bytes);
    var checked = try @import("section_tree.zig").parse(a, result, 0, 0, .{ .max_xml_bytes = request.max_bytes });
    const report = try @import("table_geometry.zig").inspectElement(a, &checked, table, .{ .max_grid_slots = request.max_cells });
    const removed = selected.len - 1;
    if (report.rows != rows or report.cells != grid.cells.len - removed or report.uncovered_slots != 0 or
        report.overlaps != 0 or report.outside_grid != 0 or report.row_count_mismatch != 0 or
        report.row_address_mismatch != 0) return error.InvalidSourceTableMergeResult;
    return allocator.dupe(u8, result);
}
