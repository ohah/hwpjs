//! Field edits rewrite source elements. When a section still holds pending values
//! (moved paragraphs, cell styles, sizes), the edit applies to the document with
//! those values written, as inserting a source table does. Hyperlink selectors and
//! witnesses then name elements of that written document. Replacing a text everywhere
//! takes the same way when a match lies in a paragraph the batch writer refuses.
const std = @import("std");
const editor = @import("editor_session.zig");
const history = @import("editor_history.zig");
const uri = @import("document_xml.zig").paragraph_uri;

/// A table that is not part of the source yet has no place in the written document.
fn writable(session: *const editor.Session, section: usize) bool {
    if (section >= session.sections.len) return false;
    for (session.sections) |*part| if (part.created_tables.entries.items.len != 0) return false;
    return true;
}

pub fn pending(session: *const editor.Session, section: usize) bool {
    return writable(session, section) and
        !@import("named_field_rename.zig").supportsFlatSection(session, section, &session.sections[section]);
}

pub fn parametersPending(session: *const editor.Session, section: usize) bool {
    return writable(session, section) and
        !@import("named_field_parameter_rebase.zig").supports(session, section, &session.sections[section]);
}

pub fn needed(session: *const editor.Session, command: history.Command) bool {
    return switch (command.kind) {
        .named_field_create, .named_field_rename, .hyperlink_retarget => pending(session, command.section),
        // At a caret the text of the link is written first, and the link then goes around it.
        .hyperlink_insert => pending(session, command.section) or (command.deleted == 0 and writable(session, command.section)),
        .named_field_parameters => parametersPending(session, command.section),
        // The mark leaves the source, so this edit always starts from the written document.
        .field_remove, .paragraph_move => true,
        .merge => outOfOrder(session, command),
        .document_text => if (command.document_text_intent) |intent| intent.written else false,
        else => false,
    };
}

/// A paragraph that was split keeps the places of its text and field marks in the source. Text typed
/// into an empty first part can take a place behind a mark or the text of the second part. The two
/// parts then join as the paragraphs they are in the written document.
fn outOfOrder(session: *const editor.Session, command: history.Command) bool {
    if (!writable(session, command.section)) return false;
    const section = &session.sections[command.section];
    const values = if (section.structure_values) |*values| values else return false;
    if (command.paragraph < section.first_paragraph) return false;
    const index = command.paragraph - section.first_paragraph;
    const next = if (command.right_paragraph) |right| right -| section.first_paragraph else index + 1;
    if (next != index + 1 or next >= values.paragraphs.len) return false;
    const left = &values.paragraphs[index];
    const right = &values.paragraphs[next];
    if (left.template_element != right.template_element or right.generated_id == null or left.pieces != null or right.pieces != null) return false;
    const left_marks = left.field_positions orelse return false;
    const right_marks = right.field_positions orelse return false;
    const elements = section.tree.elements;
    var last: usize = 0;
    for (left.sites.items) |site| if (site.text.len != 0) {
        last = @max(last, site.start);
    };
    for (left_marks) |mark| last = @max(last, elements[mark.element_index].start_tag.start);
    for (right.sites.items) |site| if (site.text.len != 0 and site.start < last) return true;
    for (right_marks) |mark| if (elements[mark.element_index].start_tag.start < last) return true;
    return false;
}

/// The same document with every pending value written into its source.
pub fn open(session: *const editor.Session) !editor.Session {
    const bytes = try session.save();
    defer session.allocator.free(bytes);
    return reopen(session, bytes);
}

fn reopen(session: *const editor.Session, bytes: []const u8) !editor.Session {
    var written = try editor.open(session.allocator, bytes, session.options);
    errdefer written.deinit();
    if (written.sections.len != session.sections.len) return error.SourceBindingMismatch;
    written.history_delta_managed = true;
    return written;
}

/// `before` holds the current document with every pending value written.
/// Null means that the edit changes nothing.
pub fn prepare(session: *const editor.Session, before: []const u8, command: history.Command, limit: usize) !?editor.Session {
    if (command.kind == .document_text) try command.document_text_intent.?.assertCurrent(session);
    var written = try reopen(session, before);
    defer written.deinit();
    if (command.kind == .field_remove) {
        const field_remove = @import("field_remove.zig");
        // A header has no number of its own. The caret in it still names it, as no paragraph moves.
        const begin = if (field_remove.isPageArea(&session.sections[command.section].tree, command.begin_element))
            try field_remove.find(&written, .page_area, command.section, command.paragraph, 0, 0)
        else
            try writtenField(session, &written, command.section, command.begin_element);
        const bytes = try @import("field_remove.zig").write(&written, command.section, begin, command.field_place orelse return error.InvalidFieldElement);
        defer session.allocator.free(bytes);
        return try reopen(session, bytes);
    }
    if (command.kind == .paragraph_move) {
        const bytes = try @import("paragraph_move.zig").write(&written, command.section, command.paragraph, command.paragraph_move orelse return error.InvalidParagraphIndex);
        defer session.allocator.free(bytes);
        return try reopen(session, bytes);
    }
    var request = command;
    switch (command.kind) {
        // Named fields are listed from the live source tree.
        .named_field_rename, .named_field_parameters => request.begin_element = try writtenField(session, &written, command.section, command.begin_element),
        else => {},
    }
    if (command.kind == .hyperlink_insert and command.deleted == 0) {
        const label = command.expected_field_creation_text;
        if (label.len == 0) return error.InvalidHyperlinkLabel;
        const labelled = typed(session, before, command, .plain, limit) catch |err| switch (err) {
            error.OutOfMemory, error.LimitExceeded => return err,
            // A paragraph with objects takes its text another way.
            else => try typed(session, before, command, .anchored, limit),
        };
        written.deinit();
        written = labelled;
        request.deleted = @intCast(try @import("text_site_edit.zig").utf16Length(label));
    }
    written.history_transaction_active = true;
    const changed = if (command.kind == .document_text)
        try @import("document_text_direct.zig").apply(&written, command.document_text_intent.?)
    else
        try history.History.applyCommandsUnchecked(&written, &.{request}, limit);
    if (!changed) return null;
    written.history_transaction_active = false;
    const bytes = try written.save();
    defer session.allocator.free(bytes);
    return try reopen(session, bytes);
}

/// The document with the text of a new link at its caret.
fn typed(session: *const editor.Session, before: []const u8, command: history.Command, kind: @FieldType(history.Command, "kind"), limit: usize) !editor.Session {
    var written = try reopen(session, before);
    defer written.deinit();
    written.history_transaction_active = true;
    if (!try history.History.applyCommandsUnchecked(&written, &.{.{
        .kind = kind,
        .section = command.section,
        .paragraph = command.paragraph,
        .start = command.start,
        .deleted = 0,
        .inserted = command.expected_field_creation_text,
    }}, limit)) return error.SourceBindingMismatch;
    written.history_transaction_active = false;
    const bytes = try written.save();
    defer session.allocator.free(bytes);
    return reopen(session, bytes);
}

fn writtenField(session: *const editor.Session, written: *const editor.Session, section: usize, element: usize) !usize {
    const a = session.allocator;
    const source = &session.sections[section].tree;
    if (element >= source.elements.len or !source.elements[element].is(uri, "fieldBegin")) return error.InvalidFieldElement;
    const identity = try fieldId(a, source, element) orelse return error.SourceBindingMismatch;
    defer a.free(identity);
    const tree = &written.sections[section].tree;
    var found: ?usize = null;
    for (tree.elements, 0..) |node, index| {
        if (!node.is(uri, "fieldBegin")) continue;
        const id = try fieldId(a, tree, index) orelse continue;
        defer a.free(id);
        if (!std.mem.eql(u8, id, identity)) continue;
        if (found != null) return error.SourceBindingMismatch;
        found = index;
    }
    return found orelse error.SourceBindingMismatch;
}

fn fieldId(a: std.mem.Allocator, tree: *const @import("xml_part_tree.zig").Tree, element: usize) !?[]u8 {
    const raw = (try tree.attributeValue(a, element, "", "id")) orelse return null;
    return try raw.toUtf8(a, 4096);
}
