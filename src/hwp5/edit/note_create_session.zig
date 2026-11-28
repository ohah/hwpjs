//! Prepare a note edit on owned section data before one history publication.
const std = @import("std");
const model = @import("../../model/document.zig");
const note = @import("../body/note_control.zig");
const anchor = @import("created_table_anchor.zig");
const mapping = @import("equation_create_map.zig");
const shared = @import("equation_create_session.zig");
const records = @import("created_table_records.zig");
const Tables = @import("created_table_values.zig").Values;
const Backgrounds = @import("cell_background_values.zig").Values;
const Version = @import("../version.zig").Version;

pub const Request = struct {
    section: usize,
    anchor: anchor.Anchor,
    kind: note.Kind,
    body: []const u8,
    paragraph_shape: u16,
    character_shape: u32,
    style: u8,
};

pub fn prepare(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, req: Request, resources: records.Resources, limits: records.Limits) !shared.Prepared {
    if (req.section >= document.sections.len) return error.InvalidSection;
    if (decoded.len != document.sections.len or pending.len != decoded.len) return error.SourceBindingMismatch;
    if (decoded.len != 1 or version.raw != 0x05010001) return error.UnsupportedNoteCreationProfile;
    if (req.paragraph_shape >= resources.paragraphs.para_shapes or req.character_shape >= resources.paragraphs.char_shapes or req.style >= resources.paragraphs.styles)
        return error.InvalidNoteResources;
    const current = document.sections[req.section];
    const raw = decoded[req.section];
    const selected = try anchor.resolve(a, &current, req.anchor);
    if (current.paragraphs[selected].parent_node != null) return error.UnsupportedInlineHost;
    var protection = try @import("text_source_protection.zig").read(a, decoded, version, req.section, current);
    defer protection.deinit(a);
    if (selected >= protection.protected_paragraphs.len or protection.protected_paragraphs[selected]) return error.UnsupportedNoteProtectedHost;
    const id = try @import("equation_create_ids.zig").plan(a, decoded, document, pending);
    const emitted = try @import("structure_section_writer.zig").writeWithDeletions(a, raw, current, version, resources.paragraphs.char_shapes, limits.max_bytes, true);
    defer a.free(emitted);
    var old_tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer old_tree.deinit(a);
    var emitted_tree = try @import("source_tree.zig").parse(a, emitted, version, .{});
    defer emitted_tree.deinit(a);
    var projection = try @import("../model_projection.zig").fromDecodedSections(a, version, &.{emitted});
    defer projection.deinit(a);
    var first = try mapping.fromNativeWriter(a, old_tree, emitted_tree, current, projection.sections[0]);
    defer first.deinit(a);
    var normalized = try mapping.section(a, current, projection.sections[0], first);
    defer normalized.deinit(a);
    const spans = try @import("local_field_spans.zig").collectReadableBound(a, emitted, version, normalized);
    defer a.free(spans);
    for (spans) |span| {
        if (selected < span.begin.paragraph or selected > span.end.paragraph) continue;
        const unit = req.anchor.unit;
        if ((selected != span.begin.paragraph or unit >= span.begin.unit) and (selected != span.end.paragraph or unit <= span.end.unit)) return error.UnsupportedNoteFieldHost;
    }
    var numbered = try @import("note_create_section.zig").writeNumbered(a, emitted, version, normalized, selected, req.anchor.unit, .{
        .kind = req.kind,
        .body = req.body,
        .number = 1,
        .instance_id = id,
        .paragraph_shape = req.paragraph_shape,
        .character_shape = req.character_shape,
        .style = req.style,
    }, resources.paragraphs.char_shapes, limits.max_bytes);
    defer numbered.section.deinit(a);
    const changed = numbered.section;
    var result = try @import("../model_projection.zig").fromDecodedSections(a, version, &.{changed.raw});
    defer result.deinit(a);
    const projected = result.sections[0];
    var inserted: ?usize = null;
    for (projected.paragraphs, 0..) |paragraph, index| {
        if (paragraph.parent_node != changed.control_node) continue;
        if (inserted != null) return error.InvalidCreatedNote;
        inserted = index;
    }
    const index = inserted orelse return error.InvalidCreatedNote;
    if (index <= selected) return error.SourceBindingMismatch;

    const parts = try @import("../body/paragraph_children.zig").collect(emitted_tree, try normalized.paragraphs[selected].originalNode());
    const note_id = switch (req.kind) {
        .footnote => @import("../body/control_rules.zig").id("fn  "),
        .endnote => @import("../body/control_rules.zig").id("en  "),
    };
    var draft = try @import("created_table_host_draft.zig").prepareExtended(a, normalized.paragraphs[selected], req.anchor.unit, parts.metadata.ranges, resources.paragraphs.char_shapes, limits.max_bytes, @import("../body/object_anchor_write.zig").extended(17, note_id));
    defer draft.deinit(a);
    std.mem.swap(model.Paragraph, &normalized.paragraphs[selected], &draft);
    var candidate = try mapping.sectionWithInsertion(a, normalized, projected, changed.map, index);
    errdefer candidate.deinit(a);
    var tables = try pending[req.section].clone(a, limits.max_bytes);
    errdefer tables.deinit(a);
    for (tables.entries) |*entry| {
        const host = try anchor.resolve(a, &current, entry.anchor);
        const mapped = host + @intFromBool(host >= index);
        entry.anchor.host = .{ .original_node = try candidate.paragraphs[mapped].originalNode() };
        if (host == selected) entry.anchor.unit = try @import("../../model/protected_point_splice.zig").unit(entry.anchor.unit, req.anchor.unit, 0, 8);
    }
    var cells = try backgrounds.clone(a);
    errdefer cells.deinit(a);
    for (cells.entries) |*entry| if (entry.edit.section == req.section) {
        entry.edit.table_node = try changed.map.get(try first.get(entry.edit.table_node));
        entry.edit.list_node = try changed.map.get(try first.get(entry.edit.list_node));
    };
    const offsets = try shared.styleOffsets(a, changed.raw, version, candidate, resources.paragraphs.styles);
    const owned = a.dupe(u8, changed.raw) catch |err| {
        a.free(offsets);
        return err;
    };
    if (candidate.rebased_source) |*old| old.deinit(a);
    candidate.rebased_source = .{
        .bytes = owned,
        .style_offsets = offsets,
        .original_record_count = if (current.rebased_source) |basis| basis.original_record_count else current.source_record_count,
    };
    const verified = try @import("created_table_section.zig").write(a, owned, candidate, &tables, version, resources, limits);
    defer a.free(verified);
    return .{ .section = candidate, .tables = tables, .backgrounds = cells };
}
