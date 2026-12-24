//! Splitting behind everything a paragraph holds besides text: the objects and the starts of the
//! fields that go on after it. The first paragraph of a form is a table, a field start and text.
//! The source row keeps all of that where it is, and the new row takes only text.
const std = @import("std");
const model = @import("paragraph_structure_values.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const Report = @import("field_markers.zig").Report;

/// Null when something stands behind the split, or for a row that the other splits know.
pub fn prepare(a: std.mem.Allocator, trees: []const Tree, section: usize, current: *const model.Values, index: usize, start: u32, end: u32, id: u32, report: *const Report, limit: usize, max_markers: usize) !?model.Values {
    const row = &current.paragraphs[index];
    if (!keepsAll(row) or row.protected_positions != null or row.character_styles != null or row.source_ordinal == null) return null;
    const tree = &trees[section];
    for (report.markers) |marker| {
        if (marker.section_ordinal != section or marker.kind == .begin) continue;
        if (try @import("paragraph_site_owner.zig").ancestor(tree, marker.element_index) == row.template_element) return null;
    }
    const segments = try items(a, tree, row) orelse return null;
    defer a.free(segments);
    var has_items = false;
    for (segments) |segment| if (segment.kind != .text) {
        if (segment.end_unit > start) return null;
        has_items = true;
    };
    if (!has_items) return null;
    const markers = try @import("field_source_positions.zig").buildInherited(a, trees, section, row, report, max_markers);
    defer a.free(markers);
    for (markers) |marker| if (marker.unit > start) return null;
    const positions = @import("paragraph_text_positions.zig");
    try positions.validateRange(segments, start, end);
    try positions.validateBoundary(&row.sites, segments, start);
    try positions.validateBoundary(&row.sites, segments, end);
    try @import("paragraph_structure_policy.zig").validate(a, tree, row.template_element);
    var draft = try @import("paragraph_split_text.zig").fromPositions(a, &row.sites, segments, row.template_element, start, end, limit);
    defer draft.deinit(a);
    const count = std.math.add(usize, current.paragraphs.len, 1) catch return error.LimitExceeded;
    const rows = try a.alloc(model.Paragraph, count);
    var initialized: usize = 0;
    errdefer {
        for (rows[0..initialized]) |*paragraph| paragraph.deinit(a);
        a.free(rows);
    }
    for (current.paragraphs, 0..) |*paragraph, ordinal| {
        rows[initialized] = try paragraph.clone(a);
        initialized += 1;
        if (ordinal != index) continue;
        const left = try draft.left.clone(a);
        rows[initialized - 1].sites.deinit(a);
        rows[initialized - 1].sites = left;
        // As after every split, each row lists what it holds.
        rows[initialized - 1].protected_positions = try @import("paragraph_protected_positions.zig").side(a, segments, start, end, false);
        rows[initialized] = .{ .template_element = row.template_element, .source_ordinal = null, .generated_id = id, .paragraph_shape_id = row.paragraph_shape_id, .sites = try draft.right.clone(a) };
        initialized += 1;
        rows[initialized - 1].protected_positions = try a.alloc(model.ProtectedPosition, 0);
    }
    const output: model.Values = .{ .paragraphs = rows };
    _ = try output.byteSize(limit);
    return output;
}

/// The rows of one source paragraph after such a split: the first still holds its field markers, which
/// other splits write down, and every object. The others, if any are left, hold text only.
pub fn isGroup(tree: *const Tree, rows: []const model.Paragraph) !bool {
    if (rows.len == 0 or rows[0].protected_positions == null or !keepsAll(&rows[0])) return false;
    for (rows[1..]) |*row| {
        const held = row.protected_positions orelse return false;
        if (held.len != 0 or row.template_element != rows[0].template_element or row.field_positions != null or row.pieces != null) return false;
    }
    return @import("field_split_session_candidate.zig").hasSourceField(tree, rows[0].template_element);
}

fn keepsAll(row: *const model.Paragraph) bool {
    if (row.generated_id != null or row.pieces != null or row.field_positions != null or row.column_boundaries != null or row.title_output_projection != null) return false;
    if (row.title_positions) |titles| if (titles.len != 0) return false;
    if (row.page_area_positions) |areas| if (areas.len != 0) return false;
    return true;
}

/// Text, objects and tabs of a row that may hold field markers too.
pub fn items(a: std.mem.Allocator, tree: *const Tree, row: *const model.Paragraph) !?[]@import("paragraph_text_positions.zig").Segment {
    const locations = try @import("paragraph_structure_locations.zig").build(a, tree, row);
    defer a.free(locations);
    return @import("anchor_paragraph_edit.zig").styledSegments(a, tree, &row.sites, locations, 1) catch |err| switch (err) {
        error.UnsupportedParagraphControl, error.UnsupportedInlineControl => null,
        else => err,
    };
}
