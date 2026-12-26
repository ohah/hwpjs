//! Puts other text between the marks of cross references. The marks and their commands stay.
const std = @import("std");
const editor = @import("editor_session.zig");
const Change = @import("xml_source_writer.zig").Change;
const uri = @import("document_xml.zig").paragraph_uri;
const token = @import("border_fill_picture.zig").token;
const model = @import("../model/field_text.zig");

pub fn write(a: std.mem.Allocator, before: []const u8, current: *const editor.Session, section: usize, values: []const model.Value, options: editor.Options) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    if (section >= current.sections.len) return error.InvalidSectionIndex;
    const tree = &current.sections[section].tree;
    var changes: std.ArrayList(Change) = .empty;
    var owners: std.AutoArrayHashMapUnmanaged(usize, void) = .empty;
    const done = try own.alloc(bool, values.len);
    @memset(done, false);
    for (tree.elements, 0..) |element, begin| {
        if (!element.is(uri, "fieldBegin") or !std.mem.eql(u8, try token(own, tree, begin, "type"), "CROSSREF")) continue;
        const place = try @import("reference_sources.zig").reference(own, current, section, begin) orelse continue;
        const index = for (values, 0..) |value, index| {
            if (value.paragraph == place.paragraph and value.start == place.start and value.end == place.end) break index;
        } else continue;
        if (done[index]) return error.InvalidTextRange;
        done[index] = true;
        const text = try @import("../xml/text_writer.zig").encode(own, values[index].text, options.max_xml_bytes);
        const id = try token(own, tree, begin, "id");
        const mark = element.parent orelse return error.SourceBindingMismatch;
        const from = tree.elements[mark].end;
        var written = false;
        // The text takes the look of the first one that stands there now.
        for (tree.elements[mark + 1 ..], mark + 1..) |child, node| {
            if (child.is(uri, "fieldEnd") and std.mem.eql(u8, try token(own, tree, node, "beginIDRef"), id)) break;
            if (child.start_tag.start < from or child.is(uri, "run") or child.is(uri, "ctrl")) continue;
            if (!child.is(uri, "t")) {
                // Tabs and other signs of a text go with it.
                if (child.parent) |parent| if (tree.elements[parent].is(uri, "t")) continue;
                return error.UnsupportedFieldText;
            }
            try changes.append(own, .{ .start = child.start_tag.start, .end = child.end, .text = "", .serialized_xml = if (written) "" else try std.fmt.allocPrint(own, "<hp:t xmlns:hp=\"{s}\">{s}</hp:t>", .{ uri, text }) });
            written = true;
        }
        if (!written) try changes.append(own, .{ .start = from, .end = from, .text = "", .serialized_xml = try std.fmt.allocPrint(own, "<hp:t xmlns:hp=\"{s}\">{s}</hp:t>", .{ uri, text }) });
        try owners.put(own, try @import("paragraph_site_owner.zig").ancestor(tree, begin), {});
    }
    for (done) |one| if (!one) return error.FieldNotFound;
    // The lines get other places.
    for (owners.keys()) |owner| {
        var child = tree.elements[owner].first_child;
        while (child) |node| : (child = tree.elements[node].next_sibling) if (tree.elements[node].is(uri, "linesegarray"))
            try changes.append(own, .{ .start = tree.elements[node].start_tag.start, .end = tree.elements[node].end, .text = "", .serialized_xml = "" });
    }
    std.mem.sort(Change, changes.items, {}, struct {
        fn less(_: void, left: Change, right: Change) bool {
            return left.start < right.start;
        }
    }.less);
    const xml = try @import("xml_source_writer.zig").write(own, tree.source, changes.items, options.max_xml_bytes);
    return @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = current.sections[section].entry_index, .bytes = xml }}, .{ .max_output_bytes = options.max_output_bytes });
}
