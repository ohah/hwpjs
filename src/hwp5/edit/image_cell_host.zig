//! Existing physical HWP5 cells only. No external owner flags or layout estimates.
//! Tables 69, 75, 79–80 and 107. The narrow profile below is writer policy.
const std = @import("std");
const Tree = @import("../body/tree.zig").Tree;
const rules = @import("../body/control_rules.zig");
const links = @import("../body/control_links.zig");
const model = @import("../../model/document.zig");
const unsupported = error.UnsupportedPictureInsertionHost;
const mismatch = error.SourceBindingMismatch;
const invalid = error.PictureInsertionVerificationFailed;

/// Require stable physical identities before and after the normal text writer.
/// Splits in one list have a separate paragraph proof. All other records
/// must retain their position relative to the verified insertion.
pub fn checkSource(a: std.mem.Allocator, before: Tree, emitted: Tree, current: model.Section, index: usize, section: usize, pending: @import("created_table_values.zig").Values, backgrounds: @import("cell_background_values.zig").Values, resources: @import("created_table_records.zig").Resources, max_cells: usize, picture_version: ?@import("../version.zig").Version) !void {
    if (pending.entries.len != 0) return unsupported;
    for (backgrounds.entries) |entry| if (entry.edit.section == section) return unsupported;
    if (current.table_cell_sizes) |sizes| if (sizes.len != 0) return unsupported;
    const split = @import("image_cell_split.zig");
    if (index >= current.paragraphs.len) return mismatch;
    const host = current.paragraphs[index];
    const owner: usize = host.source_node orelse host.header_template orelse return mismatch;
    if (owner >= before.nodes.len) return mismatch;
    const divided = before.nodes.len != emitted.nodes.len;
    const added = if (divided) try split.verify(a, before, emitted, current, index, owner) else 0;
    if (!divided and try host.originalNode() != owner) return mismatch;
    const target = before.nodes[owner];
    if (target.record.value != .header or target.parent == null) return mismatch;
    if (target.record.value.header.control_mask & (1 << 11) != 0) {
        _ = try @import("cell_inline_grid.zig").objectRuns(before, owner);
    } else {
        _ = try @import("source_table_plain_grid.zig").insertionRuns(before, owner, target.subtree_end);
    }
    _ = try @import("../body/paragraphs.zig").inspect(emitted, resources.paragraphs);
    const references = @import("../docinfo/reference_rules.zig");
    const control = target.parent.?;
    const ctrl = before.nodes[control];
    if (ctrl.record.value != .control_header or ctrl.record.value.control_header.id != rules.table_id) return unsupported;
    if (control + 1 >= ctrl.subtree_end or before.nodes[control + 1].record.value != .table) return unsupported;
    const table = before.nodes[control + 1].record.value.table;
    if (@as(usize, table.row_count) * table.column_count > max_cells) return error.LimitExceeded;
    const root = ctrl.parent orelse return unsupported;
    const retain_lines = if (picture_version) |v| @import("cell_table_host.zig").matches(before, v, control) else false;
    var pi: usize = 0;
    for (before.nodes, 0..) |old, i| {
        const offset = if (i >= target.subtree_end) added * split.record_count else 0;
        const new = emitted.nodes[i + offset];
        const parent = if (old.parent) |id| id + (if (id >= target.subtree_end) offset else 0) else null;
        const left = old.record.framing;
        const right = new.record.framing;
        if (left.tag != right.tag or left.level != right.level or parent != new.parent) return mismatch;
        // The fixed table and all other paragraphs remain byte-identical.
        // A cached line is never admitted on this table or any of its cells.
        if (old.record.value == .line_segments) {
            const p = old.parent orelse return error.UnsupportedSourceLineCache;
            if (!retain_lines or (p >= root and p < before.nodes[root].subtree_end)) return error.UnsupportedSourceLineCache;
            if (before.nodes[p].record.value != .header or before.nodes[p].record.value.header.line_segment_count == 0)
                return error.UnsupportedSourceLineCache;
        }
        if (old.record.value == .header) {
            if (old.record.value.header.line_segment_count != 0) {
                if (!retain_lines or (i >= root and i < before.nodes[root].subtree_end)) return error.UnsupportedSourceLineCache;
                try @import("source_grid_line_cache.zig").validateRetained(before, i);
            }
            if (pi >= current.paragraphs.len or try current.paragraphs[pi].originalNode() != i) return mismatch;
            if (old.record.value.header.instance_id != current.paragraphs[pi].instance_id or
                old.record.value.header.instance_id != new.record.value.header.instance_id) return mismatch;
            pi += if (i == owner) added + 1 else 1;
        }
        if (old.parent == control) {
            const border = switch (old.record.value) {
                .table => |grid_table| grid_table.border_fill_id,
                .list_header => |list| (try @import("../body/reader.zig").Cell.parse((try list.view(.observed8)).extra)).border_fill_id,
                else => null,
            };
            if (border) |id| if (references.resolve(.optional_one_based, id, resources.border_count) == .invalid) return error.InvalidResourceReference;
        }
        if (divided and i + 1 == owner) continue; // Only the proven LIST count changed.
        if (i == owner or (old.parent == owner and (old.record.value == .text or old.record.value == .char_runs))) continue;
        if (!std.mem.eql(u8, left.raw, right.raw)) return mismatch;
    }
    if (pi != current.paragraphs.len) return mismatch;
}

/// LIST_HEADER and its paragraph members are siblings of TABLE, not ancestors.
/// Reuse the split/merge inventory for closed coverage, typed cell attributes,
/// plain text and direct inline pictures, no captions, fields, nested grids or caches.
pub fn inspect(a: std.mem.Allocator, tree: Tree, raw: []const u8, version: @import("../version.zig").Version, p: model.Paragraph, request: @import("image_create_request.zig").Request, ordinal: u16, limit: usize) !void {
    return inspectInline(a, tree, raw, version, p, .{ .anchor = request.target.anchor, .box = request.box, .picture = .{ .expected = request.expected_text_utf16le, .ordinal = ordinal } }, limit);
}

pub fn inspectPicture(a: std.mem.Allocator, tree: Tree, raw: []const u8, version: @import("../version.zig").Version, current: model.Section, index: usize, request: @import("image_create_request.zig").Request, id: u32, ordinal: u16, limit: usize) !void {
    if (index >= current.paragraphs.len) return mismatch;
    return inspectInline(a, tree, raw, version, current.paragraphs[index], .{
        .anchor = request.target.anchor,
        .box = request.box,
        .section = current,
        .reserved = .{ .instance = id, .ordinal = ordinal },
        .picture = .{ .expected = request.expected_text_utf16le, .ordinal = ordinal },
    }, limit);
}

const Inline = struct {
    anchor: @import("created_table_anchor.zig").Anchor,
    box: @import("equation_create_request.zig").Box,
    original: ?@import("equation_create_request.zig").Box = null,
    section: ?model.Section = null,
    reserved: ?@import("cell_inline_grid.zig").DrawingId = null,
    // Null ordinal checks a deletion against existing resources. Unlike a new
    // stream, the removed ordinal can precede or follow any retained picture.
    picture: ?struct { expected: []const u8, ordinal: ?u16 } = null,
    // Removing the only picture still validates the original table owner.
    // It need not have any picture peers on the inverse insertion path.
    removing_picture: bool = false,
};

/// Keep the new chart identity distinct from every retained object.
pub fn inspectChart(a: std.mem.Allocator, tree: Tree, raw: []const u8, version: @import("../version.zig").Version, current: model.Section, index: usize, request: @import("../chart/create_request.zig").Request, id: u32, ordinal: u16, limit: usize) !void {
    inspectInline(a, tree, raw, version, current.paragraphs[index], .{ .anchor = request.target.anchor, .box = request.box, .section = current, .reserved = .{ .instance = id, .ordinal = ordinal } }, limit) catch |err| switch (err) {
        error.InvalidPictureInsertionSize => return error.InvalidChartCreateBox,
        error.UnsupportedPictureInsertionHost => return error.UnsupportedChartHost,
        else => return err,
    };
}

/// Equations use the same physical grid and padding checks, but never consume
/// a picture resource. Existing peer images keep their own identities.
pub fn inspectEquation(a: std.mem.Allocator, tree: Tree, raw: []const u8, version: @import("../version.zig").Version, current: model.Section, index: usize, request: @import("equation_create_request.zig").Request, limit: usize) !void {
    if (index >= current.paragraphs.len) return mismatch;
    inspectInline(a, tree, raw, version, current.paragraphs[index], .{ .anchor = request.target.anchor, .box = request.box, .section = current }, limit) catch |err| switch (err) {
        error.InvalidPictureInsertionSize => return error.InvalidEquationBox,
        error.UnsupportedPictureInsertionHost => return error.UnsupportedEquationHost,
        else => return err,
    };
}

fn inspectInline(a: std.mem.Allocator, tree: Tree, raw: []const u8, version: @import("../version.zig").Version, p: model.Paragraph, request: Inline, limit: usize) !void {
    const node = try p.originalNode();
    const parent: usize = p.parent_node orelse return unsupported;
    if (node >= tree.nodes.len or parent >= tree.nodes.len or tree.nodes[node].parent != parent or
        request.anchor.host != .original_node or request.anchor.host.original_node != node) return mismatch;
    const control = tree.nodes[parent];
    if (control.record.value != .control_header or control.record.value.control_header.id != rules.table_id) return unsupported;
    const host = control.parent orelse return unsupported;
    if (tree.nodes[host].parent != null or tree.nodes[host].record.value != .header) return unsupported;
    const root = tree.nodes[host].record.value.header;
    const existing_body = (request.picture != null or request.removing_picture) and @import("cell_table_host.zig").matches(tree, version, parent);
    if (root.control_mask & (1 << 11) == 0 or root.range_tag_count != 0 or
        (root.merge_tracking orelse 0) != 0 or root.extra.len != 0 or (root.break_flags != 0 and !existing_body) or
        tree.nodes[host].record.framing.level != 0 or control.record.framing.level != 1) return unsupported;
    try @import("source_grid_line_cache.zig").validate(tree, host);
    if (root.line_segment_count != 0) return error.UnsupportedSourceLineCache;
    var child = host + 1;
    while (child < tree.nodes[host].subtree_end) : (child = tree.nodes[child].subtree_end) {
        switch (tree.nodes[child].record.value) {
            .text, .char_runs => if (tree.nodes[child].subtree_end != child + 1) return unsupported,
            .control_header => {},
            else => return unsupported,
        }
    }
    const marker = parent + 1;
    if (marker >= control.subtree_end or tree.nodes[marker].record.value != .table or tree.nodes[marker].parent != parent) return unsupported;
    const table = tree.nodes[marker].record.value.table;
    if (tree.nodes[marker].record.framing.level != 2 or table.flags != 1 or table.zones == null or !@import("created_cell_insets_profile.zig").supportsVersion(version)) return unsupported;

    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    if (raw.len > limit) return error.LimitExceeded;
    const peers = if (request.picture == null or request.section != null)
        @import("equation_cell_owner.zig").insertionPeers(scratch, tree, parent, raw, version, request.section, request.reserved, if (request.removing_picture) .picture_member else if (request.picture != null) .insert_picture else .other) catch |err| switch (err) {
            error.UnsupportedEquationHost => return if (request.picture != null) unsupported else if (request.reserved == null) error.UnsupportedEquationHost else error.UnsupportedChartHost,
            else => return err,
        }
    else
        null;
    const grid = peers orelse try @import("source_table_plain_grid.zig").inspectForInsertion(scratch, raw, version, .{
        .table_node = marker,
        .expected_rows = table.row_count,
        .expected_columns = table.column_count,
        .layout = .observed8,
    }, .{ .max_bytes = limit });
    if ((request.picture == null or request.picture.?.ordinal == null) and !@import("source_table_plain_grid.zig").inlineObjectGridSize(table.row_count, table.column_count, grid.cells.len)) return unsupported;
    const common = grid.common;
    // Match the existing inline table author's absolute, unprotected profile.
    if (common.flags != 0x6a2211 or common.offset_x != 0 or common.offset_y != 0 or common.instance_id == 0 or
        !std.mem.allEqual(i16, &common.margins, 0) or !common.prevent_page_break_present or common.prevent_page_break != 0 or common.extra.len != 0) return unsupported;
    const insets = @import("cell_insets_plan.zig");
    var found = false;
    var retained: usize = 0;
    for (grid.cells) |cell| {
        const list = tree.nodes[cell.group.header_node];
        const view = try list.record.value.list_header.view(.observed8);
        if (list.record.framing.level != 2 or list.subtree_end != cell.group.header_node + 1 or cell.group.memo != null or
            view.unknown != 0 or view.attributes & ~insets.use_cell_mask != 0) return unsupported;
        // Resolve each cell independently. An inherited cell can retain values
        // from an earlier override, even after switching back to the table.
        const padding = @import("../../model/original_cell_insets.zig").effective(
            insets.sourceInsets(view.attributes, cell.value.margins, table.margins),
            .{ .width = cell.value.width, .height = cell.value.height },
        ) catch return unsupported;
        // The plain grid has already checked the text and runs of every
        // paragraph. Check the physical LIST boundary and the final flag
        // independently, including members before and after the target.
        const selected = node >= cell.header and node < cell.group.end;
        const width = cell.value.width - padding[0] - padding[1];
        const height = cell.value.height - padding[2] - padding[3];
        var lines: @import("../../image/cell_picture_lines.zig").Lines = .{};
        var member = cell.header;
        var count: usize = 0;
        if (member != cell.group.header_node + 1) return mismatch;
        while (member < cell.group.end) : (count += 1) {
            const para = tree.nodes[member];
            if (para.parent != parent or para.record.framing.level != 2 or
                para.record.value.header.countHighBit() != (para.subtree_end == cell.group.end)) return unsupported;
            var direct = member + 1;
            var text: []const u8 = &.{};
            while (direct < para.subtree_end) : (direct = tree.nodes[direct].subtree_end) {
                const record = tree.nodes[direct].record;
                if (record.framing.level != 3) return unsupported;
                if (record.value == .text) text = record.framing.payload;
            }
            // Pair ordered GSO markers with direct children. Links below
            // independently prove each physical control and its exact bytes.
            direct = member + 1;
            var tokens = try @import("../body/text.zig").Iterator.init(text);
            var target = member == node;
            while (try tokens.next()) |token| {
                if (token.value != .control) continue;
                switch (token.value.control.code) {
                    10 => {
                        const here = target and request.anchor.unit <= token.start_unit;
                        try lines.finish(here);
                        if (here) target = false;
                    },
                    11 => {
                        while (direct < para.subtree_end and tree.nodes[direct].record.value != .control_header)
                            direct = tree.nodes[direct].subtree_end;
                        if (direct == para.subtree_end) return mismatch;
                        if (peers != null) {
                            // The mixed grid has authenticated every frame and leaf.
                            // Include the retained advances on the caret's line.
                            const obj = try @import("../body/object_common.zig").parseControl(tree.nodes[direct].record.value.control_header);
                            try lines.add(obj.width, obj.height);
                        } else {
                            const picture = request.picture orelse return unsupported;
                            const frame = try @import("image_cell_peer.zig").checkedFrame(tree, version, direct, width, height, picture.ordinal);
                            try lines.add(frame.width, frame.height);
                        }
                        direct = tree.nodes[direct].subtree_end;
                    },
                    13 => {},
                    else => return unsupported,
                }
            }
            try lines.finish(target);
            member = para.subtree_end;
        }
        if (member != cell.group.end or count != cell.group.paragraph_count) return mismatch;
        if (selected != (lines.selected != null)) return mismatch;
        if (lines.selected) |line| if (line.width > width) return error.InvalidPictureInsertionSize;
        try lines.check(width, height, request.box.width, request.box.height);
        retained += lines.count;
        if (!selected) continue;
        if (request.original) |original| if (original.width > width or original.height > height) return invalid;
        if (found or tree.nodes[node].record.value != .header) return mismatch;
        const parts = try @import("../body/paragraph_children.zig").collect(tree, node);
        const text = tree.nodes[parts.text_node orelse return unsupported].record.framing.payload;
        // insertionRuns already validated plain text or the complete inline token stream.
        if (request.picture) |picture| {
            if (!std.mem.eql(u8, text, picture.expected)) return mismatch;
        } else {
            // Both equations and charts use the extent of this physical LIST.
            // The grid covers every slot and both track axes are checked below.
            const expected = try @import("plain_text_content.zig").textBytes(a, p);
            defer a.free(expected);
            if (!std.mem.eql(u8, text, expected)) return mismatch;
        }
        found = true;
    }
    if (!found) return mismatch;
    // The grid proves unique ownership, including merged slots. Check each
    // full extent against the same track boundaries as the neighboring cells.
    const geom = @import("source_table_cell_split_geometry.zig");
    const x = try geom.axis(scratch, grid.metadata, table.column_count, true);
    const y = try geom.axis(scratch, grid.metadata, table.row_count, false);
    if (x[table.column_count] != common.width or y[table.row_count] != common.height) return unsupported;

    const mapping = try links.Links.build(scratch, tree);
    const witness = try @import("../body/object_anchor_write.zig").create(rules.table_id);
    var prefix: usize = 0;
    var bound = false;
    for (mapping.items) |link| {
        if (tree.nodes[link.paragraph_node].parent == parent) {
            if (retained == 0 or link.identity != .exact or link.header_id != link.id or link.code != 11) return mismatch;
            if (link.id != rules.drawing_id and (peers == null or link.id != rules.equation_id)) return mismatch;
            const peer_anchor = try @import("../body/object_anchor_write.zig").create(link.id);
            const source = tree.nodes[link.text_node].record.framing.payload;
            const start = link.start_unit * 2;
            if (start > source.len or source.len - start < peer_anchor.len or !std.mem.eql(u8, source[start..][0..16], &peer_anchor)) return mismatch;
            retained -= 1;
            continue;
        }
        if (link.paragraph_node != host) continue;
        if (link.identity != .exact) return unsupported;
        if (existing_body) {
            // The complete ordered control stream, including every marker
            // byte and the final CR, was checked against this exact owner.
            if (link.control_node == parent and link.id == rules.table_id) bound = true;
            continue;
        }
        if (link.id == rules.section_id or link.id == rules.column_id) {
            if (bound or link.code != 2 or link.start_unit != prefix) return unsupported;
            prefix += 8;
            continue;
        }
        if (bound or link.control_node != parent or link.id != rules.table_id or link.code != 11) return unsupported;
        const bytes = tree.nodes[link.text_node].record.framing.payload;
        const offset = link.start_unit * 2;
        if (offset > bytes.len or bytes.len - offset < witness.len or !std.mem.eql(u8, bytes[offset..][0..16], &witness)) return mismatch;
        bound = true;
    }
    // SECTION/COLUMN prefixes and the table are the only extended controls.
    const mask: u32 = if (prefix == 0) 0 else 1 << 2;
    if (!bound or retained != 0 or (!existing_body and root.control_mask != (mask | 1 << 11 | 1 << 13))) return mismatch;
}

pub fn verifyChart(before: Tree, after: Tree, actual: []const links.Link, owner: usize, unit: u32, fragment: @import("equation_create_records.zig").Fragment) !void {
    verifyDrawing(before, after, actual, owner, unit, fragment, .chart) catch |err| switch (err) {
        error.PictureInsertionVerificationFailed => return error.ChartCreationVerificationFailed,
        else => return err,
    };
}

pub fn verify(before: Tree, after: Tree, actual: []const links.Link, owner: usize, unit: u32, fragment: @import("equation_create_records.zig").Fragment) !void {
    try verifyDrawing(before, after, actual, owner, unit, fragment, .picture);
}

/// No shifting an adjacent LIST or attaching the drawing to the outer body.
/// Apart from this paragraph's header, text and runs, compare every raw record.
fn verifyDrawing(before: Tree, after: Tree, actual: []const links.Link, owner: usize, unit: u32, fragment: @import("equation_create_records.zig").Fragment, comptime kind: enum { picture, chart }) !void {
    const end = before.nodes[owner].subtree_end;
    if (after.nodes.len != before.nodes.len + 3 or after.nodes[owner].subtree_end != end + 3 or
        after.nodes[owner].parent != before.nodes[owner].parent) return invalid;
    // The new control is inserted before the next marker, or at the end.
    // Its source unit distinguishes it from every retained identical GSO.
    var inserted: ?links.Link = null;
    for (actual) |link| {
        if (link.paragraph_node != owner or link.start_unit != unit) continue;
        if (inserted != null or link.identity != .exact or link.id != rules.drawing_id or link.code != 11) return invalid;
        inserted = link;
    }
    const link = inserted orelse return invalid;
    const control = link.control_node;
    if (control <= owner or control > end) return invalid;
    var only_pictures = true;
    var previous: usize = 0;
    for (before.nodes, 0..) |old, i| {
        if (i == owner) continue;
        if (old.parent == owner) {
            if (old.record.value == .text or old.record.value == .char_runs) continue;
            if (old.record.value == .control_header) {
                previous += 1;
                if (old.subtree_end != i + 3 or before.nodes[i + 2].record.framing.tag != 85) only_pictures = false;
            }
        }
        const next = after.nodes[if (i < control) i else i + 3];
        if (!std.mem.eql(u8, old.record.framing.raw, next.record.framing.raw)) return invalid;
    }
    const header = after.nodes[owner].record.value.header;
    const old_header = before.nodes[owner].record.value.header;
    if (header.countHighBit() != old_header.countHighBit() or header.line_segment_count != 0) return invalid;
    if (header.control_mask != (old_header.control_mask | (1 << 11)) or header.characterUnits() != old_header.characterUnits() + 8 or
        after.nodes[control].subtree_end != control + 3 or after.nodes[control + 1].parent != control or after.nodes[control + 2].parent != control + 1 or
        after.nodes[control + 2].record.framing.tag != (if (kind == .picture) @as(u10, 85) else 84)) return invalid;
    if (kind == .picture and only_pictures) {
        const paragraph = try @import("source_grid_paragraph.zig").inspect(after, owner, end + 3, false, .image_insertion);
        if (paragraph.pictures != previous + 1) return invalid;
    } else {
        _ = try @import("cell_inline_grid.zig").objectRuns(after, owner);
    }
    var remaining: []const u8 = fragment.records;
    for (after.nodes[control..][0..3]) |entry| {
        const record = entry.record.framing.raw;
        if (!std.mem.startsWith(u8, remaining, record)) return invalid;
        remaining = remaining[record.len..];
    }
    if (remaining.len != 0) return invalid;
    const old = try @import("../body/paragraph_children.zig").collect(before, owner);
    const left = before.nodes[old.text_node orelse return invalid].record.framing.payload;
    const right = after.nodes[link.text_node].record.framing.payload;
    const at = @as(usize, unit) * 2;
    if (at > left.len or right.len != left.len + 16 or !std.mem.eql(u8, left[0..at], right[0..at]) or
        !std.mem.eql(u8, &fragment.anchor, right[at..][0..16]) or !std.mem.eql(u8, left[at..], right[at + 16 ..])) return invalid;
}

// Prove the inverse of chart insertion. The edited paragraph retains its
// physical index and LIST. The remaining grid must independently qualify for
// the very same frame, and reattaching it must account for all removed bytes.
pub fn verifyChartRemoval(a: std.mem.Allocator, source: Tree, plain: Tree, plain_raw: []const u8, version: @import("../version.zig").Version, actual: []const links.Link, draft: model.Paragraph, owner: usize, control: usize, unit: u32, limit: usize) !void {
    const ctrl = source.nodes[control].record;
    const ole = source.nodes[control + 2].record.framing.payload;
    if (ctrl.value != .control_header or ole.len != 24 or owner >= plain.nodes.len) return error.UnsupportedChartDeletionOwner;
    const common = try @import("../body/object_common.zig").parseControl(ctrl.value.control_header);
    const box: @import("equation_create_request.zig").Box = .{ .width = common.width, .height = common.height };
    const ordinal = std.mem.readInt(u16, ole[10..12], .little);
    const original: @TypeOf(box) = .{
        .width = std.mem.readInt(u32, ole[2..6], .little),
        .height = std.mem.readInt(u32, ole[6..10], .little),
    };
    var expected = try @import("../chart/create_records.zig").forFrame(a, box, original, common.instance_id, 2, ordinal, limit);
    defer expected.deinit();
    try verifyChart(plain, source, actual, owner, unit, expected);
    // The intrinsic OLE extent must fit the cell. Only the displayed
    // extent consumes space on the line shared with other objects.
    try inspectInline(a, plain, plain_raw, version, draft, .{
        .anchor = .{ .host = .{ .original_node = @intCast(owner) }, .unit = unit },
        .reserved = .{ .instance = common.instance_id, .ordinal = ordinal },
        .original = original,
        .box = box,
    }, limit);
}

// A cell's LIST is a sibling of its paragraphs. Prove membership using
// the complete grid, including its other physical drawing anchors.
pub fn requireMember(a: std.mem.Allocator, raw: []const u8, version: @import("../version.zig").Version, part: model.Section, tree: Tree, parent: usize, member: usize, protected: []const bool) !void {
    if (!@import("created_cell_insets_profile.zig").supportsVersion(version)) return unsupported;
    if (part.table_cell_sizes) |sizes| if (sizes.len != 0) return unsupported;
    const table = tree.nodes[parent];
    if (table.record.value != .control_header or table.record.value.control_header.id != rules.table_id) return unsupported;
    const root = table.parent orelse return unsupported;
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const owners = try @import("current_paragraph_sources.zig").build(scratch.allocator(), part.paragraphs);
    const index = owners.get(@intCast(root)) orelse return unsupported;
    if (part.paragraphs[index].parent_node != null or index >= protected.len or protected[index]) return error.UnsupportedPictureProtectedHost;
    if (hasSequence(tree, parent)) {
        try checkSequence(scratch.allocator(), tree, raw, version, part, member);
    } else {
        const grid = (try @import("equation_cell_owner.zig").insertionPeers(scratch.allocator(), tree, parent, raw, version, part, null, .picture_member)) orelse return unsupported;
        for (grid.cells) |cell| {
            if (member >= cell.header and member < cell.group.end) break;
        } else return unsupported;
    }
}

/// Preserve the original picture-only sequence path. Seeing the same GSO
/// twice cannot identify a picture sequence when a chart shares its id.
pub fn hasSequence(tree: Tree, parent: usize) bool {
    var previous: ?usize = null;
    var repeated = false;
    for (tree.nodes[parent + 1 .. tree.nodes[parent].subtree_end], parent + 1..) |node, i| {
        if (node.record.value != .control_header) continue;
        if (node.record.value.control_header.id != rules.drawing_id or
            node.subtree_end != i + 3 or tree.nodes[i + 2].record.framing.tag != 85) return false;
        const para = node.parent orelse return false;
        if (tree.nodes[para].parent != parent) return false;
        if (previous == para) repeated = true;
        previous = para;
    }
    return repeated;
}

/// Bind every retained picture to its original marker and current text. The
/// insertion grid checks the LISTs, all three records per picture and total
/// line extents. The resource reader separately checks all ordinal streams.
pub fn checkSequence(scratch: std.mem.Allocator, tree: Tree, raw: []const u8, version: @import("../version.zig").Version, current: model.Section, owner: usize) !void {
    const parent = tree.nodes[owner].parent orelse return mismatch;
    const owners = try @import("current_paragraph_sources.zig").build(scratch, current.paragraphs);
    const selected = current.paragraphs[owners.get(@intCast(owner)) orelse return mismatch];
    const bytes = try @import("plain_text_content.zig").textBytes(scratch, selected);
    try inspectInline(scratch, tree, raw, version, selected, .{
        .anchor = .{ .host = .{ .original_node = @intCast(owner) }, .unit = 0 },
        .box = .{ .width = 0, .height = 0 },
        .picture = .{ .expected = bytes, .ordinal = null },
    }, raw.len);
    const mapping = try links.Links.build(scratch, tree);
    const positions = try @import("current_control_anchor_index.zig").positions(scratch, mapping.items, current.paragraphs);
    var ids: std.AutoHashMapUnmanaged(u32, void) = .empty;
    const table = try @import("../body/object_common.zig").parseControl(tree.nodes[parent].record.value.control_header);
    try ids.put(scratch, table.instance_id, {});
    var next: usize = 0;
    var previous: ?usize = null;
    for (mapping.items, positions) |link, unit| {
        const member = link.paragraph_node;
        if (tree.nodes[member].parent != parent) continue;
        if (link.start_unit != unit or link.text_node != member + 1) return mismatch;
        if (previous != member) {
            if (previous) |prev| if (member <= prev or next != tree.nodes[prev].subtree_end) return mismatch;
            const p = current.paragraphs[owners.get(@intCast(member)) orelse return mismatch];
            if ((p.parent_node orelse return mismatch) != parent or p.instance_id != tree.nodes[member].record.value.header.instance_id or
                try p.originalNode() != member or tree.nodes[member + 2].record.value != .char_runs) return mismatch;
            const text = try @import("plain_text_content.zig").textBytes(scratch, p);
            if (!std.mem.eql(u8, text, tree.nodes[link.text_node].record.framing.payload)) return mismatch;
            previous = member;
            next = member + 3;
        }
        if (link.control_node != next or tree.nodes[next].parent != member or tree.nodes[next].subtree_end != next + 3) return mismatch;
        const ctrl = try @import("../body/object_common.zig").parseControl(tree.nodes[next].record.value.control_header);
        if (ctrl.instance_id == 0 or (try ids.getOrPut(scratch, ctrl.instance_id)).found_existing) return mismatch;
        next += 3;
    }
    if (next != tree.nodes[previous orelse return mismatch].subtree_end) return mismatch;
}

// A cell deletion must be reversible by exactly the original picture
// fragment. No new resource is allocated and no surviving record is moved
// into a different LIST, even when it shares the same drawing control id.
pub fn verifyPictureRemoval(a: std.mem.Allocator, source: Tree, plain: Tree, plain_raw: []const u8, version: @import("../version.zig").Version, actual: []const links.Link, draft: model.Paragraph, owner: usize, ctrl: usize, unit: u32, limit: usize) !void {
    try @import("source_grid_retained_picture.zig").validate(source, owner, ctrl);
    const checked = try @import("image_cell_peer.zig").check(source, version, ctrl, std.math.maxInt(u32), std.math.maxInt(u32), null);
    const records = try @import("image_insertion_records.zig").encode(a, &checked.payloads, 2, limit);
    defer a.free(records);
    try verify(plain, source, actual, owner, unit, .{ .allocator = a, .anchor = checked.payloads.text_control, .records = records });
    const frame = checked.frame;
    const remaining = if (hasSequence(source, source.nodes[owner].parent orelse return mismatch))
        try @import("plain_text_content.zig").textBytes(a, draft)
    else
        null;
    defer if (remaining) |bytes| a.free(bytes);
    try inspectInline(a, plain, plain_raw, version, draft, .{
        .anchor = .{ .host = .{ .original_node = @intCast(owner) }, .unit = unit },
        .reserved = .{ .instance = frame.instance, .ordinal = frame.ordinal },
        .removing_picture = true,
        .picture = if (remaining) |bytes| .{ .expected = bytes, .ordinal = null } else null,
        .box = .{ .width = frame.width, .height = frame.height },
    }, limit);
}
