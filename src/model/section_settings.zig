//! The values of a section that are not about its paper or its border.
const Hidden = @import("control_insertion.zig").PageHiding;

/// Null keeps what the section has.
pub const Values = struct {
    /// The number of its first page. Zero counts on from the page before it.
    page_start: ?u16 = null,
    /// What its first page does not show.
    hide_first: ?Hidden = null,
    /// Empty lines at the top of a page take no room.
    hide_empty_line: ?bool = null,
    /// The numbering definition that its outline counts with.
    outline: ?u16 = null,

    pub fn any(self: Values) bool {
        return self.page_start != null or self.hide_first != null or self.hide_empty_line != null or self.outline != null;
    }
};
pub const Observed = struct { section: usize, page_start: u32, hide_first: Hidden, hide_empty_line: bool, outline: u32 };
