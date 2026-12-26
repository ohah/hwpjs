//! Immutable table placement/pagination declarations; not a pixel layout model.
const std = @import("std");
/// The blocks of cells that have a style of their own, as the table record keeps them. The bytes are
/// those of the section.
pub const Zones = struct {
    source: ?@import("../body/table_zone.zig").Zones = null,
    pub fn jsonStringify(self: Zones, writer: anytype) !void {
        try writer.beginArray();
        if (self.source) |zones| for (0..zones.count()) |index| {
            const zone = zones.get(index).?;
            const at = zone.view(.observed_row_first);
            try writer.write([_]u16{ at.start_row, at.start_column, at.end_row, at.end_column, zone.border_fill_id });
        };
        try writer.endArray();
    }
};
pub const Source = struct {
    table_node: usize,
    table_record_node: usize,
    object_flags: u32,
    offset_y: i32,
    offset_x: i32,
    width: u32,
    height: u32,
    z_order: i32,
    outer_margins: [4]i16,
    instance_id: u32,
    prevent_page_break: i32,
    description_bytes: ?usize,
    object_extra_bytes: usize,
    object_extra_u16: ?u16 = null,
    table_flags: u32,
    rows: u16,
    columns: u16,
    cell_spacing: i16,
    inner_margins: [4]i16,
    border_fill_id: u16,
    zone_count: ?usize,
    single_zone_border_fill_id: ?u16 = null,
    zones: Zones = .{},
    table_extra_bytes: usize,
};
pub fn read(a: std.mem.Allocator, raw: []const u8, version: @import("../version.zig").Version) ![]Source {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    var rows: std.ArrayList(Source) = .empty;
    errdefer rows.deinit(a);
    for (tree.nodes, 0..) |node, index| {
        if (node.record.value != .control_header or node.record.value.control_header.id != @import("../body/control_rules.zig").table_id) continue;
        const properties = try @import("../body/object_common.zig").Properties.parse(node.record.value.control_header.properties);
        const lists = try @import("../body/table_lists.zig").Iterator.init(tree, index);
        const table_record = lists.table_node;
        const table = tree.nodes[table_record].record.value.table;
        try rows.append(a, .{ .table_node = index, .table_record_node = table_record, .object_flags = properties.flags, .offset_y = properties.offset_y, .offset_x = properties.offset_x, .width = properties.width, .height = properties.height, .z_order = properties.z_order, .outer_margins = properties.margins, .instance_id = properties.instance_id, .prevent_page_break = properties.prevent_page_break, .description_bytes = if (properties.description_utf16) |bytes| bytes.len else null, .object_extra_bytes = properties.extra.len, .object_extra_u16 = properties.extraU16(), .table_flags = table.flags, .rows = table.row_count, .columns = table.column_count, .cell_spacing = table.cell_spacing, .inner_margins = table.margins, .border_fill_id = table.border_fill_id, .zone_count = if (table.zones) |zones| zones.count() else null, .single_zone_border_fill_id = if (table.zones) |zones| if (zones.count() == 1) zones.get(0).?.border_fill_id else null else null, .zones = .{ .source = table.zones }, .table_extra_bytes = table.extra.len });
    }
    return rows.toOwnedSlice(a);
}
test "HWP5 table layout source actual placement and policy allocation failures" {
    const a = std.testing.allocator;
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/table.hwp", a, .limited(4_000_000));
    defer a.free(bytes);
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    const expected = try read(a, raw, source.header.version());
    defer a.free(expected);
    try std.testing.expect(expected.len > 0);
    try std.testing.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator, input: []const u8, version: @import("../version.zig").Version, values: []const Source) !void {
            const result = try read(allocator, input, version);
            defer allocator.free(result);
            try std.testing.expectEqualDeep(values, result);
        }
    }.run, .{ raw, source.header.version(), expected });
}

test "HWP5 object extra u16 reaches actual table layout sources without changing wire" {
    const a = std.testing.allocator;
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "reference/rhwp/samples/issue1949_giant_cell_nested_tables_perf.hwp", a, .limited(4_000_000));
    defer a.free(bytes);
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    const before = std.hash.Wyhash.hash(0, raw);
    const values = try read(a, raw, source.header.version());
    defer a.free(values);
    try std.testing.expectEqual(@as(usize, 14), values.len);
    for (values) |value| {
        try std.testing.expectEqual(@as(usize, 2), value.object_extra_bytes);
        try std.testing.expectEqual(@as(?u16, 0), value.object_extra_u16);
    }
    try std.testing.expectEqual(before, std.hash.Wyhash.hash(0, raw));
}
