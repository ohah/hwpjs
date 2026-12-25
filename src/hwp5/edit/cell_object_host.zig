//! One paragraph of an original table cell that owns or receives an inline object.
//! LIST_HEADER and its paragraphs are siblings of TABLE, so membership needs all
//! LISTs of the table. The edit changes only this paragraph. The position,
//! margins, caption and zones of the table and the content of its other cells
//! stay as they are, so they are not restricted here.
const std = @import("std");
const body = @import("../body/reader.zig");
const Tree = @import("../body/tree.zig").Tree;
const rules = @import("../body/control_rules.zig");
const lists = @import("../body/list_groups.zig");
const model = @import("../../model/document.zig");
const Links = @import("../body/control_links.zig").Links;
const Link = @import("../body/control_links.zig").Link;
const Header = body.Header;
const Lines = @import("../../image/cell_picture_lines.zig").Lines;
pub const Box = @import("equation_create_request.zig").Box;
const unsupported = error.UnsupportedPictureInsertionHost;
const mismatch = error.SourceBindingMismatch;
const invalid = error.PictureInsertionVerificationFailed;

pub const Cell = struct { group: lists.Group, value: body.Cell, attributes: u32 };
pub const Host = struct {
    control: usize,
    table_node: usize,
    slots: usize,
    cell: Cell,
    /// Space between the left and right cell margins. The stored height is only
    /// a minimum: a row grows with its content.
    width: u32,
};

/// A caption or another control can stand before TABLE.
pub fn tableNode(tree: Tree, control: usize) ?usize {
    if (control >= tree.nodes.len) return null;
    const owner = tree.nodes[control];
    if (owner.record.value != .control_header or owner.record.value.control_header.id != rules.table_id) return null;
    var child = control + 1;
    while (child < owner.subtree_end) : (child = tree.nodes[child].subtree_end) if (tree.nodes[child].record.value == .table) return child;
    return null;
}

/// Every cell of the table with its paragraphs. Two cells cannot share an address.
pub fn cells(scratch: std.mem.Allocator, tree: Tree, groups: []const lists.Group, control: usize) ![]const Cell {
    const table_node = tableNode(tree, control) orelse return unsupported;
    const table = tree.nodes[table_node].record.value.table;
    const slots = @as(usize, table.row_count) * table.column_count;
    if (slots == 0) return unsupported;
    if (slots > @import("../../model/cell_edit_budget.zig").max_cells) return error.LimitExceeded;
    const covered = try scratch.alloc(bool, slots);
    @memset(covered, false);
    var out: std.ArrayList(Cell) = .empty;
    for (groups) |group| {
        if (group.parent_node != control or group.header_node < table_node) continue;
        const list = tree.nodes[group.header_node].record.value.list_header;
        if (group.memo != null or group.intervening_records != 0 or group.paragraph_count == 0 or list.signedCount() <= 0) return unsupported;
        const view = try list.view(.observed8);
        const value = try body.Cell.parse(view.extra);
        if (value.row_span == 0 or value.column_span == 0 or value.row >= table.row_count or value.column >= table.column_count or
            value.row_span > table.row_count - value.row or value.column_span > table.column_count - value.column) return unsupported;
        for (value.row..@as(usize, value.row) + value.row_span) |row| for (value.column..@as(usize, value.column) + value.column_span) |column| {
            const slot = row * table.column_count + column;
            if (covered[slot]) return unsupported;
            covered[slot] = true;
        };
        try out.append(scratch, .{ .group = group, .value = value, .attributes = view.attributes });
    }
    return out.items;
}

pub fn find(a: std.mem.Allocator, tree: Tree, member: usize) !Host {
    return findCell(a, tree, member, false);
}

/// The text of a box, a header, a footer, a note or a caption takes inline objects
/// too, and so does a table that stands in such text.
pub fn findText(a: std.mem.Allocator, tree: Tree, member: usize) !Host {
    if (member >= tree.nodes.len or tree.nodes[member].record.value != .header) return mismatch;
    const control = tree.nodes[member].parent orelse return unsupported;
    // A caption stands before TABLE.
    if (tableNode(tree, control)) |table| if (member > table) return findCell(a, tree, member, true);
    const caption = captioned(tree, control);
    if (!caption and !ownsText(tree, control)) return unsupported;
    try requireOwners(tree, control);
    var groups = try lists.Groups.build(a, tree);
    defer groups.deinit(a);
    for (groups.items) |group| {
        if (group.parent_node != control or member < group.begin or member >= group.end) continue;
        const list = tree.nodes[group.header_node].record.value.list_header;
        if (group.memo != null or group.paragraph_count == 0 or list.signedCount() <= 0) return unsupported;
        // The outline of a box follows its text.
        var text = group;
        text.end = group.begin;
        for (0..group.paragraph_count) |_| {
            if (text.end >= group.end or tree.nodes[text.end].record.value != .header) return unsupported;
            text.end = tree.nodes[text.end].subtree_end;
        }
        if (group.intervening_records != 0 and !caption and tree.nodes[control].record.value == .control_header) return unsupported;
        return .{
            .control = control,
            // No record of a table belongs to this owner.
            .table_node = tree.nodes.len,
            .slots = 1,
            .cell = .{ .group = text, .value = std.mem.zeroes(body.Cell), .attributes = 0 },
            // Such text clips or overflows an object that is wider than its frame.
            .width = std.math.maxInt(u32),
        };
    }
    return unsupported;
}

/// A box keeps its text below its shape. Areas and notes keep it below their control.
fn ownsText(tree: Tree, node: usize) bool {
    if (node >= tree.nodes.len) return false;
    if (tree.nodes[node].record.framing.tag == @import("../body/shape_component.zig").tag) return true;
    if (tree.nodes[node].record.value != .control_header) return false;
    const id = tree.nodes[node].record.value.control_header.id;
    return id == rules.id("fn  ") or id == rules.id("en  ") or id == rules.id("head") or id == rules.id("foot");
}

/// The text of these controls themselves is their caption. The text of a box
/// belongs to its shape.
fn captioned(tree: Tree, node: usize) bool {
    if (node >= tree.nodes.len or tree.nodes[node].record.value != .control_header) return false;
    const id = tree.nodes[node].record.value.control_header.id;
    return id == rules.table_id or id == rules.drawing_id or id == rules.equation_id;
}

/// The paragraph that the owner of a list stands in.
fn hostParagraph(tree: Tree, owner: usize) ?usize {
    var node = tree.nodes[owner].parent;
    while (node) |index| : (node = tree.nodes[index].parent) if (tree.nodes[index].record.value == .header) return index;
    return null;
}

/// Every list up to the body text belongs to a table cell or to text of its own.
fn requireOwners(tree: Tree, first: usize) !void {
    var control = first;
    var depth: usize = 0;
    while (true) : (depth += 1) {
        if (depth == 64) return error.LimitExceeded;
        if (!captioned(tree, control) and !ownsText(tree, control)) return unsupported;
        const host = hostParagraph(tree, control) orelse return unsupported;
        control = tree.nodes[host].parent orelse return;
    }
}

fn findCell(a: std.mem.Allocator, tree: Tree, member: usize, in_text: bool) !Host {
    if (member >= tree.nodes.len or tree.nodes[member].record.value != .header) return mismatch;
    const control = tree.nodes[member].parent orelse return unsupported;
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    const groups = try lists.Groups.build(scratch, tree);
    const list = try cells(scratch, tree, groups.items, control);
    try if (in_text) requireOwners(tree, control) else requireBody(tree, control);
    const table_node = tableNode(tree, control).?;
    const table = tree.nodes[table_node].record.value.table;
    for (list) |cell| {
        if (member < cell.group.begin or member >= cell.group.end) continue;
        if (body.CellAttributes.fromList(try tree.nodes[cell.group.header_node].record.value.list_header.view(.observed8)).isProtected()) return unsupported;
        return .{
            .control = control,
            .table_node = table_node,
            .slots = @as(usize, table.row_count) * table.column_count,
            .cell = cell,
            .width = innerWidth(table, cell.attributes, cell.value, cell.value.width) orelse return unsupported,
        };
    }
    // The paragraph belongs to the caption.
    return unsupported;
}

/// Only tables lead from the cell to the body text.
fn requireBody(tree: Tree, table: usize) !void {
    var control = table;
    var depth: usize = 0;
    while (true) : (depth += 1) {
        if (depth == 64) return error.LimitExceeded;
        if (tableNode(tree, control) == null) return unsupported;
        const host = tree.nodes[control].parent orelse return unsupported;
        control = tree.nodes[host].parent orelse return;
    }
}

/// Lines between forced breaks. `selected` is the line of `unit` in `member`.
fn objectLines(tree: Tree, group: lists.Group, member: ?usize, unit: u32) !Lines {
    var lines: Lines = .{};
    var paragraph = group.begin;
    while (paragraph < group.end) : (paragraph = tree.nodes[paragraph].subtree_end) {
        var target = paragraph == member;
        const parts = try @import("../body/paragraph_children.zig").collect(tree, paragraph);
        const text = if (parts.text_node) |node| tree.nodes[node].record.framing.payload else &.{};
        var direct = paragraph + 1;
        var tokens = try body.text.Iterator.init(text);
        while (try tokens.next()) |token| {
            if (token.value != .control) continue;
            const control = token.value.control;
            if (control.code == 10) {
                const here = target and unit <= token.start_unit;
                try lines.finish(here);
                if (here) target = false;
                continue;
            }
            if (control.kind != .extended) continue;
            while (direct < tree.nodes[paragraph].subtree_end and tree.nodes[direct].record.value != .control_header) direct = tree.nodes[direct].subtree_end;
            if (direct == tree.nodes[paragraph].subtree_end) return mismatch;
            if (control.code == 11) {
                const object = try body.object_common.parseControl(tree.nodes[direct].record.value.control_header);
                // Only an object that stands in the text uses this line.
                if (object.flags & 1 != 0) try lines.add(object.width, object.height);
            }
            direct = tree.nodes[direct].subtree_end;
        }
        try lines.finish(target);
    }
    return lines;
}

/// The new object must fit in the width of the cell together with the objects
/// that stand on its line. Text can still wrap and the row can still grow.
pub fn requireSpace(tree: Tree, host: Host, member: usize, unit: u32, box: Box) !void {
    const lines = try objectLines(tree, host.cell.group, member, unit);
    const line = lines.selected orelse return mismatch;
    _ = std.math.add(u32, lines.others.height, @max(box.height, line.height)) catch return error.InvalidPictureInsertionSize;
    if (line.width > host.width or box.width > host.width - line.width) return error.InvalidPictureInsertionSize;
}

/// The objects of a cell still fit after a table edit changes its width.
pub fn requireWidth(tree: Tree, table: body.Table, layout: body.list_header.Layout, group: lists.Group, width: u32) !void {
    const lines = objectLines(tree, group, null, 0) catch return error.UnsupportedSourceTableGrid;
    if (lines.others.width == 0) return;
    const view = try tree.nodes[group.header_node].record.value.list_header.view(layout);
    const cell = try body.Cell.parse(view.extra);
    const inner = innerWidth(table, view.attributes, cell, width) orelse return error.UnsupportedSourceTableGrid;
    if (lines.others.width > inner) return error.UnsupportedSourceTableGrid;
}

fn innerWidth(table: body.Table, attributes: u32, cell: body.Cell, width: u32) ?u32 {
    const padding = @import("../../model/original_cell_insets.zig").effective(
        @import("cell_insets_plan.zig").sourceInsets(attributes, cell.margins, table.margins),
        .{ .width = width, .height = std.math.maxInt(u32) },
    ) catch return null;
    return width - padding[0] - padding[1];
}

/// An object that is already in the cell still fits with its current size.
pub fn requireObject(a: std.mem.Allocator, tree: Tree, member: usize, control: usize) !void {
    var links = try Links.build(a, tree);
    defer links.deinit(a);
    for (links.items) |link| if (link.control_node == control and link.paragraph_node == member)
        return requireSpace(tree, try findText(a, tree, member), member, @intCast(link.start_unit), .{ .width = 0, .height = 0 });
    return mismatch;
}

/// The live paragraph has the text of its physical record.
pub fn requireText(a: std.mem.Allocator, tree: Tree, member: usize, expected: model.Paragraph) !void {
    if (try expected.originalNode() != member or (if (expected.parent_node) |node| @as(?usize, node) else null) != tree.nodes[member].parent or
        expected.instance_id != tree.nodes[member].record.value.header.instance_id) return mismatch;
    const text = try @import("plain_text_content.zig").textBytes(a, expected);
    defer a.free(text);
    if (!std.mem.eql(u8, text, try textOf(tree, member))) return mismatch;
}

/// Hangul omits the text record of an empty paragraph.
pub fn textOf(tree: Tree, member: usize) ![]const u8 {
    const parts = try @import("../body/paragraph_children.zig").collect(tree, member);
    if (parts.text_node) |node| return tree.nodes[node].record.framing.payload;
    if (tree.nodes[member].record.value.header.characterUnits() > 1) return mismatch;
    return &.{};
}

/// `full` is `plain` with one inline control. Only the header, text, character
/// runs and derived lines of its paragraph can differ. All other records keep
/// their bytes and order.
pub fn verifySplice(plain: Tree, full: Tree, links: []const Link, member: usize, control: usize, count: usize, unit: u32, marker: ?[16]u8) !void {
    if (member >= plain.nodes.len or control <= member or control >= full.nodes.len or full.nodes[control].parent != member or
        full.nodes[control].subtree_end != control + count) return invalid;
    var found = false;
    for (links) |link| {
        if (link.control_node != control) continue;
        if (found or link.paragraph_node != member or link.start_unit != unit or link.identity != .exact or link.code != 11) return invalid;
        found = true;
    }
    if (!found) return invalid;
    var left: usize = 0;
    var right: usize = 0;
    while (true) {
        if (right == control) right += count;
        if (left < plain.nodes.len and rewritten(plain, left, member)) {
            left += 1;
            continue;
        }
        if (right < full.nodes.len and rewritten(full, right, member)) {
            right += 1;
            continue;
        }
        if (left == plain.nodes.len or right == full.nodes.len) break;
        const old = plain.nodes[left].record.framing;
        const new = full.nodes[right].record.framing;
        if (left == member) {
            if (right != member or old.level != new.level) return invalid;
        } else if (!std.mem.eql(u8, old.raw, new.raw)) return invalid;
        left += 1;
        right += 1;
    }
    if (left != plain.nodes.len or right != full.nodes.len) return invalid;
    const before = plain.nodes[member].record;
    const after = full.nodes[member].record;
    if (before.value != .header or after.value != .header or before.framing.payload.len != after.framing.payload.len) return invalid;
    if (after.value.header.control_mask != before.value.header.control_mask | (1 << 11) or
        before.value.header.countHighBit() != after.value.header.countHighBit()) return invalid;
    for (before.framing.payload, after.framing.payload, 0..) |old, new, i| {
        const derived = i < Header.control_mask_offset + 4 or (i >= Header.char_shape_count_offset and i < Header.line_segment_count_offset + 2);
        if (!derived and old != new) return invalid;
    }
    const short = try textOf(plain, member);
    const text = if (short.len == 0) &[_]u8{ 13, 0 } else short;
    const long = try textOf(full, member);
    const at = @as(usize, unit) * 2;
    if (at > text.len or long.len != text.len + 16 or !std.mem.eql(u8, text[0..at], long[0..at]) or !std.mem.eql(u8, text[at..], long[at + 16 ..])) return invalid;
    if (marker) |bytes| if (!std.mem.eql(u8, &bytes, long[at..][0..16])) return invalid;
    if (after.value.header.characterUnits() != long.len / 2) return invalid;
    try sameShapes(plain, full, member, unit, text.len / 2);
}

/// Every character keeps its shape on both sides of the control.
fn sameShapes(plain: Tree, full: Tree, member: usize, unit: usize, units: usize) !void {
    const left = (try @import("../body/paragraph_children.zig").collect(plain, member)).metadata.runs orelse return invalid;
    const right = (try @import("../body/paragraph_children.zig").collect(full, member)).metadata.runs orelse return invalid;
    if (left.count() == 0 or right.count() == 0 or left.get(0).?.start != 0 or right.get(0).?.start != 0) return invalid;
    var l: usize = 0;
    var r: usize = 0;
    for (0..units) |at| {
        const moved = if (at < unit) at else at + 8;
        while (l + 1 < left.count() and left.get(l + 1).?.start <= at) l += 1;
        while (r + 1 < right.count() and right.get(r + 1).?.start <= moved) r += 1;
        if (left.get(l).?.char_shape_id != right.get(r).?.char_shape_id) return invalid;
    }
}

fn rewritten(tree: Tree, node: usize, member: usize) bool {
    if (tree.nodes[node].parent != member) return false;
    return switch (tree.nodes[node].record.value) {
        .text, .char_runs, .line_segments => true,
        else => tree.nodes[node].record.framing.tag == 70,
    };
}

/// A deletion needs the live paragraph, its cell and every paragraph around the
/// table to be free of protected fields.
pub fn requireMember(a: std.mem.Allocator, tree: Tree, part: model.Section, member: usize, protected: []const bool) !Host {
    if (part.table_cell_sizes) |sizes| if (sizes.len != 0) return unsupported;
    const host = try findText(a, tree, member);
    var owners = try @import("current_paragraph_sources.zig").build(a, part.paragraphs);
    defer owners.deinit(a);
    const index = owners.get(@intCast(member)) orelse return unsupported;
    try requireText(a, tree, member, part.paragraphs[index]);
    var node = member;
    while (true) {
        const row = owners.get(@intCast(node)) orelse return unsupported;
        if (row >= protected.len or protected[row]) return error.UnsupportedPictureProtectedHost;
        const control = tree.nodes[node].parent orelse return host;
        node = hostParagraph(tree, control) orelse return unsupported;
    }
}
