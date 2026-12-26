//! The bookmarks of a document: their names, and where they stand in the text it shows now.
const std = @import("std");
const Session = @import("editor_session.zig").Session;
const uri = @import("document_xml.zig").paragraph_uri;

/// The paragraph counts from one through the document, like in every other request.
pub const Row = struct { section: usize, paragraph: usize, unit: usize, name: []const u8 };

/// The caller owns the rows and their names; an arena is meant.
pub fn read(a: std.mem.Allocator, session: *const Session) ![]Row {
    var rows: std.ArrayList(Row) = .empty;
    for (session.sections, 0..) |*section, index| {
        const tree = &section.tree;
        var view = try @import("display_current_paragraphs.zig").read(session.allocator, section, session.options);
        defer view.deinit(session.allocator);
        for (tree.elements, 0..) |element, node| {
            if (!element.is(uri, "bookmark")) continue;
            const raw = try tree.attributeValue(a, node, "", "name") orelse continue;
            const name = raw.toUtf8(a, 4096) catch |err| switch (err) {
                error.OutOfMemory => return err,
                else => continue,
            };
            const owner = @import("paragraph_site_owner.zig").ancestor(tree, node) catch continue;
            // A paragraph that was deleted takes its bookmark along. One that was split keeps it in
            // the first part.
            const at = for (view.paragraphs, 0..) |paragraph, ordinal| {
                if (paragraph.template_element == owner) break ordinal;
            } else continue;
            const unit = unitBefore(session.allocator, section, &view.paragraphs[at], element.start_tag.start) catch |err| switch (err) {
                error.OutOfMemory => return err,
                else => 0,
            };
            try rows.append(a, .{ .section = index, .paragraph = section.first_paragraph + at, .unit = unit, .name = name });
        }
    }
    return rows.toOwnedSlice(a);
}

pub fn unitBefore(a: std.mem.Allocator, section: anytype, paragraph: anytype, start: usize) !usize {
    if (paragraph.pieces != null or paragraph.generated_id != null) return 0;
    const locations = try @import("paragraph_structure_locations.zig").build(a, &section.tree, paragraph);
    defer a.free(locations);
    const segments = try @import("anchor_text_positions.zig").buildForFieldText(a, &section.tree, &paragraph.sites, locations, 1);
    defer a.free(segments);
    var unit: usize = 0;
    for (segments) |segment| {
        if (segment.source_start < start) unit = segment.end_unit;
    }
    return unit;
}

pub fn exists(a: std.mem.Allocator, session: *const Session, name: []const u8) !bool {
    var arena: std.heap.ArenaAllocator = .init(a);
    defer arena.deinit();
    for (try read(arena.allocator(), session)) |row| if (std.mem.eql(u8, row.name, name)) return true;
    return false;
}
