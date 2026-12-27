//! Detached package creation; only History publishes the prepared candidate.
//! Every serialization stage reopens its actual physical paragraph ownership.
const std = @import("std");
const editor = @import("editor_session.zig");
const inline_insert = @import("inline_object_insert.zig");
const profile = @import("note_create_profile.zig");
const ParagraphLines = @import("note_create_body_lines.zig").ParagraphLines;
pub const Request = struct {
    lease: @import("note_create_owner.zig").Lease,
    target: inline_insert.Target,
    kind: @import("note_bodies.zig").Kind,
    resources: profile.Resources,
    format: profile.Format,
    body: []const u8,
    body_paragraphs: bool = false,
    initial_policies: []const @import("note_create_policy.zig").Initial = &.{},
    /// Caller-owned provenance output. History writes it only after commit.
    receipt_out: ?*@import("note_create_caret.zig").Receipt = null,
};
pub const Prepared = struct {
    bytes: []u8,
    receipt: @import("note_create_caret.zig").Receipt,
    pub fn deinit(self: *Prepared, a: std.mem.Allocator) void {
        a.free(self.bytes);
        self.* = undefined;
    }
};
fn paragraph(session: *const editor.Session, target: inline_insert.Target) !usize {
    if (target.section >= session.sections.len) return error.InvalidSectionIndex;
    const section = &session.sections[target.section];
    var view = try @import("display_current_paragraphs.zig").read(session.allocator, section, session.options);
    defer view.deinit(session.allocator);
    if (target.paragraph < section.first_paragraph or target.paragraph - section.first_paragraph >= view.paragraphs.len) return error.InvalidParagraphIndex;
    const p = view.paragraphs[target.paragraph - section.first_paragraph];
    if (p.generated_id != null or p.source_ordinal == null or p.pieces != null) return error.SourceBindingMismatch;
    try @import("inline_object_owner.zig").validate(session.allocator, &section.tree, p.template_element);
    const text = try @import("object_place_text.zig").read(session, target.section, target.paragraph);
    defer session.allocator.free(text);
    if (!std.mem.eql(u8, text, target.expected_text)) return error.InlineObjectTextMismatch;
    return p.template_element;
}
const GuardContext = struct {
    protection: *@import("note_source_protection.zig").Context,
    section: usize,
    fn check(raw: *anyopaque, node: usize, start: usize, end: usize) anyerror!void {
        const self: *@This() = @ptrCast(@alignCast(raw));
        try self.protection.insertion(self.section, node, start, end);
    }
};
/// `target` is the internal resolver's saved physical target, not public wire.
/// No live session, pending-cell value or History stack is changed here.
pub fn prepare(a: std.mem.Allocator, before: []const u8, target: inline_insert.Target, request: Request, options: editor.Options) !Prepared {
    if (target.owner != null or target.physical_paragraph == null or target.section != request.target.section or before.len > options.max_input_bytes) return error.InvalidNoteCreateOwner;
    if (request.body.len > (profile.Limits{}).max_text_bytes) return error.LimitExceeded;
    var saved = try editor.open(a, before, options);
    defer saved.deinit();
    if (try paragraph(&saved, target) != target.physical_paragraph.?) return error.SourceBindingMismatch;
    var original_doc = try @import("package.zig").inspectDocument(a, before, .{});
    defer original_doc.deinit(a);
    try @import("file_transform_security.zig").validate(a, &original_doc, options.max_xml_bytes);
    const policy_bytes = try @import("note_create_policy.zig").install(a, &saved, before, request.kind, request.initial_policies);
    defer a.free(policy_bytes);
    var policy_session = try editor.open(a, policy_bytes, options);
    defer policy_session.deinit();
    // Policy initialization adds no paragraphs. Bind again; never reuse a node
    // number across a source rewrite even when the current ordinal is stable.
    _ = try paragraph(&policy_session, target);
    var plan = try @import("note_create_numbering.zig").prepare(a, &policy_session, target, request.kind);
    defer plan.deinit(a);
    const numbered = try @import("note_number_update_write.zig").package(a, &policy_session, policy_bytes, null, &.{}, plan.updates);
    defer a.free(numbered);
    var current = try editor.open(a, numbered, options);
    defer current.deinit();
    const node = try paragraph(&current, target);
    const tree = &current.sections[target.section].tree;
    try @import("source_grid_line_cache.zig").validate(a, tree, node);
    const exterior = try @import("field_source_outside_positions.zig").prepareAction(&current, target.section, target.paragraph, target.unit, target.unit, .splice);
    if (exterior) |positions| a.free(positions);
    var protection = try @import("note_source_protection.zig").Context.init(&current);
    defer protection.deinit();
    try protection.createResources(request.resources);
    var doc = try @import("package.zig").inspectDocument(a, numbered, .{});
    defer doc.deinit(a);
    var resources = try doc.inspectHeaderResources(a, .{ .resources = .{ .max_xml_bytes = options.max_xml_bytes } });
    defer resources.deinit(a);
    // IDs are issued against every physical XML/HPF part, including orphans and
    // all now-serialized pending generated cells; XML note/subList ids stay empty.
    const count = ParagraphLines.count(request.body, request.body_paragraphs);
    const ids = try inline_insert.nextPackageIds(a, &doc, count, options.max_xml_bytes, options.max_output_bytes);
    defer a.free(ids);
    const fragment = try @import("note_create_xml.zig").create(a, .{ .kind = request.kind, .paragraph_id = ids[0], .following_paragraph_ids = ids[1..], .resources = request.resources, .number = plan.number, .format = request.format, .body = request.body }, &resources, .{ .max_xml_bytes = options.max_xml_bytes });
    defer a.free(fragment);
    var guard: GuardContext = .{ .protection = &protection, .section = target.section };
    const changed = try @import("inline_object_anchor_insert.zig").writeChecked(a, tree, node, target.unit, target.expected_text, fragment, options.max_xml_bytes, .{ .context = &guard, .check = GuardContext.check }, null);
    defer a.free(changed);
    const bytes = try @import("../zip/replace_writer.zig").write(a, numbered, &.{.{ .entry_index = current.sections[target.section].entry_index, .bytes = changed }}, .{ .max_output_bytes = options.max_output_bytes });
    errdefer a.free(bytes);
    const receipt: @import("note_create_caret.zig").Receipt = .{ .section = target.section, .paragraph_id = ids[ids.len - 1], .number = plan.number, .kind = request.kind };
    var reopened = try editor.open(a, bytes, options);
    defer reopened.deinit();
    const caret = try @import("note_create_caret.zig").observe(&reopened, receipt, 0);
    try verifyBody(a, &reopened, target.section, caret.paragraph, ids, request);
    return .{ .bytes = bytes, .receipt = receipt };
}

fn verifyBody(a: std.mem.Allocator, session: *const editor.Session, section_index: usize, last_paragraph: usize, ids: []const u32, request: Request) !void {
    if (ids.len == 1) {
        const text = try @import("note_body_plain_text.zig").read(a, session, section_index, last_paragraph);
        defer a.free(text);
        if (!std.mem.eql(u8, text, request.body)) return error.InvalidNoteCreateResult;
        return;
    }
    const section = &session.sections[section_index];
    const last = std.math.sub(usize, last_paragraph, section.first_paragraph) catch return error.InvalidNoteCreateResult;
    const first = std.math.sub(usize, last, ids.len - 1) catch return error.InvalidNoteCreateResult;
    var view = try @import("display_current_paragraphs.zig").read(a, section, session.options);
    defer view.deinit(a);
    if (last >= view.paragraphs.len) return error.InvalidNoteCreateResult;
    const context = @import("note_paragraph_context.zig");
    const last_owner = (try context.read(&section.tree, view.paragraphs[last].template_element)) orelse return error.InvalidNoteCreateResult;
    const owner = try @import("note_mutation_owner.zig").read(&section.tree, last_owner.note_node);
    if (owner.direct_paragraphs != ids.len) return error.InvalidNoteCreateResult;

    var lines = ParagraphLines.init(request.body, request.body_paragraphs);
    for (view.paragraphs[first .. last + 1], ids) |*p, id| {
        const current = (try context.read(&section.tree, p.template_element)) orelse return error.InvalidNoteCreateResult;
        if (!std.meta.eql(current, last_owner)) return error.InvalidNoteCreateResult;
        if (try @import("table_xml_fields.zig").optionalUnsigned(a, &section.tree, p.template_element, "id", 64) != id) return error.InvalidNoteCreateResult;
        const expected = lines.next() orelse return error.InvalidNoteCreateResult;
        const actual = try @import("note_body_plain_text.zig").copyBody(a, &section.tree, p, expected.len);
        defer a.free(actual);
        if (!std.mem.eql(u8, actual, expected)) return error.InvalidNoteCreateResult;
    }
    if (lines.next() != null) return error.InvalidNoteCreateResult;
}
