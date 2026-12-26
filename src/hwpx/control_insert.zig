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
/// For a control without an id its order among those of its kind in the section stands here.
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
        .triangle, .diamond, .polygon => "polygon",
        .curve => "curve",
        .arc => "arc",
        .line => "line",
        .header => "header",
        .footer => "footer",
        .memo => "fieldBegin",
        .page_number => "pageNum",
        .new_number => "newNum",
        .page_hiding => "pageHiding",
        .caption => "caption",
        .page_border => "pageBorderFill",
        // The section keeps its definition whatever pages show an area.
        .page_area_pages, .document_info, .section_settings, .section_break, .field_texts, .recalculate, .master_page => "secPr",
        .paragraph_style, .numbering, .cell_picture, .tab_stop => "p",
        .click_field, .cross_reference => "fieldBegin",
        .result_field => "fieldBegin",
        .dutmal => "dutmal",
        .overlap => "compose",
        .bookmark => "bookmark",
        .columns => "colPr",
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
    const owners = @import("inline_object_owner.zig");
    const in_line = value.box != null and value.box.?.in_line;
    if (in_line or value.kind == .memo or value.fieldText() != null or value.kind == .document_info or value.kind == .field_texts or value.kind == .recalculate or value.kind == .master_page)
        try owners.validateText(a, &section.tree, p.template_element)
    else
        try owners.validate(a, &section.tree, p.template_element);
    // What stands in or around the text of a line may stand in a table cell.
    const in_text = switch (value.kind) {
        .memo, .click_field, .cross_reference, .result_field, .dutmal, .overlap, .field_texts, .recalculate, .master_page, .document_info, .tab_stop, .bookmark, .caption, .paragraph_style, .numbering, .cell_picture => true,
        else => in_line,
    };
    if (!in_text) {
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
    in_field: bool = false,
    fn check(raw: *anyopaque, node: usize, start: usize, end: usize) anyerror!void {
        const self: *@This() = @ptrCast(@alignCast(raw));
        if (self.in_field) return self.protection.insertionInField(self.section, node);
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
pub fn nextOrder(session: *const editor.Session) !u32 {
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
    /// The beginning mark of the field that holds the new memo.
    within: ?usize = null,

    fn write(self: Place, a: std.mem.Allocator, tree: *const @import("xml_part_tree.zig").Tree, unit: u32, fragment: []const u8) ![]u8 {
        return @import("inline_object_anchor_insert.zig").writeChecked(a, tree, self.paragraph, unit, self.witness, fragment, self.limit, self.guard, self.within);
    }
};

/// A memo may stand around whole fields or inside one, but it cannot cut one. It does not hold
/// another memo, and none holds it. The result is the smallest field around it.
fn enclosing(current: *editor.Session, target: inline_insert.Target, node: usize, end: u32) !?usize {
    const a = current.allocator;
    const section = &current.sections[target.section];
    const tree = &section.tree;
    var lease = try @import("source_field_analysis.zig").leaseForExterior(current);
    defer lease.deinit(a);
    const report = &lease.source.report;
    const policy = @import("field_label_marker_policy.zig");
    var view = try @import("display_current_paragraphs.zig").read(a, section, current.options);
    defer view.deinit(a);
    const element = tree.elements[node];
    // A field that never ends holds the rest of its text list.
    for (report.markers) |marker| {
        if (marker.section_ordinal != target.section or marker.kind != .begin or marker.matched_marker_index != null) continue;
        const rest = try @import("field_source_scope.zig").forBegin(tree, marker.element_index);
        if (element.start_tag.start < rest.end and rest.start < element.end) return error.ProtectedFieldRange;
    }
    var holder: ?usize = null;
    for (lease.source.fields) |field| {
        if (field.section != target.section or element.end <= field.content_start or field.content_end <= element.start_tag.start) continue;
        const marker = report.markers[field.begin_marker];
        // Cells and boxes in this paragraph have text of their own.
        const begins = try holds(tree, node, marker.element_index);
        const ends = try holds(tree, node, report.markers[field.end_marker].element_index);
        if (!begins and field.content_start > element.start_tag.start) continue;
        const text = if (begins or ends) try @import("memo_text_ranges.zig").read(current, target.section, view.paragraphs, marker.element_index) orelse return error.ProtectedFieldRange else null;
        const first = if (begins) text.?.start.unit else 0;
        const last = if (ends) text.?.end.unit else std.math.maxInt(usize);
        if (last <= target.unit or first >= end) continue;
        const around_it = begins and ends and target.unit <= first and last <= end;
        const inside_it = first <= target.unit and end <= last;
        if ((!around_it and !inside_it) or !policy.supported(marker, true) or policy.isMemo(marker)) return error.ProtectedFieldRange;
        // Fields are listed in the order of the text, so a later one is the inner one.
        if (!around_it) holder = marker.element_index;
    }
    return holder;
}

fn holds(tree: *const @import("xml_part_tree.zig").Tree, paragraph: usize, marker: usize) !bool {
    return try @import("paragraph_site_owner.zig").ancestor(tree, marker) == paragraph;
}

/// A memo begins and ends as a field around its text. The end goes in first
/// under a name of its own, because half a field is not a document. A click field does the same.
fn around(current: *editor.Session, target: inline_insert.Target, tree: *const @import("xml_part_tree.zig").Tree, place: Place, begin: []const u8, kind: values.Kind, length: u32, id: u32) ![]u8 {
    const a = current.allocator;
    const end_unit = std.math.add(u32, target.unit, length) catch return error.InvalidTextPosition;
    if (end_unit > try @import("text_site_edit.zig").utf16Length(target.expected_text)) return error.InvalidTextPosition;
    const create = @import("control_insert_xml.zig");
    const pair = try create.fieldPair(a, kind, id);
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

/// The definition that holds at a paragraph is the last one before its end.
fn prepareColumns(a: std.mem.Allocator, before: []const u8, current: *const editor.Session, section: usize, paragraph: usize, columns: values.Columns, options: editor.Options) !Prepared {
    const tree = &current.sections[section].tree;
    var found: ?struct { node: usize, order: u32 } = null;
    var order: u32 = 0;
    for (tree.elements, 0..) |element, node| {
        if (!element.is(uri, "colPr")) continue;
        defer order += 1;
        // Cells and boxes have definitions of their own.
        const owner = try @import("paragraph_site_owner.zig").ancestor(tree, node);
        const parent = tree.elements[owner].parent orelse continue;
        if (tree.elements[parent].parent == null and element.start_tag.start < tree.elements[paragraph].end) found = .{ .node = node, .order = order };
    }
    const definition = found orelse return error.MissingColumnDefinition;
    const element = tree.elements[definition.node];
    const fragment = try @import("control_insert_xml.zig").columns(a, columns);
    defer a.free(fragment);
    const changed = try @import("xml_source_writer.zig").write(a, tree.source, &.{.{ .start = element.start_tag.start, .end = element.end, .text = "", .serialized_xml = fragment }}, options.max_xml_bytes);
    defer a.free(changed);
    // Every line gets a new width.
    const xml = try @import("page_settings_layout_cache.zig").remove(a, changed, section, tree.item_index, options.max_xml_bytes);
    defer a.free(xml);
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = current.sections[section].entry_index, .bytes = xml }}, .{ .max_output_bytes = options.max_output_bytes });
    errdefer a.free(bytes);
    const receipt: Receipt = .{ .section = section, .kind = .columns, .object_id = definition.order, .paragraph_id = null };
    var reopened = try editor.open(a, bytes, options);
    defer reopened.deinit();
    _ = try observe(&reopened, receipt);
    return .{ .bytes = bytes, .receipt = receipt };
}

fn prepareCaption(a: std.mem.Allocator, before: []const u8, current: *const editor.Session, place: @import("caption_insert.zig").Place, value: values.Values, paragraph: u32, options: editor.Options) !Prepared {
    const written = try @import("caption_insert.zig").write(a, current, place, value.caption.?, value.resources.?, paragraph, options.max_xml_bytes);
    defer a.free(written.xml);
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = current.sections[place.section].entry_index, .bytes = written.xml }}, .{ .max_output_bytes = options.max_output_bytes });
    errdefer a.free(bytes);
    const receipt: Receipt = .{ .section = place.section, .kind = .caption, .object_id = written.order, .paragraph_id = paragraph };
    var reopened = try editor.open(a, bytes, options);
    defer reopened.deinit();
    _ = try observe(&reopened, receipt);
    return .{ .bytes = bytes, .receipt = receipt };
}

/// `target` is the internal resolver's saved physical target, not public wire.
pub fn prepare(a: std.mem.Allocator, before: []const u8, target: inline_insert.Target, request: Request, options: editor.Options) !Prepared {
    const place = (request.value.reference orelse return prepareIn(a, before, target, request, options)).paragraph orelse return prepareIn(a, before, target, request, options);
    try values.validate(request.value);
    if (before.len > options.max_input_bytes) return error.InvalidControlInsertOwner;
    const named = named: {
        var current = try editor.open(a, before, options);
        defer current.deinit();
        break :named try @import("paragraph_id.zig").give(a, before, &current, place.section, place.paragraph, options);
    };
    defer if (named.bytes) |bytes| a.free(bytes);
    var own = request;
    own.value.reference.?.paragraph = null;
    own.value.reference.?.id = named.id;
    return prepareIn(a, named.bytes orelse before, target, own, options);
}
fn prepareIn(a: std.mem.Allocator, before: []const u8, target: inline_insert.Target, request: Request, options: editor.Options) !Prepared {
    if (target.owner != null or target.physical_paragraph == null or target.section != request.target.section or before.len > options.max_input_bytes) return error.InvalidControlInsertOwner;
    try values.validate(request.value);
    var current = try editor.open(a, before, options);
    defer current.deinit();
    const node = try host(&current, target, request.value);
    if (node != target.physical_paragraph.?) return error.SourceBindingMismatch;
    const tree = &current.sections[target.section].tree;
    if (request.value.bookmark) |bookmark| if (try @import("bookmarks.zig").exists(a, &current, bookmark.name)) return error.BookmarkNameExists;
    if (request.value.page_border) |border| {
        const written = try @import("page_border.zig").write(a, before, &current, request.target.section, border, options);
        errdefer a.free(written.bytes);
        const receipt: Receipt = .{ .section = request.target.section, .kind = .page_border, .object_id = written.order, .paragraph_id = null };
        var reopened = try editor.open(a, written.bytes, options);
        defer reopened.deinit();
        _ = try observe(&reopened, receipt);
        return .{ .bytes = written.bytes, .receipt = receipt };
    }
    if (request.value.page_area_pages) |pages| {
        const bytes = try @import("page_area_pages.zig").write(a, before, &current, request.target.section, pages, options);
        errdefer a.free(bytes);
        var reopened = try editor.open(a, bytes, options);
        defer reopened.deinit();
        const receipt: Receipt = .{ .section = request.target.section, .kind = .page_area_pages, .object_id = 0, .paragraph_id = null };
        _ = try observe(&reopened, receipt);
        return .{ .bytes = bytes, .receipt = receipt };
    }
    if (request.value.paragraph_style != null or request.value.numbering != null or request.value.cell_picture != null or request.value.tab_stop != null) {
        const bytes = if (request.value.cell_picture) |image|
            try @import("cell_picture.zig").write(a, before, &current, target.section, node, image, options)
        else if (request.value.tab_stop) |stop|
            try @import("numbering_definition.zig").writeTabStop(a, before, target.section, target.paragraph, stop, options)
        else if (request.value.paragraph_style) |style|
            try @import("paragraph_style_definition.zig").write(a, before, &current, target.section, node, style, options)
        else
            try @import("numbering_definition.zig").write(a, before, &current, target.section, target.paragraph, node, request.value.numbering.?, options);
        errdefer a.free(bytes);
        var order: u32 = 0;
        for (tree.elements[0..node]) |element| order += @intFromBool(element.is(uri, "p"));
        const receipt: Receipt = .{ .section = target.section, .kind = request.value.kind, .object_id = order, .paragraph_id = null };
        var reopened = try editor.open(a, bytes, options);
        defer reopened.deinit();
        _ = try observe(&reopened, receipt);
        return .{ .bytes = bytes, .receipt = receipt };
    }
    if (request.value.document_info != null or request.value.section_settings != null or request.value.field_texts != null or request.value.master_page != null or request.value.kind == .recalculate or request.value.kind == .section_break) {
        const section = request.target.section;
        const bytes = if (request.value.document_info) |info|
            try @import("document_info.zig").write(a, before, info, options)
        else if (request.value.field_texts) |texts|
            try @import("field_text.zig").write(a, before, &current, section, texts, options)
        else if (request.value.master_page) |page|
            try @import("master_page_edit.zig").write(a, before, &current, section, page, options)
        else if (request.value.kind == .recalculate)
            try @import("formula_refresh.zig").write(a, before, &current, section, options)
        else if (request.value.section_settings) |settings|
            try @import("section_settings.zig").write(a, before, &current, section, settings, options)
        else
            try @import("section_break.zig").write(a, before, &current, section, node, options);
        errdefer a.free(bytes);
        const receipt: Receipt = .{ .section = if (request.value.kind == .section_break) section + 1 else section, .kind = request.value.kind, .object_id = 0, .paragraph_id = null };
        var reopened = try editor.open(a, bytes, options);
        defer reopened.deinit();
        _ = try observe(&reopened, receipt);
        return .{ .bytes = bytes, .receipt = receipt };
    }
    if (request.value.columns) |columns| return prepareColumns(a, before, &current, request.target.section, node, columns, options);
    try @import("source_grid_line_cache.zig").validateText(a, tree, node);
    // Text that the new field goes around. Without any it stands at the place like a drawing.
    const length: ?u32 = if (request.value.memo) |memo| memo.length else if (request.value.click_field) |field| (if (field.length == 0) null else field.length) else null;
    if (length == null and request.value.kind != .caption) {
        const exterior = try @import("field_source_outside_positions.zig").prepareAction(&current, target.section, target.paragraph, target.unit, target.unit, .splice);
        if (exterior) |positions| a.free(positions);
    }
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
    if (value.kind == .caption) return prepareCaption(a, before, &current, .{ .section = target.section, .paragraph = node, .unit = target.unit, .text = target.expected_text }, value, ids[2], options);
    if (value.box) |*box| {
        const colors = @import("source_color_profile.zig");
        const profile = try @import("document_provenance.zig").profile(&current);
        box.look.line_color = @intCast(try colors.encodeNumber(profile, .line_color, box.look.line_color));
        if (box.look.fill) |*color| color.* = @intCast(try colors.encodeNumber(profile, .win_brush_face_color, color.*));
    }
    const create = @import("control_insert_xml.zig");
    const order = if (value.kind == .memo) try nextMemo(&current) else try nextOrder(&current);
    const fragment = try create.create(a, value, .{ .object = ids[0], .instance = ids[1], .paragraph = ids[2], .z_order = order }, options.max_xml_bytes);
    defer a.free(fragment);
    var guard: GuardContext = .{ .protection = &protection, .section = target.section };
    var place: Place = .{ .paragraph = node, .witness = target.expected_text, .limit = options.max_xml_bytes, .guard = .{ .context = &guard, .check = GuardContext.check } };
    if (length) |units| {
        place.within = try enclosing(&current, target, node, std.math.add(u32, target.unit, units) catch return error.InvalidTextPosition);
        guard.in_field = place.within != null;
    }
    const changed = if (length) |units|
        try around(&current, target, tree, place, fragment, value.kind, units, ids[0])
    else
        try place.write(a, tree, target.unit, fragment);
    defer a.free(changed);
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = current.sections[target.section].entry_index, .bytes = changed }}, .{ .max_output_bytes = options.max_output_bytes });
    errdefer a.free(bytes);
    const receipt: Receipt = .{ .section = target.section, .kind = request.value.kind, .object_id = if (value.kind.counted()) try orderOf(a, value.kind, tree.source, changed, options.max_xml_bytes) else ids[0], .paragraph_id = if (request.value.kind.text()) ids[2] else null };
    var reopened = try editor.open(a, bytes, options);
    defer reopened.deinit();
    _ = try observe(&reopened, receipt);
    return .{ .bytes = bytes, .receipt = receipt };
}

fn orderOf(a: std.mem.Allocator, kind: values.Kind, before: []const u8, after: []const u8, limit: usize) !u32 {
    const at = std.mem.indexOfDiff(u8, before, after) orelse return error.InvalidControlInsertResult;
    var tree = try @import("section_tree.zig").parse(a, after, 0, 0, .{ .max_xml_bytes = limit });
    defer tree.deinit(a);
    var count: u32 = 0;
    var earlier: u32 = 0;
    for (tree.elements) |element| if (element.is(uri, elementName(kind))) {
        count += 1;
        earlier += @intFromBool(element.end <= at);
    };
    // The same control twice in a row differs only behind the second one.
    return if (count == 0) error.InvalidControlInsertResult else @min(earlier, count - 1);
}

/// Find the new control and its own paragraph in a session that holds them.
pub fn observe(session: *const editor.Session, receipt: Receipt) !Observed {
    if (receipt.section >= session.sections.len) return error.InvalidSectionIndex;
    const a = session.allocator;
    const section = &session.sections[receipt.section];
    const tree = &section.tree;
    var control: ?usize = null;
    var order: u32 = 0;
    for (tree.elements, 0..) |element, node| {
        if (!element.is(uri, elementName(receipt.kind))) continue;
        if (receipt.kind.counted()) {
            if (order == receipt.object_id) control = node;
            order += 1;
            continue;
        }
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
    if (receipt.kind == .caption) {
        // The number of the caption stands among its text.
        a.free(try session.anchorText(receipt.section, paragraph.index));
        return .{ .node = owner, .paragraph = paragraph };
    }
    // The memo of a text in a field is text in that field too.
    if (!try session.canEdit(receipt.section, paragraph.index) and
        try @import("field_label_range_target.zig").select(session, receipt.section, paragraph.index, 0, 0) == null) return error.InvalidControlInsertResult;
    return .{ .node = owner, .paragraph = paragraph };
}
