//! Exact observed unlinked grouped textbox list profile; no interpretation of the opaque tail.
const std = @import("std");
const Paragraph = @import("../../model/document.zig").Paragraph;
const Tree = @import("../body/tree.zig").Tree;
const Version = @import("../version.zig").Version;
const component = @import("../body/shape_component.zig");
const rules = @import("../body/control_rules.zig");

pub const Source = struct {
    control_node: u32,
    root_node: u32,
    parent_container_node: u32,
    owner_node: u32,
    list_node: u32,
    paragraph_node: u32,
    paragraph: u32,
    plain_unlinked_group_text: bool = true,
};

const list_profile = [_]u8{
    1,    0,    0, 0, 0x20, 0, 0, 0,
    0,    0,    0, 0, 0,    0, 0, 0,
    0xf2, 0x0a, 0, 0,
} ++ @as([13]u8, @splat(0));

fn exactComponent(tree: Tree, index: usize, id: u32, depth: u16, layout: component.Layout) bool {
    const framing = tree.nodes[index].record.framing;
    if (framing.tag != component.tag) return false;
    const p = component.Component.parse(framing.payload, layout) catch return false;
    return p.id == id and p.group_count == depth and p.local_version == 1 and
        (layout != .double_id or p.second_id == id);
}

fn plainMember(tree: Tree, list: usize, owner: usize) ?usize {
    const list_node = tree.nodes[list];
    const payload = list_node.record.framing.payload;
    if (list != owner + 1 or list_node.subtree_end != list + 1 or
        payload.len != list_profile.len or
        !std.mem.eql(u8, payload[0..8], list_profile[0..8]) or
        !std.mem.eql(u8, payload[16..], list_profile[16..]) or
        tree.nodes[owner].subtree_end < list + 5) return null;
    // These are four signed Table90 inset words, independent of the opaque tail.
    for (0..4) |index| {
        if (std.mem.readInt(i16, payload[8 + 2 * index ..][0..2], .little) < 0) return null;
    }
    const paragraph = list + 1;
    const header = tree.nodes[paragraph];
    if (header.parent != owner or header.record.value != .header or
        (header.subtree_end != paragraph + 3 and header.subtree_end != paragraph + 4) or
        tree.nodes[owner].subtree_end != header.subtree_end + 1) return null;
    const text = tree.nodes[paragraph + 1];
    const style = tree.nodes[paragraph + 2];
    const rect = tree.nodes[header.subtree_end];
    if (text.parent != paragraph or text.record.value != .text or text.subtree_end != paragraph + 2 or
        style.parent != paragraph or style.record.framing.tag != 68 or style.subtree_end != paragraph + 3 or
        rect.parent != owner or rect.record.framing.tag != 79 or rect.subtree_end != header.subtree_end + 1 or
        rect.record.framing.payload.len != 33 or rect.record.framing.payload[0] != 0) return null;
    if (header.subtree_end == paragraph + 4) {
        const cache = tree.nodes[paragraph + 3];
        if (cache.parent != paragraph or cache.record.framing.tag != 69 or cache.subtree_end != paragraph + 4)
            return null;
    }
    const raw = text.record.framing.payload;
    if (raw.len < 4 or !std.mem.eql(u8, raw[raw.len - 2 ..], &.{ 13, 0 }) or
        !plainUtf16(raw[0 .. raw.len - 2])) return null;
    const runs = style.record.framing.payload;
    if (runs.len == 0 or runs.len % 8 != 0) return null;
    var previous: ?usize = null;
    var offset: usize = 0;
    while (offset < runs.len) : (offset += 8) {
        const start = std.mem.readInt(u32, runs[offset..][0..4], .little);
        if (start >= raw.len / 2 - 1 or
            std.unicode.utf16IsLowSurrogate(std.mem.readInt(u16, raw[@as(usize, start) * 2 ..][0..2], .little)) or
            (if (previous) |before| start <= before else start != 0)) return null;
        previous = start;
    }
    return paragraph;
}

fn plainUtf16(raw: []const u8) bool {
    if (raw.len == 0 or raw.len % 2 != 0) return false;
    var offset: usize = 0;
    while (offset < raw.len) {
        const code = std.mem.readInt(u16, raw[offset..][0..2], .little);
        offset += 2;
        if (code < 0x20 or (code >= 0x7f and code < 0xa0) or code >= 0xfffc) return false;
        if (std.unicode.utf16IsHighSurrogate(code)) {
            if (offset == raw.len or !std.unicode.utf16IsLowSurrogate(std.mem.readInt(u16, raw[offset..][0..2], .little)))
                return false;
            offset += 2;
        } else if (std.unicode.utf16IsLowSurrogate(code)) return false;
    }
    return true;
}

fn matchesCurrentText(owner: u32, current: Paragraph) bool {
    if (current.parent_node != owner or !current.text_present or current.tokens.len < 2 or
        current.deferred_direct_records > 1 or current.character_runs.len == 0 or
        (current.range_tags != null and current.range_tags.?.len != 0) or
        (current.field_attributes != null and current.field_attributes.?.len != 0) or
        (current.formula_results != null and current.formula_results.?.len != 0)) return false;
    const last = current.tokens[current.tokens.len - 1];
    if (last.kind != .control or last.encoding != .utf16le or
        !std.mem.eql(u8, last.raw, &.{ 13, 0 })) return false;
    var unit: usize = 0;
    var run: usize = 0;
    for (current.tokens[0 .. current.tokens.len - 1]) |token| {
        if (token.encoding != .utf16le or token.start_unit != unit or token.kind != .text or
            !plainUtf16(token.raw)) return false;
        if (run < current.character_runs.len and current.character_runs[run].start_unit == unit) {
            run += 1;
        } else if (unit == 0 or (run < current.character_runs.len and current.character_runs[run].start_unit < unit)) {
            return false;
        }
        unit += token.raw.len / 2;
    }
    return last.start_unit == unit and run == current.character_runs.len;
}

fn matchesRawText(tree: Tree, source: usize, current: Paragraph) bool {
    const raw = tree.nodes[source + 1].record.framing.payload;
    var offset: usize = 0;
    for (current.tokens) |token| {
        if (token.raw.len > raw.len - offset or
            !std.mem.eql(u8, raw[offset..][0..token.raw.len], token.raw)) return false;
        offset += token.raw.len;
    }
    const runs = tree.nodes[source + 2].record.framing.payload;
    if (offset != raw.len or runs.len / 8 != current.character_runs.len) return false;
    for (current.character_runs, 0..) |run, index| {
        const r = runs[index * 8 ..][0..8];
        if (run.start_unit != std.mem.readInt(u32, r[0..4], .little) or
            run.char_shape_id != std.mem.readInt(u32, r[4..8], .little)) return false;
    }
    return true;
}

pub fn read(a: std.mem.Allocator, raw: []const u8, version: Version, paragraphs: []const Paragraph) ![]Source {
    return readOwned(a, raw, version, paragraphs, false);
}

/// The edit session owns the current token/runs and retains immutable source
/// paragraph provenance even while its text differs from stored records.
pub fn readLive(a: std.mem.Allocator, raw: []const u8, version: Version, paragraphs: []const Paragraph) ![]Source {
    return readOwned(a, raw, version, paragraphs, true);
}

fn readOwned(a: std.mem.Allocator, raw: []const u8, version: Version, paragraphs: []const Paragraph, live: bool) ![]Source {
    if (version.raw != 0x05010001) return a.alloc(Source, 0);
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    _ = try @import("../body/shape_validation.zig").inspect(tree);
    var owners = try @import("current_paragraph_sources.zig").build(a, paragraphs);
    defer owners.deinit(a);
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    var root_links: std.AutoHashMapUnmanaged(usize, usize) = .empty;
    defer root_links.deinit(a);
    for (links.items, 0..) |link, index| {
        if (link.header_id != rules.drawing_id) continue;
        const entry = try root_links.getOrPut(a, link.control_node);
        if (entry.found_existing) return error.SourceBindingMismatch;
        entry.value_ptr.* = index;
    }
    const marker = try @import("../body/object_anchor_write.zig").create(rules.drawing_id);
    var out: std.ArrayList(Source) = .empty;
    errdefer out.deinit(a);
    for (tree.nodes, 0..) |node, list| {
        if (node.record.value != .list_header) continue;
        const owner = node.parent orelse continue;
        const source = plainMember(tree, list, owner) orelse continue;
        if (!exactComponent(tree, owner, rules.id("$rec"), 2, .single_id)) continue;
        const nested = tree.nodes[owner].parent orelse continue;
        if (!exactComponent(tree, nested, rules.id("$con"), 1, .single_id)) continue;
        const root = tree.nodes[nested].parent orelse continue;
        if (!exactComponent(tree, root, rules.id("$con"), 0, .double_id)) continue;
        const control = tree.nodes[root].parent orelse continue;
        const host = tree.nodes[control].parent orelse continue;
        if (tree.nodes[host].parent != null or tree.nodes[host].record.value != .header) continue;
        const link_index = root_links.get(control) orelse return error.SourceBindingMismatch;
        const link = links.items[link_index];
        const current_host = owners.get(@intCast(host)) orelse return error.SourceBindingMismatch;
        if (link.paragraph_node != host or link.code != 11 or link.identity != .exact or
            link.id != rules.drawing_id or paragraphs[current_host].parent_node != null)
            return error.SourceBindingMismatch;
        const source_text = tree.nodes[link.text_node].record.framing.payload;
        const offset = try std.math.mul(usize, link.start_unit, 2);
        if (offset > source_text.len or source_text.len - offset < marker.len or
            !std.mem.eql(u8, source_text[offset..][0..marker.len], &marker))
            return error.SourceBindingMismatch;
        const unit = try @import("current_control_anchor.zig").position(links.items, link_index, paragraphs[current_host]);
        var matches: usize = 0;
        for (paragraphs[current_host].tokens) |token| {
            if (token.encoding != .utf16le or token.kind != .control or !std.mem.eql(u8, token.raw, &marker)) continue;
            if (token.start_unit != unit) return error.SourceBindingMismatch;
            matches += 1;
        }
        if (matches != 1) return error.SourceBindingMismatch;
        const current = owners.get(@intCast(source)) orelse return error.SourceBindingMismatch;
        if (!matchesCurrentText(@intCast(owner), paragraphs[current]) or
            (!live and !matchesRawText(tree, source, paragraphs[current]))) continue;
        try out.append(a, .{
            .control_node = @intCast(control),
            .root_node = @intCast(root),
            .parent_container_node = @intCast(nested),
            .owner_node = @intCast(owner),
            .list_node = @intCast(list),
            .paragraph_node = @intCast(source),
            .paragraph = @intCast(current),
        });
    }
    return out.toOwnedSlice(a);
}
