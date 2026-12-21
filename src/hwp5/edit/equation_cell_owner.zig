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
pub const Row = struct { node: u32, paragraph_node: u32, table_node: u32, list_node: u32, width: u32, height: u32 };

const peers = @import("cell_inline_grid.zig");

fn liveMember(a: std.mem.Allocator, tree: Tree, member: usize, parent: usize, p: model.Paragraph) !void {
    if (try p.originalNode() != member or (p.parent_node orelse return unsupported) != parent or
        p.instance_id != tree.nodes[member].record.value.header.instance_id) return unsupported;
    const text = try @import("plain_text_content.zig").textBytes(a, p);
    defer a.free(text);
    if (!std.mem.eql(u8, text, tree.nodes[member + 1].record.framing.payload)) return unsupported;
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
    var by_control: std.AutoHashMapUnmanaged(usize, query.Site) = .empty;
    defer by_control.deinit(a);
    var parents: std.AutoHashMapUnmanaged(usize, void) = .empty;
    defer parents.deinit(a);
    for (sites) |site| {
        const parent = part.paragraphs[site.paragraph].parent_node orelse continue;
        const entry = try by_control.getOrPut(a, site.control_node);
        if (entry.found_existing) return a.alloc(Row, 0);
        entry.value_ptr.* = site;
        try parents.put(a, parent, {});
    }
    if (by_control.count() == 0) return a.alloc(Row, 0);
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    // A structural edit can renumber an otherwise valid original cell.
    // Validate retained lines once. A table member can never own them.
    var retained_lines = false;
    var pi: usize = 0;
    for (tree.nodes, 0..) |n, i| {
        if (n.record.value == .line_segments) {
            const parent = n.parent orelse return a.alloc(Row, 0);
            const owner = tree.nodes[parent];
            if (owner.record.value != .header or owner.record.value.header.line_segment_count == 0) return a.alloc(Row, 0);
        }
        if (n.record.value != .header) continue;
        if (pi >= part.paragraphs.len) return a.alloc(Row, 0);
        const current = part.paragraphs[pi];
        if ((current.originalNode() catch return a.alloc(Row, 0)) != i or current.instance_id != n.record.value.header.instance_id or
            (if (current.parent_node) |node| @as(?usize, node) else null) != n.parent) return a.alloc(Row, 0);
        if (n.record.value.header.line_segment_count != 0) {
            @import("source_grid_line_cache.zig").validateRetained(tree, i) catch return a.alloc(Row, 0);
            retained_lines = true;
        }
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
    for (tree.nodes, 0..) |table_ctrl, parent| {
        if (table_ctrl.record.value != .control_header or table_ctrl.record.value.control_header.id != rules.table_id or !exact.contains(parent)) continue;
        const members = cursor.take(parent);
        if (!parents.contains(parent)) continue;
        if (retained_lines and !@import("cell_table_host.zig").matches(tree, version, parent)) continue;
        var arena = std.heap.ArenaAllocator.init(a);
        defer arena.deinit();
        const grid = peers.tableGrid(arena.allocator(), tree, parent, members, version, null) catch |err| switch (err) {
            error.OutOfMemory => return error.OutOfMemory,
            else => continue,
        };
        for (grid.cells) |cell| {
            var member = cell.header;
            while (member < cell.group.end) : (member = tree.nodes[member].subtree_end) {
                const host = tree.nodes[member];
                if (host.record.value.header.control_mask & (1 << 11) == 0) continue;
                var ctrl = member + 3;
                var bound = false;
                while (ctrl < host.subtree_end) : (ctrl = tree.nodes[ctrl].subtree_end) {
                    const site = by_control.get(ctrl) orelse continue;
                    if (site.paragraph_node != member or site.equation_node != ctrl + 1 or
                        site.current_unit != site.source_unit or !exact.contains(ctrl)) continue;
                    if (!bound) {
                        liveMember(a, tree, member, parent, part.paragraphs[site.paragraph]) catch |err| switch (err) {
                            error.OutOfMemory => return error.OutOfMemory,
                            else => break,
                        };
                        bound = true;
                    }
                    // Already authenticated by tableGrid. These are the stored
                    // extents, independent of the font used by the preview.
                    const box = try @import("../body/object_common.zig").parseControl(tree.nodes[ctrl].record.value.control_header);
                    try out.append(a, .{ .width = box.width, .height = box.height, .node = @intCast(site.equation_node), .paragraph_node = @intCast(member), .table_node = @intCast(parent + 1), .list_node = @intCast(cell.group.header_node) });
                }
            }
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

/// Insertion has the live, normalized paragraphs. The inverse chart
/// proof instead checks the post-removal tree, whose node indices changed.
pub fn insertionPeers(scratch: std.mem.Allocator, tree: Tree, parent: usize, raw: []const u8, version: Version, part: ?model.Section, reserved: ?peers.DrawingId, inserting_picture: bool) !?grids.Inventory {
    const end = tree.nodes[parent].subtree_end;
    var equations: usize = 0;
    var charts: usize = 0;
    var pictures: usize = 0;
    for (tree.nodes[parent + 1 .. end], parent + 1..) |n, i| {
        if (n.record.value != .control_header) continue;
        switch (n.record.value.control_header.id) {
            rules.equation_id => equations += 1,
            rules.drawing_id => {
                if (n.subtree_end == i + 3 and tree.nodes[i + 2].record.framing.tag == @import("../body/shape_picture.zig").tag)
                    pictures += 1
                else
                    charts += 1;
            },
            else => return unsupported,
        }
    }
    // A picture-only table retains its original multi-picture line policy.
    if (equations == 0 and charts == 0 and (inserting_picture or pictures == 0)) return null;
    const groups = try lists.Groups.build(scratch, tree);
    var cursor = lists.OwnerCursor{ .groups = groups.items };
    const grid = try peers.tableGrid(scratch, tree, parent, cursor.take(parent), version, reserved);
    const current = part orelse return grid;
    // Join by physical control, never by paragraph. A single paragraph can
    // contain repeated EQEDITs and both kinds of GSO in arbitrary order.
    const Position = struct { paragraph: usize, unit: usize };
    var typed: std.AutoHashMapUnmanaged(usize, Position) = .empty;
    if (equations > 0) {
        for (try query.sites(scratch, raw, version, current.paragraphs, .{})) |site| {
            if (site.control_node <= parent or site.control_node >= end) continue;
            if (site.source_unit != site.current_unit or site.equation_node != site.control_node + 1) return unsupported;
            const entry = try typed.getOrPut(scratch, site.control_node);
            if (entry.found_existing) return unsupported;
            entry.value_ptr.* = .{ .paragraph = site.paragraph_node, .unit = site.source_unit };
        }
        if (typed.count() != equations) return unsupported;
    }
    if (charts > 0) {
        for (try @import("../chart/ole_sites.zig").read(scratch, raw, version, current.paragraphs, .spec24)) |site| {
            if (site.control_node <= parent or site.control_node >= end) continue;
            if (site.source_unit != site.current_unit or site.component_node != site.control_node + 1 or site.ole_node != site.control_node + 2) return unsupported;
            const entry = try typed.getOrPut(scratch, site.control_node);
            if (entry.found_existing) return unsupported;
            entry.value_ptr.* = .{ .paragraph = site.paragraph_node, .unit = site.source_unit };
        }
        if (typed.count() != equations + charts) return unsupported;
    }
    const links = try @import("../body/control_links.zig").Links.build(scratch, tree);
    const units = try @import("current_control_anchor_index.zig").positions(scratch, links.items, current.paragraphs);
    const owners = try @import("current_paragraph_sources.zig").build(scratch, current.paragraphs);
    var previous: ?usize = null;
    var next: usize = 0;
    for (links.items, units) |link, unit| {
        const ctrl = link.control_node;
        if (ctrl <= parent or ctrl >= end) continue;
        const member = link.paragraph_node;
        if (link.identity != .exact or link.header_id != link.id or link.code != 11 or
            link.start_unit != unit or link.text_node != member + 1 or tree.nodes[member].parent != parent) return unsupported;
        if (member != previous) {
            if (previous) |last| if (last >= member or next != tree.nodes[last].subtree_end) return unsupported;
            const index = owners.get(@intCast(member)) orelse return unsupported;
            try liveMember(scratch, tree, member, parent, current.paragraphs[index]);
            previous = member;
            next = member + 3;
        }
        if (ctrl != next) return unsupported;
        next = tree.nodes[ctrl].subtree_end;
        if (typed.fetchRemove(ctrl)) |item| {
            if (item.value.paragraph != member or item.value.unit != unit) return unsupported;
        } else {
            if (pictures == 0 or link.id != rules.drawing_id or next != ctrl + 3 or
                tree.nodes[ctrl + 2].record.framing.tag != @import("../body/shape_picture.zig").tag) return unsupported;
            pictures -= 1;
        }
    }
    if (typed.count() != 0 or pictures != 0 or next != tree.nodes[previous orelse return unsupported].subtree_end) return unsupported;
    return grid;
}
