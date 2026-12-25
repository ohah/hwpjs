//! Detached package creation of one drawing, header, footer or memo. History
//! publishes the prepared candidate; a refused request changes nothing.
const std = @import("std");
const editor = @import("editor_session.zig");
const inline_insert = @import("inline_object_insert.zig");
const values = @import("../model/control_insertion.zig");
const uri = @import("document_xml.zig").paragraph_uri;
const fields = @import("table_xml_fields.zig");

pub const Request = struct {
    lease: @import("note_create_owner.zig").Lease,
    target: inline_insert.Target,
    value: values.Values,
    /// Caller-owned provenance output. History writes it only after commit.
    receipt_out: ?*Receipt = null,
};
/// Serializer provenance, not a reusable edit permission.
pub const Receipt = struct { section: usize, kind: values.Kind, object_id: u32, paragraph_id: ?u32 };
pub const Observed = struct { node: usize, paragraph: ?Paragraph };
/// Current order number and the source element of the new paragraph.
pub const Paragraph = struct { index: usize, element: usize };
pub const Prepared = struct {
    bytes: []u8,
    receipt: Receipt,
    pub fn deinit(self: *Prepared, a: std.mem.Allocator) void {
        a.free(self.bytes);
        self.* = undefined;
    }
};

fn elementName(kind: values.Kind) []const u8 {
    return switch (kind) {
        .rectangle, .textbox => "rect",
        .ellipse => "ellipse",
        .line => "line",
        .header => "header",
        .footer => "footer",
        .memo => "fieldBegin",
    };
}

fn host(session: *const editor.Session, target: inline_insert.Target, value: values.Values) !usize {
    if (target.section >= session.sections.len) return error.InvalidSectionIndex;
    const a = session.allocator;
    const section = &session.sections[target.section];
    var view = try @import("display_current_paragraphs.zig").read(a, section, session.options);
    defer view.deinit(a);
    if (target.paragraph < section.first_paragraph or target.paragraph - section.first_paragraph >= view.paragraphs.len) return error.InvalidParagraphIndex;
    const p = view.paragraphs[target.paragraph - section.first_paragraph];
    if (p.generated_id != null or p.source_ordinal == null or p.pieces != null) return error.SourceBindingMismatch;
    try @import("inline_object_owner.zig").validate(a, &section.tree, p.template_element);
    // Only a memo or a drawing in the text line may stand in a table cell.
    if (value.kind != .memo and (value.box == null or !value.box.?.in_line)) {
        const parent = section.tree.elements[p.template_element].parent orelse return error.UnsupportedControlInsertOwner;
        if (section.tree.elements[parent].parent != null) return error.UnsupportedControlInsertOwner;
    }
    const text = try @import("object_place_text.zig").read(session, target.section, target.paragraph);
    defer a.free(text);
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

/// Memos count from one through the whole document.
fn nextMemo(session: *const editor.Session) !u32 {
    var last: u32 = 0;
    for (session.sections) |*section| for (section.tree.elements, 0..) |element, node| {
        if (!element.is(uri, "fieldBegin")) continue;
        const kind = try section.tree.attributeValue(session.allocator, node, "", "type") orelse continue;
        const name = try kind.toUtf8(session.allocator, 4096);
        defer session.allocator.free(name);
        if (!std.mem.eql(u8, name, "MEMO")) continue;
        last += 1;
        const order = fields.optionalUnsigned(session.allocator, &section.tree, node, "zorder", 4096) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => continue,
        } orelse continue;
        if (order <= std.math.maxInt(i32)) last = @max(last, order);
    };
    return last + 1;
}

/// The new drawing stands above every drawing that is already in the document.
fn nextOrder(session: *const editor.Session) !u32 {
    var next: u32 = 0;
    for (session.sections) |*section| for (section.tree.elements, 0..) |_, node| {
        const raw = try section.tree.attributeValue(session.allocator, node, "", "zOrder") orelse continue;
        const text = try raw.toUtf8(session.allocator, 4096);
        defer session.allocator.free(text);
        const order = std.fmt.parseInt(i32, std.mem.trim(u8, text, " \t\r\n"), 10) catch continue;
        if (order >= next) next = @as(u32, @intCast(order)) + 1;
    };
    return @min(next, std.math.maxInt(i32));
}

const Place = struct {
    paragraph: usize,
    witness: []const u8,
    limit: usize,
    guard: @import("inline_object_anchor_insert.zig").Guard,

    fn write(self: Place, a: std.mem.Allocator, tree: *const @import("xml_part_tree.zig").Tree, unit: u32, fragment: []const u8) ![]u8 {
        return @import("inline_object_anchor_insert.zig").writeChecked(a, tree, self.paragraph, unit, self.witness, fragment, self.limit, self.guard);
    }
};

/// A memo begins and ends as a field around its text. The end goes in first
/// under a name of its own, because half a field is not a document.
fn around(current: *editor.Session, target: inline_insert.Target, tree: *const @import("xml_part_tree.zig").Tree, place: Place, begin: []const u8, memo: values.Memo, id: u32) ![]u8 {
    const a = current.allocator;
    const end_unit = std.math.add(u32, target.unit, memo.length) catch return error.InvalidTextPosition;
    if (end_unit > try @import("text_site_edit.zig").utf16Length(target.expected_text)) return error.InvalidTextPosition;
    const exterior = try @import("field_source_outside_positions.zig").prepareAction(current, target.section, target.paragraph, end_unit, end_unit, .splice);
    if (exterior) |positions| a.free(positions);
    const create = @import("control_insert_xml.zig");
    const pair = try create.memoEnd(a, id);
    defer pair.deinit(a);
    if (std.mem.indexOf(u8, tree.source, pair.name) != null) return error.InvalidControlInsertIdentity;
    const ended = try place.write(a, tree, end_unit, pair.placeholder);
    defer a.free(ended);
    var next = try @import("section_tree.zig").parse(a, ended, 0, 0, .{ .max_xml_bytes = place.limit });
    defer next.deinit(a);
    const begun = try place.write(a, &next, target.unit, begin);
    defer a.free(begun);
    const at = std.mem.indexOf(u8, begun, pair.placeholder) orelse return error.InvalidControlInsertResult;
    const result = try std.mem.concat(a, u8, &.{ begun[0..at], pair.end, begun[at + pair.placeholder.len ..] });
    errdefer a.free(result);
    if (std.mem.indexOf(u8, result, pair.name) != null) return error.InvalidControlInsertResult;
    return result;
}

/// `target` is the internal resolver's saved physical target, not public wire.
pub fn prepare(a: std.mem.Allocator, before: []const u8, target: inline_insert.Target, request: Request, options: editor.Options) !Prepared {
    if (target.owner != null or target.physical_paragraph == null or target.section != request.target.section or before.len > options.max_input_bytes) return error.InvalidControlInsertOwner;
    try values.validate(request.value);
    var current = try editor.open(a, before, options);
    defer current.deinit();
    const node = try host(&current, target, request.value);
    if (node != target.physical_paragraph.?) return error.SourceBindingMismatch;
    const tree = &current.sections[target.section].tree;
    try @import("source_grid_line_cache.zig").validate(a, tree, node);
    const exterior = try @import("field_source_outside_positions.zig").prepareAction(&current, target.section, target.paragraph, target.unit, target.unit, .splice);
    if (exterior) |positions| a.free(positions);
    var protection = try @import("note_source_protection.zig").Context.init(&current);
    defer protection.deinit();
    var value = request.value;
    if (value.kind.text()) {
        const header = if (current.original_header) |*tree_value| tree_value else return error.MissingControlInsertStyle;
        const resources = value.resources orelse try @import("control_style_resources.zig").read(a, header, value.kind);
        try protection.createResources(.{ .paragraph = resources.paragraph, .character = resources.character, .style = resources.style });
        value.resources = resources;
    }
    var doc = try @import("package.zig").inspectDocument(a, before, .{});
    defer doc.deinit(a);
    try @import("file_transform_security.zig").validate(a, &doc, options.max_xml_bytes);
    const ids = try inline_insert.nextPackageIds(a, &doc, 3, options.max_xml_bytes, options.max_output_bytes);
    defer a.free(ids);
    const create = @import("control_insert_xml.zig");
    const order = if (value.kind == .memo) try nextMemo(&current) else try nextOrder(&current);
    const fragment = try create.create(a, value, .{ .object = ids[0], .instance = ids[1], .paragraph = ids[2], .z_order = order }, options.max_xml_bytes);
    defer a.free(fragment);
    var guard: GuardContext = .{ .protection = &protection, .section = target.section };
    const place: Place = .{ .paragraph = node, .witness = target.expected_text, .limit = options.max_xml_bytes, .guard = .{ .context = &guard, .check = GuardContext.check } };
    const changed = if (value.memo) |memo|
        try around(&current, target, tree, place, fragment, memo, ids[0])
    else
        try place.write(a, tree, target.unit, fragment);
    defer a.free(changed);
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = current.sections[target.section].entry_index, .bytes = changed }}, .{ .max_output_bytes = options.max_output_bytes });
    errdefer a.free(bytes);
    const receipt: Receipt = .{ .section = target.section, .kind = request.value.kind, .object_id = ids[0], .paragraph_id = if (request.value.kind.text()) ids[2] else null };
    var reopened = try editor.open(a, bytes, options);
    defer reopened.deinit();
    _ = try observe(&reopened, receipt);
    return .{ .bytes = bytes, .receipt = receipt };
}

/// Find the new control and its own paragraph in a session that holds them.
pub fn observe(session: *const editor.Session, receipt: Receipt) !Observed {
    if (receipt.section >= session.sections.len) return error.InvalidSectionIndex;
    const a = session.allocator;
    const section = &session.sections[receipt.section];
    const tree = &section.tree;
    var control: ?usize = null;
    for (tree.elements, 0..) |element, node| {
        if (!element.is(uri, elementName(receipt.kind))) continue;
        const id = fields.optionalUnsigned(a, tree, node, "id", 4096) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => continue,
        };
        if (id != receipt.object_id) continue;
        if (control != null) return error.InvalidControlInsertResult;
        control = node;
    }
    const owner = control orelse return error.InvalidControlInsertResult;
    const id = receipt.paragraph_id orelse return .{ .node = owner, .paragraph = null };
    var view = try @import("display_current_paragraphs.zig").read(a, section, session.options);
    defer view.deinit(a);
    var selected: ?Paragraph = null;
    for (view.paragraphs, 0..) |p, index| {
        const node = p.template_element;
        if (!tree.elements[node].is(uri, "p")) continue;
        if ((try fields.optionalUnsigned(a, tree, node, "id", 4096)) != id) continue;
        if (selected != null or p.generated_id != null or p.source_ordinal == null or p.pieces != null) return error.InvalidControlInsertResult;
        if (tree.elements[node].start_tag.start < tree.elements[owner].start_tag.start or tree.elements[node].end > tree.elements[owner].end) return error.InvalidControlInsertResult;
        selected = .{ .index = try std.math.add(usize, section.first_paragraph, index), .element = node };
    }
    const paragraph = selected orelse return error.InvalidControlInsertResult;
    if (!try session.canEdit(receipt.section, paragraph.index)) return error.InvalidControlInsertResult;
    return .{ .node = owner, .paragraph = paragraph };
}
