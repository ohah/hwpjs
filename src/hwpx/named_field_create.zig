//! Stage a source-bound CLICK_HERE pair through the same section rebase as rename.
const std = @import("std");
const editor = @import("editor_session.zig");
const rename = @import("named_field_rename.zig");
const projection = @import("paragraph_text_positions.zig");
const uri = @import("document_xml.zig").paragraph_uri;
pub const max_name_bytes = rename.max_name_bytes;
pub const max_parameter_bytes = 4096;

pub const Parameters = struct {
    direction: []const u8 = "",
    memo: []const u8 = "",
};

pub fn apply(session: *editor.Session, section: usize, paragraph: usize, start: u32, end: u32, expected: []const u8, name: []const u8, parameters: Parameters) !bool {
    return applyField(session, section, paragraph, start, end, expected, .{ .named = .{ .name = name, .parameters = parameters } });
}

pub const Definition = union(enum) {
    named: struct { name: []const u8, parameters: Parameters },
    hyperlink: []const u8,
};

pub fn applyField(session: *editor.Session, section: usize, paragraph: usize, start: u32, end: u32, expected: []const u8, definition: Definition) !bool {
    if (!session.history_delta_managed or !session.history_transaction_active) return error.HistoryProtocol2Required;
    if (expected.len > session.options.max_text_bytes) return error.LimitExceeded;
    switch (definition) {
        .named => |named| {
            if (std.mem.trim(u8, named.name, " \t\r\n").len == 0) return error.InvalidNamedFieldName;
            if (named.name.len > max_name_bytes or named.parameters.direction.len > max_parameter_bytes or
                named.parameters.memo.len > max_parameter_bytes) return error.LimitExceeded;
        },
        .hyperlink => |url| {
            if (start == end) return error.InvalidTextPosition;
            try @import("hyperlink_edit.zig").validateUrl(url);
        },
    }
    const selection = try inspectSelection(session, section, paragraph, start, end);
    const a = session.allocator;
    const old = &session.sections[section];
    const tree = &old.tree;
    const text = old.sites.items[selection.site_index].text;
    const first = selection.first;
    const last = selection.last;
    if (!std.mem.eql(u8, expected, selection.label)) return error.NamedFieldValueMismatch;
    const fields = @import("named_fields.zig");
    const id = switch (definition) {
        .named => |named| try fields.creationId(session, named.name),
        .hyperlink => try fields.nextLinkId(session),
    };
    const own_run = if (definition == .hyperlink) try linkRun(session, tree, tree.elements[selection.element].parent.?) else null;
    defer if (own_run) |run| run.deinit(a);
    const replacement = try serialize(a, selection.qname, id, definition, text[0..first], selection.label, text[last..], own_run, session.options.max_xml_bytes);
    defer a.free(replacement);
    const xml = try @import("text_sites_save.zig").writeReplacingSite(a, tree, &old.sites, editor.siteOptions(session.options), old.field_dirty.items, selection.site_index, replacement, session.options.max_xml_bytes);
    defer a.free(xml);
    var staged = try @import("field_section_rebase.zig").prepare(session, section, xml);
    errdefer staged.deinitCurrent(a);
    try validateStagedField(session, section, paragraph, start, end, id, &staged);
    try session.installSectionSourceBasis(section, &staged);
    return true;
}

/// Start tags for the text of a link and for what comes after it.
const LinkRun = struct {
    value: []const u8,
    after: []const u8,
    fn deinit(self: LinkRun, a: std.mem.Allocator) void {
        a.free(self.value);
    }
};

/// Hancom keeps the text of a link in a run of its own. The link style then
/// does not reach the marks around it.
fn linkRun(session: *editor.Session, tree: *const @import("xml_part_tree.zig").Tree, run: usize) !LinkRun {
    const a = session.allocator;
    const tag = tree.elements[run].start_tag;
    const after = tree.source[tag.start..tag.end];
    const attribute = try tree.attributeValue(a, run, "", "charPrIDRef") orelse return .{ .value = try a.dupe(u8, after), .after = after };
    const raw = try attribute.toUtf8(a, 4096);
    defer a.free(raw);
    const source_id = try @import("xml_values.zig").unsigned32(raw);
    var batch: @import("formatting_batch_context.zig").Context = .{};
    const owned = session.formatting_batch == null;
    if (owned) try session.beginFormattingBatch(&batch);
    defer if (owned) session.endFormattingBatch(&batch);
    const id = try @import("character_property_session.zig").resolveInsertedResource(session, source_id, @import("../model/web_hyperlink_style.zig").patch);
    return .{ .value = try @import("character_style_tag.zig").write(a, tree, run, id, session.options.max_xml_bytes), .after = after };
}

pub const Selection = struct {
    owner: usize,
    element: usize,
    site_index: usize,
    first: usize,
    last: usize,
    label: []const u8,
    qname: []const u8,
};

pub fn inspectSelection(session: *const editor.Session, section: usize, paragraph: usize, start: u32, end: u32) !Selection {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    if (end < start) return error.InvalidTextPosition;
    const old = &session.sections[section];
    try old.validateSourceBasis();
    if (@import("created_table_host_splice.zig").hasPending(session) or
        !rename.supportsFlatSection(session, section, old))
        return error.UnsupportedNamedFieldCreateSection;

    const a = session.allocator;
    const tree = &old.tree;
    const ordinal = try old.sourceParagraph(paragraph);
    const owner = try @import("paragraph_site_owner.zig").resolve(tree, &old.sites, old.locations, ordinal);
    if (!@import("source_table_grid_owner_path.zig").holdsField(tree, owner)) return error.UnsupportedNamedFieldCreateOwner;
    // A formula paragraph shows its result, so its positions can differ from the source.
    if (try @import("formula_source_query.zig").paragraphHasFormula(a, tree, owner)) return error.UnsupportedNamedFieldCreateSection;
    const segments = if (try @import("field_source_outside_positions.zig").prepare(session, section, paragraph, start, end)) |exterior|
        exterior
    else
        try @import("source_field_paragraph_positions.zig").build(session, section, paragraph);
    defer a.free(segments);
    try projection.validateRange(segments, start, end);
    try projection.validateBoundary(&old.sites, segments, start);
    try projection.validateBoundary(&old.sites, segments, end);

    const segment = try selectSite(old, segments, start, end);
    const site = old.sites.items[segment.index];
    const node = tree.elements[site.element_index];
    const run = node.parent orelse return error.UnsupportedNamedFieldCreateOwner;
    if (!tree.elements[run].is(uri, "run") or tree.elements[run].parent != owner)
        return error.UnsupportedNamedFieldCreateOwner;
    try old.sites.validateTextOwnership(segment.index);
    var tag = try @import("xml_part_attributes.zig").parseStartTag(a, tree, site.element_index);
    defer tag.deinit(a);
    // Splitting attributed or mixed text could duplicate opaque semantics.
    if (tag.attributes.len != 0 or (node.end_tag != null and
        (site.start != node.start_tag.end or site.end != node.end_tag.?.start)))
        return error.UnsupportedNamedFieldCreateSite;

    const bytePosition = @import("text_site_edit.zig").bytePosition;
    const first = try bytePosition(site.text, @intCast(start - segment.start_unit));
    const last = try bytePosition(site.text, @intCast(end - segment.start_unit));
    return .{ .owner = owner, .element = site.element_index, .site_index = segment.index, .first = first, .last = last, .label = site.text[first..last], .qname = tag.name.raw };
}

fn validateStagedField(session: *const editor.Session, section: usize, paragraph: usize, start: u32, end: u32, id: u32, staged: *const editor.Section) !void {
    const a = session.allocator;
    const sections = try a.dupe(editor.Section, session.sections);
    defer a.free(sections);
    sections[section] = staged.*;
    var proxy = session.*;
    proxy.sections = sections;
    proxy.source_fields = null;
    var lease = try @import("source_field_analysis.zig").leaseForExterior(&proxy);
    defer lease.deinit(a);
    const report = &lease.source.report;
    const marker = for (report.markers) |marker| {
        if (marker.section_ordinal == section and marker.begin != null and marker.begin.?.id == id) break marker;
    } else return error.SourceBindingMismatch;
    const frames = try @import("xml_tree_selection.zig").build(a, &staged.tree, .{ .mode = .selected }, 4096);
    defer a.free(frames);
    const prepared = try @import("field_label_session.zig").prepareLinked(
        &proxy,
        section,
        paragraph,
        marker.element_index,
        report,
        lease.source.fields,
        frames,
    );
    defer prepared.deinit(a);
    const span = @import("field_text_positions.zig").project(prepared.field, section, prepared.segments) orelse
        return error.SourceBindingMismatch;
    if (span.start_unit != start or span.end_unit != end) return error.SourceBindingMismatch;
}

fn selectSite(section: *const editor.Section, segments: []const projection.Segment, start: u32, end: u32) !projection.Segment {
    var candidate: ?projection.Segment = null;
    for (segments) |segment| {
        if (segment.kind != .text or start < segment.start_unit or end > segment.end_unit) continue;
        const site = section.sites.items[segment.index];
        const node = section.tree.elements[site.element_index];
        if (site.anchor_boundary or site.missing_text or !node.is(uri, "t") or node.first_child != null) continue;
        // A boundary with more than one eligible source site has ambiguous affinity.
        if (candidate != null) return error.UnsupportedNamedFieldCreateSite;
        candidate = segment;
    }
    return candidate orelse error.UnsupportedNamedFieldCreateSite;
}

fn serialize(a: std.mem.Allocator, qname: []const u8, id: u32, definition: Definition, before: []const u8, value: []const u8, after: []const u8, own_run: ?LinkRun, limit: usize) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    const kind, const name, const editable, const field_id = switch (definition) {
        .named => |named| .{ "CLICK_HERE", named.name, @as(u8, 1), click_here_control_id },
        .hyperlink => .{ "HYPERLINK", "", @as(u8, 0), @import("hyperlink_edit.zig").control_id },
    };
    const attr = try @import("../xml/attribute_writer.zig").encode(scratch, name, limit);
    const encode = @import("../xml/text_writer.zig").encode;
    const left = try encode(scratch, before, limit);
    const body = try encode(scratch, value, limit);
    const right = try encode(scratch, after, limit);
    // The t has no local namespace declaration, so its prefix (or default)
    // remains bound to the paragraph namespace at the sibling ctrl markers.
    const prefix = qname[0 .. qname.len - 1];
    const left_node = if (left.len == 0) "" else try textNode(scratch, qname, left);
    const right_node = if (right.len == 0) "" else try textNode(scratch, qname, right);
    const text_node = try textNode(scratch, qname, body);
    const body_node = if (own_run) |run| try std.fmt.allocPrint(scratch, "</{0s}run>{1s}{2s}</{0s}run>{3s}", .{ prefix, run.value, text_node, run.after }) else text_node;
    const parameter_xml = switch (definition) {
        .named => |named| try serializeParameters(scratch, prefix, named.parameters, limit),
        .hyperlink => |url| try @import("hyperlink_edit.zig").parametersXml(scratch, prefix, url, limit),
    };
    return std.fmt.allocPrint(a, "{s}<{s}ctrl><{s}fieldBegin id=\"{d}\" type=\"{s}\" name=\"{s}\" editable=\"{d}\" dirty=\"{d}\" zorder=\"-1\" fieldid=\"{d}\">{s}</{s}fieldBegin></{s}ctrl>{s}<{s}ctrl><{s}fieldEnd beginIDRef=\"{d}\" fieldid=\"{d}\"/></{s}ctrl>{s}", .{ left_node, prefix, prefix, id, kind, attr, editable, @intFromBool(value.len != 0), field_id, parameter_xml, prefix, prefix, body_node, prefix, prefix, id, field_id, prefix, right_node });
}

fn serializeParameters(a: std.mem.Allocator, prefix: []const u8, parameters: Parameters, limit: usize) ![]u8 {
    // KS X 6101 10.7.3.1 and 10.7.3.2.1. Count the unescaped command
    // payload on the UTF-16 axis, including the separator after each value.
    const command = try commandValue(a, parameters);
    const encode = @import("../xml/text_writer.zig").encode;
    const command_xml = try encode(a, command, limit);
    const direction_xml = try encode(a, parameters.direction, limit);
    const memo_xml = try encode(a, parameters.memo, limit);
    return std.fmt.allocPrint(a, "<{0s}parameters cnt=\"4\" name=\"\">" ++
        "<{0s}integerParam name=\"Prop\">9</{0s}integerParam>" ++
        "<{0s}stringParam name=\"Command\" xml:space=\"preserve\">{1s}</{0s}stringParam>" ++
        "<{0s}stringParam name=\"Direction\">{2s}</{0s}stringParam>" ++
        "<{0s}stringParam name=\"HelpState\">{3s}</{0s}stringParam></{0s}parameters>", .{ prefix, command_xml, direction_xml, memo_xml });
}

/// Shared CLICK_HERE command spelling for creation and property edits.
/// Owns the returned UTF-8 value, before XML escaping.
pub fn commandValue(a: std.mem.Allocator, parameters: Parameters) ![]u8 {
    const units = @import("text_site_edit.zig").utf16Length;
    const payload = try std.fmt.allocPrint(a, "Direction:wstring:{d}:{s} HelpState:wstring:{d}:{s} ", .{
        try units(parameters.direction), parameters.direction, try units(parameters.memo), parameters.memo,
    });
    defer a.free(payload);
    return std.fmt.allocPrint(a, "Clickhere:set:{d}:{s} ", .{ try units(payload), payload });
}

// KS X 6101 10.7.3.1 CLICK_HERE example uses the same fieldid as %clk.
const click_here_control_id: u32 = 0x25636c6b;

fn textNode(a: std.mem.Allocator, qname: []const u8, value: []const u8) ![]u8 {
    return std.fmt.allocPrint(a, "<{s}>{s}</{s}>", .{ qname, value, qname });
}
