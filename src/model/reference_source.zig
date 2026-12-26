//! What a cross reference or a table of contents can be about.
pub const Kind = enum { table, picture, equation, footnote, endnote };
pub const Target = struct {
    kind: Kind,
    /// The number of the object, or of a note among its kind.
    id: u32,
    section: usize,
    /// The first paragraph of its caption or of the note.
    paragraph: usize,
};
/// A cross reference in the text and what it shows between its marks.
pub const Reference = struct { section: usize, paragraph: usize, start: usize, end: usize, command: []const u8 };
/// `id` is the number by which a cross reference finds the paragraph, when no other one has it.
pub const Paragraph = struct { section: usize, paragraph: usize, style: u32, id: u32 = 0 };
pub const Sources = struct {
    targets: []const Target,
    references: []const Reference,
    styles: []const Paragraph,
    /// The sections that hold calculations.
    formulas: []const usize,
};
