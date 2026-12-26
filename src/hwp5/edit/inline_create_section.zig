//! Exact selected-paragraph surgery with an emitted physical-node receipt.
const std = @import("std");
const model = @import("../../model/document.zig");
const mapping = @import("equation_create_map.zig");
const rules = @import("../body/control_rules.zig");
pub const Fragment = struct {
    anchor: [16]u8,
    records: []const u8,
    record_count: u32,
    field_end: ?u32 = null,
    /// The end mark of a memo or a click field. A web field has a fixed one.
    end_marker: ?[16]u8 = null,
    cell_equation: ?@import("equation_create_request.zig").Request = null,
    /// What stands in a text line may stand in the text of a table cell too.
    in_cell: bool = false,
};
const Version = @import("../version.zig").Version;
pub const Result = struct {
    raw: []u8,
    map: mapping.Map,
    control_node: u32,
    pub fn deinit(self: *Result, a: std.mem.Allocator) void {
        a.free(self.raw);
        self.map.deinit(a);
        self.* = undefined;
    }
};

pub fn write(a: std.mem.Allocator, raw: []const u8, version: Version, current: model.Section, index: usize, unit: u32, fragment: Fragment, char_count: usize, limit: usize) !Result {
    return rewrite(a, raw, version, current, index, unit, .{ .insert = fragment }, char_count, limit);
}

pub fn removeNote(a: std.mem.Allocator, raw: []const u8, version: Version, current: model.Section, index: usize, unit: u32, char_count: usize, limit: usize) !Result {
    return rewrite(a, raw, version, current, index, unit, .remove_note, char_count, limit);
}

pub const DrawingKind = enum { chart, picture, shape, textbox, group, equation };
pub fn removeDrawing(a: std.mem.Allocator, raw: []const u8, version: Version, current: model.Section, index: usize, unit: u32, control: usize, kind: DrawingKind, char_count: usize, limit: usize) !Result {
    return rewrite(a, raw, version, current, index, unit, .{ .remove_drawing = .{ .control = control, .kind = kind } }, char_count, limit);
}

/// The text of a note, a header, a footer or a text box takes links, click fields and memos like a cell.
fn holdsLink(tree: @import("../body/tree.zig").Tree, paragraph: usize) bool {
    const owner = tree.nodes[tree.nodes[paragraph].parent orelse return false];
    if (owner.record.framing.tag == @import("../body/shape_component.zig").tag) return true;
    if (owner.record.value != .control_header) return false;
    const id = owner.record.value.control_header.id;
    return id == rules.id("fn  ") or id == rules.id("en  ") or id == rules.id("head") or id == rules.id("foot");
}

const Edit = union(enum) { insert: Fragment, remove_note, remove_drawing: struct { control: usize, kind: DrawingKind } };
fn rewrite(a: std.mem.Allocator, raw: []const u8, version: Version, current: model.Section, index: usize, unit: u32, edit: Edit, char_count: usize, limit: usize) !Result {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    if (index >= current.paragraphs.len) return error.InvalidParagraph;
    const p = current.paragraphs[index];
    const owner = try p.originalNode();
    if (owner >= tree.nodes.len) return error.UnsupportedInlineHost;
    const cell = if (edit == .insert) edit.insert.cell_equation else null;
    const nested = tree.nodes[owner].parent != null and p.parent_node != null;
    const removing = nested and edit == .remove_drawing;
    const cell_text = nested and (edit == .remove_note or (edit == .insert and (edit.insert.in_cell or edit.insert.field_end != null)));
    if (cell) |req| {
        if (req.line_mode or req.target.binding == null or req.target.anchor.unit != unit or edit.insert.field_end != null or edit.insert.record_count != 2) return error.UnsupportedInlineHost;
        try @import("image_cell_host.zig").inspectEquation(a, tree, raw, current, index, req, limit);
    } else if (removing or cell_text) {
        const cells = @import("cell_object_host.zig");
        try cells.requireText(a, tree, owner, p);
        const link = edit == .insert and edit.insert.field_end != null and holdsLink(tree, owner);
        // Every text takes a drawing. A new note stands in the body or in a cell.
        const drawing = removing or (edit == .insert and std.mem.readInt(u16, edit.insert.anchor[0..2], .little) == 11);
        if (!link) _ = (if (drawing) cells.findText(a, tree, owner) else cells.find(a, tree, owner)) catch |err| switch (err) {
            error.UnsupportedPictureInsertionHost => return if (cell_text) error.UnsupportedInlineHost else switch (edit.remove_drawing.kind) {
                .chart => error.UnsupportedChartDeletionOwner,
                .picture => error.UnsupportedPictureDeletionOwner,
                else => error.UnsupportedInlineHost,
            },
            else => return err,
        };
    } else if (tree.nodes[owner].parent != null or p.parent_node != null) return error.UnsupportedInlineHost;
    const parts = try @import("../body/paragraph_children.zig").collect(tree, owner);
    const header = tree.nodes[owner].record.value.header;
    if ((header.merge_tracking orelse 0) != 0) return error.UnsupportedParagraphExtension;
    // Metadata/leaf validation is scoped to the affected physical paragraph.
    try parts.metadata.validate(header, char_count);
    if (parts.line_node) |line| if (tree.nodes[line].subtree_end != line + 1) return error.UnsupportedParagraphRecord;
    if (parts.text_node) |text| {
        try tree.nodes[text].record.value.text.validateCount(header);
    } else if (header.characterUnits() > 1) return error.UnsupportedMissingText;
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    // The memos of a section hang below its last paragraph, behind every control of it.
    const records_end = end: {
        var child: usize = owner + 1;
        while (child < tree.nodes[owner].subtree_end) : (child = tree.nodes[child].subtree_end) if (tree.nodes[child].record.value == .memo_list) break;
        break :end child;
    };
    var insert_before = records_end;
    var removed: ?@import("../body/control_links.zig").Link = null;
    var retained_control = false;
    var prefix_end: usize = 0;
    for (links.items) |link| {
        if (link.paragraph_node != owner) continue;
        if (link.code == 2 and link.start_unit == prefix_end and (link.id == rules.section_id or link.id == rules.column_id)) prefix_end += 8;
        if (link.start_unit >= unit and insert_before == records_end) insert_before = link.control_node;
        const matches = switch (edit) {
            .insert => continue,
            .remove_note => if (link.code == 17) @import("../body/note_control.zig").kind(link.id) != null else continue,
            .remove_drawing => |drawing| if (link.code == 11)
                link.control_node == drawing.control and link.id == (if (drawing.kind == .equation) rules.equation_id else rules.drawing_id)
            else
                continue,
        };
        if (matches and link.start_unit == unit and link.identity == .exact) {
            if (edit == .remove_drawing and removed != null) return error.SourceBindingMismatch;
            removed = link;
        } else if (!(edit == .remove_drawing and edit.remove_drawing.kind != .chart) or link.code == 11) {
            retained_control = true;
        }
    }
    if (unit < prefix_end) return error.InvalidInlineCaret;
    const draft_mod = @import("created_table_host_draft.zig");
    var mask = header.control_mask;
    var id: u32 = 0;
    var code: u16 = 0;
    const remove_begin: usize = if (edit != .insert) (removed orelse return if (edit == .remove_note) error.MissingNoteAnchor else error.SourceBindingMismatch).control_node else tree.nodes.len;
    const remove_end = if (edit != .insert) tree.nodes[remove_begin].subtree_end else remove_begin;
    var caption_number: ?usize = null;
    if (edit == .remove_drawing) {
        const kind = edit.remove_drawing.kind;
        switch (kind) {
            .shape, .textbox, .group => {
                const shape = try @import("drawing_delete_session.zig").shape(tree, remove_begin);
                caption_number = shape.caption_number;
                if ((shape.body != null) != (kind == .textbox) or (shape.kind == .group) != (kind == .group))
                    return error.SourceBindingMismatch;
            },
            .equation => {
                _ = try @import("equation_delete_session.zig").validateOwner(tree, remove_begin, removing);
            },
            .chart, .picture => {
                const leaf: u10 = if (kind == .chart) 84 else 85;
                if (remove_end - remove_begin != 3 or
                    tree.nodes[remove_begin + 1].parent != remove_begin or
                    tree.nodes[remove_begin + 2].parent != remove_begin + 1 or
                    tree.nodes[remove_begin + 1].record.framing.tag != 76 or
                    tree.nodes[remove_begin + 2].record.framing.tag != leaf)
                    return if (kind == .chart) error.UnsupportedChartDeletionOwner else error.UnsupportedPictureDeletionOwner;
            },
        }
    }
    var draft = switch (edit) {
        .insert => |fragment| blk: {
            code = std.mem.readInt(u16, fragment.anchor[0..2], .little);
            id = std.mem.readInt(u32, fragment.anchor[2..6], .little);
            if (code >= 32 or rules.expectedCode(id) != code or fragment.record_count == 0) return error.InvalidInlineFragment;
            mask |= @as(u32, 1) << @intCast(code);
            if (fragment.field_end) |end| {
                const expected = if (fragment.end_marker == null) id == @import("hyperlink_web.zig").id else id == @import("memo_create_records.zig").field_id or id == @import("click_field_records.zig").id or id == @import("click_field_records.zig").reference_id or id == @import("result_field_records.zig").formula_id;
                if (code != 3 or !expected or end <= unit) return error.InvalidInlineFragment;
                mask |= 1 << 4;
                if (fragment.end_marker) |last| break :blk try draft_mod.wrapField(a, p, unit, end, parts.metadata.ranges, char_count, limit, fragment.anchor, last);
                break :blk try draft_mod.wrapWebField(a, p, unit, end, parts.metadata.ranges, char_count, limit);
            }
            break :blk try draft_mod.prepareExtended(a, p, unit, parts.metadata.ranges, char_count, limit, fragment.anchor);
        },
        .remove_note, .remove_drawing => blk: {
            const link = removed.?;
            const offset = link.start_unit * 2;
            const payload = tree.nodes[link.text_node].record.framing.payload;
            if (offset > payload.len or payload.len - offset < 16) return error.InvalidInlineFragment;
            if (edit == .remove_drawing and edit.remove_drawing.kind == .equation)
                try @import("equation_delete_session.zig").validateMarker(payload[offset..][0..16]);
            if (!retained_control) mask &= ~(@as(u32, 1) << @intCast(link.code));
            break :blk try draft_mod.removeExtended(a, p, unit, parts.metadata.ranges, char_count, limit, payload[offset..][0..16].*);
        },
    };
    defer draft.deinit(a);
    const text = try @import("plain_text_content.zig").textBytes(a, draft);
    defer a.free(text);
    const runs = try @import("character_run_payload.zig").encode(a, draft.character_runs);
    defer a.free(runs);
    const ranges = try encodeRanges(a, draft.range_tags.?);
    defer a.free(ranges);
    const head = try a.dupe(u8, tree.nodes[owner].record.framing.payload);
    defer a.free(head);
    const Header = @import("../body/paragraph_header.zig").Header;
    Header.writeTextCounts(head, draft.declared_units, @intCast(draft.character_runs.len), @intCast(draft.range_tags.?.len));
    std.mem.writeInt(u32, head[Header.control_mask_offset..][0..4], mask, .little);
    const map = try a.alloc(?u32, tree.nodes.len);
    errdefer a.free(map);
    @memset(map, null);
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    const append = @import("../record_writer.zig").append;
    var emitted: u32 = 0;
    var inserted: ?u32 = null;
    for (tree.nodes, 0..) |node, old| {
        if (old >= remove_begin and old < remove_end) continue;
        if (edit == .insert and old == insert_before) {
            inserted = emitted;
            try put(a, &out, edit.insert.records, limit);
            emitted += edit.insert.record_count;
        }
        if (parts.line_node != null and old == parts.line_node.?) continue;
        map[old] = emitted;
        if (old == owner) {
            try append(a, &out, 66, node.record.framing.level, head, limit);
            emitted += 1;
            if (parts.text_node == null) {
                try append(a, &out, 67, node.record.framing.level + 1, text, limit);
                emitted += 1;
            }
        } else if (parts.text_node != null and old == parts.text_node.?) {
            try append(a, &out, 67, node.record.framing.level, text, limit);
            emitted += 1;
        } else if (node.parent == owner and node.record.framing.tag == 68) {
            try append(a, &out, 68, node.record.framing.level, runs, limit);
            emitted += 1;
        } else if (node.parent == owner and node.record.framing.tag == 70) {
            try append(a, &out, 70, node.record.framing.level, ranges, limit);
            emitted += 1;
        } else {
            try put(a, &out, node.record.framing.raw, limit);
            emitted += 1;
        }
    }
    if (edit == .insert and insert_before == tree.nodes.len) {
        inserted = emitted;
        try put(a, &out, edit.insert.records, limit);
        emitted += edit.insert.record_count;
    }
    // An absent range record stays absent unless a real nonempty range exists.
    if (parts.metadata.ranges == null and ranges.len != 0) return error.UnsupportedRangeSemantics;
    var checked = try @import("source_tree.zig").parse(a, out.items, version, .{});
    defer checked.deinit(a);
    if (checked.nodes.len != emitted) return error.SourceBindingMismatch;
    var actual_links = try @import("../body/control_links.zig").Links.build(a, checked);
    defer actual_links.deinit(a);
    if (edit == .remove_drawing) {
        if (actual_links.items.len + 1 + @as(usize, @intFromBool(caption_number != null)) != links.items.len) return error.SourceBindingMismatch;
        var next_index: usize = 0;
        var number_removed = false;
        for (links.items) |link| {
            if (link.control_node == remove_begin) continue;
            if (caption_number) |number| {
                if (@import("drawing_delete_session.zig").ownsCaptionNumberLink(tree, remove_begin, number, link)) {
                    if (number_removed) return error.SourceBindingMismatch;
                    number_removed = true;
                    continue;
                }
            }
            const next_control = map[link.control_node] orelse return error.SourceBindingMismatch;
            const next_host = map[link.paragraph_node] orelse return error.SourceBindingMismatch;
            const shift: usize = if (link.paragraph_node == owner and link.start_unit > unit) 8 else 0;
            if (next_index >= actual_links.items.len) return error.SourceBindingMismatch;
            const next = actual_links.items[next_index];
            next_index += 1;
            if (next.control_node != next_control or next.paragraph_node != next_host or
                next.start_unit != link.start_unit - shift or next.code != link.code or
                next.id != link.id or next.header_id != link.header_id or next.identity != link.identity)
                return error.SourceBindingMismatch;
        }
        if (next_index != actual_links.items.len or number_removed != (caption_number != null))
            return error.SourceBindingMismatch;
    }
    // Putting the control back must give the source. The edit moves no other
    // record, even when a neighbor has the same drawing control id.
    if (removing) try @import("cell_object_host.zig").verifySplice(checked, tree, links.items, owner, remove_begin, remove_end - remove_begin, unit, null);
    if (edit != .insert) {
        return .{ .raw = try out.toOwnedSlice(a), .map = .{ .nodes = map }, .control_node = @intCast(remove_begin) };
    }
    const control = inserted orelse return error.InvalidInlineFragment;
    const host = map[owner] orelse return error.SourceBindingMismatch;
    if (cell != null) try @import("image_cell_host.zig").verifyEquation(tree, checked, actual_links.items, owner, unit, edit.insert);
    if (checked.nodes[control].subtree_end != @as(usize, control) + edit.insert.record_count) return error.InvalidInlineFragment;
    for (actual_links.items) |link| {
        if (link.control_node == control and link.paragraph_node == host and link.id == id and link.code == code and link.start_unit == unit)
            return .{ .raw = try out.toOwnedSlice(a), .map = .{ .nodes = map }, .control_node = control };
    }
    return error.InvalidInlineFragment;
}

fn put(a: std.mem.Allocator, out: *std.ArrayList(u8), b: []const u8, limit: usize) !void {
    if (out.items.len > limit or b.len > limit - out.items.len) return error.LimitExceeded;
    try out.appendSlice(a, b);
}
pub fn encodeRanges(a: std.mem.Allocator, ranges: []const model.TextRange) ![]u8 {
    const b = try a.alloc(u8, ranges.len * 12);
    for (ranges, 0..) |r, i| {
        std.mem.writeInt(u32, b[i * 12 ..][0..4], r.start_unit, .little);
        std.mem.writeInt(u32, b[i * 12 + 4 ..][0..4], r.end_unit, .little);
        std.mem.writeInt(u32, b[i * 12 + 8 ..][0..4], r.tag, .little);
    }
    return b;
}
