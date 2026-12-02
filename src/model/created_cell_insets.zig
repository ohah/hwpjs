//! Stored override for a cell in an authored table.
const std = @import("std");
const insets = @import("original_cell_insets.zig");

pub const State = struct {
    use_cell: bool = false,
    cell: [4]u32 = @splat(0),

    fn source(self: State, table_axes: [4]u32) !insets.Source {
        var raw: [4]?i64 = undefined;
        for (self.cell, &raw) |value, *out| {
            // Dormant axes are still serialized and must stay in profile.
            if (value > std.math.maxInt(i16)) return error.UnsupportedCellInsets;
            out.* = value;
        }
        var table: [4]?i64 = undefined;
        for (table_axes, &table) |value, *out| out.* = value;
        return .{ .use_cell = self.use_cell, .cell = raw, .table = table };
    }

    pub fn effective(self: State, frame: insets.Frame, table_axes: [4]u32) ![4]u32 {
        return insets.effective(try self.source(table_axes), frame);
    }

    pub fn prepare(self: State, frame: insets.Frame, edit: Edit, table_axes: [4]u32) !State {
        if (!std.meta.eql(self, edit.expected)) return error.StaleCreatedCellInsets;
        const candidate = try insets.prepare(try self.source(table_axes), frame, edit.patch);
        var result: State = .{ .use_cell = candidate.use_cell };
        for (candidate.cell, &result.cell) |value, *out| out.* = @intCast(value orelse return error.UnknownCellInsets);
        return result;
    }
};

pub const Edit = struct { expected: State, patch: insets.Patch };
