//! Authored policy for NEW sections only. No external template/payload values.
//! Table134: Arabic, each column (footnote) / document end (endnote), continue
//! numbering from the prior section; the first section starts at first_number.
//! The notes look like those that are put into a new HWPX document: "1)", a thin line above and
//! some room around it.
const Note = @import("../hwp5/body/note_shape.zig");
const Border = @import("../hwp5/body/page_border.zig").Border;
const defaults = @import("defaults.zig");

pub fn note(layout: Note.Layout, kind: Note.attributes.Kind) Note.Shape {
    // Both kinds have raw placement0, but different typed meanings (table134).
    return .{
        .flags = 0,
        .user_char = 0,
        .prefix = 0,
        .suffix = ')',
        .start_number = defaults.first_number,
        .separator_length = switch (kind) {
            .footnote => -1,
            .endnote => 14_692_344,
        },
        .above = 850,
        .below = 567,
        .between = switch (kind) {
            .footnote => 283,
            .endnote => 0,
        },
        .line_type = 1,
        .line_width = 1,
        .color = 0,
        .layout = layout,
        .extra = &.{},
    };
}

/// Table136: 5 mm inside of the paper, header/footer excluded, paper fill region.
/// ID0 is the existing optional-one-based 'no border resource' policy. One
/// record is authored: table129 does not require three page-border records.
pub const border: Border = .{
    .flags = 1,
    .left = 1417,
    .right = 1417,
    .top = 1417,
    .bottom = 1417,
    .border_fill_id = 0,
    .extra = &.{},
};
