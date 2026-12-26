//! Captions, notes, cross references and the styles of paragraphs, for references and tables of contents.
const std = @import("std");
const model = @import("../model/reference_source.zig");
const editor = @import("editor_session.zig");
const fields = @import("table_xml_fields.zig");
const token = @import("border_fill_picture.zig").token;
const uri = @import("document_xml.zig").paragraph_uri;

/// Paragraphs count from one through the document as it is shown now. The styles are those of the file.
pub fn read(own: std.mem.Allocator, session: *const editor.Session) !model.Sources {
    var targets: std.ArrayList(model.Target) = .empty;
    var references: std.ArrayList(model.Reference) = .empty;
    var styles: std.ArrayList(model.Paragraph) = .empty;
    var formulas: std.ArrayList(usize) = .empty;
    var notes: [2]u32 = @splat(0);
    for (session.sections, 0..) |*section, index| {
        const tree = &section.tree;
        if (try @import("formula_source_query.zig").hasFormula(own, tree)) try formulas.append(own, index);
        const orders = try own.alloc(?usize, tree.elements.len);
        @memset(orders, null);
        var view = try @import("display_current_paragraphs.zig").read(session.allocator, section, session.options);
        defer view.deinit(session.allocator);
        // A paragraph that was split goes on in others, and one that was deleted is not there.
        for (view.paragraphs, 0..) |paragraph, at| if (orders[paragraph.template_element] == null) {
            orders[paragraph.template_element] = section.first_paragraph + at;
        };
        for (tree.elements, 0..) |element, node| {
            if (element.is(uri, "p")) {
                try styles.append(own, .{ .section = index, .paragraph = orders[node] orelse continue, .style = try fields.optionalUnsigned(own, tree, node, "styleIDRef", 4096) orelse 0, .id = try fields.optionalUnsigned(own, tree, node, "id", 4096) orelse 0 });
                continue;
            }
            if (element.is(uri, "fieldBegin") and std.mem.eql(u8, try token(own, tree, node, "type"), "CROSSREF")) {
                if (try reference(own, session, index, node)) |one| try references.append(own, one);
                continue;
            }
            const kind: model.Kind = if (element.is(uri, "footNote")) .footnote else if (element.is(uri, "endNote")) .endnote else if (element.is(uri, "tbl")) .table else if (element.is(uri, "equation")) .equation else kind: {
                for ([_][]const u8{ "pic", "rect", "ellipse", "line", "arc", "polygon", "curve", "container", "ole", "chart" }) |name| if (element.is(uri, name)) break :kind .picture;
                continue;
            };
            const note: ?*u32 = switch (kind) {
                .footnote => &notes[0],
                .endnote => &notes[1],
                else => null,
            };
            if (note) |count| count.* += 1;
            const holder = if (note != null) node else child(tree, node, "caption") orelse continue;
            const list = child(tree, holder, "subList") orelse continue;
            const first = child(tree, list, "p") orelse continue;
            const id = if (note) |count| count.* else try fields.optionalUnsigned(own, tree, node, "id", 4096) orelse continue;
            try targets.append(own, .{ .kind = kind, .id = id, .section = index, .paragraph = orders[first] orelse continue });
        }
    }
    return .{ .targets = targets.items, .references = references.items, .styles = styles.items, .formulas = formulas.items };
}

fn child(tree: *const @import("xml_part_tree.zig").Tree, node: usize, name: []const u8) ?usize {
    var next = tree.elements[node].first_child;
    while (next) |one| : (next = tree.elements[one].next_sibling) if (tree.elements[one].is(uri, name)) return one;
    return null;
}

/// The place of a cross reference by its first mark.
pub fn reference(own: std.mem.Allocator, session: *const editor.Session, index: usize, begin: usize) !?model.Reference {
    const section = &session.sections[index];
    const tree = &section.tree;
    const id = try token(own, tree, begin, "id");
    const command = for (tree.elements[begin..], begin..) |element, node| {
        if (element.start_tag.start >= tree.elements[begin].end) return null;
        if (element.is(uri, "stringParam") and std.mem.eql(u8, try token(own, tree, node, "name"), "Command"))
            break try @import("document_info.zig").plain(own, tree.source[element.start_tag.end..(element.end_tag orelse return null).start]);
    } else return null;
    const owner = @import("paragraph_site_owner.zig").ancestor(tree, begin) catch return null;
    const end = for (tree.elements[begin..], begin..) |element, node| {
        if (element.is(uri, "fieldEnd") and std.mem.eql(u8, try token(own, tree, node, "beginIDRef"), id)) break element.start_tag.start;
    } else return null;
    if (end > tree.elements[owner].end) return null;
    var view = try @import("display_current_paragraphs.zig").read(session.allocator, section, session.options);
    defer view.deinit(session.allocator);
    for (view.paragraphs, 0..) |*paragraph, at| if (paragraph.template_element == owner) {
        const unitBefore = @import("bookmarks.zig").unitBefore;
        const places = [2]usize{
            unitBefore(session.allocator, section, paragraph, tree.elements[begin].start_tag.start) catch return null,
            unitBefore(session.allocator, section, paragraph, end) catch return null,
        };
        return .{ .section = index, .paragraph = section.first_paragraph + at, .start = places[0], .end = places[1], .command = command };
    };
    return null;
}
