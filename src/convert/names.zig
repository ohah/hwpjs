//! HWP5의 번호가 HWPX에서 갖는 이름.
const std = @import("std");

/// 번호가 표를 벗어나면 첫 이름을 준다.
pub fn at(comptime names: []const []const u8, index: usize) []const u8 {
    return if (index < names.len) names[index] else names[0];
}

// MemoShape stores a style discriminator, not an instruction to edit a memo.
// OWPML spells the default NOMAL. The ordering matches the MemoType table.
pub const memo_types = [_][]const u8{ "NOMAL", "USER_INSERT", "USER_DELETE", "USER_UPDATE" };

/// 한글은 긴 점선을 "DOT", 점선을 "DASH"로 적는다(docs/hwpx-line-style-names.md).
pub const lines = [_][]const u8{
    "NONE",        "SOLID",      "DOT",        "DASH",            "DASH_DOT", "DASH_DOT_DOT", "LONG_DASH", "CIRCLE",
    "DOUBLE_SLIM", "SLIM_THICK", "THICK_SLIM", "SLIM_THICK_SLIM", "WAVE",     "DOUBLEWAVE",   "THICK3D",   "THICKREV3D",
    "3D",          "REV3D",
};
pub const widths = [_][]const u8{
    "0.1 mm", "0.12 mm", "0.15 mm", "0.2 mm", "0.25 mm", "0.3 mm", "0.4 mm", "0.5 mm",
    "0.6 mm", "0.7 mm",  "1.0 mm",  "1.5 mm", "2.0 mm",  "3.0 mm", "4.0 mm", "5.0 mm",
};
pub const languages = [_][]const u8{ "HANGUL", "LATIN", "HANJA", "JAPANESE", "OTHER", "SYMBOL", "USER" };
pub const language_attributes = [_][]const u8{ "hangul", "latin", "hanja", "japanese", "other", "symbol", "user" };
pub const font_families = [_][]const u8{
    "FCAT_UNKNOWN",    "FCAT_MYUNGJO",   "FCAT_GOTHIC",    "FCAT_SSERIF", "FCAT_BRUSHSCRIPT",
    "FCAT_DECORATIVE", "FCAT_NONRECTMJ", "FCAT_NONRECTGT",
};
// HWP5 wire order differs from the HWPX enum for the two diagonals.
pub const hatches = blk: {
    const fill = @import("../model/border_fill_patch.zig");
    var ordered: [@typeInfo(fill.Hatch).@"enum".field_names.len][]const u8 = undefined;
    for (0..ordered.len) |raw| ordered[raw] = @tagName(fill.fromHwp5Hatch(@intCast(raw)).?);
    break :blk ordered;
};
pub const gradients = [_][]const u8{ "LINEAR", "LINEAR", "RADIAL", "CONICAL", "SQUARE" };
pub const picture_modes = [_][]const u8{
    "TILE",         "TILE_HORZ_TOP", "TILE_HORZ_BOTTOM", "TILE_VERT_LEFT", "TILE_VERT_RIGHT", "TOTAL",
    "CENTER",       "CENTER_TOP",    "CENTER_BOTTOM",    "LEFT_CENTER",    "LEFT_TOP",        "LEFT_BOTTOM",
    "RIGHT_CENTER", "RIGHT_TOP",     "RIGHT_BOTTOM",     "ZOOM",
};
pub const picture_effects = [_][]const u8{ "REAL_PIC", "GRAY_SCALE", "BLACK_WHITE", "PATTERN8x8" };
pub const marks = [_][]const u8{
    "NONE",         "DOT_ABOVE",    "RING_ABOVE", "CARON",  "TILDE",      "SIDE",      "COLON",
    "GRAVE_ACCENT", "ACUTE_ACCENT", "CIRCUMFLEX", "MACRON", "HOOK_ABOVE", "DOT_BELOW",
};
pub const outlines = [_][]const u8{ "NONE", "SOLID", "DOT", "THICK", "DASH", "DASH_DOT", "DASH_DOT_DOT" };
pub const shadows = [_][]const u8{ "NONE", "DROP", "CONTINUOUS" };
pub const numbers = [_][]const u8{
    "DIGIT",          "CIRCLED_DIGIT",         "ROMAN_CAPITAL",       "ROMAN_SMALL",     "LATIN_CAPITAL",
    "LATIN_SMALL",    "CIRCLED_LATIN_CAPITAL", "CIRCLED_LATIN_SMALL", "HANGUL_SYLLABLE", "CIRCLED_HANGUL_SYLLABLE",
    "HANGUL_JAMO",    "CIRCLED_HANGUL_JAMO",   "HANGUL_PHONETIC",     "IDEOGRAPH",       "CIRCLED_IDEOGRAPH",
    "DECAGON_CIRCLE", "DECAGON_CIRCLE_HANJA",
};
pub fn number(kind: u8) []const u8 {
    return switch (kind) {
        0x80 => "SYMBOL",
        0x81 => "USER_CHAR",
        else => at(&numbers, kind),
    };
}
pub const auto_numbers = [_][]const u8{ "PAGE", "FOOTNOTE", "ENDNOTE", "PICTURE", "TABLE", "EQUATION", "TOTAL_PAGE" };
pub const page_positions = [_][]const u8{
    "NONE",         "TOP_LEFT",    "TOP_CENTER",     "TOP_RIGHT",  "BOTTOM_LEFT",   "BOTTOM_CENTER",
    "BOTTOM_RIGHT", "OUTSIDE_TOP", "OUTSIDE_BOTTOM", "INSIDE_TOP", "INSIDE_BOTTOM",
};
pub const aligns = [_][]const u8{ "JUSTIFY", "LEFT", "RIGHT", "CENTER", "DISTRIBUTE", "DISTRIBUTE_SPACE" };
pub const vertical_aligns = [_][]const u8{ "BASELINE", "TOP", "CENTER", "BOTTOM" };
pub const headings = [_][]const u8{ "NONE", "OUTLINE", "NUMBER", "BULLET" };
pub const latin_breaks = [_][]const u8{ "KEEP_WORD", "HYPHENATION", "BREAK_WORD" };
pub const line_wraps = [_][]const u8{ "BREAK", "SQUEEZE", "KEEP" };
pub const spacings = [_][]const u8{ "PERCENT", "FIXED", "BETWEEN_LINES", "AT_LEAST" };
pub const tabs = [_][]const u8{ "LEFT", "RIGHT", "CENTER", "DECIMAL" };
pub const head_aligns = [_][]const u8{ "LEFT", "CENTER", "RIGHT" };

pub const directions = [_][]const u8{ "HORIZONTAL", "VERTICAL", "VERTICALALL" };
pub const list_aligns = [_][]const u8{ "TOP", "CENTER", "BOTTOM" };
pub const vertical_relations = [_][]const u8{ "PAPER", "PAGE", "PARA" };
pub const horizontal_relations = [_][]const u8{ "PAPER", "PAGE", "COLUMN", "PARA" };
pub const vertical_sides = [_][]const u8{ "TOP", "CENTER", "BOTTOM", "INSIDE", "OUTSIDE" };
pub const horizontal_sides = [_][]const u8{ "LEFT", "CENTER", "RIGHT", "INSIDE", "OUTSIDE" };
pub const width_relations = [_][]const u8{ "PAPER", "PAGE", "COLUMN", "PARA", "ABSOLUTE" };
pub const height_relations = [_][]const u8{ "PAPER", "PAGE", "ABSOLUTE" };
pub const wraps = [_][]const u8{ "SQUARE", "TOP_AND_BOTTOM", "BEHIND_TEXT", "IN_FRONT_OF_TEXT" };
pub const flows = [_][]const u8{ "BOTH_SIDES", "LEFT_ONLY", "RIGHT_ONLY", "LARGEST_ONLY" };
pub const categories = [_][]const u8{ "NONE", "PICTURE", "TABLE", "EQUATION" };
pub const caption_sides = [_][]const u8{ "LEFT", "RIGHT", "TOP", "BOTTOM" };
pub const table_breaks = [_][]const u8{ "NONE", "TABLE", "CELL" };

pub const caps = [_][]const u8{ "ROUND", "FLAT" };
pub const arrow_sizes = [_][]const u8{
    "SMALL_SMALL", "SMALL_MEDIUM", "SMALL_LARGE", "MEDIUM_SMALL", "MEDIUM_MEDIUM", "MEDIUM_LARGE", "LARGE_SMALL", "LARGE_MEDIUM", "LARGE_LARGE",
};
pub fn arrow(kind: usize, filled: bool) []const u8 {
    const plain = [_][]const u8{ "NORMAL", "ARROW", "SPEAR", "CONCAVE_ARROW", "EMPTY_DIAMOND", "EMPTY_CIRCLE", "EMPTY_BOX" };
    const full = [_][]const u8{ "NORMAL", "ARROW", "SPEAR", "CONCAVE_ARROW", "FILLED_DIAMOND", "FILLED_CIRCLE", "FILLED_BOX" };
    return if (filled) at(&full, kind) else at(&plain, kind);
}
pub const outline_styles = [_][]const u8{ "NORMAL", "OUTER", "INNER" };
pub const shape_shadows = [_][]const u8{
    "NONE",          "PARELLEL_LEFTTOP", "PARELLEL_RIGHTTOP", "PARELLEL_LEFTBOTTOM", "PARELLEL_RIGHTBOTTOM",
    "SHEAR_LEFTTOP", "SHEAR_RIGHTTOP",   "SHEAR_LEFTBOTTOM",  "SHEAR_RIGHTBOTTOM",   "PERS_LEFTTOP",
    "PERS_RIGHTTOP", "PERS_LEFTBOTTOM",  "PERS_RIGHTBOTTOM",  "SCALE_NARROW",        "SCALE_ENLARGE",
};
pub const arcs = [_][]const u8{ "NORMAL", "PIE", "CHORD" };
pub const connectors = [_][]const u8{
    "STRAIGHT_NOARROW", "STRAIGHT_ONEWAY", "STRAIGHT_BOTH", "STROKE_NOARROW", "STROKE_ONEWAY", "STROKE_BOTH", "ARC_NOARROW", "ARC_ONEWAY", "ARC_BOTH",
};
pub const overlap_frames = @import("../model/control_insertion.zig").Overlap.frames;
pub const overlap_kinds = [_][]const u8{ "SPREAD", "OVERLAP" };
pub const ruby_places = [_][]const u8{ "TOP", "BOTTOM", "CENTER" };

pub const Field = struct { id: *const [4]u8, name: []const u8 };
pub const fields = [_]Field{
    .{ .id = "%dte", .name = "DATE" },
    .{ .id = "%ddt", .name = "DOC_DATE" },
    .{ .id = "%pat", .name = "PATH" },
    .{ .id = "%bmk", .name = "BOOKMARK" },
    .{ .id = "%mmg", .name = "MAILMERGE" },
    .{ .id = "%xrf", .name = "CROSSREF" },
    .{ .id = "%fmu", .name = "FORMULA" },
    .{ .id = "%clk", .name = "CLICK_HERE" },
    .{ .id = "%smr", .name = "SUMMERY" },
    .{ .id = "%usr", .name = "USER_INFO" },
    .{ .id = "%hlk", .name = "HYPERLINK" },
    .{ .id = "%%me", .name = "MEMO" },
    .{ .id = "%cpr", .name = "PRIVATE_INFO" },
    .{ .id = "%toc", .name = "TABLEOFCONTENTS" },
    .{ .id = "%sig", .name = "PROOFREADING_MARKS_SIGN" },
    .{ .id = "%%*d", .name = "PROOFREADING_MARKS_DELETE" },
    .{ .id = "%%*a", .name = "PROOFREADING_MARKS_ATTACH" },
    .{ .id = "%%*C", .name = "PROOFREADING_MARKS_CLIPPING" },
    .{ .id = "%%*S", .name = "PROOFREADING_MARKS_SAWTOOTH" },
    .{ .id = "%%*T", .name = "PROOFREADING_MARKS_THINKING" },
    .{ .id = "%%*P", .name = "PROOFREADING_MARKS_PRAISE" },
    .{ .id = "%%*L", .name = "PROOFREADING_MARKS_LINE" },
    .{ .id = "%%*c", .name = "PROOFREADING_MARKS_SIMPLECHANGE" },
    .{ .id = "%%*h", .name = "PROOFREADING_MARKS_HYPERLINK" },
    .{ .id = "%%*A", .name = "PROOFREADING_MARKS_LINEATTACH" },
    .{ .id = "%%*i", .name = "PROOFREADING_MARKS_LINELINK" },
    .{ .id = "%%*t", .name = "PROOFREADING_MARKS_LINETRANSFER" },
    .{ .id = "%%*r", .name = "PROOFREADING_MARKS_RIGHTMOVE" },
    .{ .id = "%%*l", .name = "PROOFREADING_MARKS_LEFTMOVE" },
    .{ .id = "%%*n", .name = "PROOFREADING_MARKS_TRANSFER" },
    .{ .id = "%%*e", .name = "PROOFREADING_MARKS_SPLIT" },
    .{ .id = "%spl", .name = "PROOFREADING_MARKS_SIMPLEINSERT" },
    .{ .id = "%%mr", .name = "PROOFREADING_MARKS_CHANGE" },
};
pub fn field(id: u32) ?[]const u8 {
    for (fields) |row| if (std.mem.readInt(u32, row.id, .big) == id) return row.name;
    return null;
}
