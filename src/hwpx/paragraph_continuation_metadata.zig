//! Shared split/continuation metadata removal policy.
const Paragraph = @import("paragraph_structure_values.zig").Paragraph;
const Position = @import("field_position.zig").Position;

pub fn remove(element: @import("xml_part_tree.zig").Element, continuation: bool) bool {
    const uri = @import("document_xml.zig").paragraph_uri;
    return element.is(uri, "linesegarray") or (continuation and (element.is(uri, "secPr") or element.is(uri, "ctrl")));
}

/// The field markers a paragraph writes. The later half of a split paragraph has only
/// those listed for it, and none when there is no list.
pub fn fields(paragraph: *const Paragraph) ?[]const Position {
    return paragraph.field_positions orelse if (paragraph.generated_id != null) &.{} else null;
}

/// Whether a paragraph still writes this run child, which takes no text unit.
pub fn writes(paragraph: *const Paragraph, tree: *const @import("xml_part_tree.zig").Tree, index: usize) bool {
    if (@import("retained_field_marker.zig").supported(tree, index)) {
        const owned = fields(paragraph) orelse return true;
        for (owned) |position| if (position.element_index == tree.elements[index].first_child) return true;
        return false;
    }
    return !remove(tree.elements[index], paragraph.generated_id != null);
}
