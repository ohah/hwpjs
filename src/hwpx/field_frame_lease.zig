//! Branch frames for field ownership checks. Building them reads the whole
//! section XML again, so an attached read scope builds them once and lends them.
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

    fn get(self: *Scoped, tree: *const Tree) ![]const selection.Frame {
        if (self.rows == null) self.rows = try build(self.allocator, tree);
        return self.rows.?;
    }
    pub fn deinit(self: *Scoped) void {
        if (self.rows) |rows| self.allocator.free(rows);
        self.* = undefined;
    }
};

pub const Lease = struct {
    rows: []const selection.Frame,
    owner: ?std.mem.Allocator,
    pub fn deinit(self: Lease) void {
        if (self.owner) |a| a.free(self.rows);
    }
};

pub fn lease(a: std.mem.Allocator, section: anytype) !Lease {
    if (section.paragraph_query_cache) |cache| if (cache.valid()) if (cache.field_frames) |scoped|
        return .{ .rows = try scoped.get(&section.tree), .owner = null };
    return .{ .rows = try build(a, &section.tree), .owner = a };
}
