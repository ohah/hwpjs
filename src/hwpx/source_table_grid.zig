//! Original XML candidate only. No session, ABI, history or ZIP publication.
const std = @import("std");
const tree_mod = @import("xml_part_tree.zig");
const Tree = tree_mod.Tree;
const fields = @import("table_xml_fields.zig");
const writer = @import("xml_source_writer.zig");
const unsigned = @import("xml_unsigned_attributes_write.zig");
const plans = @import("../model/table_grid_edit_plan.zig");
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
pub const Cell = struct { row: u32, column: u32, row_span: u32, column_span: u32, node: usize, addr: usize, span: usize, size: usize, list: usize, paragraph: usize, blank_spans: []const tree_mod.Span, width: u32, height: u32 };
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
fn attributes(a: std.mem.Allocator, t: *const Tree, node: usize, names: []const []const u8) !void {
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
const ContentCheck = struct {
    a: std.mem.Allocator,
    tree: *const Tree,
    table: usize,
    limit: usize,
    accepted_comments: ?[]const bool = null,
    fn onContent(raw: *anyopaque, event: Tree.ContentEvent) !void {
        const self: *ContentCheck = @ptrCast(@alignCast(raw));
        if (self.accepted_comments) |accepted| if (accepted[event.parent_index]) return;
        const e = self.tree.elements[event.parent_index];
        const root = self.tree.elements[self.table];
        if (e.start_tag.start < root.start_tag.start or e.end > root.end or fields.childIs(self.tree, event.parent_index, "t")) return;
        const decoded = try event.value.toUtf8(self.a, self.limit);
        for (decoded) |c| if (c != ' ' and c != '\t' and c != '\r' and c != '\n') return error.UnsupportedSourceTableStructure;
    }
};
// Each paragraph is checked once through direct sibling links. Only the first
// paragraph contributes t-body blanks; later paragraphs contribute whole spans.
fn inspectParagraph(a: std.mem.Allocator, t: *const Tree, p: usize, blanks: ?*std.ArrayList(tree_mod.Span), merging: bool, cache: bool, pictures: bool) !void {
    try attributes(a, t, p, &.{ "id", "paraPrIDRef", "styleIDRef", "pageBreak", "columnBreak", "merged" });
    try zero(a, t, p, &.{ "pageBreak", "columnBreak", "merged" });
    try allowed(t, p, if (cache) &.{ "run", "linesegarray" } else &.{"run"});
    if (cache) try @import("source_grid_line_cache.zig").validate(a, t, p);
    // Direct plain runs only. Empty runs are valid formatting shells,
    // including those preserved by an earlier blank-cell insertion.
    if (t.elements[p].first_child == null) return error.UnsupportedSourceTableStructure;
    var runs = t.elements[p].first_child;
    while (runs) |run| : (runs = t.elements[run].next_sibling) {
        if (cache and fields.childIs(t, run, "linesegarray")) continue;
        try attributes(a, t, run, &.{"charPrIDRef"});
        try allowed(t, run, if (pictures) &.{ "t", "pic" } else &.{"t"});
        var next_text = t.elements[run].first_child;
        while (next_text) |text| : (next_text = t.elements[text].next_sibling) {
            // The whole picture subtree was validated before ContentCheck. No
            // blank/deleted donor may use this preservation-only paragraph path.
            if (pictures and fields.childIs(t, text, "pic")) continue;
            try attributes(a, t, text, &.{});
            if (merging) {
                try allowed(t, text, &.{ "tab", "fwSpace", "nbSpace", "lineBreak", "hypen" });
                var control = t.elements[text].first_child;
                while (control) |i| : (control = t.elements[i].next_sibling) {
                    try attributes(a, t, i, if (fields.childIs(t, i, "tab")) &.{ "width", "leader", "type" } else &.{});
                    try allowed(t, i, &.{});
                }
            } else try allowed(t, text, &.{});
            const e = t.elements[text];
            if (blanks) |spans| {
                if (e.end_tag) |end| try spans.append(a, .{ .start = e.start_tag.end, .end = end.start });
            }
        }
    }
}
const Paragraphs = struct { first: usize, blanks: []const tree_mod.Span };
fn inspectParagraphs(a: std.mem.Allocator, t: *const Tree, sub: usize, merging: bool, cache: bool, pictures: bool) !Paragraphs {
    const first = t.elements[sub].first_child orelse return error.UnsupportedSourceTableStructure;
    var blanks: std.ArrayList(tree_mod.Span) = .empty;
    var cursor: ?usize = first;
    while (cursor) |p| : (cursor = t.elements[p].next_sibling) {
        try inspectParagraph(a, t, p, if (!merging and p == first) &blanks else null, merging, cache, pictures);
        if (!merging and p != first) {
            const e = t.elements[p];
            try blanks.append(a, .{ .start = e.start_tag.start, .end = e.end });
        }
    }
    return .{ .first = first, .blanks = blanks.items };
}
fn inspectCaption(a: std.mem.Allocator, t: *const Tree, table: usize) !void {
    const value = (try @import("table_caption_values.zig").read(a, t, table)) orelse return;
    const caption = value.caption_node;
    const sub = value.list_node orelse return error.UnsupportedSourceTableStructure;
    try attributes(a, t, caption, &.{ "side", "fullSz", "width", "gap", "lastWidth" });
    try allowed(t, caption, &.{"subList"});
    try allowed(t, sub, &.{"p"});
    try attributes(a, t, sub, &.{ "id", "textDirection", "lineWrap", "vertAlign", "linkListIDRef", "linkListNextIDRef", "textWidth", "textHeight", "hasTextRef", "hasNumRef" });
    try emptyId(a, t, sub);
    // The existing typed list reader validates enums/scalars without guessing defaults.
    var list = try @import("para_list_attributes.zig").readTree(a, t, sub, 4096);
    defer list.deinit(a);
    inline for (.{ .link_list_id_ref, .link_list_next_id_ref, .text_width, .text_height }) |field| {
        if (list.get(field)) |raw| if (try @import("xml_values.zig").unsigned32(raw) != 0) return error.UnsupportedSourceTableStructure;
    }
    inline for (.{ .has_text_ref, .has_num_ref }) |field| {
        if (list.get(field)) |raw| if (try @import("xml_values.zig").boolean(raw)) return error.UnsupportedSourceTableStructure;
    }
    _ = try inspectParagraphs(a, t, sub, false, false, false);
    var paragraph = t.elements[sub].first_child;
    while (paragraph) |p| : (paragraph = t.elements[p].next_sibling) {
        const owner = (try @import("caption_list_owner.zig").resolve(t, p, .table)) orelse return error.UnsupportedSourceTableStructure;
        if (owner.component_node != table or owner.caption_node != caption or owner.list_node != sub) return error.UnsupportedSourceTableStructure;
    }
}
const Profile = enum { row_column, grid_spans, column_preserved, merge, split };

pub fn inspectForSplit(a: std.mem.Allocator, t: *const Tree, table: usize, rows: u32, cols: u32, limit: usize) !Grid {
    const grid = try inspect(a, t, table, rows, cols, limit, .split);
    try validateSpanGrid(a, t, table, rows, cols, grid.cells.len, limit);
    return grid;
}

pub fn inspectForGridEdit(a: std.mem.Allocator, t: *const Tree, table: usize, rows: u32, cols: u32, limit: usize) !Grid {
    const grid = try inspect(a, t, table, rows, cols, limit, .grid_spans);
    validateSpanGrid(a, t, table, rows, cols, grid.cells.len, limit) catch |err| {
        for (grid.cells) |cell| if (cell.row_span != 1 or cell.column_span != 1) return error.MergedSourceTable;
        return err;
    };
    return grid;
}

fn inspectForColumnEdit(a: std.mem.Allocator, t: *const Tree, table: usize, rows: u32, cols: u32, limit: usize) !Grid {
    const grid = try inspect(a, t, table, rows, cols, limit, .column_preserved);
    try validateSpanGrid(a, t, table, rows, cols, grid.cells.len, limit);
    return grid;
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
        if (!fields.childIs(t, parent, "subList")) return error.UnsupportedSourceTableStructure;
        const cell = t.elements[parent].parent orelse return error.UnsupportedSourceTableStructure;
        const row = t.elements[cell].parent orelse return error.UnsupportedSourceTableStructure;
        table = t.elements[row].parent orelse return error.UnsupportedSourceTableStructure;
        if (!fields.childIs(t, cell, "tc") or !fields.childIs(t, row, "tr") or !fields.childIs(t, table, "tbl")) return error.UnsupportedSourceTableStructure;
    }
}

fn inspect(a: std.mem.Allocator, t: *const Tree, table: usize, rows: u32, cols: u32, limit: usize, profile: Profile) !Grid {
    const grid_edit = profile == .grid_spans or profile == .column_preserved;
    if (grid_edit) try validateGridPlacement(t, table);
    const merging = profile == .merge or profile == .split;
    const spanning = merging or grid_edit;
    if (rows == 0 or cols == 0 or @as(u64, rows) * cols > limit) return error.LimitExceeded;
    if (try number(a, t, table, "rowCnt") != rows or try number(a, t, table, "colCnt") != cols) return error.StaleSourceTableGrid;
    if (merging) {
        const run = t.elements[table].parent orelse return error.UnsupportedSourceTableStructure;
        const paragraph = t.elements[run].parent orelse return error.UnsupportedSourceTableStructure;
        if (!fields.childIs(t, run, "run") or !fields.childIs(t, paragraph, "p") or t.elements[paragraph].parent != 0)
            return error.UnsupportedSourceTableStructure;
    }
    var ancestor: ?usize = table;
    while (ancestor) |i| : (ancestor = t.elements[i].parent) {
        const e = t.elements[i];
        if (merging and i != table and fields.childIs(t, i, "tbl")) return error.UnsupportedSourceTableStructure;
        if (e.name.local.equals("switch", false) or e.name.local.equals("case", false) or e.name.local.equals("default", false)) return error.UnsupportedSourceTableStructure;
        try zero(a, t, i, &.{ "lock", "protect" });
    }
    var content = ContentCheck{ .a = a, .tree = t, .table = table, .limit = t.source.len };
    const retained_pictures = profile == .column_preserved or profile == .merge;
    if (retained_pictures) content.accepted_comments = try @import("source_grid_retained_picture.zig").comments(a, t, table, t.source.len);
    try t.visitContent(a, .{ .context = &content, .on_content = ContentCheck.onContent });
    // Preserve opaque table attributes but reject unhandled geometry/children.
    try zero(a, t, table, &.{"cellSpacing"});
    try allowed(t, table, if (grid_edit) &.{ "sz", "pos", "outMargin", "inMargin", "tr", "caption" } else &.{ "sz", "pos", "outMargin", "inMargin", "tr" });
    if (grid_edit) try inspectCaption(a, t, table);
    var direct = t.elements[table].first_child;
    while (direct) |i| : (direct = t.elements[i].next_sibling) {
        if (!fields.childIs(t, i, "tr") and !(grid_edit and fields.childIs(t, i, "caption"))) try allowed(t, i, &.{});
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
        if (merging) try rejectLocalNamespaces(a, t, row);
        try allowed(t, row, &.{"tc"});
        var c: usize = 0;
        var previous_column: ?u32 = null;
        var next = t.elements[row].first_child;
        while (next) |cell| : (next = t.elements[cell].next_sibling) {
            if (c == cols) return error.InvalidSourceTableGrid;
            try attributes(a, t, cell, &.{ "name", "header", "hasMargin", "protect", "editable", "dirty", "borderFillIDRef" });
            try zero(a, t, cell, &.{"protect"});
            if (try t.attributeValue(a, cell, "", "name")) |v| {
                const name = try v.toUtf8(a, 4096);
                if (name.len != 0) return error.UnsupportedSourceTableStructure;
            }
            try allowed(t, cell, &.{ "subList", "cellAddr", "cellSpan", "cellSz", "cellMargin" });
            const addr = try child(t, cell, "cellAddr");
            const span = try child(t, cell, "cellSpan");
            const sz = try child(t, cell, "cellSz");
            const sub = try child(t, cell, "subList");
            try zero(a, t, sub, &.{ "linkListIDRef", "linkListNextIDRef", "hasTextRef", "hasNumRef", "textWidth", "textHeight" });
            try allowed(t, sub, &.{"p"});
            try attributes(a, t, sub, &.{ "id", "textDirection", "lineWrap", "vertAlign", "linkListIDRef", "linkListNextIDRef", "textWidth", "textHeight", "hasTextRef", "hasNumRef" });
            try emptyId(a, t, sub);
            if (merging) {
                try rejectLocalNamespaces(a, t, cell);
                try rejectLocalNamespaces(a, t, sub);
            }
            const paragraphs = try inspectParagraphs(a, t, sub, merging, grid_edit or profile == .merge, retained_pictures);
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
            if (!spanning and (col_span != 1 or row_span != 1)) return error.MergedSourceTable;
            const row_index = try number(a, t, addr, "rowAddr");
            const column = try number(a, t, addr, "colAddr");
            if (row_index != r or column >= cols or cell_count == cells.len or
                (if (spanning) (previous_column != null and previous_column.? >= column) else column != c))
                return error.InvalidSourceTableGrid;
            previous_column = column;
            const w = try number(a, t, sz, "width");
            const h = try number(a, t, sz, "height");
            if (w == 0 or h == 0 or (!spanning and ((r > 0 and w != cells[c].width) or (c > 0 and h != cells[r * cols].height))))
                return error.UnsupportedSourceTableGeometry;
            cells[cell_count] = .{ .row = row_index, .column = column, .row_span = row_span, .column_span = col_span, .node = cell, .addr = addr, .span = span, .size = sz, .list = sub, .paragraph = paragraphs.first, .blank_spans = paragraphs.blanks, .width = w, .height = h };
            cell_count += 1;
            c += 1;
        }
        if (!spanning and c != cols) return error.InvalidSourceTableGrid;
        r += 1;
    }
    if (r != rows) return error.InvalidSourceTableGrid;
    if (spanning) return .{
        .rows = rs,
        .cells = cells[0..cell_count],
        .size = size,
        .width = try number(a, t, size, "width"),
        .height = try number(a, t, size, "height"),
    };
    var width: u32 = 0;
    var height: u32 = 0;
    for (cells[0..cols]) |c| width = std.math.add(u32, width, c.width) catch return error.UnsupportedSourceTableGeometry;
    for (0..rows) |i| height = std.math.add(u32, height, cells[i * cols].height) catch return error.UnsupportedSourceTableGeometry;
    if (try number(a, t, size, "width") != width or try number(a, t, size, "height") != height) return error.UnsupportedSourceTableGeometry;
    return .{ .rows = rs, .cells = cells, .size = size, .width = width, .height = height };
}
pub fn patch(a: std.mem.Allocator, t: *const Tree, changes: *std.ArrayList(writer.Change), node: usize, comptime names: []const []const u8, values: [names.len]u32, limit: usize) !void {
    const s = t.elements[node].start_tag;
    try changes.append(a, .{ .start = s.start, .end = s.end, .text = "", .serialized_xml = try unsigned.write(a, t, node, names, values, limit) });
}
fn less(_: void, l: writer.Change, r: writer.Change) bool {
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
        if (try t.attributeValue(a, cell.paragraph, "", "id")) |_| {
            try patch(a, t, &changes, cell.paragraph, &.{"id"}, .{id}, limit);
        } else {
            // Only the newly authored cell fragment receives this reserved ID.
            // Surviving source paragraphs remain absent/duplicate exactly as read.
            const span = t.elements[cell.paragraph].start_tag;
            const scalar = try std.fmt.allocPrint(a, "{d}", .{id});
            const start_tag = try @import("xml_scalar_attributes_upsert.zig").write(a, t, cell.paragraph, &.{"id"}, .{scalar}, limit);
            try changes.append(a, .{ .start = span.start, .end = span.end, .text = "", .serialized_xml = start_tag });
        }
    }
    // Only two shell attributes need constant-size sorting. First-p t bodies
    // and later-p subtrees were collected once in source order.
    std.mem.sort(writer.Change, changes.items, {}, less);
    if (fresh != null) {
        var ordered: std.ArrayList(writer.Change) = .empty;
        var attribute: usize = 0;
        for (cell.blank_spans) |span| {
            while (attribute < changes.items.len and changes.items[attribute].start < span.start) : (attribute += 1)
                try ordered.append(a, changes.items[attribute]);
            try ordered.append(a, .{ .start = span.start, .end = span.end, .text = "", .serialized_xml = "" });
        }
        try ordered.appendSlice(a, changes.items[attribute..]);
        return fragment(a, t, cell.node, ordered.items, limit, true);
    }
    return fragment(a, t, cell.node, changes.items, limit, true);
}
/// Source borrowed; caller owns successful bytes. Arena isolates all preparation
/// allocations; validation completes before the final owned copy is returned.
pub fn prepare(allocator: std.mem.Allocator, source: []const u8, request: Request) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(allocator);
    defer arena.deinit();
    const a = arena.allocator();
    var t = try @import("section_tree.zig").parse(a, source, 0, 0, .{ .max_xml_bytes = request.max_bytes });
    const table = try select(&t, request.target);
    try @import("field_free_section.zig").validate(a, &t, request.max_bytes);
    if (t.elements[table].name.local.encoding != .utf8) return error.UnsupportedEditEncoding;
    const rows = request.expected_rows;
    const cols = request.expected_columns;

    const row_edit = switch (request.command) {
        .insert_row, .delete_row => true,
        else => false,
    };
    const g = if (row_edit) try inspectForGridEdit(a, &t, table, rows, cols, request.max_cells) else try inspectForColumnEdit(a, &t, table, rows, cols, request.max_cells);
    const insertion = switch (request.command) {
        .insert_row, .insert_column => true,
        else => false,
    };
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
    if (merged) for (t.elements, 0..) |e, i| {
        if (e.start_tag.start > t.elements[table].start_tag.start and e.end <= t.elements[table].end) try rejectLocalNamespaces(a, &t, i);
    };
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
    const retained = try a.alloc(bool, g.cells.len);
    @memset(retained, false);
    for (plan.cells) |output| {
        if (!output.fresh) retained[output.source] = true;
        if (output.fresh or output.cell.width != g.cells[output.source].width or output.cell.height != g.cells[output.source].height) _ = try inspectParagraphs(a, &t, g.cells[output.source].list, false, true, false);
    }
    for (g.cells, retained) |cell, survives| if (!survives) {
        _ = try inspectParagraphs(a, &t, cell.list, false, true, false);
    };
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
    std.mem.sort(writer.Change, changes.items[0..2], {}, less);
    var ordered: std.ArrayList(writer.Change) = .empty;
    var attribute: usize = 0;
    for (changes.items[2..]) |row| {
        while (attribute < 2 and changes.items[attribute].start < row.start) : (attribute += 1) try ordered.append(a, changes.items[attribute]);
        try ordered.append(a, row);
    }
    while (attribute < 2) : (attribute += 1) try ordered.append(a, changes.items[attribute]);
    const result = try writer.write(a, source, ordered.items, request.max_bytes);
    var check = try @import("section_tree.zig").parse(a, result, 0, 0, .{ .max_xml_bytes = request.max_bytes });
    if (row_edit) {
        _ = try inspectForGridEdit(a, &check, table, plan.rows, plan.columns, request.max_cells);
    } else {
        _ = try inspectForColumnEdit(a, &check, table, plan.rows, plan.columns, request.max_cells);
    }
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

/// One paragraph without text or objects. The list was already inspected with the
/// merge profile, so its runs hold only text and retained pictures.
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

fn appendMergeText(a: std.mem.Allocator, content: *std.ArrayList(u8), bytes: []const u8, limit: usize) !void {
    if (bytes.len > limit -| content.items.len) return error.LimitExceeded;
    try content.appendSlice(a, bytes);
}

/// On a row with no cells spanning rows, replacing selected height constraints
/// with their maximum preserves that row's existing stored maximum exactly.
fn horizontalMergeHeight(grid: Grid, selected: []const Cell) !u32 {
    if (grid.height == 0) return error.UnsupportedSourceTableGeometry;
    const row = selected[0].row;
    for (grid.cells) |cell| {
        if (cell.row <= row and row - cell.row < cell.row_span and cell.row_span != 1)
            return error.UnsupportedSourceTableGeometry;
    }
    var height: u32 = 0;
    for (selected) |cell| height = @max(height, cell.height);
    return height;
}

/// Single-row cells establish minimum heights before the layout applies a
/// multi-row cell. Keep a surviving constraint for each original row maximum;
/// the merged cell can then span their sum without moving any row boundary.
fn verticalMergeHeight(a: std.mem.Allocator, grid: Grid, rect: Rectangle) !u32 {
    const Row = struct { before: u32 = 0, after: u32 = 0 };
    const rows = try a.alloc(Row, rect.bottom - rect.top);
    @memset(rows, .{});
    for (grid.cells) |cell| {
        if (cell.row >= rect.bottom or cell.row + cell.row_span <= rect.top) continue;
        if (cell.row_span != 1) return error.UnsupportedSourceTableGeometry;
        const row = &rows[cell.row - rect.top];
        row.before = @max(row.before, cell.height);
        if (cell.column < rect.left or cell.column >= rect.right)
            row.after = @max(row.after, cell.height);
    }
    var extent: u32 = 0;
    for (rows) |row| {
        if (row.before == 0 or row.before != row.after) return error.UnsupportedSourceTableGeometry;
        extent = std.math.add(u32, extent, row.before) catch return error.UnsupportedSourceTableGeometry;
    }
    if (extent > grid.height) return error.UnsupportedSourceTableGeometry;
    return extent;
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
    try @import("field_free_section.zig").validate(a, &tree, request.max_bytes);
    if (tree.elements[table].name.local.encoding != .utf8) return error.UnsupportedEditEncoding;
    const grid = try inspect(a, &tree, table, rows, cols, request.max_cells, .merge);
    try validateSpanGrid(a, &tree, table, rows, cols, grid.cells.len, request.max_cells);
    // Merge moves existing paragraphs by source span. It neither invents IDs
    // nor resolves paragraph ownership through that optional attribute.
    for (tree.elements, 0..) |_, index| {
        if (!fields.childIs(&tree, index, "p")) continue;
        _ = try fields.optionalUnsigned(a, &tree, index, "id", 4096);
    }
    const selected = try a.alloc(Cell, @as(usize, rect.bottom - rect.top) * (rect.right - rect.left));
    var count: usize = 0;
    for (grid.cells) |cell| {
        if (cell.row < rect.top or cell.row >= rect.bottom or cell.column < rect.left or cell.column >= rect.right) continue;
        if (cell.row_span != 1 or cell.column_span != 1 or count >= selected.len) return error.MergedSourceTable;
        selected[count] = cell;
        count += 1;
    }
    // An existing span entering from outside would leave a selected anchor absent.
    if (count != selected.len) return error.MergedSourceTable;
    const anchor = selected[0];
    for (selected) |cell| try @import("source_grid_retained_picture.zig").validateMergeList(a, &tree, cell.list);
    const geometry = @import("source_table_grid_axis.zig");
    const x = try geometry.axis(a, grid.cells, cols, grid.width, true, null);
    const width = x[rect.right] - x[rect.left];
    const height = height: {
        const y = geometry.axis(a, grid.cells, rows, grid.height, false, null) catch |err| switch (err) {
            error.UnsupportedSourceTableGeometry, error.UnsupportedSourceTableSplitGeometry => {
                break :height if (rect.bottom - rect.top == 1)
                    try horizontalMergeHeight(grid, selected)
                else
                    try verticalMergeHeight(a, grid, rect);
            },
            else => return err,
        };
        break :height y[rect.bottom] - y[rect.top];
    };

    const cache = @import("source_grid_line_cache.zig");
    var content: std.ArrayList(u8) = .empty;
    var changes: std.ArrayList(writer.Change) = .empty;
    var donor_caches: std.ArrayList(writer.Change) = .empty;
    for (selected[1..]) |donor| {
        const node = tree.elements[donor.node];
        try changes.append(a, .{ .start = node.start_tag.start, .end = node.end, .text = "", .serialized_xml = "" });
        // An empty cell leaves nothing behind.
        if (isEmptyCell(&tree, donor.list)) continue;
        const list = tree.elements[donor.list];
        const end = list.end_tag orelse return error.UnsupportedSourceTableStructure;
        donor_caches.clearRetainingCapacity();
        try cache.appendValidatedListRemovals(a, &tree, donor.list, &donor_caches);
        var cursor = list.start_tag.end;
        for (donor_caches.items) |removal| {
            try appendMergeText(a, &content, source[cursor..removal.start], request.max_bytes);
            cursor = removal.end;
        }
        try appendMergeText(a, &content, source[cursor..end.start], request.max_bytes);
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
    const removed = @as(usize, rect.bottom - rect.top) * (rect.right - rect.left) - 1;
    if (report.rows != rows or report.cells != grid.cells.len - removed or report.uncovered_slots != 0 or
        report.overlaps != 0 or report.outside_grid != 0 or report.row_count_mismatch != 0 or
        report.row_address_mismatch != 0) return error.InvalidSourceTableMergeResult;
    return allocator.dupe(u8, result);
}
