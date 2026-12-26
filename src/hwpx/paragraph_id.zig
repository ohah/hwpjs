//! The number by which a cross reference finds a paragraph. Many files give all of them the same one.
const std = @import("std");
const editor = @import("editor_session.zig");
const fields = @import("table_xml_fields.zig");
const uri = @import("document_xml.zig").paragraph_uri;

/// `bytes` is the package in which only this paragraph has the number, when that takes a change.
pub const Named = struct { id: u32, bytes: ?[]u8 };

/// Paragraphs count from one through the document. `before` is the package of `current`.
pub fn give(a: std.mem.Allocator, before: []const u8, current: *const editor.Session, section: usize, paragraph: usize, options: editor.Options) !Named {
    if (section >= current.sections.len) return error.InvalidSectionIndex;
    const part = &current.sections[section];
    var view = try @import("display_current_paragraphs.zig").read(a, part, current.options);
    defer view.deinit(a);
    if (paragraph < part.first_paragraph or paragraph - part.first_paragraph >= view.paragraphs.len) return error.InvalidParagraphIndex;
    const node = view.paragraphs[paragraph - part.first_paragraph].template_element;
    const own = try fields.optionalUnsigned(a, &part.tree, node, "id", 4096) orelse 0;
    var same: usize = 0;
    for (current.sections) |*other| for (other.tree.elements, 0..) |element, index| {
        if (!element.is(uri, "p")) continue;
        same += @intFromBool((try fields.optionalUnsigned(a, &other.tree, index, "id", 4096) orelse 0) == own);
    };
    if (own != 0 and same == 1) return .{ .id = own, .bytes = null };
    var doc = try @import("package.zig").inspectDocument(a, before, .{});
    defer doc.deinit(a);
    const ids = try @import("inline_object_insert.zig").nextPackageIds(a, &doc, 1, options.max_xml_bytes, options.max_output_bytes);
    defer a.free(ids);
    var text: [10]u8 = undefined;
    const tag = try @import("xml_scalar_attributes_upsert.zig").write(a, &part.tree, node, &.{"id"}, .{std.fmt.bufPrint(&text, "{d}", .{ids[0]}) catch unreachable}, options.max_xml_bytes);
    defer a.free(tag);
    const span = part.tree.elements[node].start_tag;
    const xml = try @import("xml_source_writer.zig").write(a, part.tree.source, &.{.{ .start = span.start, .end = span.end, .text = "", .serialized_xml = tag }}, options.max_xml_bytes);
    defer a.free(xml);
    return .{ .id = ids[0], .bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = part.entry_index, .bytes = xml }}, .{ .max_output_bytes = options.max_output_bytes }) };
}
