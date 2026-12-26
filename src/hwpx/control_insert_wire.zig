//! Public transport owns no session pointers, physical nodes or history authority.
const std = @import("std");
const values = @import("../model/control_insertion.zig");
const placement = @import("inline_object_placement.zig");
pub const Request = struct {
    target: @import("note_create_wire.zig").Target,
    kind: values.Kind,
    box: ?values.Box = null,
    area: ?values.Area = null,
    memo: ?values.Memo = null,
    page_number: ?values.PageNumber = null,
    new_number: ?values.NewNumber = null,
    page_hiding: ?values.PageHiding = null,
    caption: ?values.Caption = null,
    click_field: ?values.ClickField = null,
    bookmark: ?values.Bookmark = null,
    columns: ?values.Columns = null,
    page_border: ?@import("../model/page_border.zig").Values = null,
    cell_picture: ?@import("../model/page_border.zig").ImageChange = null,
    page_area_pages: ?values.PageAreaPages = null,
    paragraph_style: ?@import("../model/paragraph_style_definition.zig").Values = null,
    numbering: ?@import("../model/numbering_definition.zig").Values = null,
    tab_stop: ?@import("../model/tab_stop.zig").Values = null,
    document_info: ?@import("../model/document_info.zig").Values = null,
    section_settings: ?@import("../model/section_settings.zig").Values = null,
    reference: ?values.Reference = null,
    result_field: ?values.ResultField = null,
    dutmal: ?values.Dutmal = null,
    overlap: ?values.Overlap = null,
    field_texts: ?[]const @import("../model/field_text.zig").Value = null,
    master_page: ?@import("../model/master_page.zig").Values = null,
    resources: ?values.Resources = null,

    pub fn value(self: Request) values.Values {
        return .{ .kind = self.kind, .tab_stop = self.tab_stop, .document_info = self.document_info, .section_settings = self.section_settings, .reference = self.reference, .bookmark = self.bookmark, .box = self.box, .area = self.area, .memo = self.memo, .page_number = self.page_number, .new_number = self.new_number, .page_hiding = self.page_hiding, .caption = self.caption, .click_field = self.click_field, .columns = self.columns, .page_border = self.page_border, .cell_picture = self.cell_picture, .page_area_pages = self.page_area_pages, .paragraph_style = self.paragraph_style, .numbering = self.numbering, .result_field = self.result_field, .dutmal = self.dutmal, .overlap = self.overlap, .field_texts = self.field_texts, .master_page = self.master_page, .resources = self.resources };
    }
};

pub fn parse(a: std.mem.Allocator, bytes: []const u8) !std.json.Parsed(Request) {
    if (bytes.len == 0 or bytes.len > 12 * 1024 * 1024) return error.LimitExceeded;
    const raw = try std.json.parseFromSlice(std.json.Value, a, bytes, .{ .duplicate_field_behavior = .@"error" });
    defer raw.deinit();
    if (raw.value != .object) return error.InvalidControlInsertRequest;
    const target = raw.value.object.get("target") orelse return error.InvalidControlInsertOwner;
    if ((try placement.wireAddress(target)) == null) return error.InvalidControlInsertOwner;
    try placement.wireUnsigned(target.object.get("unit") orelse return error.InvalidControlInsertRequest);
    const parsed = try std.json.parseFromSlice(Request, a, bytes, .{ .allocate = .alloc_always, .ignore_unknown_fields = false, .duplicate_field_behavior = .@"error" });
    errdefer parsed.deinit();
    try values.validate(parsed.value.value());
    _ = try @import("../image/image_insertion.zig").byteOffset(parsed.value.target.expected_text, parsed.value.target.unit);
    return parsed;
}
