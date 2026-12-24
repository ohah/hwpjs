//! Branch frames for field ownership checks. Building them walks the whole
//! section, so an attached read scope builds them once and lends them.
const std = @import("std");
const selection = @import("xml_tree_selection.zig");
const Tree = @import("xml_part_tree.zig").Tree;

fn build(a: std.mem.Allocator, tree: *const Tree) ![]selection.Frame {
    return selection.build(a, tree, .{ .mode = .selected }, 4096);
}

/// Owned by one read scope. The scope blocks edits, so the tree stays the same.
pub const Scoped = struct {
    allocator: std.mem.Allocator,
    rows: ?[]selection.Frame = null,
    /// What a section-wide field check already accepted in this scope.
    verified: ?Evidence = null,

    fn get(self: *Scoped, tree: *const Tree) ![]const selection.Frame {
        if (self.rows == null) self.rows = try build(self.allocator, tree);
        return self.rows.?;
    }
    pub fn deinit(self: *Scoped) void {
        if (self.rows) |rows| self.allocator.free(rows);
        self.* = undefined;
    }
};

/// The exact values a check looked at. Another marker report, range or frame list is another question.
pub const Evidence = struct {
    markers: usize,
    marker_count: usize,
    ranges: usize,
    range_count: usize,
    frames: usize,
    frame_count: usize,

    pub fn of(markers: anytype, ranges: anytype, frames: []const selection.Frame) Evidence {
        return .{
            .markers = @intFromPtr(markers.ptr),
            .marker_count = markers.len,
            .ranges = @intFromPtr(ranges.ptr),
            .range_count = ranges.len,
            .frames = @intFromPtr(frames.ptr),
            .frame_count = frames.len,
        };
    }
};

/// The open scope of this very section, not of a copy that borrowed its pointer.
pub fn scoped(section: anytype) ?*Scoped {
    const cache = section.paragraph_query_cache orelse return null;
    if (cache.owner != section or !cache.valid()) return null;
    return cache.field_frames;
}

pub const Lease = struct {
    rows: []const selection.Frame,
    owner: ?std.mem.Allocator,
    pub fn deinit(self: Lease) void {
        if (self.owner) |a| a.free(self.rows);
    }
};

pub fn lease(a: std.mem.Allocator, section: anytype) !Lease {
    if (section.paragraph_query_cache) |cache| if (cache.valid()) if (cache.field_frames) |lent|
        return .{ .rows = try lent.get(&section.tree), .owner = null };
    return .{ .rows = try build(a, &section.tree), .owner = a };
}
