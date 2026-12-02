//! Stored override for the authored HWPX zero-table-inset profile.
const std = @import("std");
const insets = @import("original_cell_insets.zig");

pub const State = struct {
    use_cell: bool = false,
    cell: [4]u32 = @splat(0),

    fn source(self: State) !insets.Source {
        var raw: [4]?i64 = undefined;
        for (self.cell, &raw) |value, *out| {
            // Dormant axes are still serialized and must stay in profile.
            if (value > std.math.maxInt(i16)) return error.UnsupportedCellInsets;
            out.* = value;
        }
        return .{ .use_cell = self.use_cell, .cell = raw, .table = @splat(0) };
    }

    pub fn effective(self: State, frame: insets.Frame) ![4]u32 {
        return insets.effective(try self.source(), frame);
    }

    pub fn prepare(self: State, frame: insets.Frame, edit: Edit) !State {
        if (!std.meta.eql(self, edit.expected)) return error.StaleCreatedCellInsets;
        const candidate = try insets.prepare(try self.source(), frame, edit.patch);
        var result: State = .{ .use_cell = candidate.use_cell };
        for (candidate.cell, &result.cell) |value, *out| out.* = @intCast(value orelse return error.UnknownCellInsets);
        return result;
    }
};

pub const Edit = struct { expected: State, patch: insets.Patch };
