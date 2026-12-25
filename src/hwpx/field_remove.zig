//! Take the marks of a memo or a link out of the source. The text between them stays. A memo keeps
//! its own text inside the beginning mark, so that text goes with it. A header or a footer is one
//! control that holds all of its text.
const std = @import("std");
const editor = @import("editor_session.zig");
const writer = @import("xml_source_writer.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const uri = @import("document_xml.zig").paragraph_uri;
const model = @import("../model/field_removal.zig");

/// Whether this element begins a field of the kind, or is a header or a footer.
fn begins(a: std.mem.Allocator, tree: *const Tree, node: usize, kind: model.Kind) !bool {
    const type_name = switch (kind) {
        .memo => "MEMO",
        .hyperlink => "HYPERLINK",
        .page_area => return isPageArea(tree, node),
    };
    if (!tree.elements[node].is(uri, "fieldBegin")) return false;
    const raw = try tree.attributeValue(a, node, "", "type") orelse return false;
    const name = try raw.toUtf8(a, 4096);
    defer a.free(name);
    return std.mem.eql(u8, name, type_name);
}

pub fn isPageArea(tree: *const Tree, node: usize) bool {
    const element = tree.elements[node];
    if (!element.is(uri, "header") and !element.is(uri, "footer")) return false;
    return if (element.parent) |parent| tree.elements[parent].is(uri, "ctrl") else false;
}

/// The beginning mark of the memo around this paragraph, or of the link that holds this range, or the
/// header or footer around the paragraph.
pub fn find(session: *const editor.Session, kind: model.Kind, section: usize, paragraph: usize, start: u32, end: u32) !usize {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    const a = session.allocator;
    const part = &session.sections[section];
    if (paragraph < part.first_paragraph or paragraph > part.last_paragraph) return error.InvalidParagraphIndex;
    const node = switch (kind) {
        .memo, .page_area => node: {
            var view = try @import("display_current_paragraphs.zig").read(a, part, session.options);
            defer view.deinit(a);
            var cursor = part.tree.elements[view.paragraphs[paragraph - part.first_paragraph].template_element].parent;
            while (cursor) |index| : (cursor = part.tree.elements[index].parent) {
                if (try begins(a, &part.tree, index, kind)) break :node index;
            }
            return error.FieldNotFound;
        },
        .hyperlink => (try @import("field_label_range_target.zig").select(session, section, paragraph, start, end) orelse return error.FieldNotFound).begin_element,
    };
    return if (try begins(a, &part.tree, node, kind)) node else error.FieldNotFound;
}

/// The run child that holds only this mark, or the mark itself beside others.
fn span(tree: *const Tree, marker: usize) !writer.Change {
    const control = tree.elements[marker].parent orelse return error.SourceBindingMismatch;
    const alone = if (isPageArea(tree, marker))
        tree.elements[control].first_child == marker and tree.elements[marker].next_sibling == null
    else
        @import("retained_field_marker.zig").supported(tree, control);
    const node = tree.elements[if (alone) control else marker];
    return .{ .start = node.start_tag.start, .end = node.end, .text = "" };
}

/// `written` is a document without pending edits. The result is the whole package without the field.
pub fn write(written: *const editor.Session, section: usize, begin: usize, place: *model.Place) ![]u8 {
    if (section >= written.sections.len) return error.InvalidSectionIndex;
    const a = written.allocator;
    const part = &written.sections[section];
    if (part.structure_values != null) return error.SourceBindingMismatch;
    const tree = &part.tree;
    if (begin >= tree.elements.len) return error.InvalidFieldElement;
    const owner = try @import("paragraph_site_owner.zig").ancestor(tree, begin);
    if (isPageArea(tree, begin)) {
        try locate(written, section, owner, tree.elements[begin].start_tag.start, place);
        return without(written, section, &.{begin}, &.{owner});
    }
    var lease = try @import("source_field_analysis.zig").leaseForExterior(written);
    defer lease.deinit(a);
    const report = &lease.source.report;
    const marker = for (report.markers) |marker| {
        if (marker.section_ordinal == section and marker.element_index == begin and marker.kind == .begin) break marker;
    } else return error.InvalidFieldElement;
    const finish = report.markers[marker.matched_marker_index orelse return error.InvalidFieldLinks];
    if (finish.section_ordinal != section) return error.InvalidFieldLinks;

    const last = try @import("paragraph_site_owner.zig").ancestor(tree, finish.element_index);
    try locate(written, section, owner, tree.elements[begin].start_tag.start, place);
    return without(written, section, &.{ begin, finish.element_index }, if (last == owner) &.{owner} else &.{ owner, last });
}

/// The package without these controls. Their paragraphs lose the stored lines.
fn without(written: *const editor.Session, section: usize, controls: []const usize, owners: []const usize) ![]u8 {
    const a = written.allocator;
    const part = &written.sections[section];
    const tree = &part.tree;
    var changes: std.ArrayList(writer.Change) = .empty;
    defer changes.deinit(a);
    for (controls) |node| try changes.append(a, try span(tree, node));
    // Stored lines count the marks, so they no longer fit the text.
    for (owners) |owner| {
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
