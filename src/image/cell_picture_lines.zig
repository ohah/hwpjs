//! Minimum space occupied by indivisible pictures, before text layout.
//! Explicit line breaks separate lines even within a single physical paragraph.
const std = @import("std");
const invalid = error.InvalidPictureInsertionSize;

pub const Extent = struct {
    width: u32 = 0,
    height: u32 = 0,
};

pub const Lines = struct {
    line: Extent = .{},
    others: Extent = .{},
    selected: ?Extent = null,
    count: usize = 0,

    pub fn add(self: *Lines, width: u32, height: u32) !void {
        self.line.width = std.math.add(u32, self.line.width, width) catch return invalid;
        self.line.height = @max(self.line.height, height);
        self.count += 1;
    }

    pub fn finish(self: *Lines, selected: bool) !void {
        if (selected) {
            if (self.selected != null) return error.SourceBindingMismatch;
            self.selected = self.line;
        } else {
            self.others.width = @max(self.others.width, self.line.width);
            self.others.height = std.math.add(u32, self.others.height, self.line.height) catch return invalid;
        }
        self.line = .{};
    }

    pub fn check(self: Lines, limit_width: u32, limit_height: u32, width: u32, height: u32) !void {
        if (self.others.width > limit_width or self.others.height > limit_height) return invalid;
        if (self.selected) |target| {
            if (width > limit_width -| target.width or @max(height, target.height) > limit_height - self.others.height)
                return invalid;
        }
    }
};
