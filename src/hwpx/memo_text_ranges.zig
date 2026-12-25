//! Where the text of each memo begins and ends, in the units of the displayed paragraph.
const std = @import("std");
const editor = @import("editor_session.zig");
const Paragraph = @import("paragraph_structure_values.zig").Paragraph;
const Position = @import("field_position.zig").Position;

pub const Point = struct { paragraph: usize, unit: usize };
pub const Range = struct { start: Point, end: Point };

/// Null when a mark of this memo has no place in the text that the paragraphs hold now.
pub fn read(session: *const editor.Session, section_index: usize, paragraphs: []const Paragraph, field: usize) !?Range {
    const a = session.allocator;
    var lease = try @import("source_field_analysis.zig").leaseForExterior(session);
    defer lease.deinit(a);
    const report = &lease.source.report;
    const begin = for (report.markers) |marker| {
        if (marker.section_ordinal == section_index and marker.element_index == field and marker.kind == .begin) break marker;
    } else return null;
    const end = report.markers[begin.matched_marker_index orelse return null];
    if (end.section_ordinal != section_index) return null;
    return .{
        .start = try point(session, section_index, paragraphs, report, field) orelse return null,
        .end = try point(session, section_index, paragraphs, report, end.element_index) orelse return null,
    };
}

fn point(session: *const editor.Session, section_index: usize, paragraphs: []const Paragraph, report: *const @import("field_markers.zig").Report, marker: usize) !?Point {
    const a = session.allocator;
    const section = &session.sections[section_index];
    const owner = try @import("paragraph_site_owner.zig").ancestor(&section.tree, marker);
    for (paragraphs, 0..) |*paragraph, index| {
        const place: Point = .{ .paragraph = section.first_paragraph + index, .unit = 0 };
        // A split or joined paragraph lists its marks. The first part keeps them when none does.
        if (paragraph.field_positions) |positions| {
            if (find(positions, marker)) |unit| return .{ .paragraph = place.paragraph, .unit = unit };
            continue;
        }
        if (paragraph.template_element != owner or paragraph.generated_id != null or paragraph.pieces != null) continue;
        const trees = try a.alloc(@import("xml_part_tree.zig").Tree, session.sections.len);
        defer a.free(trees);
        for (session.sections, trees) |part, *tree| tree.* = part.tree;
        const positions = @import("field_source_positions.zig").buildInherited(a, trees, section_index, paragraph, report, 4096) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => return null,
        };
        defer a.free(positions);
        return if (find(positions, marker)) |unit| .{ .paragraph = place.paragraph, .unit = unit } else null;
    }
    return null;
}

fn find(positions: []const Position, marker: usize) ?usize {
    for (positions) |position| if (position.element_index == marker) return position.unit;
    return null;
}
