//! 구역 설정과 단.
const std = @import("std");
const Out = @import("xml_out.zig").Out;
const names = @import("names.zig");
const Writer = @import("body.zig").Writer;
const body = @import("../hwp5/body/reader.zig");
const Reader = @import("../binary/reader.zig").Reader;

pub fn write(writer: *Writer, node: usize, properties: []const u8) !void {
    const out = writer.out;
    const value = try body.section_def.Definition.parse(properties, writer.shared.table.version);
    const bits = value.flags;
    var masters: std.ArrayList(usize) = .empty;
    var list = writer.nextList(node, node + 1);
    while (list) |at| {
        try masters.append(writer.shared.a, at);
        list = writer.nextList(node, writer.tree.nodes[at].subtree_end);
    }
    const more = value.observed_extension;
    const declared = if (more) |extension| extension.leading_count_raw else 0;
    const trailing = if (writer.tree.nodes[node].parent == 0) @import("../hwp5/body/master_page.zig").trailing(writer.tree.nodes, declared) else null;
    if (declared != 0 and trailing == null) try writer.shared.losses.add(.formatting);
    const direction: []const u8 = if (more) |extension| if (extension.text_direction) |known| @tagName(known) else "HORIZONTAL" else "HORIZONTAL";
    try out.print("<hp:secPr id=\"\" textDirection=\"{s}\" spaceColumns=\"{d}\" tabStop=\"{d}\" tabStopVal=\"{d}\" tabStopUnit=\"HWPUNIT\" outlineShapeIDRef=\"{d}\" memoShapeIDRef=\"{d}\" textVerticalWidthHead=\"{d}\" masterPageCnt=\"{d}\">", .{
        direction, value.column_gap, value.tab_spacing, value.tab_spacing / 2, value.numbering_id, if (more) |extension| extension.memo_shape_id_ref else 0, @intFromBool(if (more) |extension| extension.text_vertical_width_head else false), masters.items.len + @as(usize, @intFromBool(trailing != null)),
    });
    try out.print("<hp:grid lineGrid=\"{d}\" charGrid=\"{d}\" wonggojiFormat=\"{d}\"/>", .{ value.vertical_grid, value.horizontal_grid, bits >> 22 & 1 });
    const starts = [_][]const u8{ "BOTH", "EVEN", "ODD" };
    try out.print("<hp:startNum pageStartsOn=\"{s}\" page=\"{d}\" pic=\"{d}\" tbl=\"{d}\" equation=\"{d}\"/>", .{ names.at(&starts, bits >> 20 & 3), value.page_start, value.picture_start, value.table_start, value.equation_start });
    try out.print("<hp:visibility hideFirstHeader=\"{d}\" hideFirstFooter=\"{d}\" hideFirstMasterPage=\"{d}\" border=\"{s}\" fill=\"{s}\" hideFirstPageNum=\"{d}\" hideFirstEmptyLine=\"{d}\" showLineNumber=\"{d}\"/>", .{
        bits & 1, bits >> 1 & 1, bits >> 2 & 1, shown(bits >> 3, bits >> 8), shown(bits >> 4, bits >> 9), bits >> 5 & 1, bits >> 19 & 1, @intFromBool(if (more) |extension| extension.line_number_count_by != 0 else false),
    });
    if (more) |extension| {
        try out.print("<hp:lineNumberShape restartType=\"{d}\" countBy=\"{d}\" distance=\"{d}\" startNumber=\"{d}\"/>", .{ extension.line_number_restart_raw, extension.line_number_count_by, extension.line_number_distance_raw, extension.line_number_start });
    } else try out.raw("<hp:lineNumberShape restartType=\"0\" countBy=\"0\" distance=\"0\" startNumber=\"0\"/>");
    var notes: usize = 0;
    const pages = [_][]const u8{ "BOTH", "EVEN", "ODD" };
    var borders: [pages.len]body.PageBorder = undefined;
    var count: usize = 0;
    var at = node + 1;
    while (at < writer.tree.nodes[node].subtree_end) : (at = writer.tree.nodes[at].subtree_end) switch (writer.tree.nodes[at].record.value) {
        .page_definition => |page| {
            const binding = [_][]const u8{ "LEFT_ONLY", "LEFT_RIGHT", "TOP_BOTTOM" };
            try out.print("<hp:pagePr landscape=\"{s}\" width=\"{d}\" height=\"{d}\" gutterType=\"{s}\"><hp:margin header=\"{d}\" footer=\"{d}\" gutter=\"{d}\" left=\"{d}\" right=\"{d}\" top=\"{d}\" bottom=\"{d}\"/></hp:pagePr>", .{
                if (page.flags & 1 == 0) @as([]const u8, "WIDELY") else @as([]const u8, "NARROWLY"), page.width, page.height, names.at(&binding, page.flags >> 1 & 3), page.header, page.footer, page.gutter, page.left, page.right, page.top, page.bottom,
            });
        },
        .note_shape => |shape| {
            if (notes < 2) try note(out, shape, notes == 0);
            notes += 1;
        },
        .page_border => |border| {
            if (count < borders.len) borders[count] = border;
            count += 1;
        },
        else => {},
    };
    // Zero parity references leave the common border active. Mapping both
    // zeros to a synthetic blank fill in XML would hide it on every page.
    const common_only = count == borders.len and borders[0].border_fill_id != 0 and
        borders[1].border_fill_id == 0 and borders[2].border_fill_id == 0;
    for (borders[0..if (common_only) 1 else @min(count, borders.len)], 0..) |border, index| {
        const areas = [_][]const u8{ "PAPER", "PAGE", "BORDER" };
        try out.print("<hp:pageBorderFill type=\"{s}\" borderFillIDRef=\"{d}\" textBorder=\"{s}\" headerInside=\"{d}\" footerInside=\"{d}\" fillArea=\"{s}\"><hp:offset left=\"{d}\" right=\"{d}\" top=\"{d}\" bottom=\"{d}\"/></hp:pageBorderFill>", .{
            pages[index], writer.shared.table.border(border.border_fill_id), if (border.flags & 1 != 0) @as([]const u8, "PAPER") else @as([]const u8, "CONTENT"), border.flags >> 1 & 1, border.flags >> 2 & 1, names.at(&areas, border.flags >> 3 & 3), border.left, border.right, border.top, border.bottom,
        });
    }
    for (masters.items, 0..) |at_list, index| {
        try out.print("<hp:masterPage idRef=\"masterpage{d}\"/>", .{writer.shared.masters.items.len});
        try master(writer, node, at_list, side(bits, index), 0);
    }
    if (trailing) |range| {
        const at_list = range.first_node;
        try out.print("<hp:masterPage idRef=\"masterpage{d}\"/>", .{writer.shared.masters.items.len});
        try master(writer, writer.tree.nodes[at_list].parent.?, at_list, if (range.page_number == 0) "LAST_PAGE" else "OPTIONAL_PAGE", range.page_number);
    }
    try @import("control_parameters.zig").toXml(writer, node, .section);
    try out.raw("</hp:secPr>");
}
fn shown(hidden: u32, only: u32) []const u8 {
    return if (hidden & 1 != 0) "HIDE_FIRST" else if (only & 1 != 0) "SHOW_FIRST" else "SHOW_ALL";
}

/// 구역이 정한 쪽의 바탕쪽이 양쪽, 짝수, 홀수 순서로 먼저 온다.
fn side(flags: u32, index: usize) []const u8 {
    const sides = [_][]const u8{ "BOTH", "EVEN", "ODD" };
    var known: usize = 0;
    for (sides, 29..) |name, shift| if (flags >> @intCast(shift) & 1 != 0) {
        if (known == index) return name;
        known += 1;
    };
    return if (known == 0) names.at(&sides, index) else if (index == known) "LAST_PAGE" else "OPTIONAL_PAGE";
}

fn master(writer: *Writer, node: usize, list: usize, kind: []const u8, number: u32) anyerror!void {
    const shared = writer.shared;
    const index = shared.masters.items.len;
    try shared.masters.append(shared.a, .{ .a = shared.a });
    var out: Out = .{ .a = shared.a };
    try out.raw(@import("package.zig").declaration ++ "<masterPage" ++ @import("package.zig").name_spaces);
    try out.print(" id=\"masterpage{d}\" type=\"{s}\" pageNumber=\"{d}\" pageDuplicate=\"0\" pageFront=\"0\">", .{ index, kind, number });
    var inner: Writer = .{ .shared = shared, .out = &out, .tree = writer.tree, .in_memo = writer.in_memo };
    const view = try writer.tree.nodes[list].record.value.list_header.view(.observed8);
    const area = @import("../hwp5/body/master_page.zig").Area.parse(view.extra) catch null;
    try inner.list(node, list, if (area) |size| .{ .width = size.width, .height = size.height, .text_reference = size.text_reference != 0, .number_reference = size.number_reference != 0 } else .{});
    try out.raw("</masterPage>");
    shared.masters.items[index] = out;
}

fn note(out: *Out, value: body.NoteShape, foot: bool) !void {
    const name: []const u8 = if (foot) "footNotePr" else "endNotePr";
    try out.print("<hp:{s}>", .{name});
    try @import("body.zig").numberFormat(out, value.numberKind(), value.user_char, value.prefix, value.suffix, value.flags >> 12 & 1 != 0);
    try out.print("<hp:noteLine length=\"{d}\" type=\"{s}\" width=\"{s}\" color=\"", .{ value.separator_length, names.at(&names.lines, value.line_type), names.at(&names.widths, value.line_width) });
    try out.color(value.color);
    const numbering = [_][]const u8{ "CONTINUOUS", "ON_SECTION", "ON_PAGE" };
    const feet = [_][]const u8{ "EACH_COLUMN", "MERGED_COLUMN", "RIGHT_MOST_COLUMN" };
    const ends = [_][]const u8{ "END_OF_DOCUMENT", "END_OF_SECTION" };
    try out.print("\"/><hp:noteSpacing betweenNotes=\"{d}\" belowLine=\"{d}\" aboveLine=\"{d}\"/><hp:numbering type=\"{s}\" newNum=\"{d}\"/><hp:placement place=\"{s}\" beneathText=\"{d}\"/></hp:{s}>", .{
        value.between, value.below, value.above, names.at(&numbering, value.numbering()), value.start_number, if (foot) names.at(&feet, value.placement()) else names.at(&ends, value.placement()), value.flags >> 13 & 1, name,
    });
}

pub fn columns(out: *Out, properties: []const u8) !void {
    const value = try body.column_def.Definition.parse(properties);
    const kinds = [_][]const u8{ "NEWSPAPER", "BALANCED_NEWSPAPER", "PARALLEL" };
    const layouts = [_][]const u8{ "LEFT", "RIGHT", "MIRROR" };
    try out.print("<hp:colPr id=\"\" type=\"{s}\" layout=\"{s}\" colCount=\"{d}\" sameSz=\"{d}\" sameGap=\"{d}\">", .{ names.at(&kinds, value.kind()), names.at(&layouts, value.direction()), value.count(), @intFromBool(value.columns == null), value.spacing orelse 0 });
    if (value.line_type != 0) {
        try out.print("<hp:colLine type=\"{s}\" width=\"{s}\" color=\"", .{ names.at(&names.lines, value.line_type), names.at(&names.widths, value.line_width) });
        try out.color(value.color);
        try out.raw("\"/>");
    }
    if (value.columns) |rows| for (0..rows.count()) |index| {
        const column = rows.get(index).?;
        try out.print("<hp:colSz width=\"{d}\" gap=\"{d}\"/>", .{ column.width, column.gap });
    };
    try out.raw("</hp:colPr>");
}
