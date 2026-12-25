//! Replace a selected range together with the objects, notes and whole fields in
//! it. Works on physical section bytes: each removed control takes its records
//! along. Settings that show no character (section, columns, headers, page and
//! index marks) stay. Shared resources stay in the file.
const std = @import("std");
const body = @import("../body/reader.zig");
const model = @import("../../model/document.zig");
const rules = @import("../body/control_rules.zig");
const notes = @import("../body/note_control.zig");
const numbers = @import("../body/number_control.zig");
const runs = @import("character_runs.zig");
const structure = @import("object_paragraph_structure.zig");
const Chain = @import("../../model/number_chain.zig").Chain;
const Link = @import("../body/control_links.zig").Link;
const Tree = @import("../body/tree.zig").Tree;
const Version = @import("../version.zig").Version;

pub const Range = @import("../../model/object_range.zig").Range;
/// Borrowed for one synchronous apply. The new text starts at unit `at` of the result.
pub const Request = struct { ranges: []const Range, utf8: []const u8, at: u32 };
pub const Span = struct { node: usize, start: u32, end: u32 };
/// One row of stored numbers per number kind.
pub const Chains = [16]Chain;
pub const Result = struct { bytes: []u8, drawings: bool };

/// Whether the range needs more than a text edit.
pub fn holdsControl(text: []const u8, start: u32, end: u32) !bool {
    var tokens = try body.text.Iterator.init(text);
    while (try tokens.next()) |token| {
        if (token.start_unit >= end) return false;
        if (token.value == .control and token.start_unit + token.raw.len / 2 > start and !isCharacter(token.value.control.code)) return true;
    }
    return false;
}

/// The controls in one paragraph of a range that stay, before the new text.
pub const Kept = struct {
    /// The paragraph belongs to a note, whose number stays with it.
    in_note: bool,
    first: bool,
    last: bool,

    pub fn count(self: Kept, text: []const u8, start: u32, end: u32) !u32 {
        var tokens = try body.text.Iterator.init(text);
        var stay: u32 = 0;
        var columns: u32 = 0;
        var removed = !self.last;
        while (try tokens.next()) |token| {
            const at: u32 = @intCast(token.start_unit);
            if (at < start) continue;
            if (at >= end) break;
            const control = if (token.value == .control) token.value.control else {
                removed = true;
                continue;
            };
            if (control.code == 3 or control.code == 4 or goes(control, self.in_note)) {
                removed = true;
                continue;
            }
            stay += 1;
            if (control.code == 2 and std.mem.readInt(u32, control.data[0..4], .little) == rules.column_id) columns += 1;
        }
        return if (self.first or !removed) stay else stay - columns;
    }
};

pub fn holdsNumber(text: []const u8, start: u32, end: u32) !bool {
    var tokens = try body.text.Iterator.init(text);
    while (try tokens.next()) |token| if (token.start_unit >= start and token.start_unit < end and token.value == .control and token.value.control.code == 18) return true;
    return false;
}

pub fn inNote(a: std.mem.Allocator, source: []const u8, version: Version, node: usize) !bool {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const section = try structure.Section.open(arena.allocator(), source, version);
    return ownsNumber(section.tree, try section.owner(arena.allocator(), node, version));
}

/// Caller frees the new section. `inserted` is encoded text for unit `at` of the
/// joined paragraph. `chains` carries the numbers on to later sections.
pub fn replace(a: std.mem.Allocator, source: []const u8, version: Version, spans: []const Span, inserted: []const u8, at: u32, chains: *Chains, limits: structure.Limits) !Result {
    if (spans.len == 0) return error.InvalidTextPosition;
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    // Numbers have a fixed width, so they change in place before the cut.
    const bytes = try scratch.dupe(u8, source);
    const section = try structure.Section.open(scratch, bytes, version);
    const list = try section.owner(scratch, spans[0].node, version);
    const parts = try scratch.alloc(structure.Part, spans.len);
    for (spans, parts, 0..) |span, *part, i| {
        if (i != 0 and (try section.following(scratch, spans[i - 1].node, version)) != span.node) return error.ParagraphOwnerMismatch;
        part.* = try structure.read(scratch, section, span.node, version, limits.char_shapes);
        if (span.start > span.end or span.end > part.end()) return error.InvalidTextPosition;
        if ((i != 0 and span.start != 0) or (i + 1 != spans.len and span.end != part.end())) return error.InvalidTextPosition;
        const boundary = @import("plain_text_content.zig").boundary;
        try boundary(part.text, span.start);
        try boundary(part.text, span.end);
    }
    const cuts = try plan(scratch, section.tree, list, spans, parts);
    const place = try insertionPlace(spans, parts, cuts);
    if (place.at != at) return error.InvalidTextPosition;

    const gone = try scratch.alloc(bool, section.tree.nodes.len);
    @memset(gone, false);
    var drawings = false;
    for (parts, cuts) |part, cut| for (part.controls) |link| if (removes(cut, link.start_unit)) {
        @memset(gone[link.control_node..section.tree.nodes[link.control_node].subtree_end], true);
        drawings = drawings or link.id == rules.drawing_id;
    };
    if (drawings) try refuseRemainingConnectors(section.tree, gone);
    try renumber(section.tree, bytes, gone, chains);

    var text: std.ArrayList(u8) = .empty;
    var ranges: std.ArrayList(model.TextRange) = .empty;
    var controls: std.ArrayList(Link) = .empty;
    var styles: []const model.CharacterRun = &.{};
    var mask: u32 = 0;
    for (parts, cuts, 0..) |part, cut, i| {
        const typed: []const u8 = if (i == place.part) inserted else &.{};
        const edits = try withInsertion(scratch, cut, place, @intCast(typed.len / 2));
        const kept = try keep(scratch, part.text, edits, typed);
        const offset: u32 = @intCast(text.items.len / 2);
        const rows = if (edits.len == 0) part.runs else rows: {
            var visited: if (@import("builtin").is_test) usize else void = if (@import("builtin").is_test) 0 else {};
            break :rows try runs.replaceIndependent(scratch, part.runs, edits, if (@import("builtin").is_test) &visited else visited);
        };
        styles = if (i == 0) rows else try runs.join(scratch, styles, rows, offset);
        for (part.ranges) |range| {
            const start = moved(edits, range.start_unit);
            const end = moved(edits, range.end_unit);
            if (start == end and range.start_unit != range.end_unit) continue;
            try ranges.append(scratch, .{ .start_unit = start + offset, .end_unit = end + offset, .tag = range.tag });
        }
        for (part.controls) |link| {
            if (removes(cut, link.start_unit)) continue;
            // Section and column settings belong to the first text of the result.
            if (i != 0 and link.code == 2)
                return if (link.id == rules.section_id) error.UnsupportedSectionAnchorRelocation else error.UnsupportedColumnAnchorRelocation;
            try controls.append(scratch, link);
        }
        mask |= part.mask() & (~try structure.codes(part.text) | try structure.codes(kept));
        if (text.items.len + kept.len > 8 * 1024 * 1024) return error.LimitExceeded;
        try text.appendSlice(scratch, kept[0 .. kept.len - 2]);
    }
    try text.appendSlice(scratch, &.{ 13, 0 });
    if (spans.len > 1) try structure.requireClosedFields(text.items, @intCast(text.items.len / 2 - 1));

    const last = spans[spans.len - 1].node;
    var out: std.ArrayList(u8) = .empty;
    try structure.appendBounded(scratch, &out, bytes[0..section.offset(spans[0].node)], limits.max_bytes);
    try (structure.Output{
        .header = try scratch.dupe(u8, parts[0].header),
        .level = parts[0].level,
        .text = text.items,
        .runs = styles,
        .ranges = ranges.items,
        .mask = mask | try structure.codes(text.items),
        .last = try section.following(scratch, last, version) == null,
        .controls = controls.items,
        .memos = parts[parts.len - 1].memos,
    }).append(scratch, &out, section, limits.max_bytes);
    const written = try structure.finish(a, scratch, section, version, &out, last, list, .{ 0, @intCast(spans.len - 1) }, limits.max_bytes);
    const memos = removedMemos(scratch, parts, cuts) catch |err| {
        a.free(written);
        return err;
    };
    if (memos.len == 0) return .{ .bytes = written, .drawings = drawings };
    defer a.free(written);
    return .{ .bytes = try @import("field_remove_section.zig").withoutMemos(a, written, version, memos), .drawings = drawings };
}

/// The numbers of the memos whose text goes. Their own text stands at the end of the section.
fn removedMemos(a: std.mem.Allocator, parts: []const structure.Part, cuts: []const []const Cut) ![]const u32 {
    var found: std.ArrayList(u32) = .empty;
    for (parts, cuts) |part, cut| {
        var tokens = try body.text.Iterator.init(part.text);
        while (try tokens.next()) |token| {
            if (token.value != .control or token.value.control.code != 4 or !removes(cut, token.start_unit)) continue;
            const end = try @import("../body/memo_end.zig").parse(token.value.control.data) orelse continue;
            try found.append(a, end.memo_index);
        }
    }
    return found.items;
}

/// Continue the numbers of an earlier section. Null: this section keeps its numbers.
pub fn continueNumbers(a: std.mem.Allocator, source: []const u8, version: Version, chains: *Chains) !?[]u8 {
    var tree = try Tree.parseTextPreview(a, source, version, .{});
    defer tree.deinit(a);
    const bytes = try a.dupe(u8, source);
    errdefer a.free(bytes);
    try renumber(tree, bytes, null, chains);
    if (!std.mem.eql(u8, bytes, source)) return bytes;
    a.free(bytes);
    return null;
}

pub fn pendingNumbers(chains: *const Chains) bool {
    for (chains) |chain| if (chain.removed != 0) return true;
    return false;
}

fn ownsNumber(tree: Tree, list: ?usize) bool {
    const parent = tree.nodes[list orelse return false].parent orelse return false;
    const record = tree.nodes[parent].record.value;
    return record == .control_header and notes.kind(record.control_header.id) != null;
}

/// Whether a selected control, other than a field end, goes with the text.
fn goes(control: anytype, own_number: bool) bool {
    return switch (control.code) {
        11, 17 => true,
        // The number of a note stays with the note.
        18 => !own_number,
        23 => std.mem.readInt(u32, control.data[0..4], .little) != rules.id("tcmt"),
        else => isCharacter(control.code),
    };
}

fn isCharacter(code: u16) bool {
    return code < 32 and @import("control_boundaries.zig").character_mask & (@as(u32, 1) << @intCast(code)) != 0;
}

const Cut = runs.Independent;
const Mark = struct { part: usize, unit: u32, inside: bool };

/// Units to delete in each paragraph, sorted and joined.
fn plan(a: std.mem.Allocator, tree: Tree, list: ?usize, spans: []const Span, parts: []const structure.Part) ![]const []const Cut {
    const own_number = ownsNumber(tree, list);
    const cuts = try a.alloc(std.ArrayList(Cut), spans.len);
    @memset(cuts, .empty);
    var open: std.ArrayList(Mark) = .empty;
    for (spans, parts, 0..) |span, part, i| {
        var tokens = try body.text.Iterator.init(part.text);
        while (try tokens.next()) |token| {
            const first: u32 = @intCast(token.start_unit);
            const last: u32 = @intCast(token.start_unit + token.raw.len / 2);
            const inside = first >= span.start and last <= span.end;
            if (token.value != .control) {
                const from = @max(first, span.start);
                const to = @min(last, span.end);
                if (from < to) try cuts[i].append(a, .{ .start = from, .end = to, .added = 0 });
                continue;
            }
            const control = token.value.control;
            if (!inside and first < span.end and last > span.start) return error.SplitControlToken;
            const removed = switch (control.code) {
                3 => {
                    try open.append(a, .{ .part = i, .unit = first, .inside = inside });
                    continue;
                },
                4 => field: {
                    // A field that started before the range must also end after it.
                    const mark = open.pop() orelse if (inside) return error.RangeCrossesField else continue;
                    if (mark.inside != inside) return error.RangeCrossesField;
                    if (inside) try cuts[mark.part].append(a, .{ .start = mark.unit, .end = mark.unit + 8, .added = 0 });
                    break :field inside;
                },
                else => inside and goes(control, own_number),
            };
            if (removed) try cuts[i].append(a, .{ .start = first, .end = last, .added = 0 });
        }
        // Column settings of a later paragraph go with its selected characters.
        if (i == 0 or (i + 1 == spans.len and cuts[i].items.len == 0)) continue;
        for (part.controls) |link| if (link.id == rules.column_id and link.start_unit < span.end)
            try cuts[i].append(a, .{ .start = @intCast(link.start_unit), .end = @intCast(link.start_unit + 8), .added = 0 });
    }
    for (open.items) |mark| if (mark.inside) return error.RangeCrossesField;
    const result = try a.alloc([]const Cut, spans.len);
    for (cuts, result) |*rows, *output| {
        std.mem.sort(Cut, rows.items, {}, struct {
            fn less(_: void, left: Cut, right: Cut) bool {
                return left.start < right.start;
            }
        }.less);
        var count: usize = 0;
        for (rows.items) |row| {
            if (count != 0 and rows.items[count - 1].end == row.start) {
                rows.items[count - 1].end = row.end;
            } else {
                rows.items[count] = row;
                count += 1;
            }
        }
        output.* = rows.items[0..count];
    }
    return result;
}

const Place = struct { part: usize, unit: u32, at: u32, style: u32 };

/// New text takes the style of the first removed character. Settings that stay
/// come first, so that they keep to the first line of the text.
fn insertionPlace(spans: []const Span, parts: []const structure.Part, cuts: []const []const Cut) !Place {
    var place: Place = .{ .part = 0, .unit = spans[0].start, .at = spans[0].start, .style = runs.typingInsertionId(parts[0].runs, parts[0].end(), spans[0].start, spans[0].start, 1) orelse runs.styleAt(parts[0].runs, spans[0].start) };
    for (spans, parts, cuts, 0..) |span, part, cut, i| {
        var tokens = try body.text.Iterator.init(part.text);
        while (try tokens.next()) |token| {
            const start: u32 = @intCast(token.start_unit);
            if (start < span.start or start >= span.end or token.value != .control or removes(cut, start)) continue;
            place = .{ .part = i, .unit = start + 8, .at = place.at + 8, .style = place.style };
        }
    }
    for (parts, cuts) |part, cut| if (cut.len != 0) {
        place.style = runs.styleAt(part.runs, cut[0].start);
        break;
    };
    return place;
}

fn removes(cuts: []const Cut, unit: usize) bool {
    for (cuts) |cut| if (unit >= cut.start and unit < cut.end) return true;
    return false;
}

fn withInsertion(a: std.mem.Allocator, cuts: []const Cut, place: Place, added: u32) ![]const Cut {
    if (added == 0) return cuts;
    var rows: std.ArrayList(Cut) = .empty;
    try rows.appendSlice(a, cuts);
    const index = for (cuts, 0..) |cut, i| {
        if (cut.start >= place.unit) break i;
    } else cuts.len;
    if (index == cuts.len or cuts[index].start != place.unit) try rows.insert(a, index, .{ .start = place.unit, .end = place.unit, .added = 0 });
    rows.items[index].added = added;
    rows.items[index].insertion_id = place.style;
    return rows.items;
}

fn keep(a: std.mem.Allocator, text: []const u8, edits: []const Cut, inserted: []const u8) ![]const u8 {
    var out: std.ArrayList(u8) = .empty;
    var at: usize = 0;
    for (edits) |edit| {
        try out.appendSlice(a, text[at .. @as(usize, edit.start) * 2]);
        if (edit.added != 0) try out.appendSlice(a, inserted);
        at = @as(usize, edit.end) * 2;
    }
    try out.appendSlice(a, text[at..]);
    return out.items;
}

fn moved(edits: []const Cut, unit: u32) u32 {
    var delta: i64 = 0;
    for (edits) |edit| {
        if (unit < edit.start or (unit == edit.start and edit.end != edit.start)) break;
        if (unit < edit.end) return @intCast(@as(i64, edit.start) + delta + edit.added);
        delta += @as(i64, edit.added) - (edit.end - edit.start);
    }
    return @intCast(@as(i64, unit) + delta);
}

/// A connector that stays could point at a removed shape. Its target is not proved.
fn refuseRemainingConnectors(tree: Tree, gone: []const bool) !void {
    const components = @import("../body/shape_component.zig");
    for (tree.nodes, gone) |node, removed| {
        const framing = node.record.framing;
        if (!removed and framing.tag == components.tag and try components.identity(framing.payload) == rules.id("$col"))
            return error.UnsupportedDrawingDeletionConnectorDependency;
    }
}

fn renumber(tree: Tree, bytes: []u8, gone: ?[]const bool, chains: *Chains) !void {
    for (tree.nodes, 0..) |node, index| {
        if (node.record.value != .control_header) continue;
        const control = node.record.value.control_header;
        const removed = if (gone) |rows| rows[index] else false;
        const value = try numbers.parse(control.id, control.properties) orelse continue;
        switch (value) {
            .restart => |restart| if (!removed) chains[restart.header.kind()].restart(),
            .auto => |auto| {
                const kind = auto.header.kind();
                // Page numbers come from the layout.
                if (kind == 0 or kind > 5) continue;
                const old = auto.header.number;
                const new = chains[kind].next(old, removed) orelse continue;
                std.mem.writeInt(u16, bytes[payloadOffset(node.record.framing) + 8 ..][0..2], @intCast(new), .little);
                // The note that owns this number stores it as well.
                const owner = tree.nodes[node.parent orelse continue].parent orelse continue;
                const record = tree.nodes[owner].record;
                if (record.value != .control_header or notes.kind(record.value.control_header.id) == null) continue;
                const properties = record.value.control_header.properties;
                if (properties.len < 12 or std.mem.readInt(u32, properties[0..4], .little) != old) continue;
                std.mem.writeInt(u32, bytes[payloadOffset(record.framing) + 4 ..][0..4], new, .little);
            },
        }
    }
}

fn payloadOffset(framing: anytype) usize {
    return framing.offset + framing.raw.len - framing.payload.len;
}
