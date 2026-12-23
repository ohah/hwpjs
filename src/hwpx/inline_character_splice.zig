//! Text edits that also delete tabs, line breaks, fixed spaces and hyphens stored
//! as elements. Live text positions protect every source element, so the section
//! is rebuilt from its current XML without the deleted ones.
const std = @import("std");
const editor = @import("editor_session.zig");
const positions = @import("paragraph_text_positions.zig");
const styles = @import("source_table_cell_styles.zig");
const rebase = @import("field_section_rebase.zig");
const Segment = positions.Segment;

/// `splice` is the ordinary session splice; its policy still decides every edit.
/// The session changes only after the whole result has been read back.
pub fn apply(session: *editor.Session, section: usize, paragraph: usize, start: u32, deleted: u32, inserted: []const u8, anchored: bool, comptime splice: anytype) !bool {
    const old = &session.sections[section];
    try old.validateSourceBasis();
    if (old.original_basis == null or old.created_tables.entries.items.len != 0) return error.ProtectedInlineControl;
    const a = session.allocator;
    var pending = try styles.Pending.init(a, session.cell_backgrounds.items, section);
    defer pending.deinit(a);
    var plain = session.*;
    plain.cell_backgrounds = .fromOwnedSlice(pending.others);
    const unstyled = try plain.save();
    defer a.free(unstyled);
    const marked = if (pending.own.len == 0) null else marked: {
        var source = try editor.open(a, unstyled, session.options);
        defer source.deinit();
        if (source.sections.len != session.sections.len) return error.SourceBindingMismatch;
        break :marked try pending.mark(a, &old.tree, unstyled, &source.sections[section], section, session.options);
    };
    defer if (marked) |bytes| a.free(bytes);
    var draft = try editor.open(a, marked orelse unstyled, session.options);
    defer draft.deinit();
    if (draft.sections.len != session.sections.len or draft.sections[section].last_paragraph != old.last_paragraph) return error.SourceBindingMismatch;
    const removed = try strip(&draft, section, paragraph, start, std.math.add(u32, start, deleted) catch return error.InvalidTextPosition, anchored);
    _ = try splice(&draft, section, paragraph, start, deleted - removed, inserted, anchored);

    const saved = try draft.save();
    defer a.free(saved);
    var edited = try editor.open(a, saved, session.options);
    defer edited.deinit();
    const tree = &edited.sections[section].tree;
    var restored = if (pending.own.len == 0) null else try styles.restore(a, tree, pending, section, null, null, session.options.max_xml_bytes);
    defer if (restored) |*value| value.deinit(a);
    var staged = try rebase.prepare(session, section, if (restored) |value| value.xml else tree.source);
    var installed = false;
    defer if (!installed) staged.deinitCurrent(a);
    try session.installSectionSourceBasis(section, &staged);
    installed = true;
    if (restored) |*value| std.mem.swap(@TypeOf(value.values), &session.cell_backgrounds, &value.values);
    return true;
}

/// Removes the elements inside the range and returns how many units they held.
fn strip(draft: *editor.Session, section: usize, paragraph: usize, start: u32, end: u32, anchored: bool) !u32 {
    const a = draft.allocator;
    const tree = &draft.sections[section].tree;
    const segments = try read(draft, section, paragraph, start, end, anchored);
    defer a.free(segments);
    var changes: std.ArrayList(@import("xml_source_writer.zig").Change) = .empty;
    defer changes.deinit(a);
    for (segments) |segment| {
        if (segment.kind == .text or start >= segment.end_unit or end <= segment.start_unit) continue;
        if (!positions.isInlineUnit(segment)) return error.ProtectedInlineControl;
        try positions.validateInlineUnit(tree, segment);
        const element = tree.elements[segment.index];
        try changes.append(a, .{ .start = element.start_tag.start, .end = element.end, .text = "", .serialized_xml = "" });
    }
    if (changes.items.len == 0) return error.ProtectedInlineControl;
    const xml = try @import("xml_source_writer.zig").write(a, tree.source, changes.items, draft.options.max_xml_bytes);
    defer a.free(xml);
    var staged = try rebase.prepare(draft, section, xml);
    errdefer staged.deinitCurrent(a);
    try draft.installSectionSourceBasis(section, &staged);
    return @intCast(changes.items.len);
}

/// The coordinates the refused splice used, checked against fields for the whole range.
fn read(draft: *const editor.Session, section: usize, paragraph: usize, start: u32, end: u32, anchored: bool) ![]Segment {
    const fields = @import("field_source_outside_positions.zig");
    const a = draft.allocator;
    const row = &draft.sections[section];
    const source = try row.sourceParagraph(paragraph);
    if (anchored) {
        if (try fields.prepareAction(draft, section, paragraph, 0, 0, .whole_anchored)) |rows| a.free(rows);
        return @import("anchor_paragraph_edit.zig").segments(a, &row.tree, &row.sites, row.locations, source);
    }
    if (fields.prepare(draft, section, paragraph, start, end)) |checked| {
        if (checked) |rows| a.free(rows);
    } else |err| if (err != error.ProtectedInlineControl) return err;
    if (try fields.prepare(draft, section, paragraph, start, start)) |rows| return rows;
    try @import("plain_paragraph_policy.zig").validateWithTabs(&row.tree, &row.sites, row.locations, source, true);
    return positions.build(a, &row.tree, &row.sites, row.locations, source);
}
