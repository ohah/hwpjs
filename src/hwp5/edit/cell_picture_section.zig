//! Gives the cell that holds a paragraph a border resource of its own, with or without a picture.
const std = @import("std");
const model = @import("../../model/page_border.zig");
const document = @import("../../model/document.zig");

/// `data` is the number of the file of a new picture, which `info` holds already.
pub fn write(a: std.mem.Allocator, info: []const u8, raw: []const u8, version: @import("../version.zig").Version, paragraphs: []const document.Paragraph, host: usize, image: model.ImageChange, data: ?u16, limit: usize) !@import("page_border_section.zig").Written {
    const cells = try @import("table_display_bindings.zig").read(a, raw, version, paragraphs);
    defer a.free(cells);
    const list = for (cells) |cell| {
        if (cell.paragraph == host) break cell.list_node;
    } else return error.UnsupportedControlInsertOwner;
    var records = @import("../record.zig").Iterator.init(raw, .{});
    var node: usize = 0;
    while (try records.next()) |record| : (node += 1) {
        if (node != list) continue;
        const view = try (try @import("../body/list_header.zig").Header.parse(record.payload)).view(.observed8);
        if (@import("../body/cell_attributes.zig").Attributes.fromList(view).isProtected()) return error.UnsupportedControlInsertOwner;
        const cell = try @import("../body/table_cell.zig").Cell.parse(view.extra);
        const made = try @import("border_fill_picture.zig").make(a, info, version, cell.border_fill_id, image.alone(), data, limit);
        errdefer a.free(made.bytes);
        const output = try a.dupe(u8, raw);
        errdefer a.free(output);
        std.mem.writeInt(u16, output[record.offset + record.raw.len - view.extra.len + 24 ..][0..2], std.math.cast(u16, made.id) orelse return error.LimitExceeded, .little);
        return .{ .raw = output, .docinfo = made.bytes };
    }
    return error.UnsupportedControlInsertOwner;
}
