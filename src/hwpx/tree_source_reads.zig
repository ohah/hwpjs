//! What a save reads from the source of a section every time, kept with that source.
//! The source of an open section never changes, so its texts, their places, its paragraphs and the
//! stored lines read the same at every save. Only the owner of a live session turns this on.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const sites_mod = @import("text_sites.zig");
const scanner = @import("section_text.zig");

pub const Structure = struct {
    locations: []scanner.Location,
    paragraphs: @import("paragraph_structure_values.zig").Values,
    fn deinit(self: *Structure, a: std.mem.Allocator) void {
        self.paragraphs.deinit(a);
        a.free(self.locations);
        self.* = undefined;
    }
};

pub const Memo = struct {
    allocator: std.mem.Allocator,
    source: []const u8,
    elements: usize,
    options: ?sites_mod.Options = null,
    sites: ?sites_mod.Sites = null,
    structure: ?Structure = null,
    lines: @import("changed_text_line_cache_save.zig").Memory = .{},

    pub fn destroy(self: *Memo) void {
        const a = self.allocator;
        self.lines.deinit(a);
        if (self.structure) |*value| value.deinit(a);
        if (self.sites) |*value| value.deinit(a);
        a.destroy(self);
    }
    /// A copy of the tree that points at another source reads for itself.
    pub fn of(tree: *const Tree) ?*Memo {
        const self = tree.memo orelse return null;
        if (self.source.ptr != tree.source.ptr or self.source.len != tree.source.len or self.elements != @intFromPtr(tree.elements.ptr)) return null;
        return self;
    }
};

/// Without memory for it a session saves the way it does without.
pub fn attach(session: *@import("editor_session.zig").Session) void {
    for (session.sections) |*section| {
        const tree = if (section.owned_rebased_basis) |*basis| &basis.tree else if (section.original_basis) |basis| &basis.tree else continue;
        if (tree.memo != null) continue;
        const memo = session.allocator.create(Memo) catch return;
        memo.* = .{ .allocator = session.allocator, .source = tree.source, .elements = @intFromPtr(tree.elements.ptr) };
        tree.memo = memo;
        section.refreshSourceAliases();
    }
}

/// Reads through the memory of the tree, or for this one save when it has none.
pub const Reading = struct {
    allocator: std.mem.Allocator,
    tree: *const Tree,
    options: sites_mod.Options,
    memo: ?*Memo,
    own_sites: ?sites_mod.Sites = null,
    own_structure: ?Structure = null,

    pub fn init(a: std.mem.Allocator, tree: *const Tree, options: sites_mod.Options) Reading {
        var memo = Memo.of(tree);
        if (memo) |held| {
            if (held.options) |known| {
                if (!std.meta.eql(known, options)) memo = null;
            } else held.options = options;
        }
        return .{ .allocator = a, .tree = tree, .options = options, .memo = memo };
    }
    pub fn deinit(self: *Reading) void {
        if (self.own_structure) |*value| value.deinit(self.allocator);
        if (self.own_sites) |*value| value.deinit(self.allocator);
        self.* = undefined;
    }
    pub fn sites(self: *Reading) !*const sites_mod.Sites {
        const held = if (self.memo) |memo| &memo.sites else &self.own_sites;
        if (held.* == null) held.* = try sites_mod.collect(self.owner(), self.tree, self.options);
        return &held.*.?;
    }
    pub fn structure(self: *Reading) !*const Structure {
        const texts = try self.sites();
        const held = if (self.memo) |memo| &memo.structure else &self.own_structure;
        if (held.* == null) {
            const a = self.owner();
            const locations = try @import("text_site_locations.zig").build(a, self.tree, texts, self.options);
            errdefer a.free(locations);
            var counters: scanner.Report = .{};
            const paragraphs = try @import("paragraph_structure_collect.zig").collect(a, self.tree, texts, locations, self.options, &counters);
            held.* = .{ .locations = locations, .paragraphs = paragraphs };
        }
        return &held.*.?;
    }
    fn owner(self: *const Reading) std.mem.Allocator {
        return if (self.memo) |memo| memo.allocator else self.allocator;
    }
};

const editor = @import("editor_session.zig");
fn pair(a: std.mem.Allocator, bytes: []const u8) ![2]editor.Session {
    var kept = try editor.open(a, bytes, .{});
    errdefer kept.deinit();
    attach(&kept);
    return .{ kept, try editor.open(a, bytes, .{}) };
}

test "a session that keeps its source readings saves the same bytes as one that reads again" {
    const a = std.testing.allocator;
    for ([_][]const u8{ "charshape", "table", "headerfooter" }) |name| {
        const path = try std.fmt.allocPrint(a, "legacy/rust/crates/hwp-core/tests/fixtures/{s}.hwpx", .{name});
        defer a.free(path);
        const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(8_000_000));
        defer a.free(bytes);
        var both = try pair(a, bytes);
        defer for (&both) |*session| session.deinit();
        var random = std.Random.DefaultPrng.init(17);
        for (0..12) |_| {
            const draw = random.random();
            const section = draw.uintLessThan(usize, both[0].sections.len);
            const part = &both[0].sections[section];
            const paragraph = draw.intRangeAtMost(usize, part.first_paragraph, part.last_paragraph);
            const start = draw.uintLessThan(u32, 4);
            const kind = draw.uintLessThan(u8, 3);
            var outcome: [2]anyerror!bool = undefined;
            for (&both, &outcome) |*session, *result| result.* = switch (kind) {
                0 => session.splice(section, paragraph, start, 0, "가"),
                1 => session.splitParagraph(section, paragraph, start, 0),
                else => session.mergeParagraph(section, paragraph),
            };
            try std.testing.expectEqual(outcome[1], outcome[0]);
            const kept = try both[0].save();
            defer a.free(kept);
            const plain = try both[1].save();
            defer a.free(plain);
            try std.testing.expectEqualSlices(u8, plain, kept);
        }
        try std.testing.expect(both[0].sections[0].tree.memo.?.sites != null);
        try std.testing.expect(both[1].sections[0].tree.memo == null);
    }
}
