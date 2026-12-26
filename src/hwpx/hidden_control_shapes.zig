//! Controls that show nothing in the text but keep a character shape of their own. The line that
//! holds one is as high as that shape: 18 of 18 saved lines whose control is larger than the text.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const Paragraph = @import("paragraph_structure_values.zig").Paragraph;
const Segment = @import("paragraph_text_positions.zig").Segment;
const childIs = @import("table_xml_fields.zig").childIs;

pub const Mark = struct {
    /// The place in the shown text that the control stands before.
    unit: usize,
    char_shape_id: u32,
};

/// Only the controls whose shape no text of the paragraph has. Caller owns the result.
pub fn read(a: std.mem.Allocator, tree: *const Tree, paragraph: *const Paragraph) ![]Mark {
    if (paragraph.generated_id != null or paragraph.pieces != null or paragraph.sites.items.len == 0) return &.{};
    var marks: std.ArrayList(Mark) = .empty;
    defer marks.deinit(a);
    var segments: ?[]Segment = null;
    defer if (segments) |items| a.free(items);
    var run = tree.elements[paragraph.template_element].first_child;
    while (run) |index| : (run = tree.elements[index].next_sibling) {
        if (!childIs(tree, index, "run")) continue;
        const control = hiddenControl(tree, index) orelse continue;
        const id = (try @import("character_style_projection.zig").runId(a, tree, index)) orelse continue;
        if (try textHasShape(a, tree, paragraph, id)) continue;
        if (textIsCutOff(tree, paragraph, control)) continue;
        if (segments == null) segments = positions(a, tree, paragraph) catch |err| switch (err) {
            error.OutOfMemory => return err,
            // Text that cannot be told apart from its controls keeps its own height.
            else => return &.{},
        };
        var unit: usize = 0;
        const place = tree.elements[control].start_tag.start;
        for (segments.?) |segment| {
            if (segment.source_start < place) unit = segment.end_unit;
        }
        try marks.append(a, .{ .unit = unit, .char_shape_id = id });
    }
    return marks.toOwnedSlice(a);
}

fn hiddenControl(tree: *const Tree, run: usize) ?usize {
    var child = tree.elements[run].first_child;
    while (child) |index| : (child = tree.elements[index].next_sibling) {
        if (childIs(tree, index, "secPr")) return index;
        if (childIs(tree, index, "ctrl") and @import("run_anchor.zig").kind(tree, index) == null) return index;
    }
    return null;
}

fn textHasShape(a: std.mem.Allocator, tree: *const Tree, paragraph: *const Paragraph, id: u32) !bool {
    for (paragraph.sites.items) |site| {
        if (site.text.len == 0) continue;
        const run = tree.elements[site.element_index].parent orelse continue;
        if (!childIs(tree, run, "run")) continue;
        if (try @import("character_style_projection.zig").runId(a, tree, run) == id) return true;
    }
    return false;
}

/// The paragraph was divided before the control, which went on with the text behind it.
fn textIsCutOff(tree: *const Tree, paragraph: *const Paragraph, control: usize) bool {
    for (paragraph.sites.items) |site| if (site.element_index > control) return false;
    var run = tree.elements[control].parent;
    while (run) |index| : (run = tree.elements[index].next_sibling) {
        var child = tree.elements[index].first_child;
        while (child) |item| : (child = tree.elements[item].next_sibling) {
            if (item > control and childIs(tree, item, "t")) return true;
        }
    }
    return false;
}

fn positions(a: std.mem.Allocator, tree: *const Tree, paragraph: *const Paragraph) ![]Segment {
    if (paragraph.protected_positions != null) return @import("paragraph_protected_positions.zig").build(a, tree, paragraph);
    const locations = try @import("paragraph_structure_locations.zig").build(a, tree, paragraph);
    defer a.free(locations);
    return @import("anchor_text_positions.zig").buildForFieldText(a, tree, &paragraph.sites, locations, 1);
}

test "HWPX hidden control keeps the place and the shape that the text around it lacks" {
    const a = std.testing.allocator;
    const scanner = @import("section_text.zig");
    const xml = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'>" ++
        "<p:p><p:run charPrIDRef='1'><p:t>가나</p:t></p:run><p:run charPrIDRef='2'><p:ctrl><p:pageNum/></p:ctrl></p:run><p:run charPrIDRef='1'><p:t>다</p:t></p:run></p:p>" ++
        "<p:p><p:run charPrIDRef='2'><p:secPr/></p:run><p:run charPrIDRef='1'><p:t>라</p:t></p:run></p:p>" ++
        "<p:p><p:run charPrIDRef='1'><p:ctrl><p:pageNum/></p:ctrl><p:t>마</p:t></p:run></p:p></s:sec>";
    var tree = try @import("xml_part_tree.zig").parse(a, xml, .section, 0, 0, .{});
    defer tree.deinit(a);
    var sites = try @import("text_sites.zig").collect(a, &tree, .{});
    defer sites.deinit(a);
    const locations = try @import("text_site_locations.zig").build(a, &tree, &sites, .{});
    defer a.free(locations);
    var counters: scanner.Report = .{};
    var values = try @import("paragraph_structure_collect.zig").collect(a, &tree, &sites, locations, .{}, &counters);
    defer values.deinit(a);
    const expected = [_][]const Mark{ &.{.{ .unit = 2, .char_shape_id = 2 }}, &.{.{ .unit = 0, .char_shape_id = 2 }}, &.{} };
    for (values.paragraphs, expected) |*paragraph, marks| {
        const actual = try read(a, &tree, paragraph);
        defer a.free(actual);
        try std.testing.expectEqualSlices(Mark, marks, actual);
    }
    // The text before a division no longer holds a control behind it.
    const first = &values.paragraphs[0];
    const kept = first.sites.items;
    first.sites.items = kept[0..1];
    defer first.sites.items = kept;
    try std.testing.expectEqual(@as(usize, 0), (try read(a, &tree, first)).len);
}
