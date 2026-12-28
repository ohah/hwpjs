//! A memo field may point to a list stored in another HWP section.
//! Build a sparse document index on first use, retaining at most one
//! extra decoded section. The regular section writer owns its own tree.
const std = @import("std");
const Source = @import("../hwp5/text_source.zig").Source;
const Tree = @import("../hwp5/body/tree.zig").Tree;
const memo = @import("../hwp5/body/memo_list.zig");
const Iterator = @import("../hwp5/record.zig").Iterator;
const A = std.mem.Allocator;

pub const Target = struct { tree: *const Tree, parent: usize, list: usize };
pub const Index = struct {
    // A duplicate number has no unambiguous owner.
    owners: std.AutoHashMapUnmanaged(u32, ?usize) = .empty,
    indexed: bool = false,
    cache: ?struct { section: usize, bytes: []const u8, tree: Tree } = null,

    fn release(self: *Index, a: A) void {
        if (self.cache) |*entry| {
            entry.tree.deinit(a);
            a.free(entry.bytes);
            self.cache = null;
        }
    }

    pub fn deinit(self: *Index, a: A) void {
        self.release(a);
        self.owners.deinit(a);
    }

    fn scan(self: *Index, a: A, src: *const Source) !void {
        for (0..src.section_count) |section| {
            const bytes = try src.decodeSection(a, section);
            defer a.free(bytes);
            var records = Iterator.init(bytes, .{});
            while (try records.next()) |rec| {
                if (rec.tag != memo.tag or rec.level != 1) continue;
                const marker = try memo.Header.parse(rec.payload);
                const slot = try self.owners.getOrPut(a, marker.memo_index);
                slot.value_ptr.* = if (slot.found_existing) null else section;
            }
        }
        self.indexed = true;
    }

    pub fn find(self: *Index, a: A, src: *const Source, current: usize, local: *const Tree, number: u32) !?Target {
        var tree = local;
        if (src.section_count > 1) {
            if (!self.indexed) try self.scan(a, src);
            const section = (self.owners.get(number) orelse return null) orelse return null;
            if (section != current) {
                if (self.cache == null or self.cache.?.section != section) {
                    self.release(a);
                    const bytes = try src.decodeSection(a, section);
                    errdefer a.free(bytes);
                    self.cache = .{ .section = section, .bytes = bytes, .tree = try @import("../hwp5/edit/source_tree.zig").parse(a, bytes, src.header.version(), .{}) };
                }
                tree = &self.cache.?.tree;
            }
        }
        var result: ?Target = null;
        for (tree.nodes, 0..) |node, i| {
            if (node.record.value != .memo_list or node.record.framing.level != 1 or node.record.value.memo_list.memo_index != number) continue;
            if (result != null or node.subtree_end != i + 1 or i + 1 == tree.nodes.len) return null;
            const parent = node.parent orelse return null;
            const list = tree.nodes[i + 1];
            if (list.parent != parent or list.record.value != .list_header or list.subtree_end >= tree.nodes[parent].subtree_end) return null;
            const first = tree.nodes[list.subtree_end];
            if (first.parent != parent or first.record.value != .header) return null;
            result = .{ .tree = tree, .parent = parent, .list = i + 1 };
        }
        return result;
    }
};
