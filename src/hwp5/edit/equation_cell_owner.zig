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

const peers = @import("cell_inline_grid.zig");

fn bind(a: std.mem.Allocator, tree: Tree, cell: @import("source_table_grid.zig").Cell, site: query.Site, p: model.Paragraph) !Row {
    const member = peers.objectMember(tree, cell.group) orelse return unsupported;
    if (member != site.paragraph_node or site.control_node != member + 3 or
        site.equation_node != site.control_node + 1 or site.source_unit != site.current_unit or try p.originalNode() != member or
        (p.parent_node orelse return unsupported) != cell.group.parent_node or p.instance_id != tree.nodes[member].record.value.header.instance_id) return unsupported;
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
        const grid = peers.tableGrid(arena.allocator(), tree, parent, members, version, null) catch |err| switch (err) {
            error.OutOfMemory => return error.OutOfMemory,
            else => continue,
        };
        for (grid.cells) |cell| {
            const member = peers.objectMember(tree, cell.group) orelse continue;
            const site = by_para.get(member) orelse continue;
            if (!exact.contains(site.control_node)) continue;
            const row = bind(a, tree, cell, site, part.paragraphs[site.paragraph]) catch |err| switch (err) {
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

/// Insertion has the live, normalized paragraphs. The inverse chart
/// proof instead checks the post-removal tree, whose node indices changed.
pub fn insertionPeers(scratch: std.mem.Allocator, tree: Tree, parent: usize, target: ?usize, raw: []const u8, version: Version, part: ?model.Section, reserved: ?peers.DrawingId, inserting_picture: bool) !?grids.Inventory {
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
    var by_para: std.AutoHashMapUnmanaged(usize, query.Site) = .empty;
    if (equations > 0) {
        for (try query.sites(scratch, raw, version, current.paragraphs, .{})) |site| {
            if (site.control_node <= parent or site.control_node >= end) continue;
            const entry = try by_para.getOrPut(scratch, site.paragraph_node);
            if (entry.found_existing) return unsupported;
            entry.value_ptr.* = site;
        }
        if (by_para.count() != equations) return unsupported;
    }
    if (pictures > 0) {
        // Reconcile the current control tokens with the physical anchors.
        // A chart and a picture use the same drawing id, so require the
        // actual direct leaf, the original paragraph and its exact bytes.
        const links = try @import("../body/control_links.zig").Links.build(scratch, tree);
        const units = try @import("current_control_anchor_index.zig").positions(scratch, links.items, current.paragraphs);
        const owners = try @import("current_paragraph_sources.zig").build(scratch, current.paragraphs);
        for (links.items, units) |link, unit| {
            const ctrl = link.control_node;
            if (ctrl <= parent or ctrl >= end or tree.nodes[ctrl].subtree_end != ctrl + 3 or
                tree.nodes[ctrl + 2].record.framing.tag != @import("../body/shape_picture.zig").tag) continue;
            if (pictures == 0 or link.identity != .exact or link.id != rules.drawing_id or link.header_id != link.id or
                link.code != 11 or link.start_unit != unit or ctrl != link.paragraph_node + 3 or link.text_node != link.paragraph_node + 1) return unsupported;
            const index = owners.get(@intCast(link.paragraph_node)) orelse return unsupported;
            const p = current.paragraphs[index];
            if (try p.originalNode() != link.paragraph_node or (p.parent_node orelse return unsupported) != parent or
                p.instance_id != tree.nodes[link.paragraph_node].record.value.header.instance_id) return unsupported;
            const text = try @import("plain_text_content.zig").textBytes(scratch, p);
            if (!std.mem.eql(u8, text, tree.nodes[link.text_node].record.framing.payload)) return unsupported;
            pictures -= 1;
        }
        if (pictures != 0) return unsupported;
    }
    if (charts > 0) {
        for (try @import("../chart/ole_sites.zig").read(scratch, raw, version, current.paragraphs, .spec24)) |site| {
            if (site.control_node <= parent or site.control_node >= end) continue;
            const p = current.paragraphs[site.paragraph];
            if (charts == 0 or site.source_unit != site.current_unit or site.control_node != site.paragraph_node + 3 or
                site.component_node != site.control_node + 1 or site.ole_node != site.control_node + 2 or
                try p.originalNode() != site.paragraph_node or (p.parent_node orelse return unsupported) != parent or p.instance_id != tree.nodes[site.paragraph_node].record.value.header.instance_id) return unsupported;
            const text = try @import("plain_text_content.zig").textBytes(scratch, p);
            if (!std.mem.eql(u8, text, tree.nodes[site.paragraph_node + 1].record.framing.payload)) return unsupported;
            charts -= 1;
        }
        if (charts != 0) return unsupported;
    }
    for (grid.cells) |cell| {
        const member = peers.objectMember(tree, cell.group) orelse continue;
        // A removal validates the original occupied cell, while an insertion
        // requires the destination LIST to be free of other objects.
        if (target) |node| if (node >= cell.header and node < cell.group.end) return unsupported;
        if (tree.nodes[member + 3].record.value.control_header.id != rules.equation_id) continue;
        const site = by_para.get(member) orelse return unsupported;
        _ = try bind(scratch, tree, cell, site, current.paragraphs[site.paragraph]);
        equations -= 1;
    }
    if (equations != 0) return unsupported;
    return grid;
}
