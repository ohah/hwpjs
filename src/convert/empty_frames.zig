//! Only a source frame that survives an independent read of the emitted HWP
//! can be reported as preserved. A missing file or unrecognized XML stays a loss.
const std = @import("std");
const package = @import("../hwpx/package.zig");
const Tree = @import("../hwpx/xml_part_tree.zig").Tree;
const xml = @import("../hwpx/document_xml.zig");
const limits = @import("../hwp5/text_source.zig").cfb_limits;
const A = std.mem.Allocator;
const Digests = std.AutoHashMapUnmanaged([32]u8, usize);

pub fn verify(backing: A, source: *const package.Document, sections: []const Tree, hwp: []const u8, count: usize, equation: bool) anyerror!bool {
    if (hwp.len > limits.max_input_bytes) return false;
    var arena = std.heap.ArenaAllocator.init(backing);
    defer arena.deinit();
    const a = arena.allocator();
    var back = try @import("root.zig").exportHwpx(backing, hwp, count);
    defer back.deinit();
    const restored = try package.inspectDocument(a, back.bytes, .{});
    const trees = try restored.readXmlTrees(a, .{});
    if (trees.sections.len != sections.len) return false;
    const frame = if (equation) "ole" else "pic";
    var matched: usize = 0;
    for (sections, trees.sections) |*before, *after| {
        var i: usize = 0;
        var j: usize = 0;
        while (nextFrame(before, &i, frame)) |left| {
            const right = nextFrame(after, &j, frame) orelse return false;
            const empty = try isEmpty(a, before, left, equation);
            if (empty != try isEmpty(a, after, right, equation)) return false;
            if (!empty) continue;
            const original = before.sourceOf(left);
            const actual = after.sourceOf(right);
            if (!std.mem.eql(u8, original, actual)) {
                if (std.mem.indexOf(u8, original, "\r\n") == null) return false;
                const lf = try std.mem.replaceOwned(u8, a, original, "\r\n", "\n");
                if (!std.mem.eql(u8, lf, actual)) return false;
            }
            matched += 1;
        }
        if (nextFrame(after, &j, frame) != null) return false;
    }
    if (matched != count) return false;
    var digests: Digests = .empty;
    try compareMedia(backing, a, source, &digests, false);
    try compareMedia(backing, a, &restored, &digests, true);
    return digests.count() == 0;
}

fn nextFrame(tree: *const Tree, offset: *usize, frame: []const u8) ?usize {
    while (offset.* < tree.elements.len) {
        const i = offset.*;
        offset.* += 1;
        if (tree.elements[i].is(xml.paragraph_uri, frame)) return i;
    }
    return null;
}

fn isEmpty(a: A, tree: *const Tree, i: usize, equation: bool) !bool {
    if (equation) {
        const kind = try tree.attributeValue(a, i, "", "objectType") orelse return false;
        if (!std.mem.eql(u8, kind.borrowedNormalizedUtf8() orelse return false, "EQUATION")) return false;
        const ref = try tree.attributeValue(a, i, "", "binaryItemIDRef") orelse return false;
        return (ref.borrowedNormalizedUtf8() orelse return false).len == 0;
    }
    var child = tree.elements[i].first_child;
    while (child) |id| : (child = tree.elements[id].next_sibling) {
        if (!tree.elements[id].is(xml.core_uri, "img")) continue;
        const ref = try tree.attributeValue(a, id, "", "binaryItemIDRef") orelse return false;
        return (ref.borrowedNormalizedUtf8() orelse return false).len == 0;
    }
    return false;
}

// File names are reallocated on export. Compare bytes with multiplicity,
// including unused parts, decoding only one bounded entry at a time.
fn compareMedia(backing: A, a: A, doc: *const package.Document, digests: *Digests, restored: bool) !void {
    var archive = doc.archive;
    archive.allocator = backing;
    var remaining: usize = limits.max_total_stream_bytes;
    for (archive.entries) |entry| {
        if (!std.mem.startsWith(u8, entry.name, "BinData/")) continue;
        const bytes = try archive.decode(entry, @min(remaining, limits.max_stream_bytes));
        defer backing.free(bytes);
        remaining -= bytes.len;
        var hash: [32]u8 = undefined;
        std.crypto.hash.sha2.Sha256.hash(bytes, &hash, .{});
        if (restored) {
            const value = digests.getPtr(hash) orelse return error.MediaChanged;
            value.* -= 1;
            if (value.* == 0) _ = digests.remove(hash);
        } else {
            const slot = try digests.getOrPut(a, hash);
            if (!slot.found_existing) slot.value_ptr.* = 0;
            slot.value_ptr.* += 1;
        }
    }
}
