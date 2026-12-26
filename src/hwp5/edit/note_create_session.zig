//! Prepare a note edit, or a new drawing, header, footer or memo, on owned
//! section data before one history publication.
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
    /// Order number of the first new paragraph.
    paragraph: ?usize = null,
    place: ?@import("../../model/field_removal.zig").Place = null,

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
const controls = @import("control_create_records.zig");
pub const ControlRequest = struct {
    section: usize,
    anchor: anchor.Anchor,
    value: @import("../../model/control_insertion.zig").Values,
    /// Order number of the new paragraph, written after publication.
    placed: ?*?usize = null,
};
/// A memo, a header or a footer goes by a paragraph of its own, a link by a place in its text.
pub const FieldRemoval = struct {
    section: usize,
    anchor: anchor.Anchor,
    kind: @import("../../model/field_removal.zig").Kind,
    /// Written with the place where the field began, after publication.
    place: ?*?@import("../../model/field_removal.zig").Place = null,
};
const field_remove = @import("field_remove_section.zig");
/// A table, a drawing or an equation with everything in it, ready for this document.
pub const Object = struct { marker: [16]u8, records: []const u8, count: u32 };
const Edit = union(enum) { insert: Request, control: ControlRequest, object: Object, remove, unwrap: field_remove.Found };

pub fn prepareObject(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, req: DeleteRequest, object: Object, resources: records.Resources, limits: records.Limits) !Prepared {
    return prepareEdit(a, decoded, document, pending, backgrounds, version, req, .{ .object = object }, resources, limits);
}

pub fn prepareFieldRemoval(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, req: FieldRemoval, resources: records.Resources, limits: records.Limits) !Prepared {
    if (req.section >= document.sections.len or decoded.len != document.sections.len) return error.InvalidSection;
    const current = document.sections[req.section];
    const paragraph = try anchor.resolve(a, &current, req.anchor);
    const found = try field_remove.find(a, decoded[req.section], version, current, req.kind, paragraph, req.anchor.unit);
    var result = try prepareEdit(a, decoded, document, pending, backgrounds, version, .{ .section = req.section, .anchor = .{ .host = try anchor.identity(current.paragraphs[found.host]), .unit = found.begin.unit } }, .{ .unwrap = found }, resources, limits);
    result.place = .{ .section = req.section, .paragraph = found.host, .unit = found.begin.unit };
    return result;
}

pub fn prepareControl(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, req: ControlRequest, resources: records.Resources, limits: records.Limits) !Prepared {
    return prepareEdit(a, decoded, document, pending, backgrounds, version, .{ .section = req.section, .anchor = req.anchor }, .{ .control = req }, resources, limits);
}

/// The new drawing stands above every drawing that is already in the document.
pub fn nextOrder(decoded: []const []u8) !i32 {
    const common = @import("../body/object_common.zig");
    var next: i32 = 0;
    for (decoded) |raw| {
        var it = @import("../record.zig").Iterator.init(raw, .{});
        while (try it.next()) |record| {
            if (record.tag != 71) continue;
            const header = @import("../body/control_header.zig").Header.parse(record.payload) catch continue;
            if (!common.supports(header.id)) continue;
            const order = (common.parseControl(header) catch continue).z_order;
            if (order >= next) next = order +| 1;
        }
    }
    return next;
}

pub fn prepare(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, req: Request, resources: records.Resources, limits: records.Limits) !Prepared {
    return prepareEdit(a, decoded, document, pending, backgrounds, version, .{ .section = req.section, .anchor = req.anchor }, .{ .insert = req }, resources, limits);
}

pub fn prepareDelete(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, req: DeleteRequest, resources: records.Resources, limits: records.Limits) !Prepared {
    return prepareEdit(a, decoded, document, pending, backgrounds, version, req, .remove, resources, limits);
}

fn prepareEdit(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, pending: []const Tables, backgrounds: Backgrounds, version: Version, req: DeleteRequest, edit: Edit, resources: records.Resources, limits: records.Limits) !Prepared {
    if (req.section >= document.sections.len) return error.InvalidSection;
    if (decoded.len != document.sections.len or pending.len != decoded.len) return error.SourceBindingMismatch;
    if (edit != .control and edit != .object and edit != .unwrap and note.Profile.of(version) == null)
        return if (edit == .insert) error.UnsupportedNoteCreationProfile else error.UnsupportedNoteDeletionProfile;
    if (edit == .control) if (edit.control.value.resources) |v| {
        if (v.paragraph >= resources.paragraphs.para_shapes or v.character >= resources.paragraphs.char_shapes or v.style >= resources.paragraphs.styles)
            return error.InvalidControlInsertResources;
    };
    if (edit == .insert) {
        const v = edit.insert;
        if (v.paragraph_shape >= resources.paragraphs.para_shapes or v.character_shape >= resources.paragraphs.char_shapes or v.style >= resources.paragraphs.styles)
            return error.InvalidNoteResources;
    }
    var current = document.sections[req.section];
    const raw = decoded[req.section];
    const selected = try anchor.resolve(a, &current, req.anchor);
    const new_value = if (edit == .control) edit.control.value else null;
    // A memo is a field, which text in a table cell takes like any other.
    const click = if (new_value) |value| value.fieldText() else null;
    const field = edit == .unwrap or click != null or (new_value != null and new_value.?.memo != null);
    // Columns change a definition that is already there, and a caption goes into an object. Neither
    // changes the text.
    const columns = if (new_value) |value| value.columns else null;
    const caption = if (new_value) |value| value.caption else null;
    const page_area_pages = if (new_value) |value| value.page_area_pages else null;
    const same_text = columns != null or caption != null or page_area_pages != null;
    // What stands in a text line may stand in a table cell. The writers prove that the host is one.
    const in_line = edit == .insert or edit == .object or edit == .remove or caption != null or
        (new_value != null and (new_value.?.bookmark != null or new_value.?.dutmal != null or new_value.?.overlap != null or (new_value.?.box != null and new_value.?.box.?.in_line)));
    // A field around no text brings a text of its own, which becomes text of the paragraph first.
    var guided: ?model.Section = null;
    defer if (guided) |*value| value.deinit(a);
    var guide_units: u32 = 0;
    if (click) |value| if (value.length == 0) {
        guide_units = @intCast(std.unicode.calcUtf16LeLen(value.text) catch return error.InvalidControlInsertRequest);
        guided = try @import("../../model/clone.zig").section(a, current);
        const text = @import("plain_text.zig");
        const splice: text.Splice = .{
            .section = req.section,
            .paragraph = selected,
            .start_unit = req.anchor.unit,
            .end_unit = req.anchor.unit,
            .utf8 = value.text,
        };
        // A section with named fields checks where they begin and end. Calculations need no such check.
        if (try @import("source_policy.zig").hasNamedFields(raw))
            try @import("field_splice.zig").apply(a, raw, version, &guided.?, splice, resources.paragraphs.char_shapes)
        else
            try text.applyFieldTransaction(a, raw, version, &guided.?.paragraphs[selected], splice, resources.paragraphs.char_shapes);
        current = guided.?;
    };
    // Units of the text that the new field goes around.
    const around: ?u32 = if (click) |value| @max(value.length, guide_units) else if (new_value) |value| (if (value.memo) |memo| memo.length else null) else null;
    if (!field and !in_line and current.paragraphs[selected].parent_node != null) return error.UnsupportedInlineHost;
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
    if (edit == .control and edit.control.value.memo != null) {
        // Other fields may hold a memo or stand in one. A field that is cut shows up in the draft.
        const last = std.math.add(u32, req.anchor.unit, edit.control.value.memo.?.length) catch return error.InvalidTextPosition;
        for (spans) |span| {
            if (span.field_id != @import("memo_create_records.zig").field_id or selected < span.begin.paragraph or selected > span.end.paragraph) continue;
            const before_it = selected == span.begin.paragraph and last < span.begin.unit;
            const behind_it = selected == span.end.paragraph and req.anchor.unit > span.end.unit;
            if (!before_it and !behind_it) return error.UnsupportedNoteFieldHost;
        }
    } else if (edit != .unwrap and !same_text) for (spans) |span| {
        if (selected < span.begin.paragraph or selected > span.end.paragraph) continue;
        const unit = req.anchor.unit;
        const end = std.math.add(u32, unit, if (edit == .remove) 8 else around orelse 0) catch return error.InvalidTextPosition;
        if ((selected != span.begin.paragraph or end >= span.begin.unit) and (selected != span.end.paragraph or unit <= span.end.unit)) return error.UnsupportedNoteFieldHost;
    };
    const char_count = resources.paragraphs.char_shapes;
    const host_level = emitted_tree.nodes[try normalized.paragraphs[selected].originalNode()].record.framing.level;
    const Changed = struct { section: @import("inline_create_section.zig").Result, numbered: ?struct { kind: note.Kind, next: @import("note_create_numbering.zig").Sequence } = null, removed: ?mapping.ParagraphRange = null };
    var field_marks: ?[2][16]u8 = null;
    const changed_note: Changed = switch (edit) {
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
                .host_level = host_level,
            }, char_count, limits.max_bytes, scope);
            break :blk .{ .section = inserted.section, .numbered = .{ .kind = create.kind, .next = inserted.next } };
        },
        .control => |create| if (create.value.memo) |memo| blk: {
            const end = std.math.add(u32, req.anchor.unit, memo.length) catch return error.InvalidTextPosition;
            var identity = try @import("memo_create_records.zig").nextIdentity(decoded);
            identity.level = host_level + 1;
            var fragment = try @import("memo_create_records.zig").create(a, version, create.value, identity, limits.max_bytes);
            defer fragment.deinit();
            field_marks = .{ fragment.begin, fragment.end };
            var section = try @import("inline_create_section.zig").write(a, emitted, version, normalized, selected, req.anchor.unit, .{
                .anchor = fragment.begin,
                .records = fragment.field,
                .record_count = 1,
                .field_end = end,
                .end_marker = fragment.end,
            }, char_count, limits.max_bytes);
            errdefer section.deinit(a);
            // The list of memos follows everything in the last paragraph.
            const raw_with_list = try std.mem.concat(a, u8, &.{ section.raw, fragment.list });
            a.free(section.raw);
            section.raw = raw_with_list;
            if (section.raw.len > limits.max_bytes) return error.LimitExceeded;
            break :blk .{ .section = section };
        } else if (create.value.result_field) |value| blk: {
            const result = @import("result_field_records.zig");
            const record = try result.create(a, value, try @import("hyperlink_insert.zig").nextInstance(decoded), host_level + 1, limits.max_bytes);
            defer a.free(record);
            field_marks = .{ result.begin, result.end };
            break :blk .{ .section = try @import("inline_create_section.zig").write(a, emitted, version, normalized, selected, req.anchor.unit, .{
                .anchor = result.begin,
                .records = record,
                .record_count = 1,
                .field_end = std.math.add(u32, req.anchor.unit, around.?) catch return error.InvalidTextPosition,
                .end_marker = result.end,
            }, char_count, limits.max_bytes) };
        } else if (create.value.click_field) |value| blk: {
            const Fragment = @import("click_field_records.zig").Fragment;
            const field_records = @import("click_field_records.zig");
            const instance = try @import("hyperlink_insert.zig").nextInstance(decoded);
            var fragment = if (create.value.reference) |reference|
                try field_records.createReference(a, reference, instance, host_level + 1, limits.max_bytes)
            else
                try field_records.create(a, value, instance, host_level + 1, limits.max_bytes);
            defer fragment.deinit();
            const marks = Fragment.marks(create.value);
            field_marks = marks;
            break :blk .{ .section = try @import("inline_create_section.zig").write(a, emitted, version, normalized, selected, req.anchor.unit, .{
                .anchor = marks[0],
                .records = fragment.records,
                .record_count = fragment.count,
                .field_end = std.math.add(u32, req.anchor.unit, around.?) catch return error.InvalidTextPosition,
                .end_marker = marks[1],
            }, char_count, limits.max_bytes) };
        } else if (caption) |value| blk: {
            const owner = try normalized.paragraphs[selected].originalNode();
            break :blk .{ .section = try @import("caption_section.zig").write(a, decoded[0..req.section], version, emitted_tree, owner, req.anchor.unit, value, create.value.resources orelse return error.MissingControlInsertStyle, limits.max_bytes) };
        } else if (columns != null or page_area_pages != null) blk: {
            const written: struct { raw: []u8, control: u32 } = if (columns) |value| columns: {
                const one = try @import("column_settings_section.zig").write(a, emitted, version, emitted_tree, normalized, selected, value);
                break :columns .{ .raw = one.raw, .control = one.control };
            } else pages: {
                const one = try @import("page_area_pages_section.zig").write(a, emitted_tree, normalized, page_area_pages.?, limits.max_bytes);
                break :pages .{ .raw = one.raw, .control = one.control };
            };
            errdefer a.free(written.raw);
            var next_tree = try @import("source_tree.zig").parse(a, written.raw, version, .{});
            defer next_tree.deinit(a);
            var next = try @import("../model_projection.zig").fromDecodedSections(a, version, &.{written.raw});
            defer next.deinit(a);
            break :blk .{ .section = .{ .raw = written.raw, .map = try mapping.fromNativeWriter(a, emitted_tree, next_tree, normalized, next.sections[0]), .control_node = written.control } };
        } else blk: {
            const id = try @import("equation_create_ids.zig").plan(a, decoded, document, pending);
            var fragment = try controls.create(a, version, create.value, .{ .instance = id, .z_order = try nextOrder(decoded) }, host_level, limits.max_bytes);
            defer fragment.deinit();
            break :blk .{ .section = try @import("inline_create_section.zig").write(a, emitted, version, normalized, selected, req.anchor.unit, .{
                .anchor = fragment.anchor,
                .records = fragment.records,
                .record_count = fragment.record_count,
                .in_cell = in_line,
            }, char_count, limits.max_bytes) };
        },
        .object => |object| .{ .section = try @import("inline_create_section.zig").write(a, emitted, version, normalized, selected, req.anchor.unit, .{
            .anchor = object.marker,
            .records = object.records,
            .record_count = object.count,
            .in_cell = true,
        }, char_count, limits.max_bytes) },
        .unwrap => |found| blk: {
            const removed = try field_remove.write(a, emitted, version, normalized, found, char_count, limits.max_bytes);
            break :blk .{ .section = removed.section, .removed = removed.paragraphs };
        },
        .remove => blk: {
            const removed = try @import("note_delete_section.zig").write(a, emitted, version, normalized, selected, req.anchor.unit, char_count, limits.max_bytes, decoded[0..req.section]);
            break :blk .{ .section = removed.section, .numbered = .{ .kind = removed.kind, .next = removed.next } };
        },
    };
    var changed = changed_note.section;
    defer changed.deinit(a);
    var following: continuation.Prepared = if (changed_note.numbered) |numbered|
        try continuation.prepare(a, decoded, document.sections, req.section + 1, version, numbered.kind, numbered.next, resources.paragraphs.styles)
    else
        .{};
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
        .control => |create| if (field_marks) |marks|
            try draft_mod.wrapField(a, host, unit, unit + around.?, parts.metadata.ranges, char_count, limits.max_bytes, marks[0], marks[1])
        else if (same_text)
            try @import("../../model/clone.zig").paragraph(a, host)
        else blk: {
            const id = controls.controlId(create.value.kind);
            break :blk try draft_mod.prepareExtended(a, host, unit, parts.metadata.ranges, char_count, limits.max_bytes, @import("../body/object_anchor_write.zig").extended(@import("../body/control_rules.zig").expectedCode(id).?, id));
        },
        .object => |object| try draft_mod.prepareExtended(a, host, unit, parts.metadata.ranges, char_count, limits.max_bytes, object.marker),
        .unwrap => |found| try found.draft(a, host, parts.metadata.ranges, char_count, limits.max_bytes),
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
        .control => |create| blk: {
            // The paragraph of a text box belongs to the drawing component.
            const added = projected.paragraphs.len - normalized.paragraphs.len;
            if (added != @intFromBool(create.value.kind.text())) return error.InvalidCreatedControl;
            if (added == 0) break :blk .none;
            // A memo is the last paragraph of its section.
            if (create.value.kind == .memo) break :blk .{ .insert = .{ .first = projected.paragraphs.len - 1, .end = projected.paragraphs.len } };
            for (projected.paragraphs, 0..) |paragraph, i| {
                const parent = paragraph.parent_node orelse continue;
                if (parent == changed.control_node or (create.value.kind == .textbox and parent == changed.control_node + 1)) break :blk .{ .insert = .{ .first = i, .end = i + 1 } };
            }
            return error.InvalidCreatedControl;
        },
        .object => |object| blk: {
            // The paragraphs of its cells and boxes stand together, in the order of the records.
            const added = projected.paragraphs.len - normalized.paragraphs.len;
            if (added == 0) break :blk .none;
            for (projected.paragraphs, 0..) |paragraph, i| {
                const node = try paragraph.originalNode();
                if (node > changed.control_node and node < changed.control_node + object.count) break :blk .{ .insert = .{ .first = i, .end = i + added } };
            }
            return error.InvalidCreatedControl;
        },
        .unwrap => if (changed_note.removed) |range| .{ .remove = range } else .none,
        .remove => .{ .remove = try ownedRemoval(normalized, emitted_tree, changed.control_node) },
    };
    if (movement.first()) |first_moved| if (first_moved <= selected) return error.SourceBindingMismatch;
    var candidate = switch (movement) {
        .none => try mapping.section(a, normalized, projected, changed.map),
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
        if (old_host == selected and !same_text) {
            const splice = @import("../../model/protected_point_splice.zig").unit;
            entry.anchor.unit = try splice(entry.anchor.unit, unit, 0, guide_units);
            if (around) |units| entry.anchor.unit = try splice(entry.anchor.unit, unit + units, 0, 8);
            if (edit == .unwrap) {
                if (edit.unwrap.end) |end| entry.anchor.unit = try splice(entry.anchor.unit, end.unit, 8, 0);
                entry.anchor.unit = try splice(entry.anchor.unit, unit, 8, 0);
            } else entry.anchor.unit = try splice(entry.anchor.unit, unit, if (edit == .remove) 8 else 0, if (edit == .remove) 0 else 8);
        }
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
    return .{ .target = .{ .section = candidate, .tables = tables, .backgrounds = cells }, .following = following, .paragraph = if (movement == .insert) movement.insert.first else null };
}

const Movement = union(enum) {
    none,
    insert: mapping.ParagraphRange,
    remove: mapping.ParagraphRange,

    fn first(self: Movement) ?usize {
        return switch (self) {
            .none => null,
            .insert => |r| r.first,
            .remove => |r| r.first,
        };
    }

    fn mapParagraph(self: Movement, index: usize) !usize {
        return switch (self) {
            .none => index,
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
