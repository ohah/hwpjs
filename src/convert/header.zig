//! DocInfo가 가진 모양들을 Contents/header.xml로 적는다.
const std = @import("std");
const Out = @import("xml_out.zig").Out;
const names = @import("names.zig");
const Table = @import("doc_info.zig").Table;
const Losses = @import("losses.zig").Losses;
const reader = @import("../hwp5/docinfo/reader.zig");
const fills = @import("fill.zig");
const diagonal = @import("../model/table_diagonal_values.zig");

pub const case = "<hp:case hp:required-namespace=\"http://www.hancom.co.kr/hwpml/2016/HwpUnitChar\">";

fn bit(value: u32, comptime index: u5) u1 {
    return @truncate(value >> index);
}

pub fn write(out: *Out, table: *Table, section_count: usize, losses: *Losses) !void {
    try out.raw(@import("package.zig").declaration ++ "<hh:head" ++ @import("package.zig").name_spaces);
    try out.print(" version=\"1.5\" secCnt=\"{d}\">", .{section_count});
    if (table.properties) |value| {
        try out.print("<hh:beginNum page=\"{d}\" footnote=\"{d}\" endnote=\"{d}\" pic=\"{d}\" tbl=\"{d}\" equation=\"{d}\"/>", .{ value.page_start, value.footnote_start, value.endnote_start, value.picture_start, value.table_start, value.equation_start });
    } else try out.raw("<hh:beginNum page=\"1\" footnote=\"1\" endnote=\"1\" pic=\"1\" tbl=\"1\" equation=\"1\"/>");
    try out.raw("<hh:refList>");
    try faces(out, table);
    const shapes = out.list.items.len;
    try characters(out, table);
    try tabs(out, table);
    try numberings(out, table);
    try bullets(out, table);
    try paragraphs(out, table);
    try styles(out, table);
    if (table.memo_shapes.items.len != 0) try memos(out, table);
    // 모양들이 빈 테두리를 쓰는지는 다 적어 봐야 안다.
    var borders: Out = .{ .a = out.a };
    defer borders.deinit();
    try borderFills(&borders, table, losses);
    try out.list.insertSlice(out.a, shapes, borders.list.items);
    try out.raw("</hh:refList>");
    if (table.forbidden) |lists| try @import("hwp5_compatibility.zig").xml(out, lists);
    const target: []const u8 = switch (table.target) {
        .hwp_2007 => "HWP200X",
        .ms_word => "MS_WORD",
        else => "HWP201X",
    };
    if (table.layout) |layout| {
        if (layout.character | layout.paragraph | layout.section | layout.object | layout.field != 0 or layout.extra.len != 0)
            try losses.add(.word_layout);
    } else if (table.target == .ms_word) {
        try losses.add(.word_layout);
    }
    try out.print("<hh:compatibleDocument targetProgram=\"{s}\"><hh:layoutCompatibility/></hh:compatibleDocument>", .{target});
    try out.raw("<hh:docOption><hh:linkinfo path=\"\" pageInherit=\"0\" footnoteInherit=\"0\"/></hh:docOption>");
    if (table.track_descriptor) {
        try out.raw(@import("tracking_options.zig").descriptor_xml);
    } else if (table.track_configuration) |flags| try out.print("<hh:trackchageConfig flags=\"{d}\"/>", .{flags});
    try out.raw("</hh:head>");
}

fn faces(out: *Out, table: *const Table) !void {
    try out.raw("<hh:fontfaces itemCnt=\"7\">");
    var next: usize = 0;
    for (names.languages, 0..) |language, index| {
        const count = @min(table.faceCount(index), table.faces.items.len - next);
        try out.print("<hh:fontface lang=\"{s}\" fontCnt=\"{d}\">", .{ language, count });
        for (table.faces.items[next..][0..count], 0..) |face, id| {
            try out.print("<hh:font id=\"{d}\" face=\"", .{id});
            try out.text(face.name_utf16);
            try out.print("\" type=\"{s}\"", .{faceType(face.attributes & 3)});
            try embedding(out, table.embedded.reference(index, id, false), false);
            if (face.substitute) |other| {
                try out.raw("<hh:substFont face=\"");
                try out.text(other.name_utf16);
                try out.print("\" type=\"{s}\"", .{faceType(other.kind)});
                try embedding(out, table.embedded.reference(index, id, true), true);
            }
            if (face.type_info) |info| try out.print("<hh:typeInfo familyType=\"{s}\" weight=\"{d}\" proportion=\"{d}\" contrast=\"{d}\" strokeVariation=\"{d}\" armStyle=\"{d}\" letterform=\"{d}\" midline=\"{d}\" xHeight=\"{d}\"/>", .{ names.at(&names.font_families, info[0]), info[2], info[3], info[4], info[5], info[6], info[7], info[8], info[9] });
            try out.raw("</hh:font>");
        }
        try out.raw("</hh:fontface>");
        next += count;
    }
    try out.raw("</hh:fontfaces>");
}
fn embedding(out: *Out, id: ?[]const u8, substitute: bool) !void {
    if (id) |ref| {
        try out.print(" isEmbedded=\"1\" binaryItemIDRef=\"{s}\"", .{ref});
    } else {
        try out.raw(" isEmbedded=\"0\"");
        if (substitute) try out.raw(" binaryItemIDRef=\"\"");
    }
    try out.raw(if (substitute) "/>" else ">");
}

fn faceType(kind: u8) []const u8 {
    return if (kind == 2) "HFT" else "TTF";
}

fn borderFills(out: *Out, table: *const Table, losses: *Losses) !void {
    try out.print("<hh:borderFills itemCnt=\"{d}\">", .{table.border_fills.items.len + @intFromBool(table.empty_border)});
    for (table.border_fills.items, 1..) |value, id| {
        // Only a table-level reference with the witnessed, isolated bit 10
        // selects the border between page fragments. Keep cell bends intact.
        const split = id <= std.math.maxInt(u16) and table.split_borders.contains(@intCast(id));
        const bits: u32 = if (split) 0 else value.attributes;
        const center: []const u8 = if (bit(bits, 13) == 0) "NONE" else switch (diagonal.fromHwp5(value.attributes) orelse .none) {
            .center_horizontal => "VERTICAL",
            .center_vertical => "HORIZONTAL",
            .center_cross => "CROSS",
            else => "NONE",
        };
        try out.print("<hh:borderFill id=\"{d}\" threeD=\"{d}\" shadow=\"{d}\" centerLine=\"{s}\" breakCellSeparateLine=\"{d}\">", .{ id, bit(bits, 0), bit(bits, 1), center, @intFromBool(split) });
        try out.print("<hh:slash type=\"{s}\" Crooked=\"{d}\" isCounter=\"{d}\"/>", .{ slash(bits >> 2), bits >> 8 & 3, bit(bits, 11) });
        try out.print("<hh:backSlash type=\"{s}\" Crooked=\"{d}\" isCounter=\"{d}\"/>", .{ slash(bits >> 5), bit(bits, 10), bit(bits, 12) });
        for ([_][]const u8{ "leftBorder", "rightBorder", "topBorder", "bottomBorder", "diagonal" }, value.borders) |name, line| {
            try out.print("<hh:{s} type=\"{s}\" width=\"{s}\" color=\"", .{ name, names.at(&names.lines, line.kind), names.at(&names.widths, line.width) });
            try out.color(line.color);
            try out.raw("\"/>");
        }
        try fills.write(out, value.fill, fills.trailingAlpha(value.fill), losses);
        try out.raw("</hh:borderFill>");
    }
    if (table.empty_border) {
        try out.print("<hh:borderFill id=\"{d}\" threeD=\"0\" shadow=\"0\" centerLine=\"NONE\" breakCellSeparateLine=\"0\"><hh:slash type=\"NONE\" Crooked=\"0\" isCounter=\"0\"/><hh:backSlash type=\"NONE\" Crooked=\"0\" isCounter=\"0\"/>", .{table.border_fills.items.len + 1});
        for ([_][]const u8{ "leftBorder", "rightBorder", "topBorder", "bottomBorder" }) |name| try out.print("<hh:{s} type=\"NONE\" width=\"0.1 mm\" color=\"#000000\"/>", .{name});
        try out.raw("</hh:borderFill>");
    }
    try out.raw("</hh:borderFills>");
}
fn slash(bits: u32) []const u8 {
    return switch (bits & 7) {
        0 => "NONE",
        3 => "CENTER_BELOW",
        6 => "CENTER_ABOVE",
        7 => "ALL",
        else => if (bits & 2 != 0) "CENTER" else "NONE",
    };
}

fn characters(out: *Out, table: *Table) !void {
    try out.print("<hh:charProperties itemCnt=\"{d}\">", .{table.char_shapes.items.len});
    for (table.char_shapes.items, 0..) |value, id| {
        const bits = value.attributes;
        try out.print("<hh:charPr id=\"{d}\" height=\"{d}\" textColor=\"", .{ id, value.size });
        try out.color(value.text_color);
        try out.raw("\" shadeColor=\"");
        try out.color(value.shade_color);
        try out.print("\" useFontSpace=\"{d}\" useKerning=\"{d}\" symMark=\"{s}\" borderFillIDRef=\"{d}\">", .{ bit(bits, 25), bit(bits, 30), names.at(&names.marks, bits >> 21 & 15), table.border(value.border_fill_id orelse 0) });
        try each(out, "fontRef", value.font_ids);
        try each(out, "ratio", value.ratios);
        try each(out, "spacing", value.spacing);
        try each(out, "relSz", value.relative_sizes);
        try each(out, "offset", value.offsets);
        if (bit(bits, 0) != 0) try out.raw("<hh:italic/>");
        if (bit(bits, 1) != 0) try out.raw("<hh:bold/>");
        const underline: []const u8 = switch (value.underlineKindRaw()) {
            1 => "BOTTOM",
            3 => "TOP",
            // 가운데 밑줄은 취소선이다.
            else => "NONE",
        };
        try out.print("<hh:underline type=\"{s}\" shape=\"{s}\" color=\"", .{ underline, names.at(&names.lines, @as(usize, value.underlineStyleRaw()) + 1) });
        try out.color(value.underline_color);
        const middle = value.underlineKindRaw() == 2;
        const struck = value.strikeKindRaw() != 0 or middle;
        const strike = if (value.strikeKindRaw() != 0) value.strikeStyleRaw() else value.underlineStyleRaw();
        try out.print("\"/><hh:strikeout shape=\"{s}\" color=\"", .{if (struck) names.at(&names.lines, @as(usize, strike) + 1) else "NONE"});
        try out.color(if (middle and value.strikeKindRaw() == 0) value.underline_color else value.strike_color orelse value.text_color);
        try out.print("\"/><hh:outline type=\"{s}\"/>", .{names.at(&names.outlines, value.outlineKindRaw())});
        try out.print("<hh:shadow type=\"{s}\" color=\"", .{names.at(&names.shadows, value.shadowKindRaw())});
        try out.color(value.shadow_color);
        try out.print("\" offsetX=\"{d}\" offsetY=\"{d}\"/>", .{ value.shadow_x, value.shadow_y });
        if (value.embossed()) try out.raw("<hh:emboss/>");
        if (value.engraved()) try out.raw("<hh:engrave/>");
        if (value.superscript()) try out.raw("<hh:supscript/>");
        if (value.subscript()) try out.raw("<hh:subscript/>");
        try out.raw("</hh:charPr>");
    }
    try out.raw("</hh:charProperties>");
}
fn each(out: *Out, name: []const u8, values: anytype) !void {
    try out.print("<hh:{s}", .{name});
    for (names.language_attributes, values) |language, value| try out.print(" {s}=\"{d}\"", .{ language, value });
    try out.raw("/>");
}

fn tabs(out: *Out, table: *const Table) !void {
    try out.print("<hh:tabProperties itemCnt=\"{d}\">", .{table.tabs.items.len});
    for (table.tabs.items, 0..) |value, id| {
        try out.print("<hh:tabPr id=\"{d}\" autoTabLeft=\"{d}\" autoTabRight=\"{d}\">", .{ id, bit(value.attributes, 0), bit(value.attributes, 1) });
        for (0..value.count()) |index| {
            const tab = value.get(index).?;
            const kind = names.at(&names.tabs, tab.kind);
            const leader = names.at(&names.lines, tab.fill);
            try out.print("<hp:switch>" ++ case ++ "<hh:tabItem pos=\"{d}\" type=\"{s}\" leader=\"{s}\" unit=\"HWPUNIT\"/></hp:case><hp:default><hh:tabItem pos=\"{d}\" type=\"{s}\" leader=\"{s}\"/></hp:default></hp:switch>", .{ tab.position / 2, kind, leader, tab.position, kind, leader });
        }
        try out.raw("</hh:tabPr>");
    }
    try out.raw("</hh:tabProperties>");
}

fn numberings(out: *Out, table: *const Table) !void {
    try out.print("<hh:numberings itemCnt=\"{d}\">", .{table.numberings.items.len});
    for (table.numberings.items, 1..) |value, id| {
        try out.print("<hh:numbering id=\"{d}\" start=\"{d}\">", .{ id, value.start });
        for (value.levels, 0..) |level, index| try head(out, level.head, index + 1, if (value.starts) |starts| starts[index] else 1, level.format_utf16);
        if (value.extension) |extension| {
            for (extension.levels, extension.starts, 8..) |level, start, index| try head(out, level.head, index, start, level.format_utf16);
        }
        try out.raw("</hh:numbering>");
    }
    try out.raw("</hh:numberings>");
}
fn head(out: *Out, value: @import("../hwp5/docinfo/paragraph_head.zig").Head, level: usize, start: ?u32, format: []const u8) !void {
    const bits = value.attributes;
    try out.raw("<hh:paraHead");
    if (start) |number| try out.print(" start=\"{d}\"", .{number});
    try out.print(" level=\"{d}\" align=\"{s}\" useInstWidth=\"{d}\" autoIndent=\"{d}\" widthAdjust=\"{d}\" textOffsetType=\"{s}\" textOffset=\"{d}\" numFormat=\"{s}\" charPrIDRef=\"{d}\" checkable=\"{d}\"", .{
        level,                                                                             names.at(&names.head_aligns, bits & 3), bit(bits, 2),                            bit(bits, 3),        value.width_adjustment,
        if (bit(bits, 4) == 0) @as([]const u8, "PERCENT") else @as([]const u8, "HWPUNIT"), value.text_distance,                    names.number(@truncate(bits >> 5 & 15)), value.char_shape_id, bit(bits, 5),
    });
    if (format.len == 0) return out.raw("/>");
    try out.raw(">");
    try out.text(format);
    try out.raw("</hh:paraHead>");
}

fn bullets(out: *Out, table: *const Table) !void {
    if (table.bullets.items.len == 0) return;
    try out.print("<hh:bullets itemCnt=\"{d}\">", .{table.bullets.items.len});
    for (table.bullets.items, 1..) |value, id| {
        try out.print("<hh:bullet id=\"{d}\" char=\"", .{id});
        try out.unit(value.character);
        if (value.check_character) |mark| if (mark != 0) {
            try out.raw("\" checkedChar=\"");
            try out.unit(mark);
        };
        const picture = if (value.image) |image| image.identifier != 0 and image.bin_data_id != 0 else false;
        try out.print("\" useImage=\"{d}\">", .{@intFromBool(picture)});
        if (picture) {
            const image = value.image.?;
            try fills.picture(out, .{ .contrast = image.contrast, .brightness = image.brightness, .effect = image.effect, .bin_data_id = image.bin_data_id }, 0);
        }
        try head(out, value.head, 0, null, &.{});
        try out.raw("</hh:bullet>");
    }
    try out.raw("</hh:bullets>");
}

fn paragraphs(out: *Out, table: *Table) !void {
    try out.print("<hh:paraProperties itemCnt=\"{d}\">", .{table.para_shapes.items.len});
    for (table.para_shapes.items, 0..) |value, id| {
        const bits = value.attributes;
        const more = value.attributes2 orelse 0;
        try out.print("<hh:paraPr id=\"{d}\" tabPrIDRef=\"{d}\" condense=\"{d}\" fontLineHeight=\"{d}\" snapToGrid=\"{d}\" suppressLineNumbers=\"0\" checked=\"0\">", .{ id, value.tab_def_id, bits >> 9 & 0x7f, bit(bits, 22), bit(bits, 8) });
        try out.print("<hh:align horizontal=\"{s}\" vertical=\"{s}\"/>", .{ names.at(&names.aligns, bits >> 2 & 7), names.at(&names.vertical_aligns, bits >> 20 & 3) });
        const level = value.effectiveLevel();
        // 옛 한글은 일곱 수준까지만 안다. 그 뒤의 수준은 새 분기에 적는다.
        if (level > 6) try out.raw("<hp:switch><hp:case hp:required-namespace=\"http://www.hancom.co.kr/hwpml/2016/paragraph\">");
        try out.print("<hh:heading type=\"{s}\" idRef=\"{d}\" level=\"{d}\"/>", .{ names.at(&names.headings, bits >> 23 & 3), value.head_id, level });
        if (level > 6) try out.raw("</hp:case><hp:default><hh:heading type=\"NONE\" idRef=\"0\" level=\"0\"/></hp:default></hp:switch>");
        try out.print("<hh:breakSetting breakLatinWord=\"{s}\" breakNonLatinWord=\"{s}\" widowOrphan=\"{d}\" keepWithNext=\"{d}\" keepLines=\"{d}\" pageBreakBefore=\"{d}\" lineWrap=\"{s}\"/>", .{
            names.at(&names.latin_breaks, bits >> 5 & 3), if (bit(bits, 7) == 0) @as([]const u8, "BREAK_WORD") else @as([]const u8, "KEEP_WORD"), bit(bits, 16), bit(bits, 17), bit(bits, 18), bit(bits, 19), names.at(&names.line_wraps, more & 3),
        });
        try out.print("<hh:autoSpacing eAsianEng=\"{d}\" eAsianNum=\"{d}\"/>", .{ bit(more, 4), bit(more, 5) });
        // 옛 레코드의 줄 간격 종류는 첫 속성의 아래 두 비트에 있다.
        const kind: u32 = if (value.modern_spacing) |spacing| spacing.attributes & 31 else bits & 3;
        const amount = if (value.modern_spacing) |spacing| spacing.value else value.legacy_spacing;
        try out.raw("<hp:switch>" ++ case);
        try measures(out, value, kind, amount, true);
        try out.raw("</hp:case><hp:default>");
        try measures(out, value, kind, amount, false);
        try out.raw("</hp:default></hp:switch>");
        try out.print("<hh:border borderFillIDRef=\"{d}\" offsetLeft=\"{d}\" offsetRight=\"{d}\" offsetTop=\"{d}\" offsetBottom=\"{d}\" connect=\"{d}\" ignoreMargin=\"{d}\"/></hh:paraPr>", .{
            table.border(value.border_fill_id), value.border_spacing[0], value.border_spacing[1], value.border_spacing[2], value.border_spacing[3], bit(bits, 28), bit(bits, 29),
        });
    }
    try out.raw("</hh:paraProperties>");
}
fn measures(out: *Out, value: reader.ParaShape, kind: u32, amount: i32, half: bool) !void {
    const measure = @import("../model/paragraph_measure.zig");
    try out.raw("<hh:margin>");
    for ([_][]const u8{ "intent", "left", "right", "prev", "next" }, [_]i32{ value.indent, value.left, value.right, value.before, value.after }) |name, stored| {
        const shown: measure.Explicit = if (half) measure.explicit(stored) else .{ .value = stored, .unit = "HWPUNIT" };
        try out.print("<hc:{s} value=\"{d}\" unit=\"{s}\"/>", .{ name, shown.value, shown.unit });
    }
    const shown: measure.Explicit = if (half and kind != 0) measure.explicit(amount) else .{ .value = amount, .unit = "HWPUNIT" };
    try out.print("</hh:margin><hh:lineSpacing type=\"{s}\" value=\"{d}\" unit=\"{s}\"/>", .{ names.at(&names.spacings, kind), shown.value, shown.unit });
}

fn styles(out: *Out, table: *const Table) !void {
    try out.print("<hh:styles itemCnt=\"{d}\">", .{table.styles.items.len});
    for (table.styles.items, 0..) |value, id| {
        try out.print("<hh:style id=\"{d}\" type=\"{s}\" name=\"", .{ id, if (value.attributes & 7 == 1) @as([]const u8, "CHAR") else @as([]const u8, "PARA") });
        try out.text(value.local_utf16);
        try out.raw("\" engName=\"");
        try out.text(value.english_utf16);
        try out.print("\" paraPrIDRef=\"{d}\" charPrIDRef=\"{d}\" nextStyleIDRef=\"{d}\" langID=\"{d}\" lockForm=\"0\"/>", .{ value.para_shape_id, value.char_shape_id, value.next_style_id, value.language_id });
    }
    try out.raw("</hh:styles>");
}

fn memos(out: *Out, table: *const Table) !void {
    try out.print("<hh:memoProperties itemCnt=\"{d}\">", .{table.memo_shapes.items.len});
    for (table.memo_shapes.items, 1..) |value, id| {
        try out.print("<hh:memoPr id=\"{d}\" width=\"{d}\" lineWidth=\"{d}\" lineType=\"{s}\" lineColor=\"", .{ id, value.width, value.border.width, names.at(&names.lines, value.border.kind) });
        try out.color(value.border.color);
        try out.raw("\" fillColor=\"");
        try out.color(value.fill_color);
        try out.raw("\" activeColor=\"");
        try out.color(value.active_color);
        try out.print("\" memoType=\"{s}\"/>", .{names.at(&names.memo_types, value.unknown_raw)});
    }
    try out.raw("</hh:memoProperties>");
}
