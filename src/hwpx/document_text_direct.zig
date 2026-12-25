//! Replaces every match in a written document. The batch writer refuses paragraphs
//! that hold links, form fields, notes marks or column settings; those take each
//! replacement as typing at the same place does, with the same protection.
const std = @import("std");
const editor = @import("editor_session.zig");
const snapshot = @import("document_text_snapshot.zig");
const model = @import("../model/document_replace_all.zig");
const Edit = @import("../model/independent_text_edits.zig").Edit;

/// A field label is typed into through its own field; other text is not.
const Typing = struct {
    edit: Edit,
    field: ?struct { begin_element: usize, length: usize } = null,
};
const Paragraph = struct { section: usize, ordinal: usize, typings: []const Typing, anchored: bool };

/// The caller owns a private session and discards it on any error.
pub fn apply(session: *editor.Session, intent: *const @import("document_replace_all.zig").Intent) !bool {
    const a = session.allocator;
    const revision = intent.request.binding.revision orelse return error.InvalidTextTransactionBinding;
    var before = try snapshot.observe(a, session, intent.lifetime, revision);
    defer before.deinit();
    var plan = try model.prepare(a, &before.snapshot, intent.request);
    defer plan.deinit();
    if (plan.groups.len == 0) return false;

    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const owned = arena.allocator();
    var batch: std.ArrayList(model.Group) = .empty;
    var typed: std.ArrayList(Paragraph) = .empty;
    const admitted = try owned.alloc(bool, plan.groups.len);
    try admit(session, &before, plan.groups, admitted);
    var labels: Labels = .{ .session = session };
    defer labels.deinit();
    for (plan.groups, admitted) |group, in_batch| {
        if (in_batch) {
            try batch.append(owned, group);
            continue;
        }
        const index = switch (group.row.source) {
            .paragraph => |index| index,
            .created_cell => return error.UnsupportedInsertPendingTable,
        };
        const section = group.row.section;
        const ordinal = try std.math.add(usize, session.sections[section].first_paragraph, index);
        const typings = try owned.alloc(Typing, group.edits.len);
        for (group.edits, typings) |edit, *typing| typing.* = .{ .edit = edit };
        try labels.find(section, ordinal, typings);
        try typed.append(owned, .{ .section = section, .ordinal = ordinal, .typings = typings, .anchored = try anchored(session, section, ordinal, group.row.text) });
    }

    // Typing comes first: it reads the section as it was written. Text edits keep
    // paragraph numbers, and later matches keep the units of earlier ones.
    var changed = false;
    for (typed.items) |paragraph| {
        var next = paragraph.typings.len;
        while (next != 0) {
            next -= 1;
            const edit = paragraph.typings[next].edit;
            const deleted = edit.end - edit.start;
            const done = if (paragraph.typings[next].field) |field|
                try session.spliceFieldLabel(paragraph.section, paragraph.ordinal, field.begin_element, edit.start, deleted, edit.text)
            else if (paragraph.anchored)
                try session.spliceAnchored(paragraph.section, paragraph.ordinal, edit.start, deleted, edit.text)
            else
                try session.splice(paragraph.section, paragraph.ordinal, edit.start, deleted, edit.text);
            changed = done or changed;
        }
    }
    if (batch.items.len != 0) {
        plan.groups = batch.items;
        var prepared = try @import("document_text_session.zig").prepare(session, &before, &plan);
        defer prepared.deinit();
        changed = (try prepared.commit()) or changed;
    }
    if (!changed) return false;
    try verify(a, session, intent, &before.snapshot);
    return true;
}

/// Plain typing counts text only. Matches count objects and note numbers too, so a
/// paragraph that holds one takes the typing that counts them.
fn anchored(session: *const editor.Session, section: usize, ordinal: usize, text: []const u8) !bool {
    if (std.mem.indexOf(u8, text, "\u{fffc}") == null and try session.canEdit(section, ordinal)) return false;
    const counted = session.anchorText(section, ordinal) catch |err| switch (err) {
        error.OutOfMemory, error.LimitExceeded => return err,
        else => return false,
    };
    defer session.allocator.free(counted);
    return std.mem.eql(u8, counted, text);
}

/// Marks the paragraphs that the batch writer takes as a whole.
fn admit(session: *editor.Session, observation: *const snapshot.Observation, groups: []const model.Group, admitted: []bool) !void {
    @memset(admitted, false);
    var context = @import("independent_text_session.zig").Context.initForDocument(session, observation) catch |err| switch (err) {
        error.OutOfMemory, error.LimitExceeded => return err,
        else => return,
    };
    defer context.deinit();
    for (groups, admitted) |group, *in_batch| {
        const index = switch (group.row.source) {
            .paragraph => |index| index,
            .created_cell => continue,
        };
        const ordinal = try std.math.add(usize, session.sections[group.row.section].first_paragraph, index);
        in_batch.* = accepts(&context, group, ordinal) catch |err| switch (err) {
            error.OutOfMemory, error.LimitExceeded => return err,
            else => false,
        };
    }
}

fn accepts(context: *@import("independent_text_session.zig").Context, group: model.Group, ordinal: usize) !bool {
    const current = try context.documentText(group.row.section, ordinal);
    defer context.session.allocator.free(current);
    if (!std.mem.eql(u8, current, group.row.text)) return false;
    _ = try context.apply(group.row.section, ordinal, group.edits);
    return true;
}

/// Finds the innermost editable label that holds each whole match.
const Labels = struct {
    session: *editor.Session,
    section: ?usize = null,
    source: ?Source = null,

    const Source = struct {
        lease: @import("source_field_analysis.zig").Lease,
        frames: []const @import("xml_tree_selection.zig").Frame,
    };

    fn deinit(self: *Labels) void {
        const a = self.session.allocator;
        if (self.source) |*source| {
            source.lease.deinit(a);
            a.free(source.frames);
        }
        self.source = null;
    }
    fn open(self: *Labels, section: usize) !?*const Source {
        if (self.section != section) {
            self.deinit();
            self.section = section;
            const a = self.session.allocator;
            const analysis = @import("source_field_analysis.zig");
            if (try analysis.hasFields(self.session, section)) {
                var lease = try analysis.leaseForSection(self.session, section);
                errdefer lease.deinit(a);
                self.source = .{ .lease = lease, .frames = try @import("xml_tree_selection.zig").build(a, &self.session.sections[section].tree, .{ .mode = .selected }, 4096) };
            }
        }
        return if (self.source) |*source| source else null;
    }
    fn find(self: *Labels, section_index: usize, ordinal: usize, typings: []Typing) !void {
        const source = try self.open(section_index) orelse return;
        const session = self.session;
        const section = &session.sections[section_index];
        const owner = try @import("paragraph_site_owner.zig").resolve(&section.tree, &section.sites, section.locations, try section.sourceParagraph(ordinal));
        const node = section.tree.elements[owner];
        const label = @import("field_label_session.zig");
        for (source.lease.source.fields) |range| {
            if (range.section != section_index or range.content_end <= node.start_tag.start or range.content_start >= node.end) continue;
            const element = source.lease.source.report.markers[range.begin_marker].element_index;
            const prepared = label.prepareLinked(session, section_index, ordinal, element, &source.lease.source.report, source.lease.source.fields, source.frames) catch |err| switch (err) {
                error.OutOfMemory, error.LimitExceeded => return err,
                else => continue,
            };
            defer prepared.deinit(session.allocator);
            const span = @import("field_text_positions.zig").project(prepared.field, section_index, prepared.segments) orelse continue;
            const length = span.end_unit - span.start_unit;
            for (typings) |*typing| {
                if (typing.edit.start < span.start_unit or typing.edit.end > span.end_unit) continue;
                if (typing.field) |inner| if (inner.length <= length) continue;
                _ = label.validatePreparedRange(prepared, section_index, typing.edit.start, typing.edit.end) catch continue;
                typing.field = .{ .begin_element = element, .length = length };
            }
        }
    }
};

/// Every paragraph of the document holds exactly the requested text afterwards.
fn verify(a: std.mem.Allocator, session: *editor.Session, intent: *const @import("document_replace_all.zig").Intent, before: *const @import("../model/document_text_snapshot.zig").Snapshot) !void {
    var plan = try model.prepare(a, before, intent.request);
    defer plan.deinit();
    var after = try snapshot.observe(a, session, intent.lifetime, intent.request.binding.revision);
    defer after.deinit();
    const rows = after.snapshot.rows.items;
    if (rows.len != before.rows.items.len) return error.DocumentTextAfterMismatch;
    var next: usize = 0;
    for (before.rows.items, rows) |*old, *new| {
        if (next < plan.groups.len and plan.groups[next].row == old) {
            const text = try @import("../text/utf8_utf16_splice.zig").replaceMany(a, old.text, plan.groups[next].edits, session.options.max_text_bytes, .{});
            defer a.free(text);
            if (!std.mem.eql(u8, text, new.text)) return error.DocumentTextAfterMismatch;
            next += 1;
        } else if (!std.mem.eql(u8, old.text, new.text)) return error.DocumentTextAfterMismatch;
    }
    if (next != plan.groups.len) return error.DocumentTextAfterMismatch;
}
