//! Changes the pages that show a header or a footer. The text in it stays.
const std = @import("std");
const editor = @import("editor_session.zig");
const values = @import("../model/control_insertion.zig");
const uri = @import("document_xml.zig").paragraph_uri;

pub fn write(a: std.mem.Allocator, before: []const u8, session: *const editor.Session, section_index: usize, value: values.PageAreaPages, options: editor.Options) ![]u8 {
    const section = &session.sections[section_index];
    const tree = &section.tree;
    var view = try @import("display_current_paragraphs.zig").read(a, section, session.options);
    defer view.deinit(a);
    if (value.paragraph < section.first_paragraph or value.paragraph - section.first_paragraph >= view.paragraphs.len) return error.InvalidParagraphIndex;
    var node: ?usize = view.paragraphs[value.paragraph - section.first_paragraph].template_element;
    const area = while (node) |index| : (node = tree.elements[index].parent) {
        if (tree.elements[index].is(uri, "header") or tree.elements[index].is(uri, "footer")) break index;
    } else return error.MissingPageArea;
    const raw = try tree.attributeValue(a, area, "", "applyPageType") orelse return error.MissingPageArea;
    const text = raw.borrowedNormalizedUtf8() orelse return error.MissingPageArea;
    const start = @intFromPtr(text.ptr) - @intFromPtr(tree.source.ptr);
    const pages = switch (value.pages) {
        .both => "BOTH",
        .even => "EVEN",
        .odd => "ODD",
    };
    const xml = try @import("xml_source_writer.zig").write(a, tree.source, &.{.{ .start = start, .end = start + text.len, .text = "", .serialized_xml = pages }}, options.max_xml_bytes);
    defer a.free(xml);
    return @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = section.entry_index, .bytes = xml }}, .{ .max_output_bytes = options.max_output_bytes });
}
