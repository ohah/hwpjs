//! Protected display spelling under the existing field-label eligibility policy.
const std = @import("std");
const editor = @import("editor_session.zig");

pub fn read(session: *const editor.Session, section: usize, paragraph: usize) ![]u8 {
    const a = session.allocator;
    const labels = try session.fieldLabels(section, paragraph);
    defer a.free(labels);
    return readWithLabels(session, section, paragraph, labels);
}

pub fn readWithLabels(session: *const editor.Session, section: usize, paragraph: usize, labels: []const @import("field_label_targets.zig").Target) ![]u8 {
    const a = session.allocator;
    const part = &session.sections[section];
    if (part.structure_values) |*values| {
        if (part.sites.items.len != 0) return error.DuplicateCurrentTextOwner;
        const index = paragraph - part.first_paragraph;
        if (index >= values.paragraphs.len) return error.InvalidParagraphIndex;
        const row = &values.paragraphs[index];
        if (row.field_positions != null) {
            const positions = if (row.protected_positions != null and row.pieces == null)
                try @import("paragraph_protected_positions.zig").build(a, &part.tree, row)
            else
                try @import("field_owned_positions.zig").build(a, &part.tree, row);
            defer a.free(positions);
            return spelling(a, &row.sites, positions, session.options.max_text_bytes);
        }
    }
    // A field of another paragraph may begin or end here without a label of its
    // own. The paragraph stays read only, but its objects still need their place.
    if (labels.len == 0) {
        const segments = try @import("field_label_session.zig").linkedSegments(session, section, paragraph);
        defer a.free(segments);
        const sites = if (part.structure_values) |*values| &values.paragraphs[paragraph - part.first_paragraph].sites else &part.sites;
        return spelling(a, sites, segments, session.options.max_text_bytes);
    }
    const prepared = try @import("field_label_session.zig").prepare(session, section, paragraph, labels[0].begin_element);
    defer prepared.deinit(a);
    return spelling(a, prepared.sites, prepared.segments, session.options.max_text_bytes);
}

fn spelling(a: std.mem.Allocator, sites: *const @import("text_sites.zig").Sites, positions: []const @import("paragraph_text_positions.zig").Segment, limit: usize) ![]u8 {
    var output: std.ArrayList(u8) = .empty;
    defer output.deinit(a);
    for (positions) |position| {
        const value = @import("paragraph_text_positions.zig").segmentText(sites, position);
        if (value.len > limit -| output.items.len) return error.LimitExceeded;
        try output.appendSlice(a, value);
    }
    return output.toOwnedSlice(a);
}
