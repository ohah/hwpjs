//! One selected stretch of a paragraph. A list of them covers neighbouring
//! paragraphs of the same body or cell, first to last.
pub const Range = struct { section: usize, paragraph: usize, start: u32, end: u32 };
