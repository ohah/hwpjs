//! Values shared by both formats when a drawing, a header, a footer, a memo or a page number is created.
//! Ownership, ids and history belong to each format.
const std = @import("std");

pub const Kind = enum {
    rectangle,
    ellipse,
    line,
    triangle,
    diamond,
    /// A quarter of an ellipse.
    arc,
    /// A line drawn by hand, through the points of its box.
    polygon,
    /// A smooth line through the points of its box.
    curve,
    textbox,
    header,
    footer,
    memo,
    page_number,
    new_number,
    page_hiding,
    /// Goes into the object that stands at the place.
    caption,
    click_field,
    bookmark,
    /// Changes the column definition around the place instead of adding one.
    columns,
    /// Changes the border and the background of the pages of the section.
    page_border,
    /// Changes the pages that show a header or a footer.
    page_area_pages,
    /// Makes or changes a definition of the document and gives it to the paragraph of the place.
    paragraph_style,
    numbering,
    /// Puts a picture behind the cell that holds the paragraph of the place, or takes it away.
    cell_picture,
    /// Gives paragraphs a tab definition with one stop.
    tab_stop,
    /// Changes what the file says about itself.
    document_info,
    /// Changes the start number of the section and what its first page hides.
    section_settings,
    /// Begins a new section with the paragraph of the place.
    section_break,
    /// A field that shows the number, the page or the text of something else in the document.
    cross_reference,
    /// A field whose text comes from somewhere else.
    result_field,
    /// Small letters above or below a word.
    dutmal,
    /// Letters in one place or in one frame.
    overlap,
    /// Changes what cross references of the section show.
    field_texts,
    /// Works the calculations in the tables of the section out again.
    recalculate,
    /// Makes, changes or takes away what stands behind the pages of the section.
    master_page,

    pub fn drawing(self: Kind) bool {
        return switch (self) {
            .rectangle, .ellipse, .line, .triangle, .diamond, .arc, .polygon, .curve, .textbox => true,
            .header, .footer, .memo, .page_number, .new_number, .page_hiding, .caption, .click_field, .bookmark, .columns, .page_border, .page_area_pages, .paragraph_style, .numbering, .cell_picture, .tab_stop, .document_info, .section_settings, .section_break, .cross_reference, .result_field, .dutmal, .overlap, .field_texts, .recalculate, .master_page => false,
        };
    }
    /// These controls own a paragraph that takes the caret.
    pub fn text(self: Kind) bool {
        return switch (self) {
            .textbox, .header, .footer, .memo, .caption => true,
            .rectangle, .ellipse, .line, .triangle, .diamond, .arc, .polygon, .curve, .page_number, .new_number, .page_hiding, .click_field, .bookmark, .columns, .page_border, .page_area_pages, .paragraph_style, .numbering, .cell_picture, .tab_stop, .document_info, .section_settings, .section_break, .cross_reference, .result_field, .dutmal, .overlap, .field_texts, .recalculate, .master_page => false,
        };
    }
    /// These controls keep no id. Only their order in the section tells them apart.
    pub fn counted(self: Kind) bool {
        return switch (self) {
            .page_number, .new_number, .page_hiding, .caption, .bookmark, .columns, .page_border, .page_area_pages, .paragraph_style, .numbering, .cell_picture, .tab_stop, .document_info, .section_settings, .section_break, .dutmal, .overlap, .field_texts, .recalculate, .master_page => true,
            .rectangle, .ellipse, .line, .triangle, .diamond, .arc, .polygon, .curve, .textbox, .header, .footer, .memo, .click_field, .cross_reference, .result_field => false,
        };
    }
    /// Local and English name of the style Hancom Office gives the new text.
    /// A document without it uses its first paragraph style.
    pub fn styleNames(self: Kind) [2][]const u8 {
        return switch (self) {
            .header, .footer => .{ "머리말", "Header" },
            .memo => .{ "메모", "Memo" },
            .caption => .{ "캡션", "Caption" },
            else => .{ "바탕글", "Normal" },
        };
    }
};

/// HWPUNIT. A floating drawing measures x and y from the paper corner.
pub const Box = struct {
    width: u32,
    height: u32,
    x: i32 = 0,
    y: i32 = 0,
    /// The drawing stands in the text line and x and y stay zero.
    in_line: bool = false,
    /// A line from the lower left to the upper right.
    rising: bool = false,
    /// The ends of a line that have an arrow head.
    arrow: enum { none, start, end, both } = .none,
    /// The radius of the corners of a rectangle in percent of its shorter side.
    corner: u8 = 0,
    /// Where an arc lies, seen from its center.
    quadrant: Quadrant = .bottom_right,
    /// The points of a polygon, measured from the upper left corner of the box.
    points: ?[]const [2]u32 = null,
    look: Look = .{},

    pub const Quadrant = enum { top_right, bottom_right, bottom_left, top_left };
    pub const max_points = 1024;

    pub fn starts(self: Box) bool {
        return self.arrow == .start or self.arrow == .both;
    }
    pub fn ends(self: Box) bool {
        return self.arrow == .end or self.arrow == .both;
    }
};
/// The line and the inside of a drawing, and what the place of a floating one is measured from.
/// Colors are RGB.
pub const Look = struct {
    line_color: u24 = 0,
    line_width: u32 = line_width,
    /// HWP counts the styles in this order.
    line_style: enum(u3) { none, solid, dash, dot, dash_dot, dash_dot_dot } = .solid,
    /// Null leaves the inside empty.
    fill: ?u24 = 0xffffff,
    /// The numbers of the rest are those of HWP too.
    wrap: enum(u3) { square, top_and_bottom, behind_text, in_front_of_text } = .in_front_of_text,
    down: enum(u2) { paper, page, para } = .paper,
    across: enum(u2) { paper, page, column, para } = .paper,
    down_from: enum(u3) { top, center, bottom } = .top,
    across_from: enum(u3) { left, center, right } = .left,

    /// The flags of a floating object that HWP keeps, without its size.
    pub fn flags(self: Look) u32 {
        return @as(u32, @backingInt(self.down)) << 3 | @as(u32, @backingInt(self.down_from)) << 5 |
            @as(u32, @backingInt(self.across)) << 8 | @as(u32, @backingInt(self.across_from)) << 10 |
            @as(u32, @backingInt(self.wrap)) << 21;
    }
};
/// The first end of an arc is above or below its center, the other one beside it.
pub const Arc = struct { center: [2]u32, ends: [2][2]u32 };
pub fn arc(box: Box) Arc {
    const right = box.quadrant == .top_right or box.quadrant == .bottom_right;
    const down = box.quadrant == .bottom_right or box.quadrant == .bottom_left;
    const x: [2]u32 = if (right) .{ 0, box.width } else .{ box.width, 0 };
    const y: [2]u32 = if (down) .{ 0, box.height } else .{ box.height, 0 };
    return .{ .center = .{ x[0], y[0] }, .ends = .{ .{ x[0], y[1] }, .{ x[1], y[0] } } };
}
/// The text area of a header or footer, and the pages that show it.
pub const Area = struct {
    width: u32,
    height: u32,
    pages: enum { both, even, odd } = .both,
};
/// A memo belongs to the text after its place.
pub const Memo = struct {
    /// UTF-16 units of the paragraph text that the memo is about.
    length: u32,
    author: []const u8 = "",
    /// Milliseconds since 1970 in UTC.
    created: u64,
    /// How far the clock of the author is ahead of UTC.
    offset_minutes: i32 = 0,

    /// The number that files keep: 100 nanoseconds since 1601.
    pub fn fileTime(self: Memo) u64 {
        return (self.created + 11644473600000) * 10000;
    }

    /// What both formats write as the command of the field.
    pub fn command(self: Memo, a: std.mem.Allocator, number: u32) ![]u8 {
        const time = self.fileTime();
        return std.fmt.allocPrint(a, "MEMO/65535/{d}/{d}/{d}/{s}/\\;;", .{ number, @as(u32, @truncate(time)), @as(u32, @truncate(time >> 32)), self.author });
    }

    /// Year, month, day, hour, minute and second on the clock of the author.
    pub fn calendar(self: Memo) [6]u32 {
        const local = @as(i64, @intCast(self.created / 1000)) + @as(i64, self.offset_minutes) * 60;
        const seconds: std.time.epoch.EpochSeconds = .{ .secs = @intCast(@max(local, 0)) };
        const year = seconds.getEpochDay().calculateYearDay();
        const month = year.calculateMonthDay();
        const day = seconds.getDaySeconds();
        return .{ year.year, month.month.numeric(), month.day_index + 1, day.getHoursIntoDay(), day.getMinutesIntoHour(), day.getSecondsIntoMinute() };
    }
};
/// Where the number stands on this page and on the pages after it, and what it looks like.
/// Both formats list the places and the formats in this order.
pub const PageNumber = struct {
    position: enum(u4) { none, top_left, top_center, top_right, bottom_left, bottom_center, bottom_right, outside_top, outside_bottom, inside_top, inside_bottom },
    format: enum(u8) { digit = 0, circled_digit = 1, roman_capital = 2, roman_small = 3, latin_capital = 4, latin_small = 5, hangul_syllable = 8, ideograph = 13 } = .digit,
    /// A dash on both sides, as in "- 1 -".
    dashes: bool = true,
};
/// The number of the page where the place stands. The pages after it count on from there.
pub const NewNumber = struct { number: u16 };
/// What the page where the place stands does not show.
pub const PageHiding = struct {
    header: bool = false,
    footer: bool = false,
    master_page: bool = false,
    border: bool = false,
    fill: bool = false,
    page_number: bool = false,

    /// Both formats list the parts in the order of these bits.
    pub fn bits(self: PageHiding) u32 {
        var out: u32 = 0;
        inline for (.{ self.header, self.footer, self.master_page, self.border, self.fill, self.page_number }, 0..) |hidden, index| out |= @as(u32, @intFromBool(hidden)) << index;
        return out;
    }
};
/// A label with its number beside an object. The numbers of each kind count through the document.
pub const Caption = struct {
    /// Both formats list the sides in this order.
    side: enum(u2) { left, right, top, bottom } = .bottom,

    /// Hancom Office gives a new caption these. The width only counts beside the object.
    pub const width = 8504;
    pub const gap = 850;
};
/// A field that asks for its text.
pub const ClickField = struct {
    /// UTF-16 units of the paragraph text that the field takes in. With none it holds the guide.
    length: u32 = 0,
    guide: []const u8,
    help: []const u8 = "",
    name: []const u8 = "",
};
/// What a cross reference is about. The guide of its click field is the text that it shows.
pub const Reference = struct {
    object: enum(u3) { table, picture, equation, footnote, endnote, outline, bookmark },
    content: enum(u2) { page, number, text, position } = .number,
    /// The number of the object, or of a note among its kind.
    id: ?u32 = null,
    /// The name of a bookmark.
    name: ?[]const u8 = null,
    /// A paragraph of the outline, which gets a number of its own when it has none.
    paragraph: ?struct { section: u32, paragraph: u32 } = null,
    /// A press goes there.
    link: bool = false,

    /// What both formats write as the target, with the sign that ends it.
    pub fn path(self: Reference, a: std.mem.Allocator) ![]u8 {
        return if (self.name) |name| std.fmt.allocPrint(a, "?{s};", .{name}) else std.fmt.allocPrint(a, "?#{d};", .{self.id.?});
    }
    pub fn command(self: Reference, a: std.mem.Allocator) ![]u8 {
        const target = try self.path(a);
        defer a.free(target);
        return std.fmt.allocPrint(a, "{s}{d};{d};{d};0;", .{ target, @backingInt(self.object), @backingInt(self.content), @intFromBool(self.link) });
    }
};
/// A field that shows what a calculation or the clock gave.
pub const ResultField = struct {
    field: enum { formula, doc_date },
    /// A calculation begins with `=`. A date names its parts, as in `YYYY-MM-DD`.
    expression: []const u8,
    /// How the result of a calculation is written.
    format: []const u8 = "%g,",
    text: []const u8,

    /// The calculation, its format and its last result in one line. Both formats keep it so.
    pub fn command(self: ResultField, a: std.mem.Allocator) ![]u8 {
        return switch (self.field) {
            .formula => std.fmt.allocPrint(a, "{s}??{s};;{s}", .{ self.expression, self.format, self.text }),
            .doc_date => a.dupe(u8, self.expression),
        };
    }
};
/// Both formats list the places and the alignments in this order.
pub const Dutmal = struct {
    main: []const u8,
    sub: []const u8,
    position: enum(u2) { top, bottom } = .top,
    alignment: enum(u3) { justify, left, right, center, distribute, distribute_space } = .center,
};
pub const Overlap = struct {
    text: []const u8,
    /// The frame around the letters, in the order of the files.
    frame: u8 = 0,
    /// Tenths that the letters inside grow or shrink by.
    size: i8 = 0,
    /// The letters lie on each other, or side by side in the frame.
    stacked: bool = true,

    pub const frames = [_][]const u8{ "CHAR", "SHAPE_CIRCLE", "SHAPE_REVERSAL_CIRCLE", "SHAPE_RECTANGLE", "SHAPE_REVERSAL_RECTANGLE", "SHAPE_TRIANGLE", "SHAPE_REVERSAL_TIRANGLE", "SHAPE_LIGHT", "SHAPE_RHOMBUS", "SHAPE_REVERSAL_RHOMBUS", "SHAPE_ROUNDED_RECTANGLE", "SHAPE_EMPTY_CIRCULATE_TRIANGLE", "SHAPE_THIN_CIRCULATE_TRIANGLE", "SHAPE_THICK_CIRCULATE_TRIANGLE" };
    /// Saved files name the shape of ten letters, whether they are there or not.
    pub const shapes = 10;
};
/// A name for the place. No other bookmark of the document has it.
pub const Bookmark = struct { name: []const u8 };
/// Which pages show the header or the footer that holds a paragraph of the document.
pub const PageAreaPages = struct { paragraph: u32, pages: enum(u2) { both, even, odd } };
/// Columns of one width for the text that shares a column definition with the place.
pub const Columns = struct {
    count: u8,
    /// HWPUNIT between two columns.
    gap: u32,
    line: enum { none, solid } = .none,
    /// Columns of their own width, in parts of the text width. All of them add up to the whole.
    widths: ?[]const Width = null,

    pub const Width = struct { width: u16, gap: u16 = 0 };
    pub const max_gap = std.math.maxInt(i16);
    pub const whole = 32768;
};
/// Without them the text takes the paragraph and character shape of its style.
pub const Resources = struct { paragraph: u32, character: u32, style: u32 };
pub const Values = struct {
    kind: Kind,
    box: ?Box = null,
    area: ?Area = null,
    memo: ?Memo = null,
    page_number: ?PageNumber = null,
    new_number: ?NewNumber = null,
    page_hiding: ?PageHiding = null,
    caption: ?Caption = null,
    click_field: ?ClickField = null,
    bookmark: ?Bookmark = null,
    columns: ?Columns = null,
    page_border: ?@import("page_border.zig").Values = null,
    cell_picture: ?@import("page_border.zig").ImageChange = null,
    page_area_pages: ?PageAreaPages = null,
    paragraph_style: ?@import("paragraph_style_definition.zig").Values = null,
    numbering: ?@import("numbering_definition.zig").Values = null,
    tab_stop: ?@import("tab_stop.zig").Values = null,
    document_info: ?@import("document_info.zig").Values = null,
    section_settings: ?@import("section_settings.zig").Values = null,
    reference: ?Reference = null,
    result_field: ?ResultField = null,
    dutmal: ?Dutmal = null,
    overlap: ?Overlap = null,
    field_texts: ?[]const @import("field_text.zig").Value = null,
    master_page: ?@import("master_page.zig").Values = null,
    resources: ?Resources = null,

    /// The text that a new field brings along when it goes around nothing.
    pub fn fieldText(self: Values) ?struct { length: u32, text: []const u8 } {
        if (self.click_field) |field| return .{ .length = field.length, .text = field.guide };
        if (self.result_field) |field| return .{ .length = 0, .text = field.text };
        return null;
    }
};

/// A line whose ends do not meet has nothing to fill.
pub fn open(kind: Kind, box: Box) bool {
    return switch (kind) {
        .line, .arc => true,
        .polygon, .curve => !std.meta.eql(box.points.?[0], box.points.?[box.points.?.len - 1]),
        else => false,
    };
}

/// The corners of a polygon. A closed one ends where it began.
pub fn polygon(kind: Kind, box: Box, buffer: *[5][2]u32) []const [2]u32 {
    if (kind == .polygon or kind == .curve) return box.points.?;
    const middle: [2]u32 = .{ box.width / 2, box.height / 2 };
    const corners: []const [2]u32 = switch (kind) {
        .triangle => &.{ .{ middle[0], 0 }, .{ box.width, box.height }, .{ 0, box.height } },
        .diamond => &.{ .{ middle[0], 0 }, .{ box.width, middle[1] }, .{ middle[0], box.height }, .{ 0, middle[1] } },
        else => unreachable,
    };
    @memcpy(buffer[0..corners.len], corners);
    buffer[corners.len] = corners[0];
    return buffer[0 .. corners.len + 1];
}

/// Hancom Office keeps a level or upright line as a 100 by 100 diagonal and
/// scales one side to nothing. Every other drawing is stored at its own size.
pub fn stored(box: Box) struct { width: u32, height: u32, scale: [2]f64 } {
    if (box.width != 0 and box.height != 0) return .{ .width = box.width, .height = box.height, .scale = .{ 1, 1 } };
    return .{ .width = 100, .height = 100, .scale = .{ @as(f64, @floatFromInt(box.width)) / 100, @as(f64, @floatFromInt(box.height)) / 100 } };
}

pub const line_width = 33;
pub const text_margin = 283;
const max_size = std.math.maxInt(i32);
const max_author_bytes = 256;
const max_field_bytes = 4096;
/// The end of the year 9999.
const max_created = 253402300799999;

fn plainText(text: []const u8, required: bool) !void {
    if (required and text.len == 0) return error.InvalidControlInsertRequest;
    if (text.len > max_field_bytes) return error.LimitExceeded;
    if (!std.unicode.utf8ValidateSlice(text)) return error.InvalidControlInsertRequest;
    for (text) |byte| if (byte < ' ') return error.InvalidControlInsertRequest;
}

pub fn validate(value: Values) !void {
    const page_area = value.kind == .header or value.kind == .footer;
    if (value.kind.drawing() != (value.box != null) or page_area != (value.area != null) or (value.kind == .memo) != (value.memo != null) or (value.kind == .page_number) != (value.page_number != null) or (value.kind == .columns) != (value.columns != null)) return error.InvalidControlInsertRequest;
    if ((value.kind == .new_number) != (value.new_number != null) or (value.kind == .page_hiding) != (value.page_hiding != null)) return error.InvalidControlInsertRequest;
    if ((value.kind == .caption) != (value.caption != null) or (value.kind == .click_field or value.kind == .cross_reference) != (value.click_field != null)) return error.InvalidControlInsertRequest;
    if ((value.kind == .bookmark) != (value.bookmark != null)) return error.InvalidControlInsertRequest;
    if ((value.kind == .document_info) != (value.document_info != null) or (value.kind == .section_settings) != (value.section_settings != null) or (value.kind == .cross_reference) != (value.reference != null)) return error.InvalidControlInsertRequest;
    if ((value.kind == .tab_stop) != (value.tab_stop != null)) return error.InvalidControlInsertRequest;
    if ((value.kind == .field_texts) != (value.field_texts != null)) return error.InvalidControlInsertRequest;
    if (value.field_texts) |texts| try @import("field_text.zig").validate(texts);
    if ((value.kind == .master_page) != (value.master_page != null)) return error.InvalidControlInsertRequest;
    if (value.master_page) |page| try @import("master_page.zig").validate(page);
    if (value.tab_stop) |stop| try @import("tab_stop.zig").validate(stop);
    if (value.document_info) |info| try @import("document_info.zig").validate(info);
    if (value.section_settings) |settings| if (!settings.any()) return error.InvalidControlInsertRequest;
    if (value.reference) |reference| {
        const own = value.click_field.?;
        if (own.length != 0 or own.name.len != 0 or own.help.len != 0) return error.InvalidControlInsertRequest;
        if ((reference.object == .bookmark) != (reference.name != null) or (reference.name == null) != (reference.id != null or reference.paragraph != null) or (reference.paragraph != null and (reference.object != .outline or reference.id != null))) return error.InvalidControlInsertRequest;
        if (reference.name) |name| {
            if (name.len == 0 or name.len > max_field_bytes or !std.unicode.utf8ValidateSlice(name)) return error.InvalidControlInsertRequest;
            // These signs divide the command that holds the name.
            for (name) |byte| if (byte < ' ' or byte == ';') return error.InvalidControlInsertRequest;
        }
    }
    if (value.bookmark) |bookmark| {
        if (bookmark.name.len == 0 or bookmark.name.len > max_field_bytes or !std.unicode.utf8ValidateSlice(bookmark.name)) return error.InvalidControlInsertRequest;
        for (bookmark.name) |byte| if (byte < ' ') return error.InvalidControlInsertRequest;
    }
    if ((value.kind == .result_field) != (value.result_field != null) or (value.kind == .dutmal) != (value.dutmal != null) or (value.kind == .overlap) != (value.overlap != null)) return error.InvalidControlInsertRequest;
    if (value.result_field) |field| {
        for ([_][]const u8{ field.expression, field.format, field.text }) |text| try plainText(text, true);
        if ((field.expression[0] == '=') != (field.field == .formula)) return error.InvalidControlInsertRequest;
    }
    if (value.dutmal) |dutmal| for ([_][]const u8{ dutmal.main, dutmal.sub }) |text| try plainText(text, true);
    if (value.overlap) |overlap| {
        try plainText(overlap.text, true);
        if (overlap.frame >= Overlap.frames.len or overlap.size < -9 or overlap.size > 9) return error.InvalidControlInsertRequest;
        if ((std.unicode.utf8CountCodepoints(overlap.text) catch return error.InvalidControlInsertRequest) > Overlap.shapes - 1) return error.LimitExceeded;
    }
    if ((value.kind == .page_border) != (value.page_border != null)) return error.InvalidControlInsertRequest;
    if ((value.kind == .page_area_pages) != (value.page_area_pages != null)) return error.InvalidControlInsertRequest;
    if (value.page_border) |border| try @import("page_border.zig").validate(border);
    if ((value.kind == .cell_picture) != (value.cell_picture != null)) return error.InvalidControlInsertRequest;
    if (value.cell_picture) |image| if (image == .keep) return error.InvalidControlInsertRequest;
    if ((value.kind == .paragraph_style) != (value.paragraph_style != null) or (value.kind == .numbering) != (value.numbering != null)) return error.InvalidControlInsertRequest;
    if (value.paragraph_style) |style| try @import("paragraph_style_definition.zig").validate(style);
    if (value.numbering) |numbering| try @import("numbering_definition.zig").validate(numbering);
    if (value.click_field) |field| {
        if (field.length > max_size) return error.InvalidControlInsertSize;
        if (field.guide.len == 0) return error.InvalidControlInsertRequest;
        for ([_][]const u8{ field.guide, field.help, field.name }) |text| {
            if (text.len > max_field_bytes) return error.LimitExceeded;
            if (!std.unicode.utf8ValidateSlice(text)) return error.InvalidControlInsertRequest;
            for (text) |byte| if (byte < ' ') return error.InvalidControlInsertRequest;
        }
    }
    if (value.new_number) |new| if (new.number == 0) return error.InvalidControlInsertRequest;
    if (value.page_hiding) |hiding| if (hiding.bits() == 0) return error.InvalidControlInsertRequest;
    if (value.resources != null and !value.kind.text()) return error.InvalidControlInsertRequest;
    if (value.box) |box| {
        if (box.width > max_size or box.height > max_size) return error.InvalidControlInsertSize;
        // A horizontal or vertical line has one empty side.
        if (value.kind == .line) {
            if (box.width == 0 and box.height == 0) return error.InvalidControlInsertSize;
        } else if (box.width == 0 or box.height == 0) return error.InvalidControlInsertSize;
        if ((box.rising or box.arrow != .none) and value.kind != .line) return error.InvalidControlInsertRequest;
        if (box.corner > 50 or (box.corner != 0 and value.kind != .rectangle and value.kind != .textbox)) return error.InvalidControlInsertRequest;
        if (box.in_line and (box.x != 0 or box.y != 0)) return error.InvalidControlInsertRequest;
        if (box.look.line_width > max_size) return error.InvalidControlInsertSize;
        if (box.quadrant != .bottom_right and value.kind != .arc) return error.InvalidControlInsertRequest;
        if ((value.kind == .polygon or value.kind == .curve) != (box.points != null)) return error.InvalidControlInsertRequest;
        if (box.points) |points| {
            if (points.len > Box.max_points) return error.LimitExceeded;
            // A closed line needs a third corner beside the two that are one.
            if (points.len < 3 or (points.len == 3 and !open(.polygon, box))) return error.InvalidControlInsertRequest;
            // Moving and resizing measure the drawing by its points.
            var lower: [2]u32 = @splat(std.math.maxInt(u32));
            var upper: [2]u32 = @splat(0);
            for (points) |point| for (point, &lower, &upper) |axis, *least, *most| {
                least.* = @min(least.*, axis);
                most.* = @max(most.*, axis);
            };
            if (!std.meta.eql(lower, .{ 0, 0 }) or !std.meta.eql(upper, .{ box.width, box.height })) return error.InvalidControlInsertSize;
        }
    }
    if (value.area) |area| {
        if (area.width == 0 or area.height == 0 or area.width > max_size or area.height > max_size) return error.InvalidControlInsertSize;
    }
    if (value.columns) |columns| {
        if (columns.count == 0 or columns.gap > Columns.max_gap) return error.InvalidControlInsertSize;
        if (columns.widths) |widths| {
            var sum: u32 = 0;
            for (widths) |part| {
                if (part.width == 0) return error.InvalidControlInsertSize;
                sum += @as(u32, part.width) + part.gap;
            }
            if (columns.count < 2 or widths.len != columns.count or sum != Columns.whole) return error.InvalidControlInsertSize;
        }
    }
    if (value.memo) |memo| {
        if (memo.length == 0 or memo.length > max_size) return error.InvalidControlInsertSize;
        if (memo.created > max_created or @abs(memo.offset_minutes) > 24 * 60 or memo.author.len > max_author_bytes) return error.InvalidControlInsertRequest;
        // These signs divide the command that holds the name.
        if (!std.unicode.utf8ValidateSlice(memo.author)) return error.InvalidControlInsertRequest;
        for (memo.author) |byte| if (byte < ' ' or std.mem.indexOfScalar(u8, "/;\\", byte) != null) return error.InvalidControlInsertRequest;
    }
}

test "a memo names its time the way saved files do" {
    const t = std.testing;
    // A file saved by Hancom Office in Korea. Its command holds the time in UTC.
    const memo: Memo = .{ .length = 1, .author = "user", .created = 1776170204841, .offset_minutes = 540 };
    try t.expectEqual([6]u32{ 2026, 4, 14, 21, 36, 44 }, memo.calendar());
    const command = try memo.command(t.allocator, 1);
    defer t.allocator.free(command);
    // The very number of that file.
    try t.expectEqualStrings("MEMO/65535/1/1517431184/31247371/user/\\;;", command);
    try validate(.{ .kind = .memo, .memo = memo });
    for ([_]Values{
        .{ .kind = .memo },
        .{ .kind = .header, .memo = memo },
        .{ .kind = .memo, .memo = memo, .area = .{ .width = 1, .height = 1 } },
        .{ .kind = .memo, .memo = .{ .length = 1, .author = "a/b", .created = 0 } },
        .{ .kind = .memo, .memo = .{ .length = 1, .author = "a\n", .created = 0 } },
        .{ .kind = .memo, .memo = .{ .length = 1, .created = max_created + 1 } },
    }) |bad| try t.expectError(error.InvalidControlInsertRequest, validate(bad));
    try t.expectError(error.InvalidControlInsertSize, validate(.{ .kind = .memo, .memo = .{ .length = 0, .created = 0 } }));
}

test "control insertion values keep each kind to its own fields" {
    const t = std.testing;
    const box: Box = .{ .width = 100, .height = 200, .x = -3, .y = 4 };
    const area: Area = .{ .width = 100, .height = 200 };
    const resources: Resources = .{ .paragraph = 0, .character = 0, .style = 0 };
    try validate(.{ .kind = .rectangle, .box = box });
    try validate(.{ .kind = .textbox, .box = box, .resources = resources });
    try validate(.{ .kind = .textbox, .box = box });
    try validate(.{ .kind = .header, .area = area, .resources = resources });
    try validate(.{ .kind = .line, .box = .{ .width = 0, .height = 5, .rising = true, .arrow = .both } });
    try validate(.{ .kind = .rectangle, .box = .{ .width = 5, .height = 5, .corner = 50 } });
    try validate(.{ .kind = .diamond, .box = box });
    try validate(.{ .kind = .arc, .box = .{ .width = 5, .height = 5, .quadrant = .top_left } });
    const drawn = [_][2]u32{ .{ 0, 5 }, .{ 3, 0 }, .{ 5, 4 }, .{ 0, 5 } };
    try validate(.{ .kind = .polygon, .box = .{ .width = 5, .height = 5, .points = drawn[0..3] } });
    try validate(.{ .kind = .polygon, .box = .{ .width = 5, .height = 5, .points = &drawn } });
    try t.expect(open(.polygon, .{ .width = 5, .height = 5, .points = drawn[0..3] }) and !open(.polygon, .{ .width = 5, .height = 5, .points = &drawn }));
    const bad = [_]Values{
        .{ .kind = .rectangle },
        .{ .kind = .rectangle, .box = box, .resources = resources },
        .{ .kind = .rectangle, .box = box, .area = area },
        .{ .kind = .rectangle, .box = .{ .width = 1, .height = 1, .rising = true } },
        .{ .kind = .ellipse, .box = .{ .width = 1, .height = 1, .x = 1, .in_line = true } },
        .{ .kind = .ellipse, .box = .{ .width = 1, .height = 1, .corner = 20 } },
        .{ .kind = .rectangle, .box = .{ .width = 1, .height = 1, .corner = 51 } },
        .{ .kind = .triangle, .box = .{ .width = 1, .height = 1, .arrow = .end } },
        .{ .kind = .textbox, .area = area },
        .{ .kind = .ellipse, .box = .{ .width = 1, .height = 1, .quadrant = .top_left } },
        .{ .kind = .polygon, .box = .{ .width = 5, .height = 5 } },
        .{ .kind = .polygon, .box = .{ .width = 5, .height = 5, .points = drawn[0..2] } },
        .{ .kind = .arc, .box = .{ .width = 5, .height = 5, .points = &drawn } },
        .{ .kind = .footer, .box = box, .resources = resources },
        .{ .kind = .footer },
    };
    for (bad) |value| try t.expectError(error.InvalidControlInsertRequest, validate(value));
    const sizes = [_]Values{
        .{ .kind = .line, .box = .{ .width = 0, .height = 0 } },
        .{ .kind = .ellipse, .box = .{ .width = 0, .height = 5 } },
        .{ .kind = .polygon, .box = .{ .width = 6, .height = 5, .points = &drawn } },
        .{ .kind = .rectangle, .box = .{ .width = 0x80000000, .height = 5 } },
        .{ .kind = .header, .area = .{ .width = 5, .height = 0 }, .resources = resources },
    };
    for (sizes) |value| try t.expectError(error.InvalidControlInsertSize, validate(value));
}
