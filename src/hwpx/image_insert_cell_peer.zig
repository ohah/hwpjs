//! Retained inline objects in a single cell paragraph. A matching tag alone cannot
//! authorize an anchor or determine the remaining horizontal space.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const picture = @import("image_insertion_xml.zig");
const input = @import("../image/picture_input.zig");
const unsupported = error.UnsupportedPictureInsertionHost;

pub const Summary = @import("../image/cell_picture_lines.zig").Lines;

pub fn addPicture(lines: *Summary, a: std.mem.Allocator, tree: *const Tree, node: usize) !void {
    const box = try @import("picture_geometry_values.zig").read(a, tree, node);
    const w = box.width orelse return unsupported;
    const h = box.height orelse return unsupported;
    if (w == 0 or h == 0 or box.treat_as_character != true or @import("run_anchor.zig").kind(tree, node) != .picture) return unsupported;
    try lines.add(w, h);
}

const chart_pair = @import("chart_pair_target.zig");

pub fn retainedAnchor(tree: *const Tree, node: usize) bool {
    return switch (@import("run_anchor.zig").kind(tree, node) orelse return false) {
        .picture, .equation => true,
        .conditional_object => @import("run_switch_anchor.zig").supported(tree, node),
        else => false,
    };
}

fn number(a: std.mem.Allocator, tree: *const Tree, node: usize, key: []const u8) !u32 {
    const value = try fields.optionalUnsigned(a, tree, node, key, 32) orelse return unsupported;
    return if (value == 0) unsupported else value;
}

fn reference(a: std.mem.Allocator, tree: *const Tree, node: usize, key: []const u8) ![]u8 {
    const value = try tree.attributeValue(a, node, "", key) orelse return unsupported;
    return value.toUtf8(a, 256);
}

/// Measure only a checked, directly owned equation or the exact inline
/// chart + OLE switch. The two representations occupy one display unit.
pub fn addInline(lines: *Summary, a: std.mem.Allocator, tree: *const Tree, p: usize, node: usize) !void {
    const equation = fields.childIs(tree, node, "equation");
    const pair = if (equation) null else try chart_pair.objects(tree, node);
    const shape = if (pair) |objects| objects.chart else node;
    const sz = tree.elements[shape].first_child orelse return unsupported;
    if (!fields.childIs(tree, sz, "sz")) return unsupported;
    const w = try number(a, tree, sz, "width");
    const h = try number(a, tree, sz, "height");
    if (pair) |objects| {
        const chart = try reference(a, tree, shape, "chartIDRef");
        defer a.free(chart);
        const binary = try reference(a, tree, objects.ole, "binaryItemIDRef");
        defer a.free(binary);
        const xml = try @import("chart_create_host.zig").physicalXml(a, .{ .width = w, .height = h }, try number(a, tree, shape, "id"), try number(a, tree, objects.ole, "id"), try number(a, tree, objects.ole, "instid"), chart, binary);
        defer a.free(xml);
        if (!std.mem.eql(u8, tree.sourceOf(node), xml)) return unsupported;
    } else {
        const current = try @import("equation_display_sites.zig").cellInlinePrintSource(a, tree, node, p) orelse return unsupported;
        if (current.list_node != tree.elements[p].parent) return unsupported;
    }
    try lines.add(w, h);
}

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
            const run = elements[node].parent orelse continue;
            if (elements[run].parent == self.paragraph and retainedAnchor(self.tree, node))
                return self.tree.sourceOf(node);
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

/// Insertion peers and a single selected cell picture must match the same
/// generated XML and embedded raster. Resource sharing is a separate check.
pub fn verifyPicture(a: std.mem.Allocator, doc: *const @import("package.zig").Document, tree: *const Tree, node: usize, item: usize, resource: []const u8) !picture.Identity {
    const object = try fields.optionalUnsigned(a, tree, node, "id", 4096) orelse return unsupported;
    const instance = try fields.optionalUnsigned(a, tree, node, "instid", 4096) orelse return unsupported;
    const identity = picture.Identity{ .object_id = object, .instance_id = instance, .resource_id = resource };
    const bytes = try @import("embedded_image_source_bytes.zig").read(doc.archive, doc.manifest, item, input.max_image_bytes);
    defer doc.archive.allocator.free(bytes);
    const raster = try input.inspectRaster(bytes, input.max_image_bytes);
    if (!std.mem.eql(u8, raster.media.mime, doc.manifest.items[item].media_type)) return unsupported;
    const box = try @import("picture_geometry_values.zig").read(a, tree, node);
    // Rebuild all XML, including the four canonical crop integers. A smaller
    // right or bottom edge does not change the resource's source extent.
    const crop = try @import("picture_crop_values.zig").read(a, tree, node);
    const raw = picture.withCrop(a, .{ .width = box.width orelse return unsupported, .height = box.height orelse return unsupported }, raster.pixels, identity, 4096, .{
        .left = crop.clip[0] orelse return unsupported,
        .right = crop.clip[1] orelse return unsupported,
        .top = crop.clip[2] orelse return unsupported,
        .bottom = crop.clip[3] orelse return unsupported,
    }) catch |err| switch (err) {
        error.InvalidPictureCropRectangle => return unsupported,
        else => return err,
    };
    defer a.free(raw);
    if (!std.mem.eql(u8, raw, tree.sourceOf(node))) return unsupported;
    return identity;
}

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
        const identity = try verifyPicture(a, doc, tree, node, item, site.id orelse return unsupported);
        for ([_]u32{ identity.object_id, identity.instance_id }) |id| if ((try ids.getOrPut(a, id)).found_existing) return unsupported;
    }
    var count: usize = resources.count();
    var charts: std.StringHashMapUnmanaged(void) = .empty;
    defer charts.deinit(a);
    var budget: usize = 128 * 1024 * 1024;
    // Non-picture peers neither consume picture IDs nor authorize missing
    // pictures. Count the actual direct child objects, including siblings.
    var index = list + 1;
    while (index < tree.elements.len and tree.elements[index].start_tag.start < tree.elements[list].end) : (index += 1) {
        const run = tree.elements[index].parent orelse continue;
        const p = tree.elements[run].parent orelse continue;
        if (tree.elements[p].parent != list or !retainedAnchor(tree, index) or fields.childIs(tree, index, "pic")) continue;
        if (fields.childIs(tree, index, "equation")) {
            if ((try ids.getOrPut(a, try number(a, tree, index, "id"))).found_existing) return unsupported;
        } else {
            const owners = try chart_pair.objects(tree, index);
            for ([_]u32{ try number(a, tree, owners.chart, "id"), try number(a, tree, owners.ole, "id"), try number(a, tree, owners.ole, "instid") }) |id| {
                if ((try ids.getOrPut(a, id)).found_existing) return unsupported;
            }
            // Pair resolution also checks this physical section. Bound total
            // decompression work across many switches in a single cell.
            budget = std.math.sub(usize, budget, tree.source.len) catch return unsupported;
            var pair = try chart_pair.resolve(a, doc, tree, index);
            defer pair.deinit(a);
            if (pair.declared_external) return unsupported;
            for ([_][]const u8{ pair.chart_path, pair.ole_path }) |path| {
                const entry = doc.archive.find(path) orelse return unsupported;
                budget = std.math.sub(usize, budget, entry.uncompressed_size) catch return unsupported;
                if ((try charts.getOrPut(a, entry.name)).found_existing) return unsupported;
            }
            try @import("chart_create_package.zig").verifyChartBytes(a, doc, pair.chart_path, pair.ole_path, null);
        }
        count += 1;
    }
    if (count != expected) return error.PictureInsertionVerificationFailed;
}
