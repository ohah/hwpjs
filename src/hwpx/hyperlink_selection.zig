//! Locate a single source hyperlink at a displayed text selection.
const std = @import("std");
const editor = @import("editor_session.zig");
const hyperlink = @import("hyperlink_edit.zig");
const positions = @import("paragraph_text_positions.zig");

pub const Match = struct { selector: hyperlink.Selector, url: []const u8 };

pub fn find(scratch: std.mem.Allocator, session: *const editor.Session, section: usize, paragraph: usize, start: u32, end: u32) !?Match {
    if (end <= start) return error.InvalidTextPosition;
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    const selected = &session.sections[section];
    const a = session.allocator;
    const segments = try @import("source_field_paragraph_positions.zig").build(session, section, paragraph);
    defer a.free(segments);
    try positions.validateRange(segments, start, end);
    try positions.validateBoundary(&selected.sites, segments, start);
    try positions.validateBoundary(&selected.sites, segments, end);

    var first: usize = std.math.maxInt(usize);
    var last: usize = 0;
    for (segments) |segment| {
        if (segment.start_unit == segment.end_unit or segment.end_unit <= start or segment.start_unit >= end) continue;
        first = @min(first, segment.source_start);
        last = @max(last, segment.source_start);
    }
    if (first == std.math.maxInt(usize)) return null;

    var lease = try @import("source_field_analysis.zig").leaseForExterior(session);
    defer lease.deinit(a);
    const markers = lease.source.report.markers;
    var found: ?hyperlink.Selector = null;
    for (lease.source.fields) |range| {
        if (range.section != section or first < range.content_start or last >= range.content_end) continue;
        const begin = markers[range.begin_marker];
        const metadata = begin.begin orelse return error.InvalidHyperlinkTarget;
        if (!std.mem.eql(u8, metadata.type_raw orelse "", "HYPERLINK")) continue;
        if (found != null) return error.AmbiguousHyperlinkTarget;
        found = .{
            .begin_element = begin.element_index,
            .end_element = markers[range.end_marker].element_index,
            .begin_id = metadata.id orelse return error.InvalidHyperlinkTarget,
        };
    }
    const selector = found orelse return null;
    const target = try hyperlink.inspectTarget(scratch, session, section, paragraph, selector);
    return .{ .selector = selector, .url = target.url };
}
