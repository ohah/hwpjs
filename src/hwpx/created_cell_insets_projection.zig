//! Detached generated-cell insets for the current HWPX document.
const std = @import("std");
const Session = @import("editor_session.zig").Session;
const State = @import("../model/created_cell_insets.zig").State;

const Row = struct {
    section: u32,
    identity: []const u8,
    row: u32,
    column: u32,
    source: State,
    effective: [4]u32,
    table_defaults: ?[4]u32,

    pub fn jsonStringify(self: @This(), writer: anytype) !void {
        try writer.beginObject();
        inline for (@typeInfo(Row).@"struct".field_names) |field| {
            if (comptime std.mem.eql(u8, field, "table_defaults")) {
                if (self.table_defaults) |value| {
                    try writer.objectField(field);
                    try writer.write(value);
                }
            } else {
                try writer.objectField(field);
                try writer.write(@field(self, field));
            }
        }
        try writer.endObject();
    }
};

pub fn read(a: std.mem.Allocator, session: *const Session) ![]u8 {
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const own = scratch.allocator();
    var rows: std.ArrayList(Row) = .empty;
    var identities: std.AutoHashMapUnmanaged(u64, void) = .empty;
    const limit = session.options.max_xml_bytes;
    for (session.sections, 0..) |part, section| for (part.created_tables.entries.items) |entry| {
        _ = try @import("created_table_anchor.zig").resolve(a, session, entry.anchor);
        const table = &entry.table;
        if (table.identity == 0 or (try identities.getOrPut(own, table.identity)).found_existing)
            return error.InvalidCreatedTableIdentity;
        const count = try std.math.mul(usize, table.plan.rows, table.plan.columns);
        if (count != table.cells.len) return error.InvalidTableCell;
        if (count > 100000 -| rows.items.len or count > (limit / @sizeOf(Row)) -| rows.items.len)
            return error.LimitExceeded;
        const ordinal = std.math.cast(u32, section) orelse return error.LimitExceeded;
        const identity = try std.fmt.allocPrint(own, "{d}", .{table.identity});
        try rows.ensureUnusedCapacity(own, count);
        const defaults = table.default_insets;
        const table_defaults = if (std.mem.allEqual(u32, &defaults, 0)) null else defaults;
        for (0..table.plan.rows) |row| for (0..table.plan.columns) |column| {
            const frame = try table.cell(@intCast(row), @intCast(column));
            const source = try table.cellInsets(@intCast(row), @intCast(column));
            rows.appendAssumeCapacity(.{
                .section = ordinal,
                .identity = identity,
                .row = @intCast(row),
                .column = @intCast(column),
                .source = source,
                .effective = try source.effective(.{ .width = frame.width, .height = frame.height }, defaults),
                .table_defaults = table_defaults,
            });
        };
    };
    return @import("../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = @as(u32, 1),
        .format = "hwpx",
        .insets = rows.items,
    }, limit);
}
