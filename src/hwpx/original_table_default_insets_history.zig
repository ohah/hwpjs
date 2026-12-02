//! Bounded table-owned inner margins. Cell overrides and outer margins are separate owners.
const std = @import("std");
const editor = @import("editor_session.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const model = @import("../model/original_table_default_insets.zig");
const epoch = @import("../model/history_mutation_epoch.zig");
const owner_path = @import("source_table_grid_owner_path.zig");
const writer = @import("xml_source_writer.zig");

pub const Observation = struct {
    section: usize,
    paragraph: usize,
    tableNode: usize,
    rows: u32,
    columns: u32,
    margins: model.Margins,
    readOnly: bool,
    historyRevision: u32,
    ticket: epoch.Ticket,
    source_sha256: [32]u8,
    inheritance_sha256: [32]u8,
};
pub const Request = struct { before: Observation, value: model.Patch };

const Table = struct {
    id: u32,
    margin_node: usize,
    rows: u32,
    columns: u32,
    margins: model.Margins,
    locked: bool,
};

fn uniqueId(a: std.mem.Allocator, tree: *const Tree, table: usize) !u32 {
    const id = (try fields.optionalUnsigned(a, tree, table, "id", 4096)) orelse return error.UnsupportedOriginalTableInsets;
    var count: usize = 0;
    for (tree.elements, 0..) |_, node| {
        if (!fields.childIs(tree, node, "tbl")) continue;
        if ((try fields.optionalUnsigned(a, tree, node, "id", 4096)) == id) count += 1;
    }
    if (count != 1) return error.AmbiguousOriginalTableInsets;
    return id;
}

fn tableInfo(a: std.mem.Allocator, tree: *const Tree, table: usize) !Table {
    if (table >= tree.elements.len or !fields.childIs(tree, table, "tbl")) return error.UnsupportedOriginalTableInsets;
    const run = tree.elements[table].parent orelse return error.UnsupportedOriginalTableInsets;
    const paragraph = tree.elements[run].parent orelse return error.UnsupportedOriginalTableInsets;
    if (!fields.childIs(tree, run, "run") or !fields.childIs(tree, paragraph, "p") or
        tree.elements[paragraph].parent != 0) return error.UnsupportedOriginalTableInsets;
    const dimensions = try fields.optionalUnsignedPair(a, tree, table, .{ "rowCnt", "colCnt" }, 4096);
    const rows = dimensions[0] orelse return error.UnsupportedOriginalTableInsets;
    const columns = dimensions[1] orelse return error.UnsupportedOriginalTableInsets;
    if (rows == 0 or columns == 0 or @as(u64, rows) * columns > 4096) return error.UnsupportedOriginalTableInsets;
    var missing: usize = 0;
    var duplicate: usize = 0;
    const margin = fields.uniqueChild(tree, table, "inMargin", &missing, &duplicate) orelse return error.UnsupportedOriginalTableInsets;
    if (duplicate != 0 or tree.elements[margin].first_child != null or
        !@import("element_whitespace_gaps.zig").empty(tree, margin)) return error.UnsupportedOriginalTableInsets;
    var values: model.Margins = undefined;
    for (fields.margin_names, &values) |name, *value| {
        const raw = (try tree.attributeValue(a, margin, "", name)) orelse return error.UnsupportedOriginalTableInsets;
        const margin_value = try fields.margin(a, raw, 4096);
        if (margin_value < 0 or margin_value > std.math.maxInt(i16)) return error.UnsupportedOriginalTableInsets;
        value.* = @intCast(margin_value);
    }
    const lock = (try tree.attributeValue(a, table, "", "lock")) orelse return error.UnsupportedOriginalTableInsets;
    return .{
        .id = try uniqueId(a, tree, table),
        .margin_node = margin,
        .rows = rows,
        .columns = columns,
        .margins = values,
        .locked = try fields.boolean(a, lock, 4096),
    };
}

fn checkFrame(margins: model.Margins, next: model.Margins, cell: @import("table_display_cell.zig").Cell) !void {
    const frame: @import("../model/original_cell_insets.zig").Frame = .{
        .width = cell.width orelse return error.UnsupportedOriginalTableInsets,
        .height = cell.height orelse return error.UnsupportedOriginalTableInsets,
    };
    const geometry = @import("../model/original_cell_insets.zig");
    try geometry.validateFrame(frame, margins);
    try geometry.validateFrame(frame, next);
}

const Membership = struct {
    inherited: std.AutoHashMap(usize, void),
    protected: bool,
    inheritance_sha256: [32]u8 = undefined,
};

fn membership(a: std.mem.Allocator, tree: *const Tree, table_node: usize, table: Table, next: model.Margins) !Membership {
    var result: Membership = .{ .inherited = .init(a), .protected = table.locked };
    errdefer result.inherited.deinit();
    var inheritance = std.crypto.hash.sha2.Sha256.init(.{});
    var row_index: u32 = 0;
    var child = tree.elements[table_node].first_child;
    while (child) |row| : (child = tree.elements[row].next_sibling) {
        if (!fields.childIs(tree, row, "tr")) continue;
        if (row_index >= table.rows) return error.UnsupportedOriginalTableInsets;
        var column_index: u32 = 0;
        var cell_node = tree.elements[row].first_child;
        while (cell_node) |node| : (cell_node = tree.elements[node].next_sibling) {
            if (!fields.childIs(tree, node, "tc") or column_index >= table.columns) return error.UnsupportedOriginalTableInsets;
            const cell = try @import("table_display_cell.zig").read(a, tree, node);
            if (cell.row != row_index or cell.column != column_index or cell.row_span != 1 or cell.column_span != 1)
                return error.UnsupportedOriginalTableInsets;
            const list = cell.sub_list orelse return error.UnsupportedOriginalTableInsets;
            const margins = try @import("table_cell_margin_values.zig").read(a, tree, node);
            const custom = margins.has_margin orelse return error.UnsupportedOriginalTableInsets;
            inheritance.update(&.{@intFromBool(custom)});
            if (!custom) {
                const protected = (try tree.attributeValue(a, node, "", "protect")) orelse return error.UnsupportedOriginalTableInsets;
                if (try fields.boolean(a, protected, 4096)) result.protected = true;
                try checkFrame(table.margins, next, cell);
                try result.inherited.put(list, {});
            }
            column_index += 1;
        }
        if (column_index != table.columns) return error.UnsupportedOriginalTableInsets;
        row_index += 1;
    }
    if (row_index != table.rows) return error.UnsupportedOriginalTableInsets;
    inheritance.final(&result.inheritance_sha256);
    return result;
}

const Live = struct { observation: Observation, next: model.Margins };
fn inspectLive(a: std.mem.Allocator, session: *const editor.Session, section: usize, paragraph: usize, ticket: epoch.Ticket, revision: u32, value: ?model.Patch) !Live {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    for (session.sections) |part| if (part.created_tables.entries.items.len != 0) return error.UnsupportedInsertPendingTable;
    const tree = &session.sections[section].tree;
    const bindings = try @import("table_display_bindings.zig").read(a, session, section);
    defer a.free(bindings);
    var selected: ?usize = null;
    for (bindings) |binding| {
        if (binding.paragraph != paragraph) continue;
        if (selected != null) return error.AmbiguousOriginalTableInsets;
        selected = binding.owner.table_node;
    }
    const table_node = selected orelse return error.UnsupportedOriginalTableInsets;
    const table = try tableInfo(a, tree, table_node);
    const next = if (value) |patch| try model.merge(table.margins, patch) else table.margins;
    // The saved candidate repeats physical frame checks after pending cell sizes
    // are materialized. Use current display frames in this admission as well.
    var members = try membership(a, tree, table_node, table, table.margins);
    defer members.inherited.deinit();
    var observed = std.AutoHashMap(usize, void).init(a);
    defer observed.deinit();
    for (bindings) |binding| {
        if (binding.owner.table_node != table_node or !members.inherited.contains(binding.owner.list_node)) continue;
        try observed.put(binding.owner.list_node, {});
        try checkFrame(table.margins, next, binding.owner.cell);
        const positions = @import("field_source_outside_positions.zig").prepareAction(session, section, binding.paragraph, 0, 0, .whole_anchored) catch |err| switch (err) {
            error.ProtectedFieldRange => {
                members.protected = true;
                continue;
            },
            else => return err,
        };
        if (positions) |owned| session.allocator.free(owned);
    }
    if (observed.count() != members.inherited.count()) return error.UnsupportedOriginalTableInsets;
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(tree.source, &digest, .{});
    return .{ .observation = .{
        .section = section,
        .paragraph = paragraph,
        .tableNode = table_node,
        .rows = table.rows,
        .columns = table.columns,
        .margins = table.margins,
        .readOnly = members.protected,
        .historyRevision = revision,
        .ticket = ticket,
        .source_sha256 = digest,
        .inheritance_sha256 = members.inheritance_sha256,
    }, .next = next };
}

pub fn observe(a: std.mem.Allocator, session: *const editor.Session, section: usize, paragraph: usize, ticket: epoch.Ticket, revision: u32) !Observation {
    return (try inspectLive(a, session, section, paragraph, ticket, revision, null)).observation;
}

pub fn validate(a: std.mem.Allocator, session: *const editor.Session, request: Request, ticket: epoch.Ticket, revision: u32) !bool {
    const before = request.before;
    if (before.historyRevision != revision or !std.meta.eql(before.ticket, ticket)) return error.StaleOriginalTableInsets;
    const inspected = try inspectLive(a, session, before.section, before.paragraph, ticket, revision, request.value);
    if (!std.meta.eql(before, inspected.observation)) return error.StaleOriginalTableInsets;
    if (before.readOnly) return error.OriginalTableInsetsReadOnly;
    return !std.meta.eql(before.margins, inspected.next);
}

fn equal(a: std.mem.Allocator, raw: @import("../xml/attribute_value.zig").Value, value: u32) !bool {
    return try fields.margin(a, raw, 4096) == value;
}
fn serialize(a: std.mem.Allocator, quote: u8, value: u32) ![]u8 {
    return std.fmt.allocPrint(a, "{c}{d}{c}", .{ quote, value, quote });
}

pub fn prepare(a: std.mem.Allocator, live: *const editor.Session, bytes: []const u8, request: Request, ticket: epoch.Ticket, revision: u32) !?editor.Session {
    if (!try validate(a, live, request, ticket, revision)) return null;
    var saved = try editor.open(a, bytes, live.options);
    defer saved.deinit();
    const before = request.before;
    const original = &live.sections[before.section].tree;
    const old = try tableInfo(a, original, before.tableNode);
    if (before.section >= saved.sections.len) return error.SourceBindingMismatch;
    const part = &saved.sections[before.section];
    const tree = &part.tree;
    var target: ?usize = null;
    for (tree.elements, 0..) |_, node| {
        if (!fields.childIs(tree, node, "tbl")) continue;
        if ((try fields.optionalUnsigned(a, tree, node, "id", 4096)) != old.id) continue;
        if (target != null) return error.AmbiguousOriginalTableInsets;
        target = node;
    }
    const node = target orelse return error.SourceBindingMismatch;
    try owner_path.verify(original, before.tableNode, tree, node);
    const table = try tableInfo(a, tree, node);
    if (table.rows != before.rows or table.columns != before.columns or
        !std.meta.eql(table.margins, before.margins)) return error.SourceBindingMismatch;
    const next = try model.merge(table.margins, request.value);

    var members = try membership(a, tree, node, table, next);
    defer members.inherited.deinit();
    if (members.protected) return error.OriginalTableInsetsReadOnly;
    if (!std.meta.eql(members.inheritance_sha256, before.inheritance_sha256)) return error.SourceBindingMismatch;
    const limit = live.options.max_xml_bytes;
    const tag = try @import("xml_bound_attributes_write.zig").write(a, tree, table.margin_node, &fields.margin_names, u32, next, equal, serialize, limit);
    defer a.free(tag);
    var changes: std.ArrayList(writer.Change) = .empty;
    defer changes.deinit(a);
    const span = tree.elements[table.margin_node].start_tag;
    try changes.append(a, .{ .start = span.start, .end = span.end, .text = "", .start_tag = tag });
    var lists = members.inherited.keyIterator();
    while (lists.next()) |list_ptr| {
        const list = list_ptr.*;
        const cache = @import("source_grid_line_cache.zig");
        var paragraph = tree.elements[list].first_child;
        while (paragraph) |p| : (paragraph = tree.elements[p].next_sibling) {
            try owner_path.admitCacheParagraph(tree, p);
            try cache.validate(a, tree, p);
        }
        for (tree.elements[list + 1 ..]) |element| {
            if (element.start_tag.start >= tree.elements[list].end) break;
            if (element.is(@import("document_xml.zig").paragraph_uri, "tbl")) return error.UnsupportedOriginalTableInsets;
            if (fields.childIs(tree, element.parent orelse continue, "p") and
                tree.elements[element.parent.?].parent == list) continue;
            if (element.is(@import("document_xml.zig").paragraph_uri, "linesegarray"))
                return error.UnsupportedSourceLineCache;
        }
        try cache.appendValidatedListRemovals(a, tree, list, &changes);
    }
    std.mem.sort(writer.Change, changes.items, {}, struct {
        fn less(_: void, lhs: writer.Change, rhs: writer.Change) bool {
            return lhs.start < rhs.start;
        }
    }.less);
    const xml = try writer.write(a, tree.source, changes.items, limit);
    defer a.free(xml);
    const package = try @import("../zip/replace_writer.zig").write(a, bytes, &.{
        .{ .entry_index = part.entry_index, .bytes = xml },
    }, .{ .max_output_bytes = live.options.max_output_bytes });
    defer a.free(package);
    return try editor.open(a, package, live.options);
}
