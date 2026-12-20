//! Retained pictures in a single cell paragraph. A matching tag alone cannot
//! authorize an anchor or determine the remaining horizontal space.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const picture = @import("image_insertion_xml.zig");
const input = @import("../image/picture_input.zig");
const unsupported = error.UnsupportedPictureInsertionHost;

pub const Summary = struct {
    count: usize = 0,
    width: u32 = 0,
    height: u32 = 0,

    pub fn add(self: *Summary, a: std.mem.Allocator, tree: *const Tree, node: usize) !void {
        const box = try @import("picture_geometry_values.zig").read(a, tree, node);
        const w = box.width orelse return unsupported;
        const h = box.height orelse return unsupported;
        if (w == 0 or h == 0 or box.treat_as_character != true or @import("run_anchor.zig").kind(tree, node) != .picture) return unsupported;
        self.width = std.math.add(u32, self.width, w) catch return error.InvalidPictureInsertionSize;
        self.height = @max(self.height, h);
        self.count += 1;
    }
};

/// Compare ordered fragments including their resource identities. Run splits
/// and changes to nearby text may move physical element indices.
pub const Cursor = struct {
    tree: *const Tree,
    paragraph: usize,
    index: usize,

    pub fn init(tree: *const Tree, paragraph: usize) Cursor {
        return .{ .tree = tree, .paragraph = paragraph, .index = paragraph + 1 };
    }
    pub fn next(self: *Cursor) ?[]const u8 {
        const elements = self.tree.elements;
        while (self.index < elements.len and elements[self.index].start_tag.start < elements[self.paragraph].end) {
            const node = self.index;
            self.index += 1;
            if (fields.childIs(self.tree, node, "pic")) return self.tree.sourceOf(node);
        }
        return null;
    }
};

pub fn sameOriginals(live: Cursor, saved: Cursor, count: usize) bool {
    var l = live;
    var r = saved;
    for (0..count) |_| {
        if (!std.mem.eql(u8, l.next() orelse return false, r.next() orelse return false)) return false;
    }
    return l.next() == null and r.next() == null;
}

/// Sibling paragraphs are preserved exactly across materialization. Only
/// following paragraphs can lose a validated trailing line cache on insert.
/// Compare by member order because later physical indices may move.
pub fn sameSiblings(before: Cursor, after: Cursor, inserted: bool) bool {
    const left = before.tree;
    const right = after.tree;
    var old = left.elements[left.elements[before.paragraph].parent orelse return false].first_child;
    var new = right.elements[right.elements[after.paragraph].parent orelse return false].first_child;
    var past_target = false;
    while (old) |p| {
        const q = new orelse return false;
        old = left.elements[p].next_sibling;
        new = right.elements[q].next_sibling;
        if (p == before.paragraph or q == after.paragraph) {
            if (p != before.paragraph or q != after.paragraph) return false;
            past_target = true;
            continue;
        }
        const source = left.sourceOf(p);
        const actual = right.sourceOf(q);
        if (inserted and past_target) {
            if (left.elements[p].last_child) |node| {
                if (fields.childIs(left, node, "linesegarray")) {
                    const start = left.elements[node].start_tag.start - left.elements[p].start_tag.start;
                    const end = left.elements[node].end - left.elements[p].start_tag.start;
                    if (actual.len != source.len - (end - start) or !std.mem.startsWith(u8, actual, source[0..start]) or
                        !std.mem.endsWith(u8, actual, source[end..])) return false;
                    continue;
                }
            }
        }
        if (!std.mem.eql(u8, source, actual)) return false;
    }
    return past_target and new == null;
}

/// Use the writer's own canonical fragment and actual embedded raster dimensions.
/// The new package has already been reopened and its image links resolved.
pub fn verifyEmbedded(a: std.mem.Allocator, doc: *const @import("package.zig").Document, tree: *const Tree, list: usize, sites: []const @import("picture_image_links.zig").Site, expected: usize) !void {
    var ids: std.AutoHashMapUnmanaged(u32, void) = .empty;
    defer ids.deinit(a);
    var resources: std.AutoHashMapUnmanaged(usize, void) = .empty;
    defer resources.deinit(a);
    for (sites) |site| {
        const node = site.picture_element_index;
        const run = tree.elements[node].parent orelse continue;
        const paragraph = tree.elements[run].parent orelse continue;
        if (tree.elements[paragraph].parent != list) continue;
        if (site.target.state != .embedded) return unsupported;
        const item = site.target.item_index orelse return unsupported;
        if ((try resources.getOrPut(a, item)).found_existing) return unsupported;
        const object = try fields.optionalUnsigned(a, tree, node, "id", 4096) orelse return unsupported;
        const instance = try fields.optionalUnsigned(a, tree, node, "instid", 4096) orelse return unsupported;
        for ([_]u32{ object, instance }) |id| if ((try ids.getOrPut(a, id)).found_existing) return unsupported;
        const bytes = try @import("embedded_image_source_bytes.zig").read(doc.archive, doc.manifest, item, input.max_image_bytes);
        defer a.free(bytes);
        const raster = try input.inspectRaster(bytes, input.max_image_bytes);
        if (!std.mem.eql(u8, raster.media.mime, doc.manifest.items[item].media_type)) return unsupported;
        const box = try @import("picture_geometry_values.zig").read(a, tree, node);
        const raw = try picture.create(a, .{ .width = box.width orelse return unsupported, .height = box.height orelse return unsupported }, raster.pixels, .{ .object_id = object, .instance_id = instance, .resource_id = site.id orelse return unsupported }, 4096);
        defer a.free(raw);
        if (!std.mem.eql(u8, raw, tree.sourceOf(node))) return unsupported;
    }
    if (resources.count() != expected) return error.PictureInsertionVerificationFailed;
}
