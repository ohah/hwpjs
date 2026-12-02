//! HWP5 physical table defaults. Never rewrites a cell LIST_HEADER.
const std = @import("std");
const defaults = @import("../../model/original_table_default_insets.zig");
const semantic = @import("../../model/original_cell_insets.zig");
const model = @import("../../model/document.zig");
const epoch = @import("../../model/history_mutation_epoch.zig");
const Version = @import("../version.zig").Version;
const ownership = @import("cell_vertical_alignment_batch_plan.zig");
pub const Selector = @import("cell_insets_plan.zig").Selector;
pub const Patch = defaults.Patch;
pub const Observation = struct {
    selector: Selector,
    rows: u32,
    columns: u32,
    margins: defaults.Margins,
    source_sha256: [32]u8,
    ticket: epoch.Ticket,
    read_only: bool,
};
pub const Request = struct { before: Observation, patch: Patch };

const Plan = struct { observation: Observation, payload_offset: usize, after: defaults.Margins };

fn plan(a: std.mem.Allocator, raw: []const u8, version: Version, section: model.Section, section_index: u32, selector: Selector, ticket: epoch.Ticket, read_only: bool, patch: ?Patch) !Plan {
    if (selector.section != section_index) return error.InvalidSection;
    var proved = try ownership.observeWholeTable(a, raw, version, section, section_index, selector.table_node, ticket, read_only);
    defer proved.deinit(a);
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const marker = tree.nodes[selector.table_node];
    const table = marker.record.value.table;
    const owner = marker.parent.?;
    const common = try @import("../body/object_common.zig").parseControl(tree.nodes[owner].record.value.control_header);
    if (common.hasCaption() or !@import("../body/object_common.zig").hasAbsoluteDimensions(common.flags) or
        table.extra.len != 0 or table.cell_spacing != 0 or (table.zones != null and table.zones.?.count() != 0))
        return error.UnsupportedTableDefaultInsets;

    for (0..table.row_count) |row| {
        if (table.rows.get(row).?.size != table.column_count) return error.UnsupportedTableDefaultInsets;
    }
    var raw_margins: [4]?i64 = undefined;
    for (table.margins, &raw_margins) |value, *margin| margin.* = value;
    var observation: Observation = .{
        .selector = selector,
        .rows = proved.rows,
        .columns = proved.columns,
        .margins = try semantic.tableDefaults(raw_margins),
        .source_sha256 = proved.source_sha256,
        .ticket = ticket,
        .read_only = proved.read_only or common.sizeProtected(),
    };
    const after = if (patch) |axes| try defaults.merge(observation.margins, axes) else observation.margins;

    var sizes: std.AutoHashMap(u32, semantic.Frame) = .init(a);
    defer sizes.deinit();
    if (section.table_cell_sizes) |overlays| for (overlays) |size| {
        const slot = try sizes.getOrPut(size.source_list_node);
        if (slot.found_existing) return error.InvalidCellDisplayOwner;
        slot.value_ptr.* = .{ .width = size.width, .height = size.height };
    };
    var selected = false;
    for (proved.entries) |entry| {
        const list = tree.nodes[entry.selector.list_node].record.value.list_header;
        if (entry.row_span != 1 or entry.column_span != 1 or entry.payload_len != 34 or
            entry.paragraphs.len != 1 or list.signedCount() != 1) return error.UnsupportedTableDefaultInsets;
        const view = try list.view(.observed8);
        if (view.unknown != 0 or entry.attributes & ~@as(u32, 0x3007f) != 0) return error.UnsupportedTableDefaultInsets;
        const cell = try @import("../body/table_cell.zig").Cell.parse(view.extra);
        if (entry.selector.list_node == selector.list_node and entry.paragraphs[0] == selector.paragraph)
            selected = true;
        observation.read_only = observation.read_only or entry.read_only;
        var values: semantic.Source = .{ .use_cell = entry.attributes & (1 << 16) != 0, .cell = undefined, .table = undefined };
        for (cell.margins, observation.margins, 0..) |own, inherited, i| {
            values.cell[i] = own;
            values.table[i] = inherited;
        }
        const frame = sizes.get(entry.selector.list_node) orelse semantic.Frame{ .width = cell.width, .height = cell.height };
        try defaults.validateCell(values, frame, after);
    }
    if (!selected) return error.InvalidCellDisplayOwner;
    const record = marker.record.framing;
    return .{ .observation = observation, .payload_offset = record.offset + record.raw.len - record.payload.len, .after = after };
}

pub fn observe(a: std.mem.Allocator, raw: []const u8, version: Version, section: model.Section, section_index: u32, selector: Selector, ticket: epoch.Ticket, read_only: bool) !Observation {
    return (try plan(a, raw, version, section, section_index, selector, ticket, read_only, null)).observation;
}

fn validateTarget(current: Observation, request: Request) !void {
    if (!std.meta.eql(current, request.before)) return error.StaleTableDefaultInsets;
    if (current.read_only) return error.TableDefaultInsetsReadOnly;
}
pub fn validate(a: std.mem.Allocator, raw: []const u8, version: Version, section: model.Section, section_index: u32, request: Request, ticket: epoch.Ticket, read_only: bool) !bool {
    const current = try plan(a, raw, version, section, section_index, request.before.selector, ticket, read_only, request.patch);
    try validateTarget(current.observation, request);
    return !std.meta.eql(current.observation.margins, current.after);
}

pub fn prepare(a: std.mem.Allocator, raw: []const u8, version: Version, section: model.Section, section_index: u32, request: Request, ticket: epoch.Ticket, read_only: bool, limit: usize) !?[]u8 {
    if (raw.len > limit) return error.LimitExceeded;
    const current = try plan(a, raw, version, section, section_index, request.before.selector, ticket, read_only, request.patch);
    try validateTarget(current.observation, request);
    if (std.meta.eql(current.observation.margins, current.after)) return null;
    const bytes = try a.dupe(u8, raw);
    for (current.after, 0..) |value, axis|
        std.mem.writeInt(i16, bytes[current.payload_offset + 10 + axis * 2 ..][0..2], @intCast(value), .little);
    return bytes;
}
