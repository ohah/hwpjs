//! Re-read an HWP containing a single final CLICK_HERE start. This proves
//! preservation of the control and its paragraph, never the editable range.
const std = @import("std");
const package = @import("../hwpx/package.zig");
const Tree = @import("../hwpx/xml_part_tree.zig").Tree;
const hp = @import("../hwpx/document_xml.zig").paragraph_uri;
const A = std.mem.Allocator;
const S = []const u8;
const eq = @import("hwp5_source.zig").eq;

pub fn verify(backing: A, source: *const package.Document, sections: []const Tree, hwp: S) anyerror!bool {
    if (sections.len != 1 or hwp.len > @import("../hwp5/text_source.zig").cfb_limits.max_input_bytes) return false;
    var arena = std.heap.ArenaAllocator.init(backing);
    defer arena.deinit();
    const a = arena.allocator();
    const original = try terminal(a, &sections[0]) orelse return false;
    var back = try @import("root.zig").exportHwpx(backing, hwp, .{ .kind = .unknown_field, .count = 1 });
    defer back.deinit();
    const restored = try package.inspectDocument(a, back.bytes, .{});
    const trees = try restored.readXmlTrees(a, .{});
    if (trees.sections.len != 1) return false;
    const actual = try terminal(a, &trees.sections[0]) orelse return false;
    if (original.ordinal != actual.ordinal or !eq(original.paragraph, actual.paragraph)) return false;
    return @import("empty_frames.zig").sameMedia(backing, a, source, &restored);
}

// HWP -> HWPX can preserve a dangling start in a cell, too. Require the
// same single warning at both reads, every section byte and all media.
// The two internal calls check a warning and do not re-enter verification.
pub fn verifyExport(backing: A, hwpx: S) anyerror!bool {
    var arena = std.heap.ArenaAllocator.init(backing);
    defer arena.deinit();
    const a = arena.allocator();
    var trial = try @import("hwp5.zig").checkUnclosedClick(backing, hwpx);
    defer trial.deinit();
    var again = try @import("root.zig").exportHwpx(backing, trial.bytes, .{ .kind = .unknown_field, .count = 1 });
    defer again.deinit();
    const original = try package.inspectDocument(a, hwpx, .{});
    const restored = try package.inspectDocument(a, again.bytes, .{});
    const before = try original.readXmlTrees(a, .{});
    const after = try restored.readXmlTrees(a, .{});
    if (before.sections.len != after.sections.len) return false;
    for (before.sections, after.sections) |x, y| if (!eq(x.source, y.source)) return false;
    return @import("empty_frames.zig").sameMedia(backing, a, &original, &restored);
}

const Terminal = struct { ordinal: usize, paragraph: S };

fn terminal(a: A, tree: *const Tree) !?Terminal {
    const nodes = tree.elements;
    var first: ?usize = null;
    var ordinal: usize = 0;
    for (nodes, 0..) |node, i| {
        if (node.is(hp, "fieldEnd")) return null;
        if (node.is(hp, "fieldBegin")) {
            if (first != null) return null;
            first = i;
        }
        if (node.parent == 0) {
            if (!node.is(hp, "p")) return null;
            ordinal += 1;
        }
    }
    const field = first orelse return null;
    const kind = try tree.attributeValue(a, field, "", "type") orelse return null;
    if (!eq(kind.borrowedNormalizedUtf8() orelse return null, "CLICK_HERE")) return null;
    const p = nodes[0].last_child orelse return null;
    const run = nodes[p].first_child orelse return null;
    const ctrl = nodes[run].first_child orelse return null;
    if (!nodes[run].is(hp, "run") or !nodes[ctrl].is(hp, "ctrl") or
        nodes[ctrl].first_child != field or nodes[field].next_sibling != null) return null;
    if (nodes[ctrl].next_sibling) |t| {
        if (!nodes[t].is(hp, "t") or !eq(tree.sourceOf(t), "<hp:t/>") or nodes[t].next_sibling != null) return null;
    }
    var next = nodes[run].next_sibling;
    var text = false;
    while (next) |i| : (next = nodes[i].next_sibling) {
        if (nodes[i].is(hp, "linesegarray") and nodes[i].next_sibling == null) break;
        if (!nodes[i].is(hp, "run")) return null;
        const t = nodes[i].first_child orelse return null;
        if (!nodes[t].is(hp, "t") or nodes[t].first_child != null or nodes[t].next_sibling != null) return null;
        if (nodes[t].end_tag) |end| {
            if (end.start > nodes[t].start_tag.end) text = true;
        }
    }
    if (!text) return null;

    // Only the writer's default order on this field and an empty text
    // placeholder in this control run may be implicit in the source.
    const tag = nodes[field].start_tag;
    const split = tag.start + (std.mem.indexOf(u8, tree.source[tag.start..tag.end], " fieldid=\"") orelse return null);
    const end = nodes[ctrl].end;
    const raw = tree.source;
    const paragraph = try std.mem.concat(a, u8, &.{
        raw[nodes[p].start_tag.start..split],
        if (try tree.attributeValue(a, field, "", "zorder") == null) " zorder=\"-1\"" else "",
        raw[split..end],
        if (nodes[ctrl].next_sibling == null) "<hp:t/>" else "",
        raw[end..nodes[p].end],
    });
    return .{ .ordinal = ordinal, .paragraph = paragraph };
}
