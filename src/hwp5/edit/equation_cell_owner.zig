//! Equations inside original table cells.
//! A LIST and its paragraphs are siblings under the table control. A display
//! address alone cannot prove this association or authorize a mutation.
const std = @import("std");
const Version = @import("../version.zig").Version;
const model = @import("../../model/document.zig");
const query = @import("equation_sources.zig");
const cells = @import("cell_object_host.zig");
pub const Row = struct { node: u32, paragraph_node: u32, table_node: u32, list_node: u32, width: u32, height: u32 };

fn less(_: void, l: Row, r: Row) bool {
    return l.node < r.node;
}

/// At most one inventory walk per physical table, regardless of site count.
pub fn rows(a: std.mem.Allocator, raw: []const u8, version: Version, part: model.Section) ![]Row {
    if (part.table_cell_sizes) |sizes| if (sizes.len != 0) return a.alloc(Row, 0);
    const sites = try query.sites(a, raw, version, part.paragraphs, .{});
    defer a.free(sites);
    for (sites) |site| {
        if (part.paragraphs[site.paragraph].parent_node != null) break;
    } else return a.alloc(Row, 0);
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    const tree = try @import("source_tree.zig").parse(scratch, raw, version, .{});
    const groups = try @import("../body/list_groups.zig").Groups.build(scratch, tree);
    var tables: std.AutoHashMapUnmanaged(usize, ?[]const cells.Cell) = .empty;
    var out: std.ArrayList(Row) = .empty;
    errdefer out.deinit(a);
    for (sites) |site| {
        const paragraph = part.paragraphs[site.paragraph];
        const control = paragraph.parent_node orelse continue;
        if (site.current_unit != site.source_unit) continue;
        const entry = try tables.getOrPut(scratch, control);
        if (!entry.found_existing) entry.value_ptr.* = cells.cells(scratch, tree, groups.items, control) catch |err| switch (err) {
            error.OutOfMemory => return error.OutOfMemory,
            else => null,
        };
        const inventory = entry.value_ptr.* orelse continue;
        const member = site.paragraph_node;
        const list = for (inventory) |cell| {
            if (member >= cell.group.begin and member < cell.group.end) break cell.group.header_node;
        } else continue;
        cells.requireText(scratch, tree, member, paragraph) catch |err| switch (err) {
            error.OutOfMemory => return error.OutOfMemory,
            else => continue,
        };
        // The stored extent does not depend on the font used by the preview.
        const box = try @import("../body/object_common.zig").parseControl(tree.nodes[site.control_node].record.value.control_header);
        try out.append(a, .{
            .node = @intCast(site.equation_node),
            .paragraph_node = @intCast(member),
            .table_node = @intCast(cells.tableNode(tree, control).?),
            .list_node = @intCast(list),
            .width = box.width,
            .height = box.height,
        });
    }
    std.mem.sort(Row, out.items, {}, less);
    return out.toOwnedSlice(a);
}

pub fn admits(a: std.mem.Allocator, raw: []const u8, version: Version, part: model.Section, leaf: usize) !bool {
    const proof = try rows(a, raw, version, part);
    defer a.free(proof);
    for (proof) |item| if (item.node == leaf) return true;
    return inText(a, raw, version, part, leaf);
}

/// The text of a box, a header, a footer or a note has no table to walk.
fn inText(a: std.mem.Allocator, raw: []const u8, version: Version, part: model.Section, leaf: usize) !bool {
    if (part.table_cell_sizes) |sizes| if (sizes.len != 0) return false;
    const sites = try query.sites(a, raw, version, part.paragraphs, .{});
    defer a.free(sites);
    const site = for (sites) |row| {
        if (row.equation_node == leaf) break row;
    } else return false;
    if (site.current_unit != site.source_unit) return false;
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    cells.requireText(a, tree, site.paragraph_node, part.paragraphs[site.paragraph]) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return false,
    };
    _ = cells.findText(a, tree, site.paragraph_node) catch |err| switch (err) {
        error.UnsupportedPictureInsertionHost => return false,
        else => return err,
    };
    return true;
}
