//! Inherited CLICK_HERE ownership around objects, without global policy relaxation.
//! Called only after strict validateLinkedMode returned UnsupportedFieldLabelContent or
//! UnsupportedNestedFieldLabel.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const Range = @import("field_text_ranges.zig").Range;
const fields = @import("field_markers.zig");

/// Objects and settings may sit in the field, as before the section was edited: the proof in
/// validate shows that no row or marker moved, and they stay protected or have no text position.
fn retained(tree: *const Tree, node: usize) bool {
    const kind = @import("run_anchor.zig").kind;
    if (kind(tree, node) != null) return true;
    const control = tree.elements[node].parent orelse return false;
    // Another field inside. The nested policy that follows decides about its kind and extent.
    if (@import("retained_field_marker.zig").supported(tree, control)) return true;
    if (!tree.elements[control].is(@import("document_xml.zig").paragraph_uri, "ctrl")) return false;
    return kind(tree, control) != null or @import("retained_run_metadata.zig").supported(tree, control) or
        @import("retained_page_number.zig").supported(tree, control) or @import("retained_number_restart.zig").supported(tree, control);
}

pub fn validate(session: anytype, section: usize, paragraph: usize, selected: Range, report: *const fields.Report, ranges: []const Range, frames: []const @import("xml_tree_selection.zig").Frame) !?usize {
    const a = session.allocator;
    const part = &session.sections[section];
    const current = if (part.structure_values) |*v| v else return null;
    if (selected.begin_marker >= report.markers.len or selected.end_marker >= report.markers.len) return error.InvalidFieldLinks;
    const begin = report.markers[selected.begin_marker];
    if (begin.kind != .begin) return error.SourceBindingMismatch;
    const begin_properties = begin.begin orelse return error.SourceBindingMismatch;
    if (!std.mem.eql(u8, begin_properties.type_raw orelse "", "CLICK_HERE")) return null;
    // Without such content the field was refused for the field around it, which the nested policy knows.
    if (try @import("field_label_content_policy.zig").firstUnsupportedNode(&part.tree, selected, ranges, report, false)) |rejected| if (!retained(&part.tree, rejected)) return null;
    const owner = try @import("inherited_field_identity.zig").validate(session, section, paragraph, report, ranges, frames);
    const row = &current.paragraphs[paragraph - part.first_paragraph];
    const node = part.tree.elements[owner];
    if (node.end <= selected.content_start or node.start_tag.start >= selected.content_end) return null;
    // Column settings in front of the text stay in front of it, whatever is typed. They are those of
    // the source paragraph, and a later part of it has none.
    if (row.column_boundaries) |boundaries| {
        const own = if (row.generated_id == null) try @import("column_boundary_collect.zig").collect(a, &part.tree, row.template_element, &.{}, .right, 4096) else try a.alloc(@import("column_boundary_position.zig").Position, 0);
        defer a.free(own);
        if (boundaries.len != own.len) return error.UnsupportedStructuralFieldEdit;
        for (boundaries, own) |boundary, source| if (boundary.unit != 0 or boundary.source_element != source.source_element) return error.UnsupportedStructuralFieldEdit;
    }
    // The local row may be an intermediate paragraph of a matched field.
    // Source/current topology equality above proves inherited marker ownership.
    const locations = try @import("paragraph_structure_locations.zig").build(a, &part.tree, row);
    defer a.free(locations);
    try @import("plain_paragraph_policy.zig").validateForFieldText(&part.tree, &row.sites, locations, 1);
    const positions = if (row.protected_positions != null) try @import("paragraph_protected_positions.zig").build(a, &part.tree, row) else try @import("anchor_text_positions.zig").buildForFieldText(a, &part.tree, &row.sites, locations, 1);
    defer a.free(positions);
    // Tableless continuations share the same proven inherited field ownership.
    _ = @import("field_text_positions.zig").project(selected, section, positions) orelse return null;
    return row.template_element;
}
