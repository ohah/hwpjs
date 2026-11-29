//! Source-bound web hyperlink parameters and address edits.
const std = @import("std");
const editor = @import("editor_session.zig");
const writer = @import("xml_source_writer.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const uri = @import("document_xml.zig").paragraph_uri;
const max_url_bytes = 4096;
pub const control_id: u32 = 627600491;

pub const Target = struct {
    begin_element: usize,
    end_element: usize,
    begin_id: u32,
    expected_url: []const u8,
};

pub fn validateUrl(url: []const u8) !void {
    return @import("../model/web_hyperlink_url.zig").validate(url, max_url_bytes);
}

fn command(a: std.mem.Allocator, url: []const u8) ![]const u8 {
    var result: std.ArrayList(u8) = .empty;
    defer result.deinit(a);
    for (url) |byte| {
        if (byte == ':') try result.append(a, '\\');
        try result.append(a, byte);
    }
    try result.appendSlice(a, ";1;0;0;");
    return result.toOwnedSlice(a);
}

const keys = [_][]const u8{ "Prop", "Command", "Path", "Category", "TargetType", "DocOpenType" };
const category = "HWPHYPERLINK_TYPE_URL";
const target_type = "HWPHYPERLINK_TARGET_BOOKMARK";
const open_type = "HWPHYPERLINK_JUMP_CURRENTTAB";

pub fn parametersXml(a: std.mem.Allocator, prefix: []const u8, url: []const u8, limit: usize) ![]u8 {
    const encode = @import("../xml/text_writer.zig").encode;
    const raw_command = try command(a, url);
    defer a.free(raw_command);
    const command_xml = try encode(a, raw_command, limit);
    defer a.free(command_xml);
    const url_xml = try encode(a, url, limit);
    defer a.free(url_xml);
    return std.fmt.allocPrint(a, "<{0s}parameters cnt=\"6\" name=\"\"><{0s}integerParam name=\"Prop\">0</{0s}integerParam>" ++
        "<{0s}stringParam name=\"Command\">{1s}</{0s}stringParam><{0s}stringParam name=\"Path\">{2s}</{0s}stringParam>" ++
        "<{0s}stringParam name=\"Category\">" ++ category ++ "</{0s}stringParam>" ++
        "<{0s}stringParam name=\"TargetType\">" ++ target_type ++ "</{0s}stringParam>" ++
        "<{0s}stringParam name=\"DocOpenType\">" ++ open_type ++ "</{0s}stringParam></{0s}parameters>", .{ prefix, command_xml, url_xml });
}

pub fn retarget(session: *editor.Session, section: usize, paragraph: usize, target: Target, url: []const u8) !bool {
    if (!session.history_delta_managed or !session.history_transaction_active) return error.HistoryProtocol2Required;
    try validateUrl(url);
    try validateUrl(target.expected_url);
    var arena = std.heap.ArenaAllocator.init(session.allocator);
    defer arena.deinit();
    const scratch = arena.allocator();
    const capture = try inspectTarget(scratch, session, section, paragraph, .{
        .begin_element = target.begin_element,
        .end_element = target.end_element,
        .begin_id = target.begin_id,
    });
    if (!std.mem.eql(u8, capture.url, target.expected_url)) return error.HyperlinkUrlMismatch;
    const a = session.allocator;
    const old = &session.sections[section];
    const tree = &old.tree;
    if (std.mem.eql(u8, url, target.expected_url)) return false;

    const next_command = try command(scratch, url);
    var changes = [_]writer.Change{
        try scalarChange(tree, capture.command_element, next_command),
        try scalarChange(tree, capture.path_element, url),
    };
    if (changes[0].start > changes[1].start) std.mem.swap(writer.Change, &changes[0], &changes[1]);
    const xml = try @import("text_sites_save.zig").writeWithChanges(a, tree, &old.sites, editor.siteOptions(session.options), old.field_dirty.items, &changes, session.options.max_xml_bytes);
    defer a.free(xml);
    var staged = try @import("field_section_rebase.zig").prepare(session, section, xml);
    errdefer staged.deinitCurrent(a);
    try session.installSectionSourceBasis(section, &staged);
    return true;
}

pub const Selector = struct {
    begin_element: usize,
    end_element: usize,
    begin_id: u32,
};

pub const Capture = struct {
    owner: usize,
    url: []const u8,
    command_element: usize,
    path_element: usize,
};

pub fn inspectTarget(scratch: std.mem.Allocator, session: *const editor.Session, section: usize, paragraph: usize, target: Selector) !Capture {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    const old = &session.sections[section];
    try old.validateSourceBasis();
    if (@import("created_table_host_splice.zig").hasPending(session) or
        !@import("named_field_rename.zig").supportsFlatSection(session, section, old))
        return error.UnsupportedHyperlinkSection;
    const a = session.allocator;
    const tree = &old.tree;
    const ordinal = try old.sourceParagraph(paragraph);
    const owner = try @import("paragraph_site_owner.zig").resolve(tree, &old.sites, old.locations, ordinal);
    const root = tree.elements[owner].parent orelse return error.InvalidHyperlinkTarget;
    if (tree.elements[root].parent != null or !tree.elements[root].is(@import("document_xml.zig").section_uri, "sec"))
        return error.InvalidHyperlinkTarget;
    var lease = try @import("source_field_analysis.zig").leaseForExterior(session);
    defer lease.deinit(a);
    const report = &lease.source.report;
    const begin = for (report.markers) |marker| {
        if (marker.section_ordinal == section and marker.element_index == target.begin_element and marker.begin != null)
            break marker;
    } else return error.InvalidHyperlinkTarget;
    const metadata = begin.begin.?;
    const end = report.markers[begin.matched_marker_index orelse return error.InvalidHyperlinkTarget];
    if (!std.mem.eql(u8, metadata.type_raw orelse "", "HYPERLINK") or metadata.id != target.begin_id or
        end.section_ordinal != section or end.element_index != target.end_element)
        return error.InvalidHyperlinkTarget;
    const frames = try @import("xml_tree_selection.zig").build(a, tree, .{ .mode = .selected }, 4096);
    defer a.free(frames);
    const ownership = @import("field_marker_ownership.zig");
    if (try ownership.paragraph(tree, frames, target.begin_element) != owner or
        try ownership.paragraph(tree, frames, target.end_element) != owner)
        return error.InvalidHyperlinkTarget;

    const params = try Parameters.read(scratch, tree, target.begin_element);
    const url = params.values[2].items;
    try validateUrl(url);
    if (!std.mem.eql(u8, params.values[1].items, try command(scratch, url))) return error.UnsupportedHyperlinkParameters;
    return .{ .owner = owner, .url = url, .command_element = params.nodes[1].?, .path_element = params.nodes[2].? };
}

fn scalarChange(tree: *const Tree, index: usize, value: []const u8) !writer.Change {
    const node = tree.elements[index];
    const end = node.end_tag orelse return error.UnsupportedHyperlinkParameters;
    return .{ .start = node.start_tag.end, .end = end.start, .text = value };
}

const Parameters = struct {
    allocator: std.mem.Allocator,
    nodes: [keys.len]?usize = @splat(null),
    values: [keys.len]std.ArrayList(u8) = @splat(.empty),

    fn read(a: std.mem.Allocator, tree: *const Tree, begin: usize) !Parameters {
        var self: Parameters = .{ .allocator = a };
        const list = tree.elements[begin].first_child orelse return error.UnsupportedHyperlinkParameters;
        if (!tree.elements[list].is(uri, "parameters") or tree.elements[list].next_sibling != null)
            return error.UnsupportedHyperlinkParameters;
        const count = (try tree.attributeValue(a, list, "", "cnt")) orelse return error.UnsupportedHyperlinkParameters;
        if (!std.mem.eql(u8, try count.toUtf8(a, 8), "6")) return error.UnsupportedHyperlinkParameters;
        var child = tree.elements[list].first_child;
        while (child) |index| : (child = tree.elements[index].next_sibling) {
            const node = tree.elements[index];
            const attr = (try tree.attributeValue(a, index, "", "name")) orelse return error.UnsupportedHyperlinkParameters;
            const name = try attr.toUtf8(a, 64);
            const slot = for (keys, 0..) |key, i| {
                if (std.mem.eql(u8, name, key)) break i;
            } else return error.UnsupportedHyperlinkParameters;
            if (self.nodes[slot] != null or !node.is(uri, if (slot == 0) "integerParam" else "stringParam") or node.first_child != null)
                return error.UnsupportedHyperlinkParameters;
            const end = node.end_tag orelse return error.UnsupportedHyperlinkParameters;
            // Retarget rewrites scalar text only; refuse comments, CDATA and PI.
            if (std.mem.indexOfScalar(u8, tree.source[node.start_tag.end..end.start], '<') != null)
                return error.UnsupportedHyperlinkParameters;
            self.nodes[slot] = index;
        }
        for (self.nodes) |node| if (node == null) return error.UnsupportedHyperlinkParameters;
        try tree.visitContent(a, .{ .context = &self, .on_content = content });
        for ([_]usize{ 0, 3, 4, 5 }, [_][]const u8{ "0", category, target_type, open_type }) |index, expected| {
            if (!std.mem.eql(u8, self.values[index].items, expected)) return error.UnsupportedHyperlinkParameters;
        }
        return self;
    }

    fn content(raw: *anyopaque, event: Tree.ContentEvent) anyerror!void {
        const self: *Parameters = @ptrCast(@alignCast(raw));
        for (self.nodes, 0..) |node, i| {
            if (node != event.parent_index) continue;
            const limit = 2 * max_url_bytes + 16;
            const text = try event.value.toUtf8(self.allocator, limit -| self.values[i].items.len);
            try self.values[i].appendSlice(self.allocator, text);
            return;
        }
    }
};
