//! Prepare owned current source and intents. Existing History alone publishes.
const std = @import("std");
const model = @import("../../model/document.zig");
const mapping = @import("../edit/equation_create_map.zig");
const Tables = @import("../edit/created_table_values.zig").Values;
const Backgrounds = @import("../edit/cell_background_values.zig").Values;
const records = @import("../edit/created_table_records.zig");
const Request = @import("create_request.zig").Request;
const Version = @import("../version.zig").Version;
pub const Prepared = struct {
    section: model.Section,
    tables: Tables,
    backgrounds: Backgrounds,
    pub fn deinit(self: *Prepared, a: std.mem.Allocator) void {
        self.section.deinit(a);
        self.tables.deinit(a);
        self.backgrounds.deinit(a);
        self.* = undefined;
    }
};

pub fn prepare(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, request: Request, ordinal: u16, resources: records.Resources, limits: records.Limits) !Prepared {
    return prepareWith(a, decoded, document, pending, backgrounds, version, request, ordinal, resources, limits, ChartAuthor);
}

const DeleteIntent = struct {
    target: struct { section: usize, anchor: @import("../edit/created_table_anchor.zig").Anchor },
    expected_text_utf16le: []const u8,
    control: usize,
    kind: @import("../edit/inline_create_section.zig").DrawingKind,
    grouped_leaf: ?usize = null,
};

pub fn prepareDelete(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, target: @import("literal_edit_request.zig").Target, resources: records.Resources, limits: records.Limits) !Prepared {
    return prepareDeleteDrawing(a, decoded, document, pending, backgrounds, version, target.section, target.owner.paragraph, target.owner.current_unit, target.owner.control_node, .chart, resources, limits);
}

pub fn prepareDeleteDrawing(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, section: usize, paragraph: usize, unit: u32, control: usize, kind: @import("../edit/inline_create_section.zig").DrawingKind, resources: records.Resources, limits: records.Limits) !Prepared {
    return preparePictureOrDrawingDeletion(a, decoded, document, pending, backgrounds, version, section, paragraph, unit, control, kind, null, resources, limits);
}

pub fn prepareDeleteGroupedMember(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, section: usize, paragraph: usize, unit: u32, control: usize, leaf: usize, kind: @import("../edit/inline_create_section.zig").DrawingKind, resources: records.Resources, limits: records.Limits) !Prepared {
    return preparePictureOrDrawingDeletion(a, decoded, document, pending, backgrounds, version, section, paragraph, unit, control, kind, leaf, resources, limits);
}

fn preparePictureOrDrawingDeletion(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, section: usize, paragraph: usize, unit: u32, control: usize, kind: @import("../edit/inline_create_section.zig").DrawingKind, grouped_leaf: ?usize, resources: records.Resources, limits: records.Limits) !Prepared {
    if (section >= document.sections.len) return error.InvalidSection;
    const current = document.sections[section];
    if (paragraph >= current.paragraphs.len) return error.SourceBindingMismatch;
    const p = current.paragraphs[paragraph];
    const text = try @import("../edit/plain_text_content.zig").textBytes(a, p);
    defer a.free(text);
    const request: DeleteIntent = .{
        .target = .{ .section = section, .anchor = .{
            .host = .{ .original_node = try p.originalNode() },
            .unit = unit,
        } },
        .expected_text_utf16le = text,
        .control = control,
        .kind = kind,
        .grouped_leaf = grouped_leaf,
    };
    return prepareWith(a, decoded, document, pending, backgrounds, version, request, 0, resources, limits, DeleteAuthor);
}

/// Shared own source/remap transaction; the author retains its format verifier.
pub fn prepareWith(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, request: anytype, ordinal: u16, resources: records.Resources, limits: records.Limits, comptime Author: type) !Prepared {
    try Author.validate(request);
    const section_index = request.target.section;
    if (section_index >= document.sections.len) return error.InvalidSection;
    if (decoded.len != document.sections.len or pending.len != decoded.len) return error.SourceBindingMismatch;
    const current = document.sections[section_index];
    const target = try @import("../edit/created_table_anchor.zig").resolve(a, &current, request.target.anchor);
    const nested = current.paragraphs[target].parent_node != null;
    const deleting_cell_equation = if (comptime Author == DeleteAuthor) nested and request.kind == .equation and request.grouped_leaf == null else false;
    const deleting_cell_chart = if (comptime Author == DeleteAuthor) nested and request.kind == .chart and request.grouped_leaf == null else false;
    const deleting_cell_picture = if (comptime Author == DeleteAuthor) nested and request.kind == .picture and request.grouped_leaf == null else false;
    const deleting_cell_object = deleting_cell_equation or deleting_cell_chart or deleting_cell_picture;
    if (nested and !deleting_cell_object and !@hasDecl(Author, "checkCellSource")) return error.UnsupportedChartHost;
    const expected = try @import("../edit/plain_text_content.zig").textBytes(a, current.paragraphs[target]);
    defer a.free(expected);
    if (!std.mem.eql(u8, expected, request.expected_text_utf16le)) return error.SourceBindingMismatch;
    // Reuse the source protection authority, including retained locked owners.
    var protection = try @import("../edit/text_source_protection.zig").read(a, decoded, version, section_index, current);
    defer protection.deinit(a);
    if (target >= protection.protected_paragraphs.len) return error.SourceBindingMismatch;
    if (protection.protected_paragraphs[target]) return error.UnsupportedChartProtectedHost;
    const deleting = Author == DeleteAuthor;
    const edits_anchor = if (deleting) request.grouped_leaf == null else true;
    const id = if (deleting) 0 else try @import("../edit/equation_create_ids.zig").plan(a, decoded, document, pending);
    // Serialize paragraphs only. Pending tables are intentionally still semantic
    // values, and form/picture/cell resource intents stay with their existing owner.
    const emitted = try @import("../edit/structure_section_writer.zig").writeWithDeletions(a, decoded[section_index], current, version, resources.paragraphs.char_shapes, limits.max_bytes, true);
    defer a.free(emitted);
    var old_tree = try @import("../edit/source_tree.zig").parse(a, decoded[section_index], version, .{});
    defer old_tree.deinit(a);
    var emitted_tree = try @import("../edit/source_tree.zig").parse(a, emitted, version, .{});
    defer emitted_tree.deinit(a);
    if (deleting_cell_object) {
        // The structural splice must start on the same physical cell as capture.
        const unsupported = if (deleting_cell_picture) error.UnsupportedPictureDeletionOwner else if (deleting_cell_chart) error.UnsupportedChartDeletionOwner else error.UnsupportedEquationDeletionOwner;
        if (protection.mode != .strict or !try @import("../edit/created_table_rebind.zig").inBody(a, &pending[section_index], &current) or !std.mem.eql(u8, decoded[section_index], emitted)) return unsupported;
        for (backgrounds.entries) |entry| if (entry.edit.section == section_index) return unsupported;
    }
    if (comptime @hasDecl(Author, "checkCellSource")) {
        if (nested) {
            if (protection.mode != .strict) return error.UnsupportedChartProtectedHost;
            try Author.checkCellSource(a, old_tree, emitted_tree, current, target, section_index, pending[section_index], backgrounds, resources, limits.max_cells, version);
        }
    }
    var projected = try @import("../model_projection.zig").fromDecodedSections(a, version, &.{emitted});
    defer projected.deinit(a);
    var first = try mapping.fromNativeWriter(a, old_tree, emitted_tree, current, projected.sections[0]);
    defer first.deinit(a);
    var normalized = try mapping.section(a, current, projected.sections[0], first);
    defer normalized.deinit(a);
    // A field can span paragraphs. Reject every containing field rather than
    // assigning new semantics to lock bits or field-label object insertion.
    const spans = try @import("../edit/local_field_spans.zig").collectReadableBound(a, emitted, version, normalized);
    defer a.free(spans);
    for (spans) |span| {
        if (target < span.begin.paragraph or target > span.end.paragraph) continue;
        const unit = request.target.anchor.unit;
        const end = if (deleting) try std.math.add(u32, unit, 8) else unit;
        if ((target != span.begin.paragraph or end >= span.begin.unit) and (target != span.end.paragraph or unit <= span.end.unit)) return error.UnsupportedChartFieldHost;
    }
    var physical_request = request;
    physical_request.target.anchor.host = .{ .original_node = try normalized.paragraphs[target].originalNode() };
    if (deleting) {
        physical_request.control = try first.get(@intCast(request.control));
        if (request.grouped_leaf) |node|
            physical_request.grouped_leaf = try first.get(@intCast(node));
    }
    var changed = try Author.write(a, emitted, version, normalized, target, physical_request, id, ordinal, resources.paragraphs.char_shapes, limits.max_bytes);
    defer changed.deinit(a);
    var final_projection = try @import("../model_projection.zig").fromDecodedSections(a, version, &.{changed.raw});
    defer final_projection.deinit(a);
    const host = normalized.paragraphs[target];
    const parts = try @import("../body/paragraph_children.zig").collect(emitted_tree, try host.originalNode());
    const unit = request.target.anchor.unit;
    const drafts = @import("../edit/created_table_host_draft.zig");
    if (edits_anchor) {
        var selected = if (deleting) blk: {
            const raw_text = emitted_tree.nodes[parts.text_node orelse return error.SourceBindingMismatch].record.framing.payload;
            const at = try std.math.mul(usize, unit, 2);
            if (at > raw_text.len or raw_text.len - at < 16) return error.SourceBindingMismatch;
            break :blk try drafts.removeExtended(a, host, unit, parts.metadata.ranges, resources.paragraphs.char_shapes, limits.max_bytes, raw_text[at..][0..16].*);
        } else try drafts.prepareObject(a, host, unit, parts.metadata.ranges, resources.paragraphs.char_shapes, limits.max_bytes, @import("../body/control_rules.zig").drawing_id);
        defer selected.deinit(a);
        std.mem.swap(model.Paragraph, &normalized.paragraphs[target], &selected);
    }
    const removal: ?mapping.ParagraphRange = if (deleting) blk: {
        if (request.kind != .textbox and request.kind != .group) break :blk null;
        const drawing = @import("../edit/drawing_delete_session.zig");
        const observed: drawing.Shape = if (physical_request.grouped_leaf) |leaf| block: {
            const member = emitted_tree.nodes[leaf].parent orelse return error.SourceBindingMismatch;
            break :block .{ .component = member, .instance = 0, .body = try drawing.plainBody(emitted_tree, member, leaf) };
        } else try drawing.shape(emitted_tree, physical_request.control);
        break :blk try drawing.ownedBodyRange(normalized, emitted_tree, observed, target);
    } else null;
    var candidate = if (removal) |range|
        try mapping.sectionWithRemoval(a, normalized, final_projection.sections[0], changed.map, range)
    else
        try mapping.section(a, normalized, final_projection.sections[0], changed.map);
    errdefer candidate.deinit(a);
    var tables = try pending[section_index].clone(a, limits.max_bytes);
    errdefer tables.deinit(a);
    for (tables.entries) |*entry| {
        const index = try @import("../edit/created_table_anchor.zig").resolve(a, &current, entry.anchor);
        const mapped = if (removal) |range|
            if (index < range.first) index else if (index >= range.end) index - (range.end - range.first) else return error.UnsupportedDrawingDeletionDependentIntent
        else
            index;
        entry.anchor.host = .{ .original_node = try candidate.paragraphs[mapped].originalNode() };
        if (edits_anchor and index == target) entry.anchor.unit = try @import("../../model/protected_point_splice.zig").unit(entry.anchor.unit, unit, if (deleting) 8 else 0, if (deleting) 0 else 8);
    }
    var cells = try backgrounds.clone(a);
    errdefer cells.deinit(a);
    for (cells.entries) |*entry| if (entry.edit.section == section_index) {
        entry.edit.table_node = try changed.map.get(try first.get(entry.edit.table_node));
        entry.edit.list_node = try changed.map.get(try first.get(entry.edit.list_node));
    };
    const basis: @import("../../model/section_source_basis.zig").Basis = block: {
        const offsets = try styleOffsets(a, changed.raw, version, candidate, resources.paragraphs.styles);
        errdefer a.free(offsets);
        const owned = try a.dupe(u8, changed.raw);
        break :block .{ .bytes = owned, .style_offsets = offsets, .original_record_count = if (current.rebased_source) |old| old.original_record_count else current.source_record_count };
    };
    const owned = basis.bytes;
    if (candidate.rebased_source) |*old_basis| old_basis.deinit(a);
    candidate.rebased_source = basis;
    // Check the exact candidate through the same serializer as save. No result
    // is published on a late refusal; all other adapter intents remain owned.
    const verified = try @import("../edit/created_table_section.zig").write(a, owned, candidate, &tables, version, resources, limits);
    defer a.free(verified);
    if (nested) {
        // The cell splice itself must be exact. Unsaved tables only add records.
        const exact = try @import("../edit/created_table_section.zig").write(a, owned, candidate, &.{}, version, resources, limits);
        defer a.free(exact);
        if (!std.mem.eql(u8, owned, exact)) return error.PictureInsertionVerificationFailed;
    }
    if (!deleting) {
        try Author.verify(a, owned, version, id, ordinal, request, candidate, target, true);
        var actual = try @import("../model_projection.zig").fromDecodedSections(a, version, &.{verified});
        defer actual.deinit(a);
        try Author.verify(a, verified, version, id, ordinal, request, actual.sections[0], target, false);
    }
    return .{ .section = candidate, .tables = tables, .backgrounds = cells };
}
fn verifyChart(a: std.mem.Allocator, raw: []const u8, version: Version, id: u32, ordinal: u16, request: Request, candidate: model.Section, target: usize, check_anchor: bool) !void {
    const sites = try @import("ole_sites.zig").readKnown(a, raw, version, candidate.paragraphs);
    defer a.free(sites);
    var count: usize = 0;
    for (sites) |site| if (site.geometry.instance_id == id) {
        if (site.ordinal != ordinal or (check_anchor and (site.paragraph != target or site.current_unit != request.target.anchor.unit)) or site.geometry.width != request.box.width or site.geometry.height != request.box.height or site.ole_layout != request.ole_layout or site.attributes != 1 or site.opaque_tail_bytes != 0) return error.ChartCreationVerificationFailed;
        count += 1;
    };
    if (count != 1) return error.ChartCreationVerificationFailed;
}

fn styleOffsets(a: std.mem.Allocator, raw: []const u8, version: Version, section: model.Section, styles: usize) ![]usize {
    const offsets = try a.alloc(usize, section.paragraphs.len);
    errdefer a.free(offsets);
    const Header = @import("../body/paragraph_header.zig").Header;
    var it = @import("../record.zig").Iterator.init(raw, .{});
    var node: usize = 0;
    var index: usize = 0;
    while (try it.next()) |record| : (node += 1) {
        if (record.tag != 66) continue;
        if (index >= offsets.len) return error.SourceBindingMismatch;
        const source_node = section.paragraphs[index].source_node orelse return error.SourceBindingMismatch;
        if (@as(usize, source_node) != node) return error.SourceBindingMismatch;
        const header = try Header.parse(record.payload, version);
        if (header.style_id >= styles) return error.InvalidStyleReference;
        offsets[index] = record.offset + record.raw.len - record.payload.len + Header.style_id_offset;
        index += 1;
    }
    if (index != offsets.len) return error.SourceBindingMismatch;
    return offsets;
}

const ChartAuthor = struct {
    pub const checkCellSource = @import("../edit/image_cell_host.zig").checkSource;
    pub const validate = @import("create_request.zig").validate;
    pub const write = @import("create_section.zig").write;
    pub const verify = verifyChart;
};

const DeleteAuthor = struct {
    fn validate(_: DeleteIntent) !void {}
    fn write(a: std.mem.Allocator, raw: []const u8, version: Version, current: model.Section, index: usize, request: DeleteIntent, _: u32, _: u16, char_count: usize, limit: usize) !@import("../edit/inline_create_section.zig").Result {
        if (request.grouped_leaf) |leaf|
            return @import("../edit/group_member_delete.zig").removeGrouped(a, raw, version, request.control, leaf, switch (request.kind) {
                .picture => .picture,
                .textbox => .textbox,
                .shape => .rectangle,
                else => return error.SourceBindingMismatch,
            }, limit);
        const inline_writer = @import("../edit/inline_create_section.zig");
        var result = try inline_writer.removeDrawing(a, raw, version, current, index, request.target.anchor.unit, request.control, request.kind, char_count, limit);
        errdefer result.deinit(a);
        if (result.control_node != request.control) return error.SourceBindingMismatch;
        return result;
    }
};
