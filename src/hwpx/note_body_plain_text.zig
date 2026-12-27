//! Owned note body text in the same plain coordinate space as History.plain.
//! Use current paragraph order and the same inline units as plain splices.
const std = @import("std");
const editor = @import("editor_session.zig");
const snapshot = @import("paragraph_text_snapshot.zig");

pub fn read(a: std.mem.Allocator, session: *const editor.Session, section: usize, paragraph: usize) ![]u8 {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    const part = &session.sections[section];
    const index = std.math.sub(usize, paragraph, part.first_paragraph) catch return error.InvalidParagraphIndex;
    var view = try @import("display_current_paragraphs.zig").read(a, part, session.options);
    defer view.deinit(a);
    if (index >= view.paragraphs.len) return error.InvalidParagraphIndex;
    return copyBody(a, &part.tree, &view.paragraphs[index], session.options.max_text_bytes);
}

/// Plain splices count tabs and line breaks, but never the automatic number.
/// An actual U+FFFC in a text site belongs to the author and must stay there.
pub fn copyBody(a: std.mem.Allocator, tree: *const @import("xml_part_tree.zig").Tree, paragraph: *const @import("paragraph_structure_values.zig").Paragraph, limit: usize) ![]u8 {
    if (paragraph.sites.items.len == 0 or paragraph.synthesized_run_character_id != null)
        return snapshot.copyCurrentText(a, paragraph, limit);
    const positions = @import("paragraph_text_positions.zig");
    const segments = if (paragraph.protected_positions != null or paragraph.pieces != null)
        try @import("paragraph_protected_positions.zig").build(a, tree, paragraph)
    else blk: {
        const locations = try @import("paragraph_structure_locations.zig").build(a, tree, paragraph);
        defer a.free(locations);
        break :blk try positions.build(a, tree, &paragraph.sites, locations, 1);
    };
    defer a.free(segments);
    var text: std.ArrayList(u8) = .empty;
    defer text.deinit(a);
    for (segments) |segment| {
        if (segment.kind == .anchor) continue;
        const value = positions.segmentText(&paragraph.sites, segment);
        if (value.len > limit -| text.items.len) return error.LimitExceeded;
        try text.appendSlice(a, value);
    }
    return text.toOwnedSlice(a);
}

// This is the own fixture already used by the plain snapshot and anchor tests.
test "HWPX N02 plain body snapshot current edit split invalid indices and allocation failures" {
    const a = std.testing.allocator;
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwpx", a, .limited(4_000_000));
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    const prefix = "\xef\xbf\xbc😀\r\n\t";
    try std.testing.expect(try session.splice(0, 2, 0, 0, prefix));
    const expected = prefix ++ " 각주입니다.";
    const current = try read(a, &session, 0, 2);
    defer a.free(current);
    try std.testing.expectEqualStrings(expected, current);
    try std.testing.expectError(error.InvalidSectionIndex, read(a, &session, 999, 2));
    try std.testing.expectError(error.InvalidParagraphIndex, read(a, &session, 0, 999));
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(allocator: std.mem.Allocator, state: *const editor.Session) !void {
            const text = try read(allocator, state, 0, 2);
            defer allocator.free(text);
            try std.testing.expectEqualStrings(expected, text);
        }
    }.run, .{&session});
    // Current editor order after a split must beat the original source ordinal.
    try std.testing.expect(try session.splitParagraph(0, 2, 0, 0));
    const left = try read(a, &session, 0, 2);
    defer a.free(left);
    const right = try read(a, &session, 0, 3);
    defer a.free(right);
    try std.testing.expectEqualStrings("", left);
    try std.testing.expectEqualStrings(expected, right);
}
