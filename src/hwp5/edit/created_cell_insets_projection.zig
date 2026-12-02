//! Current generated cells retain their generated identities in projection.
const std = @import("std");
const Section = @import("../../model/document.zig").Section;
const Values = @import("created_table_values.zig").Values;

const Row = struct {
    section: u32,
    identity: []const u8,
    row: u32,
    column: u32,
    source: @import("../../model/created_cell_insets.zig").State,
    effective: [4]u32,
    table_defaults: [4]u32,

    pub fn jsonStringify(self: Row, writer: anytype) !void {
        try writer.beginObject();
        inline for (@typeInfo(Row).@"struct".field_names) |field| {
            if (comptime std.mem.eql(u8, field, "table_defaults")) {
                if (!std.mem.allEqual(u32, &self.table_defaults, 0)) {
                    try writer.objectField(field);
                    try writer.write(self.table_defaults);
                }
            } else {
                try writer.objectField(field);
                try writer.write(@field(self, field));
            }
        }
        try writer.endObject();
    }
};

pub fn read(a: std.mem.Allocator, sections: []const Section, tables: []const Values, limit: usize) ![]u8 {
    if (sections.len != tables.len) return error.SourceBindingMismatch;
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const own = scratch.allocator();
    var rows: std.ArrayList(Row) = .empty;
    var identities: std.AutoHashMapUnmanaged(u64, void) = .empty;
    for (sections, tables, 0..) |*section, part, section_index| for (part.entries) |entry| {
        _ = try @import("created_table_anchor.zig").resolve(a, section, entry.anchor);
        const table = &entry.value.table;
        if (table.identity == 0 or (try identities.getOrPut(own, table.identity)).found_existing)
            return error.InvalidCreatedTableIdentity;
        const count = try std.math.mul(usize, table.plan.rows, table.plan.columns);
        if (count != table.cells.len) return error.InvalidTableCell;
        if (count > 100000 -| rows.items.len or count > (limit / @sizeOf(Row)) -| rows.items.len)
            return error.LimitExceeded;
        const ordinal = std.math.cast(u32, section_index) orelse return error.LimitExceeded;
        const identity = try std.fmt.allocPrint(own, "{d}", .{table.identity});
        try rows.ensureUnusedCapacity(own, count);
        for (0..table.plan.rows) |row| for (0..table.plan.columns) |column| {
            const frame = try table.cell(@intCast(row), @intCast(column));
            const source = try table.cellInsets(@intCast(row), @intCast(column));
            rows.appendAssumeCapacity(.{
                .section = ordinal,
                .identity = identity,
                .row = @intCast(row),
                .column = @intCast(column),
                .source = source,
                .effective = try source.effective(.{ .width = frame.width, .height = frame.height }, table.default_insets),
                .table_defaults = table.default_insets,
            });
        };
    };
    return @import("../../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = @as(u32, 1),
        .format = "hwp5",
        .insets = rows.items,
    }, limit);
}
