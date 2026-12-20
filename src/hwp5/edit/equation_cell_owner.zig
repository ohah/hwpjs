//! A physical equation inside one observed inline source-table cell.
//! A LIST and its paragraphs are siblings under the table control. A display
//! address alone cannot prove this association or authorize a mutation.
const std = @import("std");
const Tree = @import("../body/tree.zig").Tree;
const Version = @import("../version.zig").Version;
const model = @import("../../model/document.zig");
const lists = @import("../body/list_groups.zig");
const query = @import("equation_sources.zig");
const rules = @import("../body/control_rules.zig");
const anchor = @import("../body/object_anchor_write.zig");
const grids = @import("source_table_plain_grid.zig");
const unsupported = error.UnsupportedEquationHost;
pub const Row = struct { node: u32, paragraph_node: u32, table_node: u32, list_node: u32 };

// Exact writer profile. Only the script and color are editable in place.
fn properties(tree: Tree, ctrl: usize) !@import("../body/object_common.zig").Properties {
    const control = tree.nodes[ctrl];
    if (control.record.value != .control_header or control.record.value.control_header.id != rules.equation_id or
        control.record.framing.payload.len != 46 or control.subtree_end != ctrl + 2) return unsupported;
    const leaf = tree.nodes[ctrl + 1];
    if (leaf.parent != ctrl or leaf.record.framing.tag != 88 or leaf.record.framing.level != 4) return unsupported;
    const o = try @import("../body/object_common.zig").parseControl(control.record.value.control_header);
    if (o.flags != 0x000a0315 or o.width == 0 or o.height == 0 or o.offset_x != 0 or o.offset_y != 0 or
        o.instance_id == 0 or o.z_order != 0 or o.prevent_page_break != 0 or !std.mem.allEqual(i16, &o.margins, 0) or
        o.description_utf16 == null or o.description_utf16.?.len != 0 or o.extra.len != 0) return unsupported;

    const value = try @import("../body/equation.zig").Properties.parse(leaf.record.framing.payload, .with_font);
    const profile = comptime @import("equation_create_profile.zig").tail(.observed_eq60_hyhwpEQ_zero_word);
    const label = comptime std.unicode.utf8ToUtf16LeStringLiteral(profile.version);
    const font = comptime std.unicode.utf8ToUtf16LeStringLiteral(profile.font);
    if (value.attributes != 0 or value.font_size == 0 or value.font_size > std.math.maxInt(i32) or value.color > 0xffffff or
        value.script.len == 0 or value.unknown != profile.observed_word or value.extra.len != 0 or
        !std.mem.eql(u8, value.version_info, std.mem.sliceAsBytes(label[0..label.len])) or
        !std.mem.eql(u8, value.font_name orelse return unsupported, std.mem.sliceAsBytes(font[0..font.len]))) return unsupported;
    var pos: usize = 0;
    while (try @import("../../text/scalars.zig").read(value.script, pos, .utf16le)) |scalar| pos = scalar.end;
    return o;
}

// Dedicated read policy. Plain split, merge and picture insertion never call this.
pub fn memberRuns(tree: Tree, p: usize, group: lists.Group) !usize {
    const host = tree.nodes[p];
    if (group.header_node + 1 != group.begin or p < group.begin or
        group.memo != null or host.parent != group.parent_node or host.subtree_end > group.end or
        host.subtree_end != p + 5 or host.record.framing.level != 2 or host.record.value != .header) return unsupported;
    const h = host.record.value.header;
    if (h.countHighBit() != (host.subtree_end == group.end) or (h.merge_tracking orelse 0) != 0 or
        h.range_tag_count != 0 or h.line_segment_count != 0 or h.extra.len != 0 or h.break_flags != 0) return unsupported;
    for (tree.nodes[p + 1 .. p + 4]) |child| if (child.parent != p or child.record.framing.level != 3) return unsupported;
    if (tree.nodes[p + 1].record.value != .text or tree.nodes[p + 2].record.value != .char_runs) return unsupported;
    _ = try properties(tree, p + 3);
    const raw = tree.nodes[p + 1].record.framing.payload;
    if (raw.len != @as(usize, h.characterUnits()) * 2) return unsupported;
    var parts = try @import("../body/text.zig").Iterator.init(raw);
    var seen: ?usize = null;
    var ended = false;
    var mask: u32 = 1 << 11;
    const marker = try anchor.create(rules.equation_id);
    while (try parts.next()) |part| {
        if (ended) return unsupported;
        switch (part.value) {
            .control => |c| switch (c.code) {
                10 => mask |= 1 << 10,
                13 => ended = true,
                11 => {
                    if (seen != null or !std.mem.eql(u8, part.raw, &marker)) return unsupported;
                    seen = part.start_unit;
                },
                else => return unsupported,
            },
            .text => |plain| {
                var at: usize = 0;
                while (try @import("../../text/scalars.zig").read(plain, at, .utf16le)) |c| at = c.end;
            },
        }
    }
    const at = seen orelse return unsupported;
    const runs = tree.nodes[p + 2].record.value.char_runs;
    if (!ended or h.control_mask != mask or runs.count() == 0 or runs.count() != h.char_shape_count) return unsupported;
    var prev: u32 = 0;
    for (0..runs.count()) |i| {
        const start = runs.get(i).?.start;
        if ((i == 0 and start != 0) or (i != 0 and start <= prev) or (start > at and start < at + 8) or start >= h.characterUnits()) return unsupported;
        try @import("plain_text_content.zig").boundary(raw, start);
        prev = start;
    }
    return p + 2;
}

fn tableGrid(scratch: std.mem.Allocator, tree: Tree, parent: usize, members: []const lists.Group) !grids.Inventory {
    const ctrl = tree.nodes[parent];
    const body = ctrl.parent orelse return unsupported;
    const root = tree.nodes[body];
    if (root.parent != null or root.record.value != .header or root.record.framing.level != 0 or ctrl.record.framing.level != 1 or
        root.record.value.header.line_segment_count != 0 or root.record.value.header.range_tag_count != 0 or
        parent + 1 >= ctrl.subtree_end or tree.nodes[parent + 1].record.framing.level != 2) return unsupported;
    const h = root.record.value.header;
    if (h.control_mask & (1 << 11) == 0 or (h.merge_tracking orelse 0) != 0 or h.extra.len != 0 or h.break_flags != 0 or tree.nodes[parent + 1].record.value != .table or tree.nodes[parent + 1].parent != parent) return unsupported;
    try @import("source_grid_line_cache.zig").validate(tree, body);
    const grid = try grids.equationGrid(scratch, tree, members, parent + 1);
    const common = grid.common;
    const table = grid.marker.record.value.table;
    if (table.flags != 1 or table.zones == null or common.flags != 0x6a2211 or common.instance_id == 0 or common.offset_x != 0 or common.offset_y != 0 or
        !common.prevent_page_break_present or common.prevent_page_break != 0 or common.extra.len != 0 or !std.mem.allEqual(i16, &common.margins, 0)) return unsupported;
    // Check every original physical member, not just the selected LIST.
    var next = parent + 2;
    for (grid.cells) |cell| {
        const list = tree.nodes[cell.group.header_node];
        const view = try list.record.value.list_header.view(.observed8);
        if (cell.group.header_node != next or cell.group.memo != null or list.record.framing.level != 2 or list.subtree_end != cell.header or
            view.unknown != 0 or view.attributes & ~@import("cell_insets_plan.zig").use_cell_mask != 0) return unsupported;
        next = cell.header;
        var has_equation = false;
        while (next < cell.group.end) {
            const member = tree.nodes[next];
            if (member.parent != parent or member.record.framing.level != 2 or member.record.value.header.countHighBit() != (member.subtree_end == cell.group.end)) return unsupported;
            if (member.record.value.header.control_mask & (1 << 11) != 0) {
                if (has_equation) return unsupported;
                has_equation = true;
            }
            next = member.subtree_end;
        }
    }
    if (next != ctrl.subtree_end) return unsupported;
    const geom = @import("source_table_cell_split_geometry.zig");
    const x = try geom.axis(scratch, grid.metadata, table.column_count, true);
    const y = try geom.axis(scratch, grid.metadata, table.row_count, false);
    if (x[table.column_count] != common.width or y[table.row_count] != common.height) return unsupported;
    return grid;
}

/// Call only after tableGrid established the paragraph boundaries and the
/// one-equation limit for each LIST. Its anchor may be in any member.
pub fn equationMember(tree: Tree, group: lists.Group) ?usize {
    var p = group.begin;
    while (p < group.end) : (p = tree.nodes[p].subtree_end) {
        if (tree.nodes[p].record.value.header.control_mask & (1 << 11) != 0) return p;
    }
    return null;
}

fn bind(a: std.mem.Allocator, tree: Tree, cell: @import("source_table_grid.zig").Cell, grid: grids.Inventory, site: query.Site, p: model.Paragraph) !Row {
    const member = equationMember(tree, cell.group) orelse return unsupported;
    const list = tree.nodes[cell.group.header_node];
    const insets = @import("cell_insets_plan.zig");
    const view = try list.record.value.list_header.view(.observed8);
    if (cell.value.row_span != 1 or cell.value.column_span != 1 or member != site.paragraph_node or site.control_node != member + 3 or
        site.equation_node != site.control_node + 1 or site.source_unit != site.current_unit or try p.originalNode() != member or
        (p.parent_node orelse return unsupported) != cell.group.parent_node or p.instance_id != tree.nodes[member].record.value.header.instance_id) return unsupported;
    const o = try properties(tree, site.control_node);
    const padding = try @import("../../model/original_cell_insets.zig").effective(insets.sourceInsets(view.attributes, cell.value.margins, grid.marker.record.value.table.margins), .{ .width = cell.value.width, .height = cell.value.height });
    if (o.width > cell.value.width - padding[0] - padding[1] or o.height > cell.value.height - padding[2] - padding[3]) return unsupported;
    const text = try @import("plain_text_content.zig").textBytes(a, p);
    defer a.free(text);
    if (!std.mem.eql(u8, text, tree.nodes[member + 1].record.framing.payload)) return unsupported;
    return .{ .node = @intCast(site.equation_node), .paragraph_node = @intCast(member), .table_node = @intCast(cell.group.parent_node + 1), .list_node = @intCast(cell.group.header_node) };
}

fn less(_: void, l: Row, r: Row) bool {
    return l.node < r.node;
}

// At most one inventory walk per physical table, regardless of site count.
pub fn rows(a: std.mem.Allocator, raw: []const u8, version: Version, part: model.Section) ![]Row {
    if (!@import("created_cell_insets_profile.zig").supportsVersion(version)) return a.alloc(Row, 0);
    if (part.table_cell_sizes) |sizes| if (sizes.len != 0) return a.alloc(Row, 0);
    const sites = try query.sites(a, raw, version, part.paragraphs, .{});
    defer a.free(sites);
    var by_para: std.AutoHashMapUnmanaged(usize, query.Site) = .empty;
    defer by_para.deinit(a);
    var parents: std.AutoHashMapUnmanaged(usize, void) = .empty;
    defer parents.deinit(a);
    for (sites) |site| {
        const parent = part.paragraphs[site.paragraph].parent_node orelse continue;
        try by_para.put(a, site.paragraph_node, site);
        try parents.put(a, parent, {});
    }
    if (by_para.count() == 0) return a.alloc(Row, 0);
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    // A structural edit can renumber an otherwise valid original cell. Do
    // not authorize a stale owner or a cached line in the same section.
    var pi: usize = 0;
    for (tree.nodes, 0..) |n, i| {
        if (n.record.value == .line_segments) return a.alloc(Row, 0);
        if (n.record.value != .header) continue;
        if (pi >= part.paragraphs.len) return a.alloc(Row, 0);
        const current = part.paragraphs[pi];
        if ((current.originalNode() catch return a.alloc(Row, 0)) != i or current.instance_id != n.record.value.header.instance_id or
            (if (current.parent_node) |node| @as(?usize, node) else null) != n.parent or n.record.value.header.line_segment_count != 0) return a.alloc(Row, 0);
        pi += 1;
    }
    if (pi != part.paragraphs.len) return a.alloc(Row, 0);
    var groups = try lists.Groups.build(a, tree);
    defer groups.deinit(a);
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    var exact: std.AutoHashMapUnmanaged(usize, void) = .empty;
    defer exact.deinit(a);
    for (links.items) |link| {
        if (link.code != 11 or link.identity != .exact or (link.id != rules.equation_id and link.id != rules.table_id) or link.header_id != link.id) continue;
        const bytes = tree.nodes[link.text_node].record.framing.payload;
        const offset = try std.math.mul(usize, link.start_unit, 2);
        const marker = try anchor.create(link.id);
        if (offset <= bytes.len and bytes.len - offset >= 16 and std.mem.eql(u8, bytes[offset..][0..16], &marker)) try exact.put(a, link.control_node, {});
    }
    var out: std.ArrayList(Row) = .empty;
    errdefer out.deinit(a);
    var cursor = lists.OwnerCursor{ .groups = groups.items };
    for (tree.nodes, 0..) |ctrl, parent| {
        if (ctrl.record.value != .control_header or ctrl.record.value.control_header.id != rules.table_id or !exact.contains(parent)) continue;
        const members = cursor.take(parent);
        if (!parents.contains(parent)) continue;
        var arena = std.heap.ArenaAllocator.init(a);
        defer arena.deinit();
        const grid = tableGrid(arena.allocator(), tree, parent, members) catch |err| switch (err) {
            error.OutOfMemory => return error.OutOfMemory,
            else => continue,
        };
        for (grid.cells) |cell| {
            const member = equationMember(tree, cell.group) orelse continue;
            const site = by_para.get(member) orelse continue;
            if (!exact.contains(site.control_node)) continue;
            const row = bind(a, tree, cell, grid, site, part.paragraphs[site.paragraph]) catch |err| switch (err) {
                error.OutOfMemory => return error.OutOfMemory,
                else => continue,
            };
            try out.append(a, row);
        }
    }
    std.mem.sort(Row, out.items, {}, less);
    return out.toOwnedSlice(a);
}

pub fn admits(a: std.mem.Allocator, raw: []const u8, version: Version, part: model.Section, leaf: usize) !bool {
    const proof = try rows(a, raw, version, part);
    defer a.free(proof);
    for (proof) |item| if (item.node == leaf) return true;
    return false;
}

/// Leave first insertion unchanged. When the table already has equations
/// every such cell must bind, including cells after the insertion point.
pub fn insertionPeers(scratch: std.mem.Allocator, tree: Tree, parent: usize, target: usize, raw: []const u8, version: Version, part: model.Section) !?grids.Inventory {
    const end = tree.nodes[parent].subtree_end;
    var expected: usize = 0;
    for (tree.nodes[parent + 1 .. end]) |n| {
        if (n.record.value == .control_header and n.record.value.control_header.id == rules.equation_id) expected += 1;
    }
    if (expected == 0) return null;
    const groups = try lists.Groups.build(scratch, tree);
    var cursor = lists.OwnerCursor{ .groups = groups.items };
    const grid = try tableGrid(scratch, tree, parent, cursor.take(parent));
    const sites = try query.sites(scratch, raw, version, part.paragraphs, .{});
    var by_para: std.AutoHashMapUnmanaged(usize, query.Site) = .empty;
    for (sites) |site| {
        if (site.control_node <= parent or site.control_node >= end) continue;
        const entry = try by_para.getOrPut(scratch, site.paragraph_node);
        if (entry.found_existing) return unsupported;
        entry.value_ptr.* = site;
    }
    if (by_para.count() != expected) return unsupported;
    var ids: std.AutoHashMapUnmanaged(u32, void) = .empty;
    try ids.put(scratch, grid.common.instance_id, {});
    for (grid.cells) |cell| {
        const member = equationMember(tree, cell.group) orelse continue;
        const site = by_para.get(member) orelse return unsupported;
        if (target >= cell.header and target < cell.group.end) return unsupported;
        _ = try bind(scratch, tree, cell, grid, site, part.paragraphs[site.paragraph]);
        const obj = try properties(tree, site.control_node);
        if ((try ids.getOrPut(scratch, obj.instance_id)).found_existing) return unsupported;
        expected -= 1;
    }
    if (expected != 0) return unsupported;
    return grid;
}
