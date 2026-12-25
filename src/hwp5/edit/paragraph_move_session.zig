//! Paragraphs of one text list trade places with the paragraph beside them. Their records move as
//! they are. Only the mark of the last paragraph of a list stays at its end.
const std = @import("std");
const model = @import("../../model/document.zig");
const anchor = @import("created_table_anchor.zig");
const mapping = @import("equation_create_map.zig");
const records = @import("created_table_records.zig");
const rules = @import("../body/control_rules.zig");
const Tree = @import("../body/tree.zig").Tree;
const Header = @import("../body/paragraph_header.zig").Header;
const Version = @import("../version.zig").Version;
const Tables = @import("created_table_values.zig").Values;
const Backgrounds = @import("cell_background_values.zig").Values;
const Prepared = @import("note_create_session.zig").Prepared;

pub const Request = struct {
    section: usize,
    anchor: anchor.Anchor,
    /// How many paragraphs of the list go along, the first one included.
    count: u32,
    down: bool,
    /// Order number of the first one afterwards, written after publication.
    placed: ?*?usize = null,
};

const last_of_list = 0x80000000;
const Range = struct { start: usize, end: usize };

fn isParagraph(tree: Tree, node: usize) bool {
    return tree.nodes[node].record.value == .header;
}
fn next(tree: Tree, node: usize) ?usize {
    const beside = tree.nodes[node].subtree_end;
    if (beside >= tree.nodes.len or !isParagraph(tree, beside) or tree.nodes[beside].parent != tree.nodes[node].parent) return null;
    return beside;
}
fn previous(tree: Tree, node: usize) ?usize {
    var index = node;
    while (index > 0) {
        index -= 1;
        if (tree.nodes[index].subtree_end == node and tree.nodes[index].parent == tree.nodes[node].parent) return if (isParagraph(tree, index)) index else null;
    }
    return null;
}

/// Whether the paragraphs hold numbers that follow their order in the text.
fn validate(tree: Tree, range: Range) !bool {
    const list = tree.nodes[range.start].parent;
    var numbers = false;
    for (tree.nodes[range.start..range.end]) |node| {
        const own = if (node.parent) |parent| tree.nodes[parent].record.value == .header and tree.nodes[parent].parent == list else false;
        if (own and node.record.value == .memo_list) return error.ParagraphHoldsMemos;
        if (node.record.value == .control_header) {
            const id = node.record.value.control_header.id;
            if (own and id == rules.section_id) return error.ParagraphHoldsSection;
            if (own and id == rules.column_id) return error.ParagraphHoldsColumns;
            for ([_]u32{ rules.id("fn  "), rules.id("en  "), rules.id("atno"), rules.id("nwno") }) |numbered| numbers = numbers or id == numbered;
        }
        if (node.record.framing.tag == 67) try fields(node.record.framing.payload);
    }
    return numbers;
}

/// Every field of the text has to end in it.
fn fields(payload: []const u8) !void {
    var depth: usize = 0;
    var at: usize = 0;
    while (at + 2 <= payload.len) {
        const code = std.mem.readInt(u16, payload[at..][0..2], .little);
        if (code == 3) depth += 1;
        if (code == 4) depth = std.math.sub(usize, depth, 1) catch return error.ParagraphCutsField;
        at += switch (code) {
            1...9, 11, 12, 14...23 => 16,
            else => 2,
        };
    }
    if (depth != 0) return error.ParagraphCutsField;
}

const Written = struct { raw: []u8, map: mapping.Map };

fn reorder(a: std.mem.Allocator, tree: Tree, upper: Range, lower: Range, limit: usize) !Written {
    const list = tree.nodes[upper.start].parent;
    var last: usize = upper.start;
    while (tree.nodes[last].subtree_end < lower.end) last = tree.nodes[last].subtree_end;
    var new_last = upper.start;
    while (tree.nodes[new_last].subtree_end < upper.end) new_last = tree.nodes[new_last].subtree_end;
    const ends = std.mem.readInt(u32, tree.nodes[last].record.framing.payload[Header.character_count_offset..][0..4], .little) & last_of_list;

    const map = try a.alloc(?u32, tree.nodes.len);
    errdefer a.free(map);
    @memset(map, null);
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    var emitted: u32 = 0;
    for ([_]Range{ .{ .start = 0, .end = upper.start }, lower, upper, .{ .start = lower.end, .end = tree.nodes.len } }) |part| {
        for (tree.nodes[part.start..part.end], part.start..) |node, old| {
            const moved = old >= upper.start and old < lower.end;
            // Stored lines name places on the page.
            if (moved and node.record.framing.tag == 69) {
                const owner = node.parent orelse return error.UnsupportedParagraphRecord;
                if (node.subtree_end != old + 1) return error.UnsupportedParagraphRecord;
                if (tree.nodes[owner].parent == list) continue;
            }
            map[old] = emitted;
            emitted += 1;
            if (moved and node.record.value == .header and node.parent == list) {
                const payload = try a.dupe(u8, node.record.framing.payload);
                defer a.free(payload);
                std.mem.writeInt(u16, payload[Header.line_segment_count_offset..][0..2], 0, .little);
                const count = payload[Header.character_count_offset..][0..4];
                const units = std.mem.readInt(u32, count, .little);
                const mark: u32 = if (old == new_last) ends else if (old == last) 0 else units & last_of_list;
                std.mem.writeInt(u32, count, (units & ~@as(u32, last_of_list)) | mark, .little);
                try @import("../record_writer.zig").append(a, &out, 66, node.record.framing.level, payload, limit);
            } else {
                if (node.record.framing.raw.len > limit -| out.items.len) return error.LimitExceeded;
                try out.appendSlice(a, node.record.framing.raw);
            }
        }
    }
    return .{ .raw = try out.toOwnedSlice(a), .map = .{ .nodes = map } };
}

/// The model paragraphs whose records stand in the range, tables and boxes included.
fn paragraphsIn(section: model.Section, range: Range) !mapping.ParagraphRange {
    var found: ?mapping.ParagraphRange = null;
    for (section.paragraphs, 0..) |paragraph, index| {
        const node = try paragraph.originalNode();
        if (node < range.start or node >= range.end) continue;
        if (found) |*value| {
            if (value.end != index) return error.SourceBindingMismatch;
            value.end += 1;
        } else found = .{ .first = index, .end = index + 1 };
    }
    return found orelse error.SourceBindingMismatch;
}

pub fn prepare(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, req: Request, resources: records.Resources, limits: records.Limits) !Prepared {
    if (req.section >= document.sections.len or req.count == 0) return error.InvalidSection;
    if (decoded.len != document.sections.len or pending.len != decoded.len) return error.SourceBindingMismatch;
    const current = document.sections[req.section];
    const raw = decoded[req.section];
    const selected = try anchor.resolve(a, &current, req.anchor);
    const char_count = resources.paragraphs.char_shapes;
    const emitted = try @import("structure_section_writer.zig").writeWithDeletions(a, raw, current, version, char_count, limits.max_bytes, true);
    defer a.free(emitted);
    var old_tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer old_tree.deinit(a);
    var tree = try @import("source_tree.zig").parse(a, emitted, version, .{});
    defer tree.deinit(a);
    var projection = try @import("../model_projection.zig").fromDecodedSections(a, version, &.{emitted});
    defer projection.deinit(a);
    var first = try mapping.fromNativeWriter(a, old_tree, tree, current, projection.sections[0]);
    defer first.deinit(a);
    var normalized = try mapping.section(a, current, projection.sections[0], first);
    defer normalized.deinit(a);

    const start = try normalized.paragraphs[selected].originalNode();
    var end: usize = start;
    for (1..req.count) |_| end = next(tree, end) orelse return error.InvalidParagraph;
    const block: Range = .{ .start = start, .end = tree.nodes[end].subtree_end };
    const other = (if (req.down) next(tree, end) else previous(tree, start)) orelse return error.NoParagraphBeside;
    const beside: Range = .{ .start = other, .end = tree.nodes[other].subtree_end };
    var protection = try @import("text_source_protection.zig").read(a, decoded, version, req.section, current);
    defer protection.deinit(a);
    const moving = try paragraphsIn(normalized, block);
    const passed = try paragraphsIn(normalized, beside);
    for ([_]mapping.ParagraphRange{ moving, passed }) |range| for (range.first..range.end) |index| {
        if (index < protection.protected_paragraphs.len and protection.protected_paragraphs[index]) return error.ParagraphCutsField;
    };
    // Notes and labels keep the number of their order in the text.
    const block_numbers = try validate(tree, block);
    const beside_numbers = try validate(tree, beside);
    if (block_numbers and beside_numbers) return error.ParagraphMoveReordersNumbers;

    const upper, const lower = if (req.down) .{ block, beside } else .{ beside, block };
    var written = try reorder(a, tree, upper, lower, limits.max_bytes);
    defer a.free(written.raw);
    defer written.map.deinit(a);
    var result = try @import("../model_projection.zig").fromDecodedSections(a, version, &.{written.raw});
    defer result.deinit(a);
    const above, const below = if (req.down) .{ moving, passed } else .{ passed, moving };
    if (above.end != below.first) return error.SourceBindingMismatch;
    std.mem.rotate(model.Paragraph, normalized.paragraphs[above.first..below.end], above.end - above.first);
    var candidate = try mapping.section(a, normalized, result.sections[0], written.map);
    errdefer candidate.deinit(a);

    var tables = try pending[req.section].clone(a, limits.max_bytes);
    errdefer tables.deinit(a);
    for (tables.entries) |*entry| {
        const host = try anchor.resolve(a, &current, entry.anchor);
        const mapped = if (host < above.first or host >= below.end) host else if (host < above.end) host + (below.end - below.first) else host - (above.end - above.first);
        entry.anchor.host = .{ .original_node = try candidate.paragraphs[mapped].originalNode() };
    }
    var cells = try backgrounds.clone(a);
    errdefer cells.deinit(a);
    for (cells.entries) |*entry| if (entry.edit.section == req.section) {
        entry.edit.table_node = try written.map.get(try first.get(entry.edit.table_node));
        entry.edit.list_node = try written.map.get(try first.get(entry.edit.list_node));
    };
    const offsets = try @import("equation_create_session.zig").styleOffsets(a, written.raw, version, candidate, resources.paragraphs.styles);
    const owned = a.dupe(u8, written.raw) catch |err| {
        a.free(offsets);
        return err;
    };
    if (candidate.rebased_source) |*old| old.deinit(a);
    candidate.rebased_source = .{
        .bytes = owned,
        .style_offsets = offsets,
        .original_record_count = if (current.rebased_source) |basis| basis.original_record_count else current.source_record_count,
    };
    const verified = try @import("created_table_section.zig").write(a, owned, candidate, &tables, version, resources, limits);
    defer a.free(verified);
    return .{
        .target = .{ .section = candidate, .tables = tables, .backgrounds = cells },
        .following = .{},
        .paragraph = if (req.down) moving.first + (passed.end - passed.first) else passed.first,
    };
}
