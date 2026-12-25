//! Live SOURCE grid adapter. ZIPs are temporary validation artifacts only.
const std = @import("std");
const editor = @import("editor_session.zig");
const file = @import("source_table_grid_file.zig");
const fields = @import("table_xml_fields.zig");
const styles = @import("source_table_cell_styles.zig");
pub const Command = file.Command;
pub const Request = struct { section: usize, node: usize, expected_rows: u32, expected_columns: u32, action: Command };

pub const Rectangle = file.Rectangle;
pub const MergeRequest = struct { section: usize, node: usize, expected_rows: u32, expected_columns: u32, rectangle: Rectangle };
pub const SplitOptions = file.SplitOptions;
pub const SplitRequest = struct { section: usize, node: usize, expected_rows: u32, expected_columns: u32, options: SplitOptions };
const Operation = union(enum) { edit: Command, merge: Rectangle, split: SplitOptions };
const Target = struct { section: usize, node: usize, expected_rows: u32, expected_columns: u32, operation: Operation };

pub fn merge(session: *editor.Session, request: MergeRequest) !bool {
    return applyOperation(session, .{ .section = request.section, .node = request.node, .expected_rows = request.expected_rows, .expected_columns = request.expected_columns, .operation = .{ .merge = request.rectangle } });
}

pub fn split(session: *editor.Session, request: SplitRequest) !bool {
    return applyOperation(session, .{ .section = request.section, .node = request.node, .expected_rows = request.expected_rows, .expected_columns = request.expected_columns, .operation = .{ .split = request.options } });
}

/// Match Session's direct managed-write guard; history owns its transaction.
pub fn apply(session: *editor.Session, request: Request) !bool {
    return applyOperation(session, .{ .section = request.section, .node = request.node, .expected_rows = request.expected_rows, .expected_columns = request.expected_columns, .operation = .{ .edit = request.action } });
}
fn applyOperation(session: *editor.Session, request: Target) !bool {
    if (!session.history_delta_managed or session.history_transaction_active) return body(session, request);
    if (session.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
    try @import("suffix_text_delta.zig").normalize(session);
    session.history_transaction_active = true;
    defer session.history_transaction_active = false;
    const changed = try body(session, request);
    if (changed) session.mutation_serial += 1;
    return changed;
}
const Selection = struct { ordinal: usize, count: usize };
fn select(tree: *const @import("xml_part_tree.zig").Tree, node: usize) !Selection {
    var selected: ?usize = null;
    var count: usize = 0;
    for (tree.elements, 0..) |_, i| {
        if (!fields.childIs(tree, i, "tbl")) continue;
        if (i == node) selected = count;
        count += 1;
    }
    return .{ .ordinal = selected orelse return error.InvalidSourceTableTarget, .count = count };
}
fn resolve(tree: *const @import("xml_part_tree.zig").Tree, selection: Selection) !usize {
    var count: usize = 0;
    var node: ?usize = null;
    for (tree.elements, 0..) |_, i| {
        if (!fields.childIs(tree, i, "tbl")) continue;
        if (count == selection.ordinal) node = i;
        count += 1;
    }
    if (count != selection.count) return error.SourceBindingMismatch;
    return node orelse error.InvalidSourceTableTarget;
}
/// Lines around a table in a list of its own, such as a header. The table writer
/// already leaves out those of the body. Null when there is nothing to remove.
fn withoutOuterLines(a: std.mem.Allocator, xml: []const u8, selection: Selection, limit: usize) !?[]u8 {
    const lists = @import("text_list_owner.zig");
    var tree = try @import("section_tree.zig").parse(a, xml, 0, 0, .{ .max_xml_bytes = limit });
    defer tree.deinit(a);
    var count: usize = 0;
    for (tree.elements, 0..) |_, i| {
        if (!fields.childIs(&tree, i, "tbl")) continue;
        defer count += 1;
        if (count != selection.ordinal) continue;
        const run = tree.elements[i].parent orelse return error.SourceBindingMismatch;
        const paragraph = tree.elements[run].parent orelse return error.SourceBindingMismatch;
        return if (lists.find(&tree, paragraph) == null) null else try lists.retireLines(a, &tree, paragraph, limit);
    }
    return error.InvalidSourceTableTarget;
}
// Check the current source object before and after save materializes pending
// text/formatting. An ordinal alone cannot prove the same physical owner.
fn uniqueTableIdentity(a: std.mem.Allocator, tree: *const @import("xml_part_tree.zig").Tree, node: usize) !u32 {
    const id = try fields.optionalUnsigned(a, tree, node, "id", 4096) orelse return error.UnsupportedSourceTableIdentity;
    var occurrences: usize = 0;
    for (tree.elements, 0..) |_, i| {
        if (!fields.childIs(tree, i, "tbl")) continue;
        if ((try fields.optionalUnsigned(a, tree, i, "id", 4096)) == id) occurrences += 1;
    }
    if (occurrences != 1) return error.UnsupportedSourceTableIdentity;
    return id;
}
fn body(session: *editor.Session, request: Target) !bool {
    if (request.section >= session.sections.len) return error.InvalidSectionIndex;
    const old = &session.sections[request.section];
    try old.validateSourceBasis();
    if (old.original_basis == null) return error.SourceBindingMismatch;
    if (old.created_tables.entries.items.len != 0) return error.UnsupportedSourceTablePendingIntent;
    const limit = @min(4096, session.options.max_sites);
    switch (request.operation) {
        .edit => |command| _ = try @import("../model/table_grid_edit_plan.zig").create(request.expected_rows, request.expected_columns, command, limit),
        .split => |settings| try settings.validate(request.expected_rows, request.expected_columns, limit),
        .merge => |rectangle| try rectangle.validate(request.expected_rows, request.expected_columns, limit),
    }
    const selection = try select(&old.tree, request.node);
    const a = session.allocator;
    const identity = if (request.operation != .edit) try uniqueTableIdentity(a, &old.tree, request.node) else null;
    var pending = try styles.Pending.init(a, session.cell_backgrounds.items, request.section);
    defer pending.deinit(a);
    const outline = switch (request.operation) {
        .merge => |rectangle| try styles.outline(a, session, pending, request.section, request.node, .{ .top = rectangle.top, .left = rectangle.left, .bottom = rectangle.bottom, .right = rectangle.right }),
        else => null,
    };
    // The edited section keeps the original header, so its unsaved styles stay
    // out of these bytes and travel as temporary numbers.
    var plain = session.*;
    plain.cell_backgrounds = .fromOwnedSlice(pending.others);
    const unstyled = try plain.save();
    defer a.free(unstyled);
    var current = try editor.open(a, unstyled, session.options);
    defer current.deinit();
    if (current.sections.len != session.sections.len) return error.SourceBindingMismatch;
    const current_tree = &current.sections[request.section].tree;
    const node = try resolve(current_tree, selection);
    if (request.operation == .edit) try @import("source_table_grid_owner_path.zig").verify(&old.tree, request.node, current_tree, node);
    if (identity) |expected| {
        if (try uniqueTableIdentity(a, current_tree, node) != expected) return error.SourceBindingMismatch;
    }
    const marked = if (pending.own.len == 0) null else try pending.mark(a, &old.tree, unstyled, &current.sections[request.section], request.section, session.options);
    defer if (marked) |bytes| a.free(bytes);
    const saved = marked orelse unstyled;
    const options: file.Options = .{
        .max_input_bytes = session.options.max_output_bytes,
        .max_output_bytes = session.options.max_output_bytes,
        .max_xml_bytes = session.options.max_xml_bytes,
        .max_total_xml_bytes = session.options.max_xml_bytes,
        .max_sections = session.options.max_sections,
        .max_cells = limit,
    };
    const changed = switch (request.operation) {
        .edit => |command| try file.transform(a, saved, .{ .section = request.section, .target = .{ .element = node }, .expected_rows = request.expected_rows, .expected_columns = request.expected_columns, .command = command }, options),
        .split => |settings| try file.transformSplit(a, saved, .{ .section = request.section, .target = .{ .element = node }, .expected_rows = request.expected_rows, .expected_columns = request.expected_columns, .options = settings }, options),
        .merge => |rectangle| try file.transformMerge(a, saved, .{ .section = request.section, .target = .{ .element = node }, .expected_rows = request.expected_rows, .expected_columns = request.expected_columns, .rectangle = rectangle }, options),
    };
    defer a.free(changed);
    var candidate = try editor.open(a, changed, session.options);
    defer candidate.deinit();
    if (candidate.sections.len != session.sections.len) return error.SourceBindingMismatch;
    const edited = &candidate.sections[request.section].tree;
    const merged_cell = if (outline != null) try styles.find(a, edited, try resolve(edited, selection), request.operation.merge.top, request.operation.merge.left) orelse return error.SourceBindingMismatch else null;
    var restored = if (pending.own.len == 0 and outline == null) null else try styles.restore(a, edited, pending, request.section, merged_cell, outline, session.options.max_xml_bytes);
    defer if (restored) |*value| value.deinit(a);
    // Reparse owns all XML bytes, names, locations and text independently of
    // either temporary Session, using the LIVE global ordinal and item owner.
    const xml = if (restored) |value| value.xml else edited.source;
    const relaid = try withoutOuterLines(a, xml, selection, session.options.max_xml_bytes);
    defer if (relaid) |bytes| a.free(bytes);
    const rebased = try @import("section_source_basis.zig").prepare(a, relaid orelse xml, request.section, old.tree.item_index, old.first_paragraph, session.options);
    var staged: editor.Section = .{
        .original_basis = old.original_basis,
        .owned_rebased_basis = rebased.basis,
        .tree = rebased.basis.tree,
        .sites = rebased.sites,
        .locations = rebased.basis.locations,
        .entry_index = old.entry_index,
        .first_paragraph = old.first_paragraph,
        .source_first_paragraph = old.first_paragraph,
        .last_paragraph = rebased.basis.last_paragraph,
    };
    var installed = false;
    defer if (!installed) staged.deinitCurrent(a);
    try session.installSectionSourceBasis(request.section, &staged);
    installed = true;
    if (restored) |*value| std.mem.swap(@TypeOf(value.values), &session.cell_backgrounds, &value.values);
    return true;
}
