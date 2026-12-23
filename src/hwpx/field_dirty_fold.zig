//! Dirty flags of fields inside a paragraph that is written anew.
//! The paragraph output replaces its whole source span, so a separate change
//! for a tag inside that span would overlap it.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const FieldDirty = @import("text_sites_save.zig").FieldDirty;

/// Takes the fields of `paragraph` out of `fields` and sets their flags in `xml`.
/// Every writer keeps a field mark as it is in the source. Null: nothing to set.
pub fn fold(a: std.mem.Allocator, tree: *const Tree, paragraph: usize, xml: []const u8, fields: *std.ArrayList(FieldDirty), limit: usize) !?[]u8 {
    const owner = tree.elements[paragraph];
    var output: ?[]u8 = null;
    errdefer if (output) |bytes| a.free(bytes);
    var index: usize = 0;
    while (index < fields.items.len) {
        const field = fields.items[index];
        const span = tree.elements[field.element_index].start_tag;
        if (span.start < owner.start_tag.start or span.end > owner.end) {
            index += 1;
            continue;
        }
        const current: []const u8 = output orelse xml;
        const source = tree.source[span.start..span.end];
        const at = std.mem.indexOf(u8, current, source) orelse return error.SourceBindingMismatch;
        if (std.mem.indexOfPos(u8, current, at + source.len, source) != null) return error.SourceBindingMismatch;
        const tag = try @import("field_dirty_tag.zig").write(a, tree, field.element_index, field.dirty, limit);
        defer a.free(tag);
        if (tag.len > limit -| (current.len - source.len)) return error.LimitExceeded;
        const next = try std.mem.concat(a, u8, &.{ current[0..at], tag, current[at + source.len ..] });
        if (output) |bytes| a.free(bytes);
        output = next;
        _ = fields.orderedRemove(index);
    }
    return output;
}

test "HWPX dirty flags move into the paragraph that is written anew" {
    const a = std.testing.allocator;
    const xml = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'>" ++
        "<p:p><p:run><p:ctrl><p:fieldBegin id='1' dirty='0'/></p:ctrl><p:t>A</p:t></p:run></p:p>" ++
        "<p:p><p:run><p:ctrl><p:fieldBegin id='2' dirty='0'/></p:ctrl></p:run></p:p></s:sec>";
    var tree = try @import("xml_part_tree.zig").parse(a, xml, .section, 0, 0, .{});
    defer tree.deinit(a);
    var begins: [2]usize = undefined;
    var paragraphs: [2]usize = undefined;
    var found: usize = 0;
    var rows: usize = 0;
    for (tree.elements, 0..) |element, index| {
        if (element.is(@import("document_xml.zig").paragraph_uri, "fieldBegin")) {
            begins[found] = index;
            found += 1;
        } else if (element.is(@import("document_xml.zig").paragraph_uri, "p")) {
            paragraphs[rows] = index;
            rows += 1;
        }
    }
    try std.testing.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator, source: *const Tree, marks: [2]usize, owner: usize) !void {
            var fields: std.ArrayList(FieldDirty) = .empty;
            defer fields.deinit(allocator);
            for (marks) |mark| try fields.append(allocator, .{ .element_index = mark, .dirty = true });
            const styled = "<p:p><p:run charPrIDRef='3'><p:ctrl><p:fieldBegin id='1' dirty='0'/></p:ctrl></p:run></p:p>";
            const output = (try fold(allocator, source, owner, styled, &fields, 1000)).?;
            defer allocator.free(output);
            try std.testing.expectEqualStrings("<p:p><p:run charPrIDRef='3'><p:ctrl><p:fieldBegin id='1' dirty='1'/></p:ctrl></p:run></p:p>", output);
            // The field of the other paragraph still waits for its own change.
            try std.testing.expectEqual(@as(usize, 1), fields.items.len);
            try std.testing.expectEqual(marks[1], fields.items[0].element_index);
            try std.testing.expectEqual(@as(?[]u8, null), try fold(allocator, source, owner, styled, &fields, 1000));
        }
    }.run, .{ &tree, begins, paragraphs[0] });
    var fields: std.ArrayList(FieldDirty) = .empty;
    defer fields.deinit(a);
    try fields.append(a, .{ .element_index = begins[0], .dirty = true });
    try std.testing.expectError(error.SourceBindingMismatch, fold(a, &tree, paragraphs[0], "<p:p/>", &fields, 1000));
    const twice = "<p:fieldBegin id='1' dirty='0'/><p:fieldBegin id='1' dirty='0'/>";
    try std.testing.expectError(error.SourceBindingMismatch, fold(a, &tree, paragraphs[0], twice, &fields, 1000));
}
