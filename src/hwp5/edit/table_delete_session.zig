//! One current, saved HWP5 table. The detached writer owns all byte surgery.
const std = @import("std");
const model = @import("../../model/document.zig");
const Version = @import("../version.zig").Version;
const Ticket = @import("../../model/history_mutation_epoch.zig").Ticket;
const body = @import("../body/reader.zig");

pub const Target = struct {
    section: u32,
    table_node: u32,
    control_node: usize,
    host_node: usize,
    anchor_unit: usize,
    instance_id: u32,
    source_sha256: [32]u8,
};
pub const Observation = struct {
    target: Target,
    binding: Ticket,
    /// Node numbers belong to the section as the current save writes it.
    settled: bool = false,
};

pub fn observe(a: std.mem.Allocator, source: []const u8, version: Version, section: u32, table_node: u32, binding: Ticket) !Observation {
    var tree = try @import("source_tree.zig").parse(a, source, version, .{});
    defer tree.deinit(a);
    if (table_node >= tree.nodes.len or tree.nodes[table_node].record.value != .table) return error.InvalidTableDeletionTarget;
    const control_node = tree.nodes[table_node].parent orelse return error.InvalidTableDeletionTarget;
    var lists = try @import("../body/table_lists.zig").Iterator.init(tree, control_node);
    if (lists.table_node != table_node) return error.SourceBindingMismatch;
    const host_node = tree.nodes[control_node].parent orelse return error.InvalidTableDeletionTarget;
    if (tree.nodes[host_node].record.value != .header) return error.UnsupportedTableDeletionContext;
    if (tree.nodes[host_node].parent != null) {
        var groups = try @import("../body/list_groups.zig").Groups.build(a, tree);
        defer groups.deinit(a);
        @import("source_table_grid.zig").validateAncestors(tree, groups.items, host_node, .observed8) catch |err| return switch (err) {
            error.UnsupportedSourceTableGrid => error.UnsupportedTableDeletionContext,
            else => err,
        };
    }
    const common = try body.object_common.parseControl(tree.nodes[control_node].record.value.control_header);
    if (common.sizeProtected()) return error.ProtectedTableDeletionTarget;
    while (lists.next()) |item| {
        if (item.kind != .cell) continue;
        const view = try tree.nodes[item.node].record.value.list_header.view(.observed8);
        if (body.CellAttributes.fromList(view).isProtected()) return error.ProtectedTableDeletionTarget;
    }

    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    const table_id = @import("../body/control_rules.zig").table_id;
    var anchor: ?usize = null;
    for (links.items) |link| {
        if (link.control_node != control_node) continue;
        if (anchor != null or link.paragraph_node != host_node or link.code != 11 or link.id != table_id or
            link.header_id != table_id or link.identity != .exact) return error.SourceBindingMismatch;
        anchor = link.start_unit;
    }
    const anchor_unit = anchor orelse return error.SourceBindingMismatch;
    var hash: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(source, &hash, .{});
    return .{ .target = .{
        .section = section,
        .table_node = table_node,
        .control_node = control_node,
        .host_node = host_node,
        .anchor_unit = anchor_unit,
        .instance_id = common.instance_id,
        .source_sha256 = hash,
    }, .binding = binding };
}

pub fn prepare(a: std.mem.Allocator, raw: []const u8, version: Version, target: Target, char_shapes: usize, style_count: usize, original_record_count: usize, limit: usize) !model.Section {
    const changed = lines: {
        const cut = try @import("table_deletion.zig").prepareMany(a, raw, version, &.{target.table_node}, .{ .max_bytes = limit, .char_shape_count = char_shapes });
        defer a.free(cut);
        // The records before the table keep their place, and so does its paragraph.
        break :lines try @import("text_list_owner.zig").retireLines(a, cut, version, target.host_node, limit);
    };
    errdefer a.free(changed);
    return @import("page_settings_rebase.zig").project(a, changed, version, original_record_count, style_count);
}
