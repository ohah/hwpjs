//! Remove one live generated table without exchanging the package basis.
const std = @import("std");
const Session = @import("editor_session.zig").Session;
const Values = @import("created_table_values.zig").Values;
const removal = @import("table_deletion_created.zig");
const anchors = @import("created_table_anchor.zig");

pub const Binding = struct {
    section: usize,
    identity: u64,
    revision: u32,
    ticket: @import("../model/history_mutation_epoch.zig").Ticket,
};

fn resolve(session: *const Session, section: usize, identity: u64) !void {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    if (identity == 0) return error.InvalidCreatedTableIdentity;
    var selected: ?anchors.Anchor = null;
    for (session.sections, 0..) |part, part_index| {
        for (part.created_tables.entries.items) |entry| {
            if (entry.anchor.section != part_index) return error.SourceBindingMismatch;
            if (entry.table.identity != identity) continue;
            if (selected != null or section != part_index) return error.AmbiguousTableDeletionIdentity;
            selected = entry.anchor;
        }
    }
    _ = try anchors.resolve(session.allocator, session, selected orelse return error.MissingTableDeletionTarget);
}

pub fn observe(session: *const Session, revision: u32, section: usize, identity: u64) !Binding {
    if (session.history_transaction_active or session.formatting_batch != null) return error.MutationInProgress;
    const ticket = try session.createdCellPropertiesTicket();
    try resolve(session, section, identity);
    _ = try removal.validate(session.allocator, &session.sections[section].created_tables, identity);
    return .{ .section = section, .identity = identity, .revision = revision, .ticket = ticket };
}

pub fn validateTicket(session: *const Session, binding: Binding) !void {
    const current = try session.createdCellPropertiesTicket();
    if (!std.meta.eql(current, binding.ticket)) return error.StaleCreatedTableDeleteCapture;
}

pub fn apply(session: *Session, binding: Binding) !bool {
    if (!session.history_transaction_active or session.formatting_batch != null) return error.MutationInProgress;
    try validateTicket(session, binding);
    try resolve(session, binding.section, binding.identity);
    const a = session.allocator;
    const live = &session.sections[binding.section].created_tables;
    var candidate = try removal.prepare(a, live, binding.identity);
    defer candidate.deinit(a);
    _ = try candidate.byteSize(session.options.max_xml_bytes);
    std.mem.swap(Values, live, &candidate);
    var committed = false;
    defer if (!committed) std.mem.swap(Values, live, &candidate);
    const saved = try session.save();
    defer a.free(saved);
    try @import("created_table_saved_formulas.zig").validate(session, saved);
    committed = true;
    return true;
}
