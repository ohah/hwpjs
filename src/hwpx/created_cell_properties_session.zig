//! Native generated identity transaction. Original source-cell setters are not used.
const std = @import("std");
const editor = @import("editor_session.zig");
const p = @import("../model/border_fill_patch.zig");
const Request = @import("../model/created_cell_properties_values.zig").Request;
const Address = @import("../model/created_cell_properties_values.zig").Address;
const Insets = @import("../model/created_cell_insets.zig").State;

fn resolve(session: *const editor.Session, address: Address) !usize {
    if (address.section >= session.sections.len) return error.InvalidSectionIndex;
    var found: ?usize = null;
    for (session.sections, 0..) |part, ordinal| for (part.created_tables.entries.items, 0..) |entry, i| if (entry.table.identity == address.identity) {
        if (found != null or ordinal != address.section or address.identity == 0) return error.InvalidCreatedTableIdentity;
        found = i;
    };
    const index = found orelse return error.InvalidCreatedTableIdentity;
    const entry = session.sections[address.section].created_tables.entries.items[index];
    _ = try @import("created_table_anchor.zig").resolve(session.allocator, session, entry.anchor);
    return index;
}

pub const InsetsObservation = struct {
    ticket: @import("../model/history_mutation_epoch.zig").Ticket,
    frame: @import("../model/created_cell_properties_values.zig").Frame,
    source: Insets,
    effective: [4]u32,
};

pub fn observeInsets(session: *const editor.Session, address: Address) !InsetsObservation {
    if (session.history_transaction_active or session.formatting_batch != null) return error.MutationInProgress;
    const ticket = try session.createdCellPropertiesTicket();
    const index = try resolve(session, address);
    const table = &session.sections[address.section].created_tables.entries.items[index].table;
    const frame = try table.cell(address.row, address.column);
    const source = try table.cellInsets(address.row, address.column);
    return .{
        .ticket = ticket,
        .frame = .{ .width = frame.width, .height = frame.height },
        .source = source,
        .effective = try source.effective(.{ .width = frame.width, .height = frame.height }),
    };
}

pub fn apply(session: *editor.Session, request: Request) !bool {
    const a = session.allocator;
    const section = request.address.section;
    const index = try resolve(session, request.address);
    const live = &session.sections[section].created_tables;
    const entry = live.entries.items[index];
    var replacement = (try @import("../model/created_cell_properties_table.zig").prepareHwpX(a, &entry.table, section, try session.createdCellPropertiesTicket(), request, session.options.max_xml_bytes)) orelse return false;
    defer replacement.deinit(a);
    const property = &replacement.cell_properties[@as(usize, request.address.row) * replacement.plan.columns + request.address.column];
    if (request.insets == null and p.has(property.appearance)) {
        var document = try @import("package.zig").inspectDocument(a, session.source, .{});
        defer document.deinit(a);
        var header = try document.readHeaderTree(a, .{});
        defer header.deinit(a);
        const node = try @import("border_fill_resource_patch.zig").sourceNode(a, &header, replacement.resources.border_fill);
        var mask: [4]bool = @splat(false);
        for (property.appearance.border.edges, 0..) |edge, i| mask[i] = edge != null;
        var observed = try @import("border_fill_xml_patch.zig").observeSelectedWithDiagonal(a, &header, node, try @import("table_cell_background_session.zig").profile(session), mask, property.appearance.background != null, property.appearance.diagonal);
        if (property.appearance.diagonal != null and
            try @import("created_cell_diagonal_seed.zig").matches(a, &header, node))
        {
            observed.diagonal.directions = .none;
        }
        property.appearance = replacement.canonicalCellAppearance(observed, property.appearance);
    }
    var candidate = try live.clone(a);
    defer candidate.deinit(a);
    std.mem.swap(@import("../model/created_table.zig").Table, &candidate.entries.items[index].table, &replacement);
    _ = try candidate.byteSize(session.options.max_xml_bytes);
    const before = try session.save();
    defer a.free(before);
    std.mem.swap(@import("created_table_values.zig").Values, live, &candidate);
    var committed = false;
    defer if (!committed) std.mem.swap(@import("created_table_values.zig").Values, live, &candidate);
    const after = try session.save();
    defer a.free(after);
    try @import("created_table_saved_formulas.zig").validate(session, after);
    if (std.mem.eql(u8, before, after)) return false;
    committed = true;
    return true;
}
