//! Take a memo or a link out of one physical section: both marks in the text, the control record of
//! the field and, for a memo, its entry in the list at the end of the section. A header or a footer
//! has one mark, and its paragraphs hang below its control record.
const std = @import("std");
const doc = @import("../../model/document.zig");
const model = @import("../../model/field_removal.zig");
const mapping = @import("equation_create_map.zig");
const writer = @import("inline_create_section.zig");
const drafts = @import("created_table_host_draft.zig");
const Version = @import("../version.zig").Version;
const Tree = @import("../body/tree.zig").Tree;
const append = @import("../record_writer.zig").append;

pub const Mark = struct { unit: u32, raw: [16]u8 };
pub const Found = struct {
    /// The paragraph that holds the text of the field.
    host: usize,
    begin: Mark,
    /// A header or a footer has no second mark.
    end: ?Mark = null,
    /// The number of the memo.
    memo: ?u32 = null,

    /// The paragraph without the marks. The caller releases it.
    pub fn draft(self: Found, a: std.mem.Allocator, paragraph: doc.Paragraph, ranges: ?@import("../body/reader.zig").Ranges, char_count: usize, limit: usize) !doc.Paragraph {
        const end = self.end orelse return drafts.removeExtended(a, paragraph, self.begin.unit, ranges, char_count, limit, self.begin.raw);
        return drafts.unwrapField(a, paragraph, self.begin.unit, end.unit, ranges, char_count, limit, self.begin.raw, end.raw);
    }
};

/// The memo, the header or the footer around this paragraph, or the link that holds this place.
pub fn find(a: std.mem.Allocator, raw: []const u8, version: Version, section: doc.Section, kind: model.Kind, paragraph: usize, unit: u32) !Found {
    if (paragraph >= section.paragraphs.len) return error.InvalidParagraph;
    if (kind == .page_area) return findPageArea(a, raw, version, section, paragraph);
    var host = paragraph;
    var number: ?u32 = null;
    if (kind == .memo) {
        const flows = try @import("paragraph_flow_snapshot.zig").read(a, raw, version, section);
        defer a.free(flows);
        number = flows[paragraph].memo_index orelse return error.FieldNotFound;
        host = flows[paragraph].memo_anchor orelse return error.FieldNotFound;
    }
    var open: std.ArrayList(Mark) = .empty;
    defer open.deinit(a);
    var at: u32 = 0;
    for (section.paragraphs[host].tokens) |token| {
        const start = at;
        at += @intCast(token.raw.len / 2);
        if (token.kind != .control or token.raw.len != 16) continue;
        const mark: Mark = .{ .unit = start, .raw = token.raw[0..16].* };
        switch (std.mem.readInt(u16, token.raw[0..2], .little)) {
            3 => try open.append(a, mark),
            4 => {
                const begin = open.pop() orelse return error.UnsupportedCrossParagraphField;
                const matches = switch (kind) {
                    .memo => if (try @import("../body/memo_end.zig").parse(token.raw[2..14])) |last| last.memo_index == number.? else false,
                    // The first pair that closes around the place is the innermost one.
                    .hyperlink => begin.unit <= unit and unit <= at and std.mem.readInt(u32, begin.raw[2..6], .little) == @import("hyperlink_web.zig").id,
                    .page_area => unreachable,
                };
                if (matches) return .{ .host = host, .begin = begin, .end = mark, .memo = number };
            },
            else => {},
        }
    }
    return error.FieldNotFound;
}

const page_area_code = 16;

fn findPageArea(a: std.mem.Allocator, raw: []const u8, version: Version, section: doc.Section, paragraph: usize) !Found {
    const flows = try @import("paragraph_flow_snapshot.zig").read(a, raw, version, section);
    defer a.free(flows);
    if (flows[paragraph].host != .header and flows[paragraph].host != .footer) return error.FieldNotFound;
    const control = section.paragraphs[paragraph].parent_node orelse return error.SourceBindingMismatch;
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    if (control >= tree.nodes.len) return error.SourceBindingMismatch;
    const owner = tree.nodes[control].parent orelse return error.SourceBindingMismatch;
    const host = for (section.paragraphs, 0..) |row, index| {
        if (row.source_node == @as(?u32, @intCast(owner))) break index;
    } else return error.SourceBindingMismatch;
    // Typed text can move the marks, but not past each other.
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    var order: usize = 0;
    for (links.items) |link| {
        if (link.paragraph_node != owner or link.code != page_area_code) continue;
        if (link.control_node == control) break;
        order += 1;
    } else return error.SourceBindingMismatch;
    var at: u32 = 0;
    for (section.paragraphs[host].tokens) |token| {
        const start = at;
        at += @intCast(token.raw.len / 2);
        if (token.kind != .control or token.raw.len != 16 or std.mem.readInt(u16, token.raw[0..2], .little) != page_area_code) continue;
        if (order == 0) return .{ .host = host, .begin = .{ .unit = start, .raw = token.raw[0..16].* } };
        order -= 1;
    }
    return error.SourceBindingMismatch;
}

const Nodes = struct { first: usize, end: usize };

/// Take the lists of some memos out of a section whose text no longer holds their fields.
pub fn withoutMemos(a: std.mem.Allocator, raw: []const u8, version: Version, numbers: []const u32) ![]u8 {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    var gone = try std.DynamicBitSetUnmanaged.initEmpty(a, tree.nodes.len);
    defer gone.deinit(a);
    for (numbers) |number| {
        const nodes = memoNodes(tree, number) catch |err| switch (err) {
            // The text named a memo that the section does not hold.
            error.SourceBindingMismatch => continue,
        };
        gone.setRangeValue(.{ .start = nodes.first, .end = nodes.end }, true);
    }
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    for (tree.nodes, 0..) |node, index| if (!gone.isSet(index)) try out.appendSlice(a, node.record.framing.raw);
    return out.toOwnedSlice(a);
}

/// A memo is a number, a list header and paragraphs, side by side below the last paragraph.
fn memoNodes(tree: Tree, number: u32) !Nodes {
    var found: ?usize = null;
    for (tree.nodes, 0..) |node, index| {
        if (node.record.value != .memo_list or node.record.value.memo_list.memo_index != number) continue;
        if (found != null) return error.SourceBindingMismatch;
        found = index;
    }
    const first = found orelse return error.SourceBindingMismatch;
    const parent = tree.nodes[first].parent orelse return error.SourceBindingMismatch;
    var end = tree.nodes[first].subtree_end;
    while (end < tree.nodes[parent].subtree_end) : (end = tree.nodes[end].subtree_end) switch (tree.nodes[end].record.framing.tag) {
        66, 72 => {},
        else => break,
    };
    return .{ .first = first, .end = end };
}

pub const Result = struct { section: writer.Result, paragraphs: ?mapping.ParagraphRange };

pub fn write(a: std.mem.Allocator, raw: []const u8, version: Version, current: doc.Section, found: Found, char_count: usize, limit: usize) !Result {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const owner = try current.paragraphs[found.host].originalNode();
    if (owner >= tree.nodes.len or tree.nodes[owner].record.value != .header) return error.SourceBindingMismatch;
    const parts = try @import("../body/paragraph_children.zig").collect(tree, owner);
    const header = tree.nodes[owner].record.value.header;
    if ((header.merge_tracking orelse 0) != 0) return error.UnsupportedParagraphExtension;
    try parts.metadata.validate(header, char_count);
    const text_node = parts.text_node orelse return error.UnsupportedMissingText;

    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    const code: u16 = if (found.end == null) page_area_code else 3;
    const field = for (links.items) |link| {
        if (link.paragraph_node == owner and link.start_unit == found.begin.unit and link.code == code) break link.control_node;
    } else return error.SourceBindingMismatch;
    const memo: ?Nodes = if (found.memo) |number| try memoNodes(tree, number) else null;
    const removed: ?Nodes = if (found.end == null) .{ .first = field, .end = tree.nodes[field].subtree_end } else memo;

    var draft = try found.draft(a, current.paragraphs[found.host], parts.metadata.ranges, char_count, limit);
    defer draft.deinit(a);
    const text = try @import("plain_text_content.zig").textBytes(a, draft);
    defer a.free(text);
    const runs = try @import("character_run_payload.zig").encode(a, draft.character_runs);
    defer a.free(runs);
    const ranges = try writer.encodeRanges(a, draft.range_tags.?);
    defer a.free(ranges);
    const head = try a.dupe(u8, tree.nodes[owner].record.framing.payload);
    defer a.free(head);
    const Header = @import("../body/paragraph_header.zig").Header;
    Header.writeTextCounts(head, draft.declared_units, @intCast(draft.character_runs.len), @intCast(draft.range_tags.?.len));
    const marks: u32 = 1 << 3 | 1 << 4 | 1 << page_area_code;
    const codes = try @import("object_paragraph_structure.zig").codes(text);
    std.mem.writeInt(u32, head[Header.control_mask_offset..][0..4], header.control_mask & (~marks | codes), .little);

    const map = try a.alloc(?u32, tree.nodes.len);
    errdefer a.free(map);
    @memset(map, null);
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    var emitted: u32 = 0;
    for (tree.nodes, 0..) |node, old| {
        if (old >= field and old < tree.nodes[field].subtree_end) continue;
        if (memo) |nodes| if (old >= nodes.first and old < nodes.end) continue;
        // Stored lines count the marks, so they no longer fit the text.
        if (parts.line_node != null and old == parts.line_node.?) continue;
        map[old] = emitted;
        emitted += 1;
        const own = node.parent == owner;
        const level = node.record.framing.level;
        if (old == owner) {
            try append(a, &out, 66, level, head, limit);
        } else if (old == text_node) {
            try append(a, &out, 67, level, text, limit);
        } else if (own and node.record.framing.tag == 68) {
            try append(a, &out, 68, level, runs, limit);
        } else if (own and node.record.framing.tag == 70) {
            try append(a, &out, 70, level, ranges, limit);
        } else {
            if (node.record.framing.raw.len > limit -| out.items.len) return error.LimitExceeded;
            try out.appendSlice(a, node.record.framing.raw);
        }
    }
    var checked = try @import("source_tree.zig").parse(a, out.items, version, .{});
    defer checked.deinit(a);
    if (checked.nodes.len != emitted) return error.SourceBindingMismatch;
    const bytes = try out.toOwnedSlice(a);
    return .{ .section = .{ .raw = bytes, .map = .{ .nodes = map }, .control_node = @intCast(field) }, .paragraphs = if (removed) |nodes| owned(current, nodes) catch |err| {
        a.free(bytes);
        return err;
    } else null };
}

fn owned(section: doc.Section, nodes: Nodes) !mapping.ParagraphRange {
    var range: ?mapping.ParagraphRange = null;
    for (section.paragraphs, 0..) |paragraph, index| {
        const node = try paragraph.originalNode();
        if (node < nodes.first or node >= nodes.end) continue;
        if (range) |*value| {
            if (value.end != index) return error.SourceBindingMismatch;
            value.end += 1;
        } else range = .{ .first = index, .end = index + 1 };
    }
    return range orelse error.SourceBindingMismatch;
}
