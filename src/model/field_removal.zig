//! What both formats need to take a field away and keep the text it was about. A header or a footer
//! goes the same way, by a caret in its text.
pub const Kind = enum(u32) {
    /// The memo that the caret stands in. Its own text goes with it.
    memo,
    /// The link that holds the caret or the selected text.
    hyperlink,
    /// The header or footer that the caret stands in, with its text.
    page_area,

    pub fn parse(value: u32) !Kind {
        return switch (value) {
            0 => .memo,
            1 => .hyperlink,
            2 => .page_area,
            else => error.InvalidFieldRemovalKind,
        };
    }
};

/// Where the field or the anchor stood. The caret goes there.
pub const Place = struct { section: usize, paragraph: usize, unit: usize };
