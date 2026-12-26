//! Rectangle text display source, bound to the current owning paragraph.
const std = @import("std");
const editor = @import("editor_session.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const xml = @import("../xml/root.zig");
const doc = @import("document_xml.zig");
const fields = @import("table_xml_fields.zig");
const gaps = @import("element_whitespace_gaps.zig");
pub const Rendering = @import("rectangle_rendering_source.zig").Rendering;
pub const Snapshot = struct {
    drawing_node: usize,
    paragraph: usize,
    anchor_unit: usize,
    geometry: @import("picture_geometry_values.zig").Values,
    position: @import("picture_position_values.zig").Values,
    flow: @import("picture_flow_values.zig").Values,
    transform_identity: ?bool,
    rendering: Rendering,
    rectangle: @import("picture_rectangle_values.zig").Values,
    rendering_corners: ?@import("picture_rendering_corners.zig").Corners,
    rectangle_ratio: ?u32 = null,
    rectangle_ratio_invalid: bool = false,
    stroke: ?@import("line_stroke_values.zig").Values,
    stroke_error: ?[]const u8,
    paint: @import("drawing_paint_values.zig").Values,
    text: @import("drawing_text_values.zig").Values,
    caption: ?@import("table_caption_values.zig").Values,
    group_context: ?@import("grouped_shape_context.zig").Context = null,
    plain_unlinked_group_text: bool = false,
    size_protected: bool = false,

    pub fn jsonStringify(self: Snapshot, writer: anytype) !void {
        try writer.beginObject();
        inline for (@import("../reflection.zig").fields(Snapshot)) |field| {
            // Older readers do not know these. The other flags are always there.
            if (comptime std.mem.eql(u8, field.name, "plain_unlinked_group_text") or std.mem.eql(u8, field.name, "size_protected")) {
                if (@field(self, field.name)) {
                    try writer.objectField(field.name);
                    try writer.write(true);
                }
            } else {
                try writer.objectField(field.name);
                try writer.write(@field(self, field.name));
            }
        }
        try writer.endObject();
    }
};

pub fn read(a: std.mem.Allocator, session: *const editor.Session, section_index: usize, node: usize) !Snapshot {
    if (section_index >= session.sections.len) return error.InvalidSectionIndex;
    const section = &session.sections[section_index];
    const host = try @import("rectangle_display_host.zig").read(a, session, section_index, node);
    var value = try readWithHost(a, &section.tree, node, host);
    var colors: @import("drawing_source_colors.zig").Colors = .{ .session = session };
    try colors.stroke(&value.stroke);
    try colors.shadow(&value.paint);
    return value;
}

/// The caller supplies a host resolved from this same request and section.
pub fn readWithHost(a: std.mem.Allocator, tree: *const @import("xml_part_tree.zig").Tree, node: usize, host: @import("rectangle_display_host.zig").Host) !Snapshot {
    const group = try @import("grouped_shape_context.zig").read(tree, node);
    const rendering_source = try @import("rectangle_rendering_source.zig").read(a, tree, node);
    const text = (try @import("drawing_text_values.zig").read(a, tree, node)) orelse return error.MissingDrawingText;
    const caption = try @import("table_caption_values.zig").readRectangle(a, tree, node);
    const plain_group_text = if (group) |context| proved: {
        if (context.depth != 2 or caption != null) break :proved false;
        break :proved plainUnlinkedGroupText(a, tree, node, context.root_anchor, text) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => false,
        };
    } else false;
    return .{
        .drawing_node = node,
        .paragraph = host.paragraph,
        .anchor_unit = host.anchor_unit,
        .group_context = group,
        .geometry = rendering_source.geometry,
        .position = rendering_source.position,
        .flow = rendering_source.flow,
        .transform_identity = rendering_source.transform_identity,
        .rendering = rendering_source.rendering,
        .rectangle = rendering_source.rectangle,
        .rendering_corners = rendering_source.rendering_corners,
        .rectangle_ratio = rendering_source.rectangle_ratio,
        .rectangle_ratio_invalid = rendering_source.rectangle_ratio_invalid,
        .stroke = rendering_source.stroke,
        .stroke_error = rendering_source.stroke_error,
        .paint = rendering_source.paint,
        .text = text,
        .caption = caption,
        .plain_unlinked_group_text = plain_group_text,
        .size_protected = (try @import("object_geometry_owner.zig").protection(a, tree, node)).size,
    };
}

// This is a source text certificate only. Group placement, coverage and
// current rendered glyph bounds are checked in the output scene.
pub fn plainUnlinkedGroupText(a: std.mem.Allocator, tree: *const Tree, drawing: usize, root: usize, text: @import("drawing_text_values.zig").Values) !bool {
    if (!tree.elements[drawing].is(doc.paragraph_uri, "rect")) return false;
    const root_run = tree.elements[root].parent orelse return false;
    const root_paragraph = tree.elements[root_run].parent orelse return false;
    const section = tree.elements[root_paragraph].parent orelse return false;
    if (tree.elements[section].parent != null or !tree.elements[section].is(doc.section_uri, "sec")) return false;
    const list = text.list_node orelse return false;
    try @import("drawing_delete.zig").validateUnlinkedDrawingText(a, tree, text.node);

    if (!try exactAttributes(a, tree, text.node, &.{ "lastWidth", "name", "editable" })) return false;
    if (!try rawValue(a, tree, text.node, "name", "")) return false;
    if (!try exactAttributes(a, tree, list, &.{
        "id",                "textDirection", "lineWrap",   "vertAlign",  "linkListIDRef",
        "linkListNextIDRef", "textWidth",     "textHeight", "hasTextRef", "hasNumRef",
    })) return false;
    for ([_][]const u8{ "linkListIDRef", "linkListNextIDRef", "hasTextRef", "hasNumRef", "textWidth", "textHeight" }) |key| {
        if (!try rawValue(a, tree, list, key, "0")) return false;
    }

    const margin = tree.elements[list].next_sibling orelse return false;
    if (tree.elements[text.node].first_child != list or
        !tree.elements[margin].is(doc.paragraph_uri, "textMargin") or
        tree.elements[margin].next_sibling != null or !gaps.empty(tree, margin) or
        !try exactAttributes(a, tree, margin, &.{ "left", "right", "top", "bottom" })) return false;
    const paragraph = tree.elements[list].first_child orelse return false;
    if (tree.elements[paragraph].next_sibling != null or
        !try exactAttributes(a, tree, paragraph, &.{ "id", "paraPrIDRef", "styleIDRef", "pageBreak", "columnBreak", "merged" })) return false;
    for ([_][]const u8{ "pageBreak", "columnBreak", "merged" }) |key| {
        if (!try rawValue(a, tree, paragraph, key, "0")) return false;
    }
    const run = tree.elements[paragraph].first_child orelse return false;
    if (!tree.elements[run].is(doc.paragraph_uri, "run") or !try exactAttributes(a, tree, run, &.{"charPrIDRef"})) return false;
    if (tree.elements[run].next_sibling) |cache| {
        if (!tree.elements[cache].is(doc.paragraph_uri, "linesegarray") or
            tree.elements[cache].next_sibling != null or
            !try exactAttributes(a, tree, cache, &.{})) return false;
        const line = tree.elements[cache].first_child orelse return false;
        if (tree.elements[line].next_sibling != null or
            !try exactAttributes(a, tree, line, &.{
                "textpos", "vertpos", "vertsize", "textheight", "baseline", "spacing", "horzpos", "horzsize", "flags",
            })) return false;
    }
    const leaf = tree.elements[run].first_child orelse return false;
    const item = tree.elements[leaf];
    if (item.next_sibling != null or !try exactAttributes(a, tree, leaf, &.{})) return false;
    const end = item.end_tag orelse return false;
    const raw = tree.source[item.start_tag.end..end.start];
    return raw.len != 0 and std.mem.findScalar(u8, raw, '<') == null;
}

fn rawValue(a: std.mem.Allocator, tree: *const Tree, node: usize, key: []const u8, value: []const u8) !bool {
    const attr = (try tree.attributeValue(a, node, "", key)) orelse return false;
    const decoded = attr.borrowedNormalizedUtf8() orelse return false;
    return std.mem.eql(u8, decoded, value);
}

fn exactAttributes(a: std.mem.Allocator, tree: *const Tree, node: usize, allowed: []const []const u8) !bool {
    var tag = try @import("xml_part_attributes.zig").parseStartTag(a, tree, node);
    defer tag.deinit(a);
    var seen: u32 = 0;
    for (tag.attributes) |attr| {
        if (try xml.namespaces.isDeclaration(attr.name)) continue;
        const name = try xml.qname.parse(attr.name);
        if (name.prefix != null) return false;
        const slot = for (allowed, 0..) |field, i| {
            if (name.local.equals(field, false)) break i;
        } else return false;
        const bit = @as(u32, 1) << @as(u5, @intCast(slot));
        if (seen & bit != 0) return false;
        seen |= bit;
    }
    return @popCount(seen) == allowed.len;
}

test "HWPX drawing text snapshot grouped rectangles preserve absence and root anchor" {
    const a = std.testing.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/shapecontainer-2.hwpx", a, .limited(4_000_000));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    for ([_]usize{ 94, 122 }) |node| {
        const value = try read(a, &session, 0, node);
        try std.testing.expectEqual(@as(usize, 1), value.paragraph);
        try std.testing.expectEqual(@as(usize, 0), value.anchor_unit);
        try std.testing.expectEqual(@as(usize, 31), value.group_context.?.root_anchor);
        try std.testing.expectEqual(@as(usize, 2), value.group_context.?.depth);
        try std.testing.expect(value.geometry.width == null and value.geometry.height == null);
    }
    _ = try session.spliceAnchored(0, 1, 0, 0, "앞😀");
    for ([_]usize{ 94, 122 }) |node| try std.testing.expectEqual(@as(usize, 3), (try read(a, &session, 0, node)).anchor_unit);
}

test "HWPX drawing text snapshot certifies the contained nested rectangle text only" {
    const a = std.testing.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/shapecontainer-2.hwpx", a, .limited(4_000_000));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    const original = &session.sections[0].tree;
    const host = try @import("rectangle_display_host.zig").read(a, &session, 0, 94);
    const picture = original.elements[61];
    const second = original.elements[122];
    const picture_xml = original.source[picture.start_tag.start..picture.end];
    const from = "<hc:scaMatrix e1=\"1.296935\"";
    try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, picture_xml, from));
    const adjusted = try std.mem.replaceOwned(u8, a, picture_xml, from, "<hc:scaMatrix e1=\"1.296934\"");
    defer a.free(adjusted);
    const contained = try std.mem.concat(a, u8, &.{
        original.source[0..picture.start_tag.start],
        adjusted,
        original.source[picture.end..second.start_tag.start],
        original.source[second.end..],
    });
    defer a.free(contained);
    var derived = try @import("section_tree.zig").parse(a, contained, 0, original.item_index, .{});
    defer derived.deinit(a);
    const valid = try readWithHost(a, &derived, 94, host);
    try std.testing.expect(valid.plain_unlinked_group_text);
    try std.testing.expectEqual(@as(usize, 110), valid.text.node);
    try std.testing.expectEqual(@as(?usize, 111), valid.text.list_node);
    try std.testing.expectEqual(@as(usize, 2), valid.group_context.?.depth);
    const encoded = try std.json.Stringify.valueAlloc(a, valid, .{});
    defer a.free(encoded);
    try std.testing.expect(std.mem.find(u8, encoded, "\"plain_unlinked_group_text\":true") != null);

    const drawing_text = derived.elements[valid.text.node];
    const text_xml = contained[drawing_text.start_tag.start..drawing_text.end];
    for ([_][2][]const u8{
        .{ "linkListNextIDRef=\"0\"", "linkListNextIDRef=\"1\"" },
        .{ " linkListIDRef=\"0\"", "" },
        .{ "hasNumRef=\"0\"", "hasNumRef=\"1\"" },
        .{ "<hp:subList id=\"\"", "<hp:subList extra=\"0\" id=\"\"" },
        .{ "<hp:t>목</hp:t>", "<hp:t>목<!-- opaque --></hp:t>" },
        .{ "<hp:t>목</hp:t>", "<hp:t><hp:tab/></hp:t>" },
    }) |change| {
        try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, text_xml, change[0]));
        const edited = try std.mem.replaceOwned(u8, a, text_xml, change[0], change[1]);
        defer a.free(edited);
        const variant = try std.mem.concat(a, u8, &.{ contained[0..drawing_text.start_tag.start], edited, contained[drawing_text.end..] });
        defer a.free(variant);
        var tree = try @import("section_tree.zig").parse(a, variant, 0, original.item_index, .{});
        defer tree.deinit(a);
        const actual = try readWithHost(a, &tree, 94, host);
        try std.testing.expect(!actual.plain_unlinked_group_text);
        const legacy = try std.json.Stringify.valueAlloc(a, actual, .{});
        defer a.free(legacy);
        try std.testing.expect(std.mem.find(u8, legacy, "plain_unlinked_group_text") == null);
        var without_proof = valid;
        without_proof.plain_unlinked_group_text = false;
        try std.testing.expectEqualDeep(without_proof, actual);
    }
}

test "HWPX drawing text snapshot uses actual rectangle size and current anchor" {
    const a = std.testing.allocator;
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/multicolumns-layout.hwpx", a, .limited(4_000_000));
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    const bindings = try @import("drawing_text_bindings.zig").read(a, &session, 0);
    defer a.free(bindings);
    const value = try read(a, &session, 0, bindings[0].owner.drawing_node);
    try std.testing.expectEqual(@as(usize, 10), value.paragraph);
    try std.testing.expectEqual(@as(usize, 0), value.anchor_unit);
    try std.testing.expectEqual(@as(?u32, 19431), value.geometry.width);
    try std.testing.expectEqual(@as(?u32, 9000), value.geometry.height);
    try std.testing.expectEqualDeep([4]?i64{ 283, 283, 283, 283 }, value.text.margins);
    try std.testing.expectError(error.UnsupportedDrawingTextAnchor, read(a, &session, 0, 0));
}

test "HWPX drawing text snapshot preserves actual separate caption with allocation failures" {
    const a = std.testing.allocator;
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/textbox.hwpx", a, .limited(4_000_000));
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    const bindings = try @import("drawing_text_bindings.zig").read(a, &session, 0);
    defer a.free(bindings);
    const node = bindings[0].owner.drawing_node;
    const value = try read(a, &session, 0, node);
    try std.testing.expectEqual(@as(?u32, 3), value.caption.?.side);
    try std.testing.expectEqualDeep([4]?u32{ 0, 0, 0, 0 }, value.position.relations);
    try std.testing.expectEqualDeep([4]?bool{ false, false, true, false }, value.position.flags);
    try std.testing.expectEqualDeep([4]?i64{ 0, 0, 0, 0 }, value.flow.outside_margins);
    try std.testing.expectEqual(@as(?i64, 9736), value.geometry.horizontal_offset);
    try std.testing.expectEqual(@as(?i64, 11163), value.geometry.vertical_offset);
    try std.testing.expectEqual(@as(?bool, true), value.transform_identity);
    try std.testing.expectEqualDeep(@as(?[6]f64, .{ 1, 0, 0, 0, 1, 0 }), value.rendering.matrix);
    try std.testing.expectEqual(@as(?[]const u8, null), value.rendering.matrix_error);
    try std.testing.expectEqualDeep([4][2]?i64{ .{ 0, 0 }, .{ 11763, 0 }, .{ 11763, 5476 }, .{ 0, 5476 } }, value.rectangle.points);
    try std.testing.expectEqualDeep(@import("line_stroke_values.zig").Values{ .color = 0, .width = 33, .style = 1 }, value.stroke.?);
    try std.testing.expectEqual(@as(?i64, 850), value.caption.?.gap);
    try std.testing.expectEqual(@as(?u32, 11763), value.caption.?.last_width);
    try std.testing.expect(value.caption.?.list_node != value.text.list_node);
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(allocator: std.mem.Allocator, state: *const editor.Session, index: usize, expected: Snapshot) !void {
            try std.testing.expectEqualDeep(expected, try read(allocator, state, 0, index));
        }
    }.run, .{ &session, node, value });
    const saved = try session.save();
    defer a.free(saved);
    try std.testing.expectEqualSlices(u8, bytes, saved);
}
