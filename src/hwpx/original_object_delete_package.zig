//! Publish a validated object and its owning paragraph cache removal atomically.
const std = @import("std");
const editor = @import("editor_session.zig");
const package = @import("package.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const writer = @import("xml_source_writer.zig");
const uri = @import("document_xml.zig").paragraph_uri;

pub fn sectionEntry(document: *const package.Document, tree: *const Tree, ambiguous: anyerror) !usize {
    const entry = document.manifest.items[tree.item_index].entry_index orelse return error.SourceBindingMismatch;
    var declarations: usize = 0;
    for (document.manifest.items) |item| {
        if (item.entry_index == entry) declarations += 1;
    }
    if (declarations != 1) return ambiguous;
    var structure = try document.inspectStructure(document.archive.allocator, .{});
    defer structure.deinit(document.archive.allocator);
    var positions: usize = 0;
    for (structure.sections) |section| {
        if (document.manifest.items[section.item_index].entry_index == entry) positions += 1;
    }
    if (positions != 1) return ambiguous;
    return entry;
}

fn span(element: @import("xml_part_tree.zig").Element) writer.Change {
    return .{ .start = element.start_tag.start, .end = element.end, .text = "", .serialized_xml = "" };
}

pub fn remove(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, section: usize, entry: usize, saved: *const Tree, paragraph: ?usize, node: usize, invalid: anyerror) !editor.Session {
    return removeWithHost(a, session, before, section, entry, saved, paragraph, null, node, invalid);
}

pub fn removeWithHost(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, section: usize, entry: usize, saved: *const Tree, paragraph: ?usize, host: ?usize, node: usize, invalid: anyerror) !editor.Session {
    var changes: [3]writer.Change = undefined;
    changes[0] = span(saved.elements[node]);
    var count: usize = 1;
    for ([_]?usize{ paragraph, host }) |maybe| {
        const owner = maybe orelse continue;
        var child = saved.elements[owner].first_child;
        while (child) |item| : (child = saved.elements[item].next_sibling) {
            if (!saved.elements[item].is(uri, "linesegarray")) continue;
            changes[count] = span(saved.elements[item]);
            var index = count;
            while (index > 0 and changes[index].start < changes[index - 1].start) : (index -= 1)
                std.mem.swap(writer.Change, &changes[index], &changes[index - 1]);
            count += 1;
            break;
        }
    }
    const xml = try writer.write(a, saved.source, changes[0..count], session.options.max_xml_bytes);
    defer a.free(xml);
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{
        .entry_index = entry,
        .bytes = xml,
    }}, .{ .max_output_bytes = session.options.max_output_bytes });
    defer a.free(bytes);
    var candidate = try editor.open(a, bytes, session.options);
    errdefer candidate.deinit();
    if (candidate.sections.len != session.sections.len or
        !std.mem.eql(u8, candidate.sections[section].tree.source, xml))
        return invalid;
    return candidate;
}
