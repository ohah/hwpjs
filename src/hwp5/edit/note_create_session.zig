//! Prepare a note edit on owned section data before one history publication.
const std = @import("std");
const model = @import("../../model/document.zig");
const note = @import("../body/note_control.zig");
const anchor = @import("created_table_anchor.zig");
const mapping = @import("equation_create_map.zig");
const shared = @import("equation_create_session.zig");
const continuation = @import("note_continuation.zig");

pub const Prepared = struct {
    target: shared.Prepared,
    following: continuation.Prepared,

    pub fn deinit(self: *Prepared, a: std.mem.Allocator) void {
        self.target.deinit(a);
        self.following.deinit(a);
    }

    pub fn publish(self: *Prepared, document: *model.Document, tables: []Tables, backgrounds: *Backgrounds, section: usize) void {
        std.mem.swap(model.Section, &document.sections[section], &self.target.section);
        std.mem.swap(Tables, &tables[section], &self.target.tables);
        std.mem.swap(Backgrounds, backgrounds, &self.target.backgrounds);
        self.following.publish(document.sections[section + 1 ..]);
    }
};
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

pub const DeleteRequest = struct { section: usize, anchor: anchor.Anchor };
const Edit = union(enum) { insert: Request, remove };

pub fn prepare(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, req: Request, resources: records.Resources, limits: records.Limits) !Prepared {
    return prepareEdit(a, decoded, document, pending, backgrounds, version, .{ .section = req.section, .anchor = req.anchor }, .{ .insert = req }, resources, limits);
}

pub fn prepareDelete(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, req: DeleteRequest, resources: records.Resources, limits: records.Limits) !Prepared {
    return prepareEdit(a, decoded, document, pending, backgrounds, version, req, .remove, resources, limits);
}

fn prepareEdit(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, req: DeleteRequest, edit: Edit, resources: records.Resources, limits: records.Limits) !Prepared {
    if (req.section >= document.sections.len) return error.InvalidSection;
    if (decoded.len != document.sections.len or pending.len != decoded.len) return error.SourceBindingMismatch;
    if (version.raw != 0x05010001)
        return if (edit == .insert) error.UnsupportedNoteCreationProfile else error.UnsupportedNoteDeletionProfile;
    if (edit == .insert) {
        const v = edit.insert;
        if (v.paragraph_shape >= resources.paragraphs.para_shapes or v.character_shape >= resources.paragraphs.char_shapes or v.style >= resources.paragraphs.styles)
            return error.InvalidNoteResources;
    }
    const current = document.sections[req.section];
    const raw = decoded[req.section];
    const selected = try anchor.resolve(a, &current, req.anchor);
    if (current.paragraphs[selected].parent_node != null) return error.UnsupportedInlineHost;
    var protection = try @import("text_source_protection.zig").read(a, decoded, version, req.section, current);
    defer protection.deinit(a);
    if (selected >= protection.protected_paragraphs.len or protection.protected_paragraphs[selected]) return error.UnsupportedNoteProtectedHost;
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
        const end = if (edit == .remove) std.math.add(u32, unit, 8) catch return error.InvalidTextPosition else unit;
        if ((selected != span.begin.paragraph or end >= span.begin.unit) and (selected != span.end.paragraph or unit <= span.end.unit)) return error.UnsupportedNoteFieldHost;
    }
    const char_count = resources.paragraphs.char_shapes;
    const changed_note: @import("note_delete_section.zig").Numbered = switch (edit) {
        .insert => |create| blk: {
            const scope = try continuation.scopeAt(a, decoded[0..req.section], emitted, version, create.kind);
            const inserted = try @import("note_create_section.zig").writeNumbered(a, emitted, version, normalized, selected, req.anchor.unit, .{
                .kind = create.kind,
                .body = create.body,
                .number = 1,
                .instance_id = try @import("equation_create_ids.zig").plan(a, decoded, document, pending),
                .paragraph_shape = create.paragraph_shape,
                .character_shape = create.character_shape,
                .style = create.style,
            }, char_count, limits.max_bytes, scope);
            break :blk .{ .section = inserted.section, .kind = create.kind, .next = inserted.next };
        },
        .remove => try @import("note_delete_section.zig").write(a, emitted, version, normalized, selected, req.anchor.unit, char_count, limits.max_bytes, decoded[0..req.section]),
    };
    var changed = changed_note.section;
    defer changed.deinit(a);
    var following = try continuation.prepare(a, decoded, document.sections, req.section + 1, version, changed_note.kind, changed_note.next, resources.paragraphs.styles);
    errdefer following.deinit(a);
    var result = try @import("../model_projection.zig").fromDecodedSections(a, version, &.{changed.raw});
    defer result.deinit(a);
    const projected = result.sections[0];
    const parts = try @import("../body/paragraph_children.zig").collect(emitted_tree, try normalized.paragraphs[selected].originalNode());
    const draft_mod = @import("created_table_host_draft.zig");
    const unit = req.anchor.unit;
    const host = normalized.paragraphs[selected];
    var draft = switch (edit) {
        .insert => |create| blk: {
            const rules = @import("../body/control_rules.zig");
            const id = if (create.kind == .footnote) rules.id("fn  ") else rules.id("en  ");
            break :blk try draft_mod.prepareExtended(a, host, unit, parts.metadata.ranges, char_count, limits.max_bytes, @import("../body/object_anchor_write.zig").extended(17, id));
        },
        .remove => blk: {
            const raw_text = emitted_tree.nodes[parts.text_node orelse return error.MissingNoteAnchor].record.framing.payload;
            const at = std.math.mul(usize, unit, 2) catch return error.InvalidTextPosition;
            if (at > raw_text.len or raw_text.len - at < 16) return error.MissingNoteAnchor;
            break :blk try draft_mod.removeExtended(a, host, unit, parts.metadata.ranges, char_count, limits.max_bytes, raw_text[at..][0..16].*);
        },
    };
    defer draft.deinit(a);
    std.mem.swap(model.Paragraph, &normalized.paragraphs[selected], &draft);
    const movement: Movement = switch (edit) {
        .insert => blk: {
            var inserted: ?mapping.ParagraphRange = null;
            for (projected.paragraphs, 0..) |paragraph, i| {
                if (paragraph.parent_node != changed.control_node) continue;
                if (inserted) |*range| {
                    if (range.end != i) return error.InvalidCreatedNote;
                    range.end += 1;
                } else inserted = .{ .first = i, .end = i + 1 };
            }
            break :blk .{ .insert = inserted orelse return error.InvalidCreatedNote };
        },
        .remove => .{ .remove = try ownedRemoval(normalized, emitted_tree, changed.control_node) },
    };
    if (movement.first() <= selected) return error.SourceBindingMismatch;
    var candidate = switch (movement) {
        .insert => |index| try mapping.sectionWithInsertion(a, normalized, projected, changed.map, index),
        .remove => |removed| try mapping.sectionWithRemoval(a, normalized, projected, changed.map, removed),
    };
    errdefer candidate.deinit(a);
    var tables = try pending[req.section].clone(a, limits.max_bytes);
    errdefer tables.deinit(a);
    for (tables.entries) |*entry| {
        const old_host = try anchor.resolve(a, &current, entry.anchor);
        const mapped = try movement.mapParagraph(old_host);
        entry.anchor.host = .{ .original_node = try candidate.paragraphs[mapped].originalNode() };
        if (old_host == selected) entry.anchor.unit = try @import("../../model/protected_point_splice.zig").unit(entry.anchor.unit, unit, if (edit == .remove) 8 else 0, if (edit == .insert) 8 else 0);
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
    return .{ .target = .{ .section = candidate, .tables = tables, .backgrounds = cells }, .following = following };
}

const Movement = union(enum) {
    insert: mapping.ParagraphRange,
    remove: mapping.ParagraphRange,

    fn first(self: Movement) usize {
        return switch (self) {
            .insert => |r| r.first,
            .remove => |r| r.first,
        };
    }

    fn mapParagraph(self: Movement, index: usize) !usize {
        return switch (self) {
            .insert => |r| if (index < r.first) index else index + r.end - r.first,
            .remove => |r| if (index < r.first) index else if (index >= r.end) index - (r.end - r.first) else error.UnsupportedNoteDeletionBody,
        };
    }
};

fn ownedRemoval(section: model.Section, tree: @import("../body/tree.zig").Tree, control: usize) !mapping.ParagraphRange {
    const end = tree.nodes[control].subtree_end;
    var range: ?mapping.ParagraphRange = null;
    for (section.paragraphs, 0..) |paragraph, index| {
        const physical = try paragraph.originalNode();
        if (physical <= control or physical >= end) continue;
        if (paragraph.parent_node == null or paragraph.parent_node.? != control) return error.UnsupportedNoteDeletionBody;
        if (range) |*r| {
            if (r.end != index) return error.SourceBindingMismatch;
            r.end += 1;
        } else range = .{ .first = index, .end = index + 1 };
    }
    return range orelse error.UnsupportedNoteDeletionBody;
}
