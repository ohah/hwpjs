//! 양식 개체: 단추, 선택 상자, 라디오 단추, 콤보 상자, 입력 상자.
const std = @import("std");
const Out = @import("xml_out.zig").Out;
const names = @import("names.zig");
const objects = @import("objects.zig");
const Writer = @import("body.zig").Writer;
const common = @import("../hwp5/body/object_common.zig");
const envelope = @import("../hwp5/body/form_object.zig");
const schema = @import("../hwp5/body/form_schema.zig");
const property = @import("../hwp5/body/form_property_tree.zig");

const Values = struct {
    tree: property.Tree,
    report: schema.Report,
    fn text(self: Values, field: schema.Field) []const u8 {
        return if (self.report.get(self.tree, field)) |found| found.value else &.{};
    }
    fn number(self: Values, field: schema.Field, missing: u32) u32 {
        const digits = self.text(field);
        if (digits.len == 0) return missing;
        var value: u32 = 0;
        for (0..digits.len / 2) |index| {
            const digit = std.mem.readInt(u16, digits[index * 2 ..][0..2], .little) -% '0';
            if (digit > 9) return missing;
            value = value *| 10 +| digit;
        }
        return value;
    }
};

pub fn write(writer: *Writer, node: usize, value: common.Properties) anyerror!void {
    const out = writer.out;
    const at = writer.child(node, envelope.tag) orelse return error.MissingFormObject;
    const view = try envelope.View.parseObserved(writer.payload(at));
    const kind = view.kind();
    const name: []const u8 = switch (kind) {
        .push_button => "btn",
        .check_box => "checkBtn",
        .radio_button => "radioBtn",
        .combo_box => "comboBox",
        .edit => "edit",
        .unknown => return writer.lose(.unknown_form),
    };
    const tree = try property.Tree.parseObservedUnits(writer.shared.a, view.properties, .{});
    const form: Values = .{ .tree = tree, .report = try schema.inspectObserved(tree, kind) };
    // 양식 개체의 요소는 다른 개체와 달리 번호와 쌓인 순서를 적지 않는다.
    try out.print("<hp:{s}", .{name});
    switch (kind) {
        .push_button, .check_box, .radio_button => {
            const states = [_][]const u8{ "UNCHECKED", "CHECKED", "INDETERMINATE" };
            try word(out, "caption", form.text(.caption));
            try out.print(" value=\"{s}\"", .{names.at(&states, form.number(.value, 0))});
            try word(out, "radioGroupName", form.text(.radio_group_name));
            const opaque_back = kind != .push_button and form.number(.back_style, 1) == 1;
            try out.print(" triState=\"{d}\" backStyle=\"{s}\"", .{ form.number(.tri_state, 0), if (opaque_back) @as([]const u8, "OPAQUE") else @as([]const u8, "TRANSPARENT") });
        },
        .combo_box => {
            try out.print(" listBoxRows=\"{d}\" listBoxWidth=\"{d}\" editEnable=\"{d}\"", .{ form.number(.list_box_rows, 4), form.number(.list_box_width, 0), form.number(.edit_enable, 1) });
            try out.raw(" selectedValue=\"\"");
        },
        .edit => {
            const bars = [_][]const u8{ "NONE", "HORIZONTAL", "VERTICAL", "BOTH" };
            const keys = [_][]const u8{ "NEXT_OBJECT", "INSERT_TAB" };
            const sides = [_][]const u8{ "LEFT", "CENTER", "RIGHT" };
            try out.print(" multiLine=\"{d}\"", .{form.number(.multi_line, 0)});
            try word(out, "passwordChar", form.text(.password_char));
            try out.print(" maxLength=\"{d}\" scrollBars=\"{s}\" tabKeyBehavior=\"{s}\" numOnly=\"{d}\" readOnly=\"{d}\" alignText=\"{s}\"", .{
                form.number(.max_length, 2147483647), names.at(&bars, form.number(.scroll_bars, 0)), names.at(&keys, form.number(.tab_key_behavior, 0)), form.number(.number, 0), form.number(.read_only, 0), names.at(&sides, form.number(.align_text, 0)),
            });
        },
        .unknown => unreachable,
    }
    try word(out, "name", form.text(.name));
    try out.raw(" foreColor=\"");
    try out.color(form.number(.fore_color, 0));
    try out.raw("\" backColor=\"");
    try out.color(form.number(.back_color, 0xffffff));
    try out.raw("\"");
    try word(out, "groupName", form.text(.group_name));
    try out.print(" tabStop=\"{d}\" editable=\"{d}\" tabOrder=\"{d}\" enabled=\"{d}\" borderTypeIDRef=\"{d}\" drawFrame=\"{d}\" printable=\"{d}\"", .{
        form.number(.tab_stop, 1), form.number(.editable, 1), form.number(.tab_order, 0), form.number(.enabled, 1), form.number(.border_type, 0), form.number(.draw_frame, 1), form.number(.printable, 1),
    });
    try word(out, "command", form.text(.command));
    try out.print("><hp:formCharPr charPrIDRef=\"{d}\" followContext=\"{d}\" autoSz=\"{d}\" wordWrap=\"{d}\"/>", .{ form.number(.char_shape_id, 0), form.number(.follow_context, 0), form.number(.auto_size, 0), form.number(.word_wrap, 0) });
    if (kind == .edit) {
        try out.raw("<hp:text>");
        try out.text(form.text(.text));
        try out.raw("</hp:text>");
    }
    // 콤보 상자에 보이는 글은 한글이 첫 항목의 값으로 적는다. 항목의 목록은 HWP에 없다.
    if (kind == .combo_box) {
        try out.raw("<hp:listItem displayText=\"\"");
        try word(out, "value", form.text(.text));
        try out.raw("/>");
    }
    try objects.placement(writer, node, value);
    try out.print("</hp:{s}>", .{name});
}
fn word(out: *Out, name: []const u8, utf16: []const u8) !void {
    try out.print(" {s}=\"", .{name});
    try out.text(utf16);
    try out.raw("\"");
}
