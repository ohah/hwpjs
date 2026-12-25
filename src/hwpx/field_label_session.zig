const std = @import("std");
const tree_module = @import("xml_part_tree.zig");

pub const Prepared = struct {
    field: @import("field_text_ranges.zig").Range,
    segments: []@import("paragraph_text_positions.zig").Segment,
    dirty_elements: []usize,
    protected_spans: []@import("field_current_spans.zig").Span,
    sites: *const @import("text_sites.zig").Sites,
    pub fn deinit(self: Prepared, a: std.mem.Allocator) void {
        a.free(self.segments);
        a.free(self.dirty_elements);
        a.free(self.protected_spans);
    }
};

pub fn validatePreparedRange(prepared: Prepared, section: usize, start: u32, end: u32) !usize {
    if (end < start) return error.InvalidTextPosition;
    try @import("field_outside_range.zig").validate(prepared.protected_spans, 0, start, end - start);
    try @import("paragraph_text_positions.zig").validateBoundary(prepared.sites, prepared.segments, start);
    try @import("paragraph_text_positions.zig").validateBoundary(prepared.sites, prepared.segments, end);
    return @import("field_text_positions.zig").validateEdit(prepared.field, section, prepared.segments, start, end);
}

/// Shared validation and current positions for queries and mutations.
pub fn prepare(self: anytype, section_index: usize, paragraph: usize, begin_element: usize) !Prepared {
    if (section_index >= self.sections.len) return error.InvalidSectionIndex;
    const selected = &self.sections[section_index];
    if (paragraph < selected.first_paragraph or paragraph > selected.last_paragraph) return error.InvalidParagraphIndex;
    const a = self.allocator;
    var analysis = try @import("source_field_analysis.zig").leaseForLabels(self, section_index);
    defer analysis.deinit(a);
    const report = analysis.source.report;
    const ranges = analysis.source.fields;
    const frames = try @import("field_frame_lease.zig").lease(a, selected);
    defer frames.deinit();
    return prepareLinked(self, section_index, paragraph, begin_element, &report, ranges, frames.rows);
}

/// Text positions of one paragraph; the same for every field that crosses it.
pub fn linkedSegments(self: anytype, section_index: usize, paragraph: usize) ![]@import("paragraph_text_positions.zig").Segment {
    const a = self.allocator;
    const selected = &self.sections[section_index];
    const values = if (selected.structure_values) |*current| current else return @import("source_field_paragraph_positions.zig").build(self, section_index, paragraph);
    if (selected.sites.items.len != 0) return error.DuplicateCurrentTextOwner;
    const index = paragraph - selected.first_paragraph;
    if (index >= values.paragraphs.len) return error.InvalidParagraphIndex;
    const owned = &values.paragraphs[index];
    if (owned.pieces != null) return error.UnsupportedFieldLabel;
    // A part of a split paragraph has only the tabs and objects that stayed in it.
    if (owned.protected_positions != null) return @import("paragraph_protected_positions.zig").build(a, &selected.tree, owned);
    const locations = try @import("paragraph_structure_locations.zig").build(a, &selected.tree, owned);
    defer a.free(locations);
    // The same units as before the other edit: a picture keeps its place.
    return @import("anchor_text_positions.zig").buildForFieldText(a, &selected.tree, &owned.sites, locations, 1);
}

/// Reuse one immutable report/range snapshot across a descriptor query.
pub fn prepareLinked(self: anytype, section_index: usize, paragraph: usize, begin_element: usize, report: *const @import("field_markers.zig").Report, ranges: []const @import("field_text_ranges.zig").Range, frames: []const @import("xml_tree_selection.zig").Frame) !Prepared {
    if (section_index >= self.sections.len) return error.InvalidSectionIndex;
    const selected = &self.sections[section_index];
    if (paragraph < selected.first_paragraph or paragraph > selected.last_paragraph) return error.InvalidParagraphIndex;
    const a = self.allocator;
    const field = find_field: {
        if (selected.structure_values) |values| {
            const index = paragraph - selected.first_paragraph;
            if (index >= values.paragraphs.len) return error.InvalidParagraphIndex;
            const row = &values.paragraphs[index];
            if (row.field_positions != null) return error.UnsupportedStructuralFieldEdit;
            // The later part of a split row without a list left every mark in the first part. A field
            // that ends in the paragraph does not reach it, and the others go on around it.
            if (row.generated_id != null) for (ranges) |range| {
                if (range.section != section_index or report.markers[range.begin_marker].element_index != begin_element) continue;
                if (try @import("paragraph_site_owner.zig").ancestor(&selected.tree, report.markers[range.end_marker].element_index) == row.template_element) return error.UnsupportedFieldLabel;
            };
        }
        for (ranges) |range| {
            if (range.section == section_index and report.markers[range.begin_marker].element_index == begin_element) break :find_field range;
        }
        return error.InvalidFieldElement;
    };
    const local_owner = if (selected.structure_values == null) try @import("paragraph_site_owner.zig").resolve(&selected.tree, &selected.sites, selected.locations, try selected.sourceParagraph(paragraph)) else null;
    try validateRow(self, section_index, paragraph, field, report, ranges, frames, local_owner);
    const segments = try linkedSegments(self, section_index, paragraph);
    errdefer a.free(segments);
    const dirty_elements = try @import("field_nested_ownership.zig").dirtyOwners(a, field, ranges, report, 4096);
    errdefer a.free(dirty_elements);
    const protected_spans = try @import("field_nested_ownership.zig").descendantSpans(a, field, ranges, segments, report);
    const sites = if (selected.structure_values) |*values| &values.paragraphs[paragraph - selected.first_paragraph].sites else &selected.sites;
    return .{ .field = field, .segments = segments, .dirty_elements = dirty_elements, .protected_spans = protected_spans, .sites = sites };
}

/// The label policy for one row. An edited section has no source owner to narrow the field's content
/// to; the proof that it kept its source rows and markers stands in for that.
pub fn validateRow(self: anytype, section_index: usize, paragraph: usize, field: @import("field_text_ranges.zig").Range, report: *const @import("field_markers.zig").Report, ranges: []const @import("field_text_ranges.zig").Range, frames: []const @import("xml_tree_selection.zig").Frame, local_owner: ?usize) !void {
    const selected = &self.sections[section_index];
    if (selected.structure_values) |*values| {
        const row = &values.paragraphs[paragraph - selected.first_paragraph];
        // A split row lists its marks, and the spans of the section were checked against every list.
        if (row.field_positions != null and row.pieces == null) return validateLinkedMode(&selected.tree, field, report, ranges, frames, true, row.template_element);
    }
    validateLinkedMode(&selected.tree, field, report, ranges, frames, selected.structure_values == null, local_owner) catch |err| {
        if (err != error.UnsupportedFieldLabelContent and err != error.UnsupportedNestedFieldLabel) return err;
        const owner = try @import("inherited_field_row.zig").validate(self, section_index, paragraph, field, report, ranges, frames) orelse return err;
        try validateLinkedMode(&selected.tree, field, report, ranges, frames, true, owner);
    };
}

/// 조회와 입력이 공유하는 필드 종류/원문 내용/선택 소유자 정책입니다.
fn validateLinkedMode(tree: *const tree_module.Tree, field: @import("field_text_ranges.zig").Range, report: *const @import("field_markers.zig").Report, ranges: []const @import("field_text_ranges.zig").Range, frames: []const @import("xml_tree_selection.zig").Frame, allow_nested: bool, local_owner: ?usize) !void {
    const begin = report.markers[field.begin_marker];
    for (report.markers) |marker| {
        if (marker.section_ordinal != field.section or marker.kind != .begin or marker.matched_marker_index != null) continue;
        const envelope = try @import("field_source_scope.zig").forBegin(tree, marker.element_index);
        const start = if (local_owner) |owner| tree.elements[owner].start_tag.start else field.content_start;
        const end = if (local_owner) |owner| tree.elements[owner].end else field.content_end;
        if (envelope.contains(start) or (start < envelope.start and envelope.start < end)) return error.UnsupportedFieldLabel;
    }
    for (ranges) |other| {
        if (other.section != field.section or other.begin_marker == field.begin_marker) continue;
        const relationship = try @import("field_nested_ownership.zig").relation(field, other);
        if (!allow_nested and relationship != .disjoint) return error.UnsupportedNestedFieldLabel;
        if (allow_nested) {
            if (local_owner) |owner| {
                const paragraph_node = tree.elements[owner];
                if (other.content_end <= paragraph_node.start_tag.start or other.content_start >= paragraph_node.end) continue;
            }
            if (relationship == .ancestor or relationship == .descendant) {
                const marker = report.markers[other.begin_marker];
                if (!@import("field_label_marker_policy.zig").supported(marker, true)) return error.UnsupportedNestedFieldLabel;
            }
            try @import("field_nested_ownership.zig").validateNestedScope(tree, field, other, report);
        }
    }
    if (local_owner == null) {
        if (try @import("field_label_content_policy.zig").firstUnsupportedNode(tree, field, ranges, report, allow_nested) != null)
            return error.UnsupportedFieldLabelContent;
    }
    if (!@import("field_label_marker_policy.zig").supported(begin, true)) return error.UnsupportedFieldLabel;
    _ = try @import("field_marker_ownership.zig").paragraph(tree, frames, begin.element_index);
    _ = try @import("field_marker_ownership.zig").paragraph(tree, frames, report.markers[field.end_marker].element_index);
}

/// Explicit label command, not permission to flatten arbitrary controls.
pub fn splice(self: anytype, section_index: usize, paragraph: usize, begin_element: usize, start: u32, deleted: u32, inserted: []const u8) !bool {
    if (section_index >= self.sections.len) return error.InvalidSectionIndex;
    const active_section = &self.sections[section_index];
    if (paragraph < active_section.first_paragraph or paragraph > active_section.last_paragraph) return error.InvalidParagraphIndex;
    if (active_section.structure_values) |*values| {
        const index = paragraph - active_section.first_paragraph;
        if (index >= values.paragraphs.len) return error.InvalidParagraphIndex;
        if (values.paragraphs[index].field_positions != null) return @import("field_owned_label_session.zig").splice(self, section_index, paragraph, begin_element, start, deleted, inserted);
    }
    const prepared = try prepare(self, section_index, paragraph, begin_element);
    defer prepared.deinit(self.allocator);
    const field = prepared.field;
    const segments = prepared.segments;
    const a = self.allocator;
    _ = try validatePreparedRange(prepared, section_index, start, std.math.add(u32, start, deleted) catch return error.InvalidTextPosition);
    const selected = &self.sections[section_index];
    var other_bytes: usize = 0;
    for (self.sections, 0..) |section, index| {
        if (index == section_index) continue;
        other_bytes += try section.textBytes(self.options.max_text_bytes -| other_bytes);
    }
    const sites = if (selected.structure_values) |*values| block: {
        if (selected.sites.items.len != 0) return error.DuplicateCurrentTextOwner;
        const index = paragraph - selected.first_paragraph;
        const owned = &values.paragraphs[index];
        for (values.paragraphs, 0..) |value, other_index| {
            if (other_index == index) continue;
            for (value.sites.items) |site| {
                if (site.text.len > self.options.max_text_bytes -| other_bytes) return error.LimitExceeded;
                other_bytes += site.text.len;
            }
        }
        break :block &owned.sites;
    } else &selected.sites;
    // Prepare metadata capacity before committing strings: no fallible
    // operation may follow a successful splice.
    try selected.field_dirty.ensureUnusedCapacity(a, prepared.dirty_elements.len);
    const inserted_units = try @import("text_site_edit.zig").utf16Length(inserted);
    const styled = if (selected.structure_values) |*values| &values.paragraphs[paragraph - selected.first_paragraph] else null;
    const changed = if (styled != null and styled.?.character_styles != null) block: {
        const end = std.math.add(u32, start, deleted) catch return error.InvalidTextPosition;
        const target = try @import("field_text_positions.zig").validateEdit(field, section_index, segments, start, end);
        break :block try @import("character_style_splice.zig").splicePositionsAtSiteWithTree(a, &selected.tree, styled.?, segments, start, deleted, inserted, self.options.max_text_bytes - other_bytes, target);
    } else try @import("field_label_splice.zig").splice(a, sites, segments, field, section_index, start, deleted, inserted, self.options.max_text_bytes - other_bytes);
    if (changed) {
        if (styled) |row| if (row.protected_positions) |items| {
            for (items) |*item| if (item.unit >= start + deleted) {
                item.unit = item.unit - deleted + inserted_units;
            };
        };
        for (prepared.dirty_elements) |element_index| {
            var existing = false;
            for (selected.field_dirty.items) |*value| {
                if (value.element_index != element_index) continue;
                value.dirty = true;
                existing = true;
                break;
            }
            if (!existing) selected.field_dirty.appendAssumeCapacity(.{ .element_index = element_index, .dirty = true });
        }
    }
    return changed;
}
