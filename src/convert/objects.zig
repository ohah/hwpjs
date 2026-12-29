//! 표, 수식, 양식 개체와 모든 개체가 함께 쓰는 크기와 자리.
const std = @import("std");
const Out = @import("xml_out.zig").Out;
const names = @import("names.zig");
const Writer = @import("body.zig").Writer;
const rules = @import("../hwp5/body/control_rules.zig");
const common = @import("../hwp5/body/object_common.zig");
const Caption = @import("../hwp5/body/caption.zig").Caption;

pub fn write(writer: *Writer, node: usize, kind: u32) anyerror!void {
    const header = writer.tree.nodes[node].record.value.control_header;
    const value = try common.parseControl(header);
    if (kind == rules.table_id) return table(writer, node, value);
    if (kind == rules.equation_id) return equation(writer, node, value);
    if (kind == rules.form_id) return @import("forms.zig").write(writer, node, value);
    return @import("shapes.zig").write(writer, node, value);
}

/// 모든 개체의 첫 요소가 갖는 속성.
pub fn opening(out: *Out, name: []const u8, value: common.Properties) !void {
    const bits = value.flags;
    try out.print("<hp:{s} id=\"{d}\" zOrder=\"{d}\" numberingType=\"{s}\" textWrap=\"{s}\" textFlow=\"{s}\" lock=\"{d}\" dropcapstyle=\"None\"", .{
        name, value.instance_id, value.z_order, names.at(&names.categories, bits >> 26 & 3), names.at(&names.wraps, bits >> 21 & 7), names.at(&names.flows, bits >> 24 & 3), bits >> 30 & 1,
    });
}

/// 크기, 자리, 바깥 여백, 캡션, 설명.
pub fn placement(writer: *Writer, node: usize, value: common.Properties) anyerror!void {
    const out = writer.out;
    const bits = value.flags;
    try out.print("<hp:sz width=\"{d}\" widthRelTo=\"{s}\" height=\"{d}\" heightRelTo=\"{s}\" protect=\"{d}\"/>", .{
        value.width, names.at(&names.width_relations, bits >> 15 & 7), value.height, names.at(&names.height_relations, bits >> 18 & 3), bits >> 20 & 1,
    });
    try out.print("<hp:pos treatAsChar=\"{d}\" affectLSpacing=\"{d}\" flowWithText=\"{d}\" allowOverlap=\"{d}\" holdAnchorAndSO=\"{d}\" vertRelTo=\"{s}\" horzRelTo=\"{s}\" vertAlign=\"{s}\" horzAlign=\"{s}\" vertOffset=\"{d}\" horzOffset=\"{d}\"/>", .{
        bits & 1,                                           bits >> 2 & 1,                                        bits >> 13 & 1,                                 bits >> 14 & 1,                                    @intFromBool(value.prevent_page_break != 0),
        names.at(&names.vertical_relations, bits >> 3 & 3), names.at(&names.horizontal_relations, bits >> 8 & 3), names.at(&names.vertical_sides, bits >> 5 & 7), names.at(&names.horizontal_sides, bits >> 10 & 7), @as(u32, @bitCast(value.offset_y)),
        @as(u32, @bitCast(value.offset_x)),
    });
    const margins = value.margins;
    try out.print("<hp:outMargin left=\"{d}\" right=\"{d}\" top=\"{d}\" bottom=\"{d}\"/>", .{ margins[0], margins[1], margins[2], margins[3] });
    try caption(writer, node);
    if (value.description_utf16) |text| if (text.len != 0) {
        try out.raw("<hp:shapeComment>");
        try lines(out, text);
        try out.raw("</hp:shapeComment>");
    };
}

/// 설명의 줄은 XML의 줄 바꿈으로 나눈다.
fn lines(out: *Out, utf16: []const u8) !void {
    var start: usize = 0;
    var at: usize = 0;
    while (at + 1 < utf16.len) : (at += 2) if (utf16[at + 1] == 0 and (utf16[at] == '\r' or utf16[at] == '\n')) {
        try out.text(utf16[start..at]);
        try out.raw("\n");
        start = at + 2;
    };
    try out.text(utf16[start..]);
}

/// 캡션은 개체의 첫 자식인 목록이고, 표에서는 표 레코드보다 앞에 있다.
fn caption(writer: *Writer, node: usize) anyerror!void {
    const first = node + 1;
    if (first >= writer.tree.nodes[node].subtree_end) return;
    const list = writer.nextList(node, first) orelse return;
    if (writer.child(node, 77)) |marker| if (list > marker) return;
    const view = try writer.tree.nodes[list].record.value.list_header.view(.observed8);
    const value = Caption.parse(view.extra) catch return;
    try writer.out.print("<hp:caption side=\"{s}\" fullSz=\"{d}\" width=\"{d}\" gap=\"{d}\" lastWidth=\"{d}\">", .{ names.at(&names.caption_sides, value.flags & 3), value.flags >> 2 & 1, value.width, value.gap, value.max_text_width });
    try writer.list(node, list, .{});
    try writer.out.raw("</hp:caption>");
}

fn table(writer: *Writer, node: usize, value: common.Properties) anyerror!void {
    const out = writer.out;
    const at = writer.child(node, 77) orelse return error.MissingTableRecord;
    const grid = writer.tree.nodes[at].record.value.table;
    try opening(out, "tbl", value);
    try out.print(" pageBreak=\"{s}\" repeatHeader=\"{d}\" rowCnt=\"{d}\" colCnt=\"{d}\" cellSpacing=\"{d}\" borderFillIDRef=\"{d}\" noAdjust=\"{d}\">", .{
        names.at(&names.table_breaks, grid.flags & 3), grid.flags >> 2 & 1, grid.row_count, grid.column_count, grid.cell_spacing, try writer.shared.table.tableBorder(writer.shared.a, grid.border_fill_id), grid.flags >> 3 & 1,
    });
    try placement(writer, node, value);
    try @import("control_parameters.zig").toXml(writer, node, .table);
    try out.print("<hp:inMargin left=\"{d}\" right=\"{d}\" top=\"{d}\" bottom=\"{d}\"/>", .{ grid.margins[0], grid.margins[1], grid.margins[2], grid.margins[3] });
    if (grid.zones) |zones| if (zones.count() != 0) {
        try out.raw("<hp:cellzoneList>");
        for (0..zones.count()) |index| {
            const zone = zones.get(index).?;
            const bounds = zone.view(.observed_row_first);
            try out.print("<hp:cellzone startRowAddr=\"{d}\" startColAddr=\"{d}\" endRowAddr=\"{d}\" endColAddr=\"{d}\" borderFillIDRef=\"{d}\"/>", .{ bounds.start_row, bounds.start_column, bounds.end_row, bounds.end_column, writer.shared.table.border(zone.border_fill_id) });
        }
        try out.raw("</hp:cellzoneList>");
    };
    var row: usize = 0;
    var list = writer.nextList(node, at + 1);
    var open = false;
    while (list) |cell| : (list = writer.nextList(node, writer.tree.nodes[cell].subtree_end)) {
        const view = try writer.tree.nodes[cell].record.value.list_header.view(.observed8);
        const data = try @import("../hwp5/body/table_cell.zig").Cell.parse(view.extra);
        while (!open or row < data.row) {
            if (open) {
                try out.raw("</hp:tr>");
                row += 1;
            }
            try out.raw("<hp:tr>");
            open = true;
        }
        try out.raw("<hp:tc name=\"");
        if (@import("../hwp5/body/cell_extension.zig").Extension.parse(data.extra)) |extension| {
            if (@import("../hwp5/body/cell_field.zig").inspect(writer.shared.a, extension, @import("body.zig").parameter_options) catch null) |found| if (found.field_name_utf16) |name| try out.text(name);
        } else |_| {}
        const bits = view.attributes;
        try out.print("\" header=\"{d}\" hasMargin=\"{d}\" protect=\"{d}\" editable=\"{d}\" dirty=\"0\" borderFillIDRef=\"{d}\">", .{ bits >> 18 & 1, bits >> 16 & 1, bits >> 17 & 1, bits >> 19 & 1, writer.shared.table.border(data.border_fill_id) });
        try writer.list(node, cell, .{});
        try out.print("<hp:cellAddr colAddr=\"{d}\" rowAddr=\"{d}\"/><hp:cellSpan colSpan=\"{d}\" rowSpan=\"{d}\"/><hp:cellSz width=\"{d}\" height=\"{d}\"/><hp:cellMargin left=\"{d}\" right=\"{d}\" top=\"{d}\" bottom=\"{d}\"/></hp:tc>", .{
            data.column, data.row, data.column_span, data.row_span, data.width, data.height, data.margins[0], data.margins[1], data.margins[2], data.margins[3],
        });
    }
    if (!open) return error.EmptyTable;
    try out.raw("</hp:tr>");
    // 병합된 칸만 있는 줄에도 줄 요소는 있어야 한다.
    while (row + 1 < grid.row_count) : (row += 1) try out.raw("<hp:tr/>");
    try out.raw("</hp:tbl>");
}

fn equation(writer: *Writer, node: usize, value: common.Properties) anyerror!void {
    const out = writer.out;
    const layout = @import("../hwp5/body/equation.zig");
    const at = writer.child(node, layout.tag) orelse return error.MissingEquation;
    const bytes = writer.payload(at);
    const data = layout.Properties.parse(bytes, .with_font) catch try layout.Properties.parse(bytes, .version_only);
    try opening(out, "equation", value);
    try out.raw(" version=\"");
    try out.text(data.version_info);
    try out.print("\" baseLine=\"{d}\" textColor=\"", .{data.baseline});
    try out.color(data.color);
    try out.print("\" baseUnit=\"{d}\" lineMode=\"{s}\" font=\"", .{ data.font_size, if (data.lineMode()) @as([]const u8, "LINE") else @as([]const u8, "CHAR") });
    try out.text(data.font_name orelse &.{});
    try out.raw("\">");
    try placement(writer, node, value);
    try out.raw("<hp:script xml:space=\"preserve\">");
    try out.text(data.script);
    try out.raw("</hp:script></hp:equation>");
}
