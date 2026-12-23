//! How a new web link looks: blue text with a blue line below, as in Hancom.
//! Only the link text gets it. The field marks around it keep their style.
pub const patch: @import("document.zig").CharacterPropertyPatch = .{
    .text_color = 0x0000ff,
    .underline_kind = .bottom,
    .underline_style = .SOLID,
    .underline_color = 0x0000ff,
};
