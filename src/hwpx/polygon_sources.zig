//! Current source-only polygon inventory. An arc is one through the points on its line.
const std = @import("std");
const editor = @import("editor_session.zig");
const names = @import("document_xml.zig");
const geometry = @import("polygon_geometry_values.zig");
const common = @import("shape_common_source.zig");
const hosts = @import("drawing_display_host.zig");
fn policyOf(local: []const u8) hosts.Policy {
    return .{
        .local = local,
        .kind = .polygon,
        .invalid_node = error.InvalidPolygonGeometryNode,
        .switch_host = error.UnsupportedPolygonSwitchHost,
        .missing_paragraph = error.MissingPolygonDisplayParagraph,
        .unsupported_anchor = error.UnsupportedPolygonAnchor,
    };
}

const Row = struct {
    sourceOnly: bool = true,
    node: usize,
    owner: struct { paragraph: usize, anchor_node: usize, anchor_unit: usize },
    common: common.Source,
    points: []const geometry.Point,
    /// The points that a user moves. An arc has none.
    anchors: ?[]const [3]i64,
    curved: bool,
    has_owned_content: bool,
    end_cap: ?[]const u8,
};

fn hasOwnedContent(tree: *const @import("xml_part_tree.zig").Tree, node: usize) bool {
    var child = tree.elements[node].first_child;
    while (child) |index| : (child = tree.elements[index].next_sibling) {
        const item = tree.elements[index];
        if (item.is(names.paragraph_uri, "drawText") or item.is(names.paragraph_uri, "caption"))
            return true;
    }
    return false;
}

pub fn encode(a: std.mem.Allocator, session: *const editor.Session, section_index: usize) ![]u8 {
    if (section_index >= session.sections.len) return error.InvalidSectionIndex;
    const section = &session.sections[section_index];
    const tree = &section.tree;
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    var nodes: std.ArrayList(usize) = .empty;
    for (tree.elements, 0..) |element, node| {
        // The curves of a group are read with it.
        const curve = @import("table_xml_fields.zig").plainCurve(tree, node) and (try @import("grouped_shape_context.zig").read(tree, node)) == null;
        if (!curve and !element.is(names.paragraph_uri, "polygon") and !element.is(names.paragraph_uri, "arc")) continue;
        if (nodes.items.len >= 100000) return error.LimitExceeded;
        try nodes.append(scratch, node);
    }
    if (nodes.items.len == 0) return a.dupe(u8, "[]");

    var current = try @import("display_current_paragraphs.zig").read(a, section, session.options);
    defer current.deinit(a);
    var rows: std.ArrayList(Row) = .empty;
    var remaining_points: usize = 1000000;
    var colors: @import("drawing_source_colors.zig").Colors = .{ .session = session };
    for (nodes.items) |node| {
        const policy = policyOf(@import("object_stroke_geometry.zig").elementName(tree, node, .polygon));
        const paragraph = try hosts.currentOrdinal(tree, current.paragraphs, section.first_paragraph, node, policy);
        const anchor_node = try hosts.sourceAnchor(tree, node, policy);
        const anchor_unit = try hosts.anchorUnit(scratch, tree, &current.paragraphs[paragraph - section.first_paragraph], node, policy);
        const points = try geometry.read(scratch, tree, node, @min(4096, remaining_points));
        const line = try @import("line_shape_values.zig").collect(scratch, tree, node, 4096);
        remaining_points -= points.len;
        var shared = try common.read(scratch, tree, node, .polygon);
        try colors.stroke(&shared.stroke);
        try colors.shadow(&shared.paint);
        try rows.append(scratch, .{
            .node = node,
            .owner = .{ .paragraph = paragraph, .anchor_node = anchor_node, .anchor_unit = anchor_unit },
            .common = shared,
            .points = points,
            .anchors = try geometry.anchors(scratch, tree, node, 4096),
            .curved = tree.elements[node].is(names.paragraph_uri, "curve"),
            .has_owned_content = hasOwnedContent(tree, node),
            .end_cap = line.attributes.endCap,
        });
    }
    return std.json.Stringify.valueAlloc(a, rows.items, .{});
}
