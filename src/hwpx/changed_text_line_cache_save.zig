//! Drops the stored lines of paragraphs that changed. A reader that finds them would
//! set the new text on the old lines and keep the old height of a cell or a box.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const writer = @import("xml_source_writer.zig");

fn cacheOf(tree: *const Tree, paragraph: usize) ?usize {
    var next = tree.elements[paragraph].first_child;
    while (next) |node| : (next = tree.elements[node].next_sibling) if (fields.childIs(tree, node, "linesegarray")) return node;
    return null;
}

/// One child of the section: where it stands in the written section and in what is saved of it.
const Block = struct { start: usize, end: usize, out_start: usize, out_end: usize };
const Lines = std.StringHashMapUnmanaged(void);

/// The last section written with its result. Edits change a few paragraphs of it; the others
/// need no second look, for what happens to a child of the section depends on that child alone.
pub const Memory = struct {
    kept: ?Lines = null,
    xml: std.ArrayList(u8) = .empty,
    out: std.ArrayList(u8) = .empty,
    blocks: std.ArrayList(Block) = .empty,

    pub fn deinit(self: *Memory, a: std.mem.Allocator) void {
        if (self.kept) |*kept| kept.deinit(a);
        self.forget(a);
        self.* = undefined;
    }
    fn forget(self: *Memory, a: std.mem.Allocator) void {
        self.xml.clearAndFree(a);
        self.out.clearAndFree(a);
        self.blocks.clearAndFree(a);
    }
};

fn keptLines(a: std.mem.Allocator, source: *const Tree) !Lines {
    var kept: Lines = .empty;
    errdefer kept.deinit(a);
    for (source.elements, 0..) |_, index| if (fields.childIs(source, index, "p") and cacheOf(source, index) != null)
        try kept.put(a, source.sourceOf(index), {});
    return kept;
}

/// `xml` is `source` with everything pending written. A paragraph that reads the same
/// keeps its lines. What stands in a paragraph belongs to it, so a longer cell also
/// takes the line of its table along. In a list the paragraphs behind a changed one
/// move with it. The caller owns the result.
pub fn write(a: std.mem.Allocator, source: *const Tree, xml: []const u8, limit: usize) ![]u8 {
    if (xml.len > limit) return error.LimitExceeded;
    const memo = @import("tree_source_reads.zig").Memo.of(source) orelse {
        var kept = try keptLines(a, source);
        defer kept.deinit(a);
        if (kept.count() == 0) return a.dupe(u8, xml);
        return drop(a, &kept, source, xml, limit, null);
    };
    const memory = &memo.lines;
    if (memory.kept == null) memory.kept = try keptLines(memo.allocator, source);
    if (memory.kept.?.count() == 0) return a.dupe(u8, xml);
    if (try refresh(a, memo.allocator, memory, source, xml, limit)) |out| return out;
    memory.forget(memo.allocator);
    errdefer memory.forget(memo.allocator);
    const out = try drop(a, &memory.kept.?, source, xml, limit, .{ .a = memo.allocator, .blocks = &memory.blocks });
    errdefer a.free(out);
    try memory.xml.appendSlice(memo.allocator, xml);
    try memory.out.appendSlice(memo.allocator, out);
    return out;
}

/// Reads only the children of the section between the first and the last changed byte.
/// Null asks for the whole section, also when the changed part does not stand on its own.
fn refresh(a: std.mem.Allocator, owner: std.mem.Allocator, memory: *Memory, source: *const Tree, xml: []const u8, limit: usize) !?[]u8 {
    const last = memory.xml.items;
    const blocks = memory.blocks.items;
    if (blocks.len == 0) return null;
    const before = std.mem.findDiff(u8, last, xml) orelse return try a.dupe(u8, memory.out.items);
    const behind = sameEnd(last, xml, @min(last.len, xml.len) - before);
    const opening = blocks[0].start;
    const closing = last[blocks[blocks.len - 1].end..];
    if (before < opening or behind < closing.len) return null;
    var first: usize = 0;
    while (first < blocks.len and blocks[first].end <= before) first += 1;
    var next = blocks.len;
    while (next > first and blocks[next - 1].start >= last.len - behind) next -= 1;
    const from = if (first == 0) opening else blocks[first - 1].end;
    const to = if (next == blocks.len) blocks[next - 1].end else blocks[next].start;
    const out_from = if (first == 0) opening else blocks[first - 1].out_end;
    const out_to = if (next == blocks.len) blocks[next - 1].out_end else blocks[next].out_start;
    const part = xml[from .. xml.len - (last.len - to)];
    // A large part costs as much as all of it.
    if (part.len > xml.len / 2) return null;
    const alone = try std.mem.concat(a, u8, &.{ xml[0..opening], part, closing });
    defer a.free(alone);
    var found: std.ArrayList(Block) = .empty;
    defer found.deinit(a);
    const written = drop(a, &memory.kept.?, source, alone, limit, .{ .a = a, .blocks = &found }) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return null,
    };
    defer a.free(written);
    for (found.items) |*block| {
        block.start = block.start - opening + from;
        block.end = block.end - opening + from;
        block.out_start = block.out_start - opening + out_from;
        block.out_end = block.out_end - opening + out_from;
    }
    const result = written[opening .. written.len - closing.len];
    errdefer memory.forget(owner);
    for (blocks[next..]) |*block| {
        block.start = block.start - to + from + part.len;
        block.end = block.end - to + from + part.len;
        block.out_start = block.out_start - out_to + out_from + result.len;
        block.out_end = block.out_end - out_to + out_from + result.len;
    }
    try memory.blocks.replaceRange(owner, first, next - first, found.items);
    try memory.xml.replaceRange(owner, from, to - from, part);
    try memory.out.replaceRange(owner, out_from, out_to - out_from, result);
    return try a.dupe(u8, memory.out.items);
}

fn sameEnd(one: []const u8, other: []const u8, most: usize) usize {
    const word = @sizeOf(u64);
    var count: usize = 0;
    while (count + word <= most and std.mem.readInt(u64, one[one.len - count - word ..][0..word], .little) == std.mem.readInt(u64, other[other.len - count - word ..][0..word], .little)) count += word;
    while (count < most and one[one.len - count - 1] == other[other.len - count - 1]) count += 1;
    return count;
}

const Found = struct { a: std.mem.Allocator, blocks: *std.ArrayList(Block) };

fn drop(a: std.mem.Allocator, kept: *const Lines, source: *const Tree, xml: []const u8, limit: usize, found: ?Found) ![]u8 {
    var current = try @import("section_tree.zig").parse(a, xml, source.section_ordinal orelse return error.InvalidPartOrdinal, source.item_index, .{});
    defer current.deinit(a);
    var moved: std.AutoHashMapUnmanaged(usize, void) = .empty;
    defer moved.deinit(a);
    var changes: std.ArrayList(writer.Change) = .empty;
    defer changes.deinit(a);
    for (current.elements, 0..) |element, index| {
        if (!fields.childIs(&current, index, "p")) continue;
        const list = element.parent orelse continue;
        const cache = cacheOf(&current, index);
        const same = cache != null and kept.contains(current.sourceOf(index));
        // The pages of the body are set again by the reader.
        if (!same and current.elements[list].parent != null) try moved.put(a, list, {});
        const node = cache orelse continue;
        if (same and !moved.contains(list)) continue;
        const lines = current.elements[node];
        try changes.append(a, .{ .start = lines.start_tag.start, .end = lines.end, .text = "", .serialized_xml = "" });
    }
    // The lines of a host stand behind those of the paragraphs inside it.
    std.mem.sort(writer.Change, changes.items, {}, struct {
        fn before(_: void, one: writer.Change, other: writer.Change) bool {
            return one.start < other.start;
        }
    }.before);
    if (found) |to| {
        var removed: usize = 0;
        var change: usize = 0;
        var child = current.elements[0].first_child;
        while (child) |index| : (child = current.elements[index].next_sibling) {
            const start = current.elements[index].start_tag.start;
            const end = current.elements[index].end;
            const out_start = start - removed;
            while (change < changes.items.len and changes.items[change].end <= end) : (change += 1) removed += changes.items[change].end - changes.items[change].start;
            try to.blocks.append(to.a, .{ .start = start, .end = end, .out_start = out_start, .out_end = end - removed });
        }
    }
    return writer.write(a, xml, changes.items, limit);
}

test "HWPX saves no stored lines for a changed paragraph, what follows it in a list and its hosts" {
    const a = std.testing.allocator;
    const head = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'>";
    const line = "<p:linesegarray><p:lineseg/></p:linesegarray>";
    const Text = struct {
        fn row(comptime text: []const u8, comptime cache: []const u8) []const u8 {
            return "<p:p><p:run><p:t>" ++ text ++ "</p:t></p:run>" ++ cache ++ "</p:p>";
        }
        fn of(comptime body: []const u8, comptime cell: []const u8, comptime caches: [5][]const u8) []const u8 {
            return head ++ row(body, caches[0]) ++ "<p:p><p:run><p:tbl><p:tr><p:tc><p:subList>" ++ row("first", caches[1]) ++
                row(cell, caches[2]) ++ row("last", caches[3]) ++ "</p:subList></p:tc></p:tr></p:tbl></p:run>" ++ caches[4] ++ "</p:p>" ++
                row("end", line) ++ "</s:sec>";
        }
    };
    const all: [5][]const u8 = @splat(line);
    var tree = try @import("section_tree.zig").parse(a, comptime Text.of("body", "cell", all), 0, 0, .{});
    defer tree.deinit(a);
    const same = try write(a, &tree, tree.source, 1 << 20);
    defer a.free(same);
    try std.testing.expectEqualStrings(tree.source, same);
    const body = try write(a, &tree, comptime Text.of("longer", "cell", all), 1 << 20);
    defer a.free(body);
    try std.testing.expectEqualStrings(comptime Text.of("longer", "cell", .{ "", line, line, line, line }), body);
    const cell = try write(a, &tree, comptime Text.of("body", "longer", all), 1 << 20);
    defer a.free(cell);
    try std.testing.expectEqualStrings(comptime Text.of("body", "longer", .{ line, line, "", "", "" }), cell);
}
