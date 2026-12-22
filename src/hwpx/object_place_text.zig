//! Text of the paragraph that receives an object. A paragraph with fields is closed
//! to whole paragraph edits, yet its text still tells where the object goes.
const std = @import("std");
const editor = @import("editor_session.zig");
const positions = @import("anchor_text_positions.zig");
const policy = @import("plain_paragraph_policy.zig");
const Segment = @import("paragraph_text_positions.zig").Segment;
const Sites = @import("text_sites.zig").Sites;

pub fn read(session: *const editor.Session, section: usize, paragraph: usize) ![]u8 {
    return session.anchorText(section, paragraph) catch |err| switch (err) {
        error.UnsupportedStructuralFieldEdit, error.UnsupportedParagraphControl => withFields(session, section, paragraph),
        else => return err,
    };
}

fn withFields(session: *const editor.Session, section: usize, paragraph: usize) ![]u8 {
    const a = session.allocator;
    const part = &session.sections[section];
    if (part.structure_values) |*values| {
        const row = &values.paragraphs[paragraph - part.first_paragraph];
        const locations = try @import("paragraph_structure_locations.zig").build(a, &part.tree, row);
        defer a.free(locations);
        try policy.validateForFieldText(&part.tree, &row.sites, locations, 1);
        const segments = try positions.buildForFieldText(a, &part.tree, &row.sites, locations, 1);
        defer a.free(segments);
        return join(a, &row.sites, segments, session.options.max_text_bytes);
    }
    const ordinal = try part.sourceParagraph(paragraph);
    try policy.validateForFieldText(&part.tree, &part.sites, part.locations, ordinal);
    const segments = try positions.buildForFieldText(a, &part.tree, &part.sites, part.locations, ordinal);
    defer a.free(segments);
    return join(a, &part.sites, segments, session.options.max_text_bytes);
}

fn join(a: std.mem.Allocator, sites: *const Sites, segments: []const Segment, limit: usize) ![]u8 {
    var text: std.ArrayList(u8) = .empty;
    errdefer text.deinit(a);
    for (segments) |segment| {
        const value = @import("paragraph_text_positions.zig").segmentText(sites, segment);
        if (value.len > limit -| text.items.len) return error.LimitExceeded;
        try text.appendSlice(a, value);
    }
    return text.toOwnedSlice(a);
}
