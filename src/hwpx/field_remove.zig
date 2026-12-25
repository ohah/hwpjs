//! Take the marks of a memo or a link out of the source. The text between them stays. A memo keeps
//! its own text inside the beginning mark, so that text goes with it.
const std = @import("std");
const editor = @import("editor_session.zig");
const writer = @import("xml_source_writer.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const uri = @import("document_xml.zig").paragraph_uri;
const model = @import("../model/field_removal.zig");

fn typeName(kind: model.Kind) []const u8 {
    return switch (kind) {
        .memo => "MEMO",
        .hyperlink => "HYPERLINK",
    };
}

fn isField(a: std.mem.Allocator, tree: *const Tree, node: usize, kind: model.Kind) !bool {
    if (!tree.elements[node].is(uri, "fieldBegin")) return false;
    const raw = try tree.attributeValue(a, node, "", "type") orelse return false;
    const name = try raw.toUtf8(a, 4096);
    defer a.free(name);
    return std.mem.eql(u8, name, typeName(kind));
}

/// The beginning mark of the memo around this paragraph, or of the link that holds this range.
pub fn find(session: *const editor.Session, kind: model.Kind, section: usize, paragraph: usize, start: u32, end: u32) !usize {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    const a = session.allocator;
    const part = &session.sections[section];
    if (paragraph < part.first_paragraph or paragraph > part.last_paragraph) return error.InvalidParagraphIndex;
    const node = switch (kind) {
        .memo => node: {
            var view = try @import("display_current_paragraphs.zig").read(a, part, session.options);
            defer view.deinit(a);
            var cursor = part.tree.elements[view.paragraphs[paragraph - part.first_paragraph].template_element].parent;
            while (cursor) |index| : (cursor = part.tree.elements[index].parent) {
                if (try isField(a, &part.tree, index, kind)) break :node index;
            }
            return error.FieldNotFound;
        },
        .hyperlink => (try @import("field_label_range_target.zig").select(session, section, paragraph, start, end) orelse return error.FieldNotFound).begin_element,
    };
    return if (try isField(a, &part.tree, node, kind)) node else error.FieldNotFound;
}

/// The run child that holds only this mark, or the mark itself beside others.
fn span(tree: *const Tree, marker: usize) !writer.Change {
    const control = tree.elements[marker].parent orelse return error.SourceBindingMismatch;
    const node = tree.elements[if (@import("retained_field_marker.zig").supported(tree, control)) control else marker];
    return .{ .start = node.start_tag.start, .end = node.end, .text = "" };
}

/// `written` is a document without pending edits. The result is the whole package without the field.
pub fn write(written: *const editor.Session, section: usize, begin: usize, place: *model.Place) ![]u8 {
    if (section >= written.sections.len) return error.InvalidSectionIndex;
    const a = written.allocator;
    const part = &written.sections[section];
    if (part.structure_values != null) return error.SourceBindingMismatch;
    const tree = &part.tree;
    var lease = try @import("source_field_analysis.zig").leaseForExterior(written);
    defer lease.deinit(a);
    const report = &lease.source.report;
    const marker = for (report.markers) |marker| {
        if (marker.section_ordinal == section and marker.element_index == begin and marker.kind == .begin) break marker;
    } else return error.InvalidFieldElement;
    const finish = report.markers[marker.matched_marker_index orelse return error.InvalidFieldLinks];
    if (finish.section_ordinal != section) return error.InvalidFieldLinks;

    const owners = [_]usize{ try @import("paragraph_site_owner.zig").ancestor(tree, begin), try @import("paragraph_site_owner.zig").ancestor(tree, finish.element_index) };
    try locate(written, section, owners[0], tree.elements[begin].start_tag.start, place);
    var changes: std.ArrayList(writer.Change) = .empty;
    defer changes.deinit(a);
    for ([_]usize{ begin, finish.element_index }) |node| try changes.append(a, try span(tree, node));
    // Stored lines count the marks, so they no longer fit the text.
    for (owners, 0..) |owner, index| {
        if (index == 1 and owner == owners[0]) break;
        var child = tree.elements[owner].first_child;
        while (child) |node| : (child = tree.elements[node].next_sibling) {
            const element = tree.elements[node];
            if (element.is(uri, "linesegarray")) try changes.append(a, .{ .start = element.start_tag.start, .end = element.end, .text = "" });
        }
    }
    std.mem.sort(writer.Change, changes.items, {}, struct {
        fn less(_: void, left: writer.Change, right: writer.Change) bool {
            return left.start < right.start;
        }
    }.less);
    const xml = try writer.write(a, tree.source, changes.items, written.options.max_xml_bytes);
    defer a.free(xml);
    return @import("../zip/replace_writer.zig").write(a, written.source, &.{.{ .entry_index = part.entry_index, .bytes = xml }}, .{ .max_output_bytes = written.options.max_output_bytes });
}

fn locate(written: *const editor.Session, section: usize, owner: usize, offset: usize, place: *model.Place) !void {
    const a = written.allocator;
    const part = &written.sections[section];
    var view = try @import("display_current_paragraphs.zig").read(a, part, written.options);
    defer view.deinit(a);
    const index = for (view.paragraphs, 0..) |row, index| {
        if (row.template_element == owner) break index;
    } else return error.SourceBindingMismatch;
    const row = &view.paragraphs[index];
    const locations = try @import("paragraph_structure_locations.zig").build(a, &part.tree, row);
    defer a.free(locations);
    const segments = try @import("anchor_paragraph_edit.zig").styledSegments(a, &part.tree, &row.sites, locations, 1);
    defer a.free(segments);
    var unit: usize = 0;
    for (segments) |segment| if (segment.source_start < offset) {
        unit = segment.end_unit;
    };
    place.* = .{ .section = section, .paragraph = part.first_paragraph + index, .unit = unit };
}
