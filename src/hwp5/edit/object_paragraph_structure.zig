//! Split or join a paragraph whose controls own records: objects, notes, numbers
//! and closed fields. Every control record follows its own anchor, so nothing is
//! copied, renumbered or reinterpreted. Both work on physical section bytes.
const std = @import("std");
const body = @import("../body/reader.zig");
const model = @import("../../model/document.zig");
const rules = @import("../body/control_rules.zig");
const runs = @import("character_runs.zig");
const owners = @import("paragraph_owner.zig");
const Tree = @import("../body/tree.zig").Tree;
const Groups = @import("../body/list_groups.zig").Groups;
const Links = @import("../body/control_links.zig").Links;
const Link = @import("../body/control_links.zig").Link;
const Header = @import("../body/paragraph_header.zig").Header;
const Version = @import("../version.zig").Version;
const Break = @import("../../model/paragraph_break.zig").Kind;
const record = @import("../record_writer.zig");

pub const Limits = struct { char_shapes: usize, max_bytes: usize };
pub const Split = struct {
    paragraph: usize,
    unit: u32,
    instance_id: u32,
    break_before: ?Break = null,
    /// Written with the place of the cut, which can be behind or before a field mark.
    cut_at: ?*u32 = null,
};

pub const Section = struct {
    source: []const u8,
    tree: Tree,
    links: Links,
    groups: Groups,

    /// Callers own a scratch arena.
    pub fn open(a: std.mem.Allocator, source: []const u8, version: Version) !Section {
        const tree = try Tree.parseTextPreview(a, source, version, .{});
        const groups = try owners.inspectGroups(a, tree, version);
        try @import("control_source.zig").validateWithSource(a, tree, source, version);
        return .{ .source = source, .tree = tree, .links = try Links.build(a, tree), .groups = groups };
    }
    pub fn offset(self: Section, node: usize) usize {
        return if (node < self.tree.nodes.len) self.tree.nodes[node].record.framing.offset else self.source.len;
    }
    pub fn owner(self: Section, a: std.mem.Allocator, node: usize, version: Version) !?usize {
        if (node >= self.tree.nodes.len or self.tree.nodes[node].record.value != .header) return error.InvalidParagraph;
        try owners.validate(a, self.tree, node, version);
        return owners.logicalOwner(self.tree, self.groups, node);
    }
    /// The next paragraph of the same body or cell, or null for the last one. Cells
    /// inside this paragraph come first in the flat paragraph list, so the next
    /// index is not always the neighbour.
    pub fn following(self: Section, a: std.mem.Allocator, node: usize, version: Version) !?usize {
        const list = try self.owner(a, node, version);
        const next = self.tree.nodes[node].subtree_end;
        if (next >= self.tree.nodes.len or self.tree.nodes[next].record.value != .header or
            self.tree.nodes[next].parent != self.tree.nodes[node].parent or
            (try self.owner(a, next, version)) != list) return null;
        return next;
    }
};

pub const Part = struct {
    header: []const u8,
    level: u10,
    text: []const u8,
    runs: []const model.CharacterRun,
    ranges: []const model.TextRange,
    /// Raw line cache. Only a side that keeps every unit may keep it.
    lines: ?[]const u8,
    controls: []const Link,
    /// The memos of the section, which hang below its last paragraph and stay behind its controls.
    memos: []const u8 = "",

    pub fn end(self: Part) u32 {
        return @intCast(self.text.len / 2 - 1);
    }
    fn shape(self: Part) u16 {
        return std.mem.readInt(u16, self.header[Header.para_shape_id_offset..][0..2], .little);
    }
    pub fn mask(self: Part) u32 {
        return std.mem.readInt(u32, self.header[Header.control_mask_offset..][0..4], .little);
    }
};

pub fn read(a: std.mem.Allocator, section: Section, node: usize, version: Version, char_shapes: usize) !Part {
    const tree = section.tree;
    const framing = tree.nodes[node].record.framing;
    const parsed = try Header.parse(framing.payload, version);
    if (parsed.extra.len != 0 or (parsed.merge_tracking orelse 0) != 0) return error.UnsupportedParagraphExtension;
    const last = tree.nodes[node].subtree_end;
    var memos: []const u8 = "";
    var child = node + 1;
    while (child < last) : (child = tree.nodes[child].subtree_end) switch (tree.nodes[child].record.framing.tag) {
        67, 68, 69, 70, 71 => if (memos.len != 0) return error.UnsupportedStructuralControl,
        // A number, a list header and the paragraphs of each memo.
        66, 72, 93 => |tag| if (memos.len == 0) {
            if (tag != 93) return error.UnsupportedStructuralControl;
            memos = section.source[section.offset(child)..section.offset(last)];
        },
        else => return error.UnsupportedStructuralControl,
    };
    var parts = try @import("../body/paragraph_children.zig").collect(tree, node);
    var line_bytes: ?[]const u8 = null;
    child = node + 1;
    while (child < tree.nodes[node].subtree_end) : (child = tree.nodes[child].subtree_end) {
        const payload = tree.nodes[child].record.framing.payload;
        switch (tree.nodes[child].record.framing.tag) {
            68 => parts.metadata.runs = try body.Runs.parse(payload),
            69 => {
                parts.metadata.lines = try body.Segments.parse(payload);
                line_bytes = payload;
            },
            70 => parts.metadata.ranges = try body.Ranges.parse(payload),
            else => {},
        }
    }
    try parts.metadata.validate(parsed, char_shapes);
    const text: []const u8 = if (parts.text_node) |index| tree.nodes[index].record.framing.payload else &.{ 13, 0 };
    try @import("control_boundaries.zig").validateRetainedText(text);
    if (text.len < 2 or std.mem.readInt(u16, text[text.len - 2 ..][0..2], .little) != 13) return error.UnsupportedParagraphTerminator;
    if (parsed.characterUnits() != text.len / 2) return error.ParagraphTextCountMismatch;
    const source_runs = parts.metadata.runs orelse return error.UnsupportedMissingCharacterRuns;
    const rows = try a.alloc(model.CharacterRun, source_runs.count());
    for (rows, 0..) |*row, index| {
        const run = source_runs.get(index).?;
        row.* = .{ .start_unit = run.start, .char_shape_id = run.char_shape_id };
    }
    try runs.validate(rows, text, char_shapes);
    var ranges: std.ArrayList(model.TextRange) = .empty;
    if (parts.metadata.ranges) |values| for (0..values.count()) |index| {
        const range = values.get(index).?;
        try ranges.append(a, .{ .start_unit = range.start, .end_unit = range.end, .tag = range.tag });
    };
    var controls: std.ArrayList(Link) = .empty;
    for (section.links.items) |link| if (link.paragraph_node == node) try controls.append(a, link);
    return .{
        .header = framing.payload,
        .level = framing.level,
        .text = text,
        .runs = rows,
        .ranges = ranges.items,
        .lines = line_bytes,
        .controls = controls.items,
        .memos = memos,
    };
}

/// The inner and the outer side of a field mark are one place on the page. The outer one
/// leaves the field whole.
fn outsideMarks(text: []const u8, unit: u32) !u32 {
    var place = unit;
    var tokens = try body.text.Iterator.init(text);
    while (try tokens.next()) |token| {
        if (token.start_unit == place and token.value == .control and token.value.control.code == 4) place += @intCast(token.raw.len / 2);
    }
    if (place != unit) return place;
    // Marks in a row are met from the first one, so remember where the row began.
    var first: ?u32 = null;
    tokens = try body.text.Iterator.init(text);
    while (try tokens.next()) |token| {
        if (token.start_unit >= unit) break;
        if (token.value == .control and token.value.control.code == 3) {
            if (first == null) first = @intCast(token.start_unit);
            if (token.start_unit + token.raw.len / 2 == unit) return first.?;
        } else first = null;
    }
    return unit;
}

/// A field that starts and ends in this paragraph stays on one side.
pub fn requireClosedFields(text: []const u8, unit: u32) !void {
    var tokens = try body.text.Iterator.init(text);
    var depth: usize = 0;
    var passed = false;
    while (try tokens.next()) |token| {
        // The place can be inside a run of characters, which is one token.
        if (!passed and token.start_unit + token.raw.len / 2 > unit) {
            if (depth != 0) return error.UnsupportedCrossParagraphField;
            passed = true;
        }
        if (token.value != .control) continue;
        switch (token.value.control.code) {
            3 => depth += 1,
            4 => depth = std.math.sub(usize, depth, 1) catch return error.UnsupportedCrossParagraphField,
            else => {},
        }
    }
    if (depth != 0) return error.UnsupportedCrossParagraphField;
}

/// The mask bits of the control codes that occur in this text.
pub fn codes(text: []const u8) !u32 {
    var tokens = try body.text.Iterator.init(text);
    var bits: u32 = 0;
    while (try tokens.next()) |token| if (token.value == .control and token.value.control.code < 32) {
        bits |= @as(u32, 1) << @intCast(token.value.control.code);
    };
    return bits;
}

pub const Output = struct {
    header: []u8,
    level: u10,
    text: []const u8,
    runs: []const model.CharacterRun,
    ranges: []const model.TextRange,
    lines: ?[]const u8 = null,
    mask: u32,
    last: bool,
    controls: []const Link,
    memos: []const u8 = "",

    pub fn append(self: Output, a: std.mem.Allocator, out: *std.ArrayList(u8), section: Section, limit: usize) !void {
        if (self.ranges.len > std.math.maxInt(u16) or self.runs.len > std.math.maxInt(u16)) return error.LimitExceeded;
        Header.writeTextCounts(self.header, @intCast(self.text.len / 2), @intCast(self.runs.len), @intCast(self.ranges.len));
        const units = std.mem.readInt(u32, self.header[0..4], .little) & 0x7fffffff;
        std.mem.writeInt(u32, self.header[0..4], units | (if (self.last) @as(u32, 0x80000000) else 0), .little);
        std.mem.writeInt(u32, self.header[Header.control_mask_offset..][0..4], self.mask, .little);
        if (self.lines) |lines| std.mem.writeInt(u16, self.header[Header.line_segment_count_offset..][0..2], @intCast((try body.Segments.parse(lines)).count()), .little);
        try record.append(a, out, 66, self.level, self.header, limit);
        try record.append(a, out, 67, self.level + 1, self.text, limit);
        try record.append(a, out, 68, self.level + 1, try @import("character_run_payload.zig").encode(a, self.runs), limit);
        if (self.lines) |lines| try record.append(a, out, 69, self.level + 1, lines, limit);
        if (self.ranges.len != 0) {
            const bytes = try a.alloc(u8, self.ranges.len * 12);
            for (self.ranges, 0..) |range, index| {
                std.mem.writeInt(u32, bytes[index * 12 ..][0..4], range.start_unit, .little);
                std.mem.writeInt(u32, bytes[index * 12 + 4 ..][0..4], range.end_unit, .little);
                std.mem.writeInt(u32, bytes[index * 12 + 8 ..][0..4], range.tag, .little);
            }
            try record.append(a, out, 70, self.level + 1, bytes, limit);
        }
        for (self.controls) |link| {
            try appendBounded(a, out, section.source[section.offset(link.control_node)..section.offset(section.tree.nodes[link.control_node].subtree_end)], limit);
        }
        try appendBounded(a, out, self.memos, limit);
    }
};

pub fn appendBounded(a: std.mem.Allocator, out: *std.ArrayList(u8), bytes: []const u8, limit: usize) !void {
    if (out.items.len > limit or bytes.len > limit - out.items.len) return error.LimitExceeded;
    try out.appendSlice(a, bytes);
}

/// Caller frees the new section. The right side gets the unused paragraph number
/// and never repeats the source page or column break.
pub fn split(a: std.mem.Allocator, source: []const u8, version: Version, request: Split, limits: Limits) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    const section = try Section.open(scratch, source, version);
    const node = request.paragraph;
    const list = try section.owner(scratch, node, version);
    if (request.break_before != null and list != null) return error.UnsupportedParagraphBreakOwner;
    if (request.instance_id == 0) return error.InvalidParagraphInstanceId;
    const part = try read(scratch, section, node, version, limits.char_shapes);
    try @import("control_boundaries.zig").validate(part.text, request.unit, request.unit);
    const unit = try outsideMarks(part.text, request.unit);
    if (request.cut_at) |place| place.* = unit;
    try requireClosedFields(part.text, unit);
    const end = part.end();
    var kept: usize = 0;
    for (part.controls) |link| {
        if (link.start_unit < unit) {
            kept += 1;
        } else if (link.code == 2) {
            // Section and column settings belong to the first text of the pair.
            return if (link.id == rules.section_id) error.UnsupportedSectionAnchorRelocation else error.UnsupportedColumnAnchorRelocation;
        }
    }
    const cut = @as(usize, unit) * 2;
    const left_text = try std.mem.concat(scratch, u8, &.{ part.text[0..cut], &.{ 13, 0 } });
    const right_text = part.text[cut..];
    var left_ranges: std.ArrayList(model.TextRange) = .empty;
    var right_ranges: std.ArrayList(model.TextRange) = .empty;
    for (part.ranges) |range| {
        // An empty mark at the cut could go to either side.
        if (range.start_unit == range.end_unit and range.start_unit == unit) return error.UnsupportedRangeSemantics;
        if (range.end_unit <= unit) {
            try left_ranges.append(scratch, range);
        } else if (range.start_unit >= unit) {
            try right_ranges.append(scratch, .{ .start_unit = range.start_unit - unit, .end_unit = range.end_unit - unit, .tag = range.tag });
        } else return error.UnsupportedRangeSemantics;
    }
    const left_header = try scratch.dupe(u8, part.header);
    const right_header = try scratch.dupe(u8, part.header);
    right_header[Header.break_flags_offset] = try @import("paragraph_breaks.zig").current(true, right_header[Header.break_flags_offset], request.break_before);
    std.mem.writeInt(u32, right_header[Header.instance_id_offset..][0..4], request.instance_id, .little);
    var right_runs: []const model.CharacterRun = try runs.replace(scratch, part.runs, 0, unit, 0, null);
    // An empty continuation goes on with the last visible character's style.
    if (unit == end) if (try runs.visibleTextEnd(part.text)) |visible| if (visible == end) {
        right_runs = try scratch.dupe(model.CharacterRun, &.{.{ .start_unit = 0, .char_shape_id = @import("../../model/character_run_edit.zig").styleAt(part.runs, end - 1) }});
    };
    const known = try codes(part.text);
    var out: std.ArrayList(u8) = .empty;
    try appendBounded(scratch, &out, source[0..section.offset(node)], limits.max_bytes);
    try (Output{
        .header = left_header,
        .level = part.level,
        .text = left_text,
        .runs = try runs.replace(scratch, part.runs, unit, end, 0, null),
        .ranges = left_ranges.items,
        .lines = if (unit == end) part.lines else null,
        .mask = part.mask() & (~known | try codes(left_text)),
        .last = false,
        .controls = part.controls[0..kept],
    }).append(scratch, &out, section, limits.max_bytes);
    try (Output{
        .header = right_header,
        .level = part.level,
        .text = right_text,
        .runs = right_runs,
        .ranges = right_ranges.items,
        .lines = if (unit == 0) part.lines else null,
        .mask = part.mask() & try codes(right_text),
        .last = try section.following(scratch, node, version) == null,
        .controls = part.controls[kept..],
        .memos = part.memos,
    }).append(scratch, &out, section, limits.max_bytes);
    return finish(a, scratch, section, version, &out, node, list, .{ 1, 0 }, limits.max_bytes);
}

/// Caller frees the new section. The left paragraph keeps its number and format.
pub fn join(a: std.mem.Allocator, source: []const u8, version: Version, paragraph: usize, limits: Limits) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    const section = try Section.open(scratch, source, version);
    const list = try section.owner(scratch, paragraph, version);
    const next = try section.following(scratch, paragraph, version) orelse return error.ParagraphOwnerMismatch;
    const left = try read(scratch, section, paragraph, version, limits.char_shapes);
    const right = try read(scratch, section, next, version, limits.char_shapes);
    for ([_]Part{ left, right }) |part| try requireClosedFields(part.text, part.end());
    for (right.controls) |link| if (link.code == 2)
        return if (link.id == rules.section_id) error.UnsupportedSectionAnchorRelocation else error.UnsupportedColumnAnchorRelocation;
    const units = left.end();
    if (left.text.len + right.text.len > 8 * 1024 * 1024) return error.LimitExceeded;
    const text = try std.mem.concat(scratch, u8, &.{ left.text[0 .. left.text.len - 2], right.text });
    var ranges: std.ArrayList(model.TextRange) = .empty;
    for (left.ranges) |range| {
        const limit = @min(range.end_unit, units);
        if (range.start_unit < limit or (range.start_unit == limit and range.start_unit == range.end_unit)) try ranges.append(scratch, .{ .start_unit = range.start_unit, .end_unit = limit, .tag = range.tag });
    }
    for (right.ranges) |range| try ranges.append(scratch, .{ .start_unit = range.start_unit + units, .end_unit = range.end_unit + units, .tag = range.tag });
    // Joining an empty side adds no unit, so the lines of the other side still hold.
    const lines = if (right.end() == 0) left.lines else if (units == 0 and left.shape() == right.shape()) right.lines else null;
    var out: std.ArrayList(u8) = .empty;
    try appendBounded(scratch, &out, source[0..section.offset(paragraph)], limits.max_bytes);
    try (Output{
        .header = try scratch.dupe(u8, left.header),
        .level = left.level,
        .text = text,
        .runs = try runs.join(scratch, left.runs, right.runs, units),
        .ranges = ranges.items,
        .lines = lines,
        .mask = left.mask() | right.mask(),
        .last = try section.following(scratch, next, version) == null,
        .controls = try std.mem.concat(scratch, Link, &.{ left.controls, right.controls }),
        .memos = right.memos,
    }).append(scratch, &out, section, limits.max_bytes);
    return finish(a, scratch, section, version, &out, next, list, .{ 0, 1 }, limits.max_bytes);
}

/// Copy everything after the replaced paragraphs and count the change in the list.
pub fn finish(a: std.mem.Allocator, scratch: std.mem.Allocator, section: Section, version: Version, out: *std.ArrayList(u8), replaced: usize, list: ?usize, delta: [2]u32, limit: usize) ![]u8 {
    try appendBounded(scratch, out, section.source[section.offset(section.tree.nodes[replaced].subtree_end)..], limit);
    if (list) |node| {
        const count = try @import("paragraph_list_count.zig").read(section.tree, node);
        var encoded: [4]u8 = undefined;
        const bytes = try count.encode(&encoded, delta[0], delta[1]);
        const framing = section.tree.nodes[node].record.framing;
        // The list header comes before its paragraphs, so its place is unchanged.
        const at = framing.offset + framing.raw.len - framing.payload.len;
        @memcpy(out.items[at..][0..bytes.len], bytes);
    }
    _ = try Section.open(scratch, out.items, version);
    return a.dupe(u8, out.items);
}

test "the inner side of a field mark is cut like the outer side" {
    const a = std.testing.allocator;
    const mark = @import("../body/object_anchor_write.zig").extended;
    // A field inside another one, then a letter.
    const text = try std.mem.concat(a, u8, &.{ &mark(3, 1), &mark(3, 2), &.{ 'A', 0, 'B', 0 }, &mark(4, 2), &mark(4, 1), &.{ 'C', 0, 13, 0 } });
    defer a.free(text);
    for ([_][2]u32{ .{ 0, 0 }, .{ 8, 0 }, .{ 16, 0 }, .{ 17, 17 }, .{ 18, 34 }, .{ 26, 34 }, .{ 34, 34 }, .{ 35, 35 } }) |case|
        try std.testing.expectEqual(case[1], try outsideMarks(text, case[0]));
    try std.testing.expectError(error.UnsupportedCrossParagraphField, requireClosedFields(text, 17));
    try requireClosedFields(text, 34);
}
