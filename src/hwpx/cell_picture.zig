//! Puts a picture behind the cell that holds a paragraph, in a resource of its own.
const std = @import("std");
const editor = @import("editor_session.zig");
const model = @import("../model/page_border.zig");
const pictures = @import("border_fill_picture.zig");
const fields = @import("table_xml_fields.zig");
const uri = @import("document_xml.zig").paragraph_uri;

/// `before` is the package that `current` was opened from.
pub fn write(a: std.mem.Allocator, before: []const u8, current: *const editor.Session, section: usize, paragraph: usize, image: model.ImageChange, options: editor.Options) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    const tree = &current.sections[section].tree;
    // A paragraph stands in the subList of its cell.
    const list = tree.elements[paragraph].parent orelse return error.UnsupportedControlInsertOwner;
    const cell = tree.elements[list].parent orelse return error.UnsupportedControlInsertOwner;
    if (!tree.elements[list].is(uri, "subList") or !tree.elements[cell].is(uri, "tc")) return error.UnsupportedControlInsertOwner;
    const id = try fields.optionalUnsigned(own, tree, cell, "borderFillIDRef", 4096) orelse 0;
    const made = try pictures.make(own, before, current, id, image.alone(), options.max_xml_bytes);
    const tag = try @import("xml_scalar_attributes_upsert.zig").write(own, tree, cell, &.{"borderFillIDRef"}, .{try std.fmt.allocPrint(own, "{d}", .{made.id})}, options.max_xml_bytes);
    const span = tree.elements[cell].start_tag;
    const xml = try @import("xml_source_writer.zig").write(own, tree.source, &.{.{ .start = span.start, .end = span.end, .text = "", .serialized_xml = tag }}, options.max_xml_bytes);
    return made.write(a, own, before, .{ .entry_index = current.sections[section].entry_index, .bytes = xml }, options.max_output_bytes);
}
