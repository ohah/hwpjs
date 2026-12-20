//! Resolve a generated HWP5 cell in a private rendering of this section.
//! Tables 75, 79 and 80. No ordinal or serialized object comes from the caller.
const std = @import("std");
const model = @import("../../model/document.zig");
const tables = @import("created_table_values.zig");
const anchors = @import("created_table_anchor.zig");
const records = @import("created_table_records.zig");
const Version = @import("../version.zig").Version;
const mismatch = error.SourceBindingMismatch;
const unsupported = error.UnsupportedPictureInsertionHost;
pub const Request = struct {
    point: @import("created_cell_text.zig").Point,
    unit: u32,
    binding: @import("../../model/history_mutation_epoch.zig").Ticket,
    expected_text_utf16le: []const u8,
    box: @import("equation_create_request.zig").Box,
    image: []const u8,
};

pub const Inputs = struct {
    request: @import("image_create_request.zig").Request,
    document: model.Document,
    decoded: []const []u8,
    pending: []const tables.Values,
};

/// Everything returned here borrows the operation arena or immutable live data.
/// The ordinary picture writer independently builds and owns the final section.
pub fn materialize(a: std.mem.Allocator, decoded: []const []u8, doc: *const model.Document, pending: []const tables.Values, version: Version, input: Request, resources: records.Resources, limits: records.Limits) !Inputs {
    const point = input.point;
    const si = point.section;
    if (si >= doc.sections.len or pending.len != doc.sections.len or decoded.len != doc.sections.len) return mismatch;
    const section = doc.sections[si];
    const values = &pending[si];
    if (values.entries.len != 1 or section.table_cell_sizes != null or section.picture_current_sizes != null or section.form_values != null) return unsupported;
    const entry = &values.entries[0];
    const table = &entry.value.table;
    if (point.table == 0 or table.identity != point.table) return error.InvalidCreatedTableIdentity;
    _ = try table.plan.cell(point.row, point.column);
    const cell_index = try std.math.add(usize, try std.math.mul(usize, point.row, table.plan.columns), point.column);
    if (cell_index >= table.cells.len) return mismatch;
    const host = try anchors.resolve(a, &section, entry.anchor);
    if (section.paragraphs[host].parent_node != null) return unsupported;
    const protection = try @import("text_source_protection.zig").read(a, decoded, version, si, section);
    if (protection.mode != .strict or protection.protected_paragraphs[host]) return error.UnsupportedChartProtectedHost;
    const refs = try @import("created_table_paragraphs.zig").build(a, decoded[si], &section, values, version, si, try std.math.add(usize, section.paragraphs.len, limits.max_cells));
    var selected: ?usize = null;
    for (refs, 0..) |ref, i| {
        if (ref != .created_cell or !std.meta.eql(ref.created_cell, point)) continue;
        if (selected != null) return mismatch;
        selected = i;
    }
    const pi = selected orelse return mismatch;
    const raw = try @import("created_table_section.zig").write(a, decoded[si], section, values, version, resources, limits);
    const rendered = try @import("../model_projection.zig").fromDecodedSections(a, version, &.{raw});
    const physical = &rendered.sections[0];
    if (physical.paragraphs.len != refs.len) return mismatch;
    const p = physical.paragraphs[pi];
    if (p.instance_id != table.cells[cell_index].paragraph_id) return mismatch;
    const tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    const node = try p.originalNode();
    const ctrl = p.parent_node orelse return mismatch;
    if (node == 0 or node >= tree.nodes.len or ctrl >= node or tree.nodes[node].parent != ctrl) return mismatch;
    const owner = tree.nodes[ctrl];
    if (owner.parent != try physical.paragraphs[host].originalNode() or owner.record.framing.level != 1) return mismatch;
    const list = tree.nodes[node - 1];
    if (list.parent != ctrl or list.record.value != .list_header) return mismatch;
    const cell = try @import("../body/reader.zig").Cell.parse((try list.record.value.list_header.view(.observed8)).extra);
    if (cell.row != point.row or cell.column != point.column or cell.row_span != 1 or cell.column_span != 1) return mismatch;
    // Check the complete generated subtree, including every peer's text,
    // margins and run properties, even when several cells have identical text.
    const fragment = try records.write(a, table, version, entry.value.options, resources, 1, limits);
    const end = if (owner.subtree_end == tree.nodes.len) raw.len else tree.nodes[owner.subtree_end].record.framing.offset;
    if (!std.mem.eql(u8, fragment, raw[owner.record.framing.offset..end])) return mismatch;
    const sections = try a.dupe(model.Section, doc.sections);
    const sources = try a.dupe([]u8, decoded);
    const left = try a.dupe(tables.Values, pending);
    sections[si] = physical.*;
    sources[si] = raw;
    left[si] = .{};
    var document = doc.*;
    document.sections = sections;
    return .{
        .decoded = sources,
        .document = document,
        .pending = left,
        .request = .{ .target = .{ .section = si, .anchor = try anchors.capture(a, physical, pi, input.unit), .binding = input.binding }, .expected_text_utf16le = input.expected_text_utf16le, .box = input.box, .image = input.image },
    };
}
