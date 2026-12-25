//! What both formats need to take a field away and keep the text it was about.
pub const Kind = enum(u32) {
    /// The memo that the caret stands in. Its own text goes with it.
    memo,
    /// The link that holds the caret or the selected text.
    hyperlink,

    pub fn parse(value: u32) !Kind {
        return switch (value) {
            0 => .memo,
            1 => .hyperlink,
            else => error.InvalidFieldRemovalKind,
        };
    }
};

/// Where the field began. The caret goes there.
pub const Place = struct { section: usize, paragraph: usize, unit: usize };
