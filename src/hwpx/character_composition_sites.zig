//! Characters laid over each other or inside a frame (hp:compose): where the current text holds
//! them and what they show. Their payload is read-only here.
const std = @import("std");
const editor = @import("editor_session.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const xml = @import("document_xml.zig");
const values = @import("xml_values.zig");

pub const inherited_shape = std.math.maxInt(u32);
pub const Site = struct {
    node: usize,
    paragraph: usize,
    anchor_unit: usize,
    text: []const u8,
    frame: []const u8,
    /// Size of the characters inside the frame in steps of a tenth, relative to the line's.
    size_steps: i32,
    overlap: bool,
    char_shape: ?u32,
};
pub const Report = struct {
    arena: std.heap.ArenaAllocator,
    items: []const Site,
    pub fn deinit(self: *Report) void {
        self.arena.deinit();
        self.* = undefined;
    }
};

const names = [_][]const u8{ "circleType", "charSz", "composeType", "composeText" };

fn attribute(owned: std.mem.Allocator, a: std.mem.Allocator, raw: anytype, limit: usize) !?[]const u8 {
    const present = raw orelse return null;
    const decoded = try present.toUtf8(a, limit);
    defer a.free(decoded);
    return try owned.dupe(u8, decoded);
}

fn trimmed(raw: ?[]const u8) ?[]const u8 {
    return std.mem.trim(u8, raw orelse return null, " \t\r\n");
}

/// The shape of the first character. The others follow it or the line.
fn firstShape(a: std.mem.Allocator, tree: *const Tree, node: usize, limit: usize) !?u32 {
    var child = tree.elements[node].first_child;
    while (child) |index| : (child = tree.elements[index].next_sibling) {
        if (!tree.elements[index].is(xml.paragraph_uri, "charPr")) continue;
        var raw: [1]?@import("../xml/root.zig").attribute_value.Value = undefined;
        try tree.unprefixedAttributeValues(a, index, &.{"prIDRef"}, &raw);
        const present = raw[0] orelse return null;
        const decoded = try present.toUtf8(a, limit);
        defer a.free(decoded);
        const id = try values.unsigned32(std.mem.trim(u8, decoded, " \t\r\n"));
        return if (id == inherited_shape) null else id;
    }
    return null;
}

pub fn read(a: std.mem.Allocator, session: *const editor.Session, section: usize) !Report {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    const part = &session.sections[section];
    const options = editor.siteOptions(session.options);
    var arena = std.heap.ArenaAllocator.init(a);
    errdefer arena.deinit();
    const owned = arena.allocator();
    var items: std.ArrayList(Site) = .empty;
    const found = for (part.tree.elements) |element| {
        if (element.is(xml.paragraph_uri, "compose")) break true;
    } else false;
    if (!found) return .{ .arena = arena, .items = &.{} };
    const selection = try @import("xml_tree_selection.zig").build(a, &part.tree, options.branch_policy, options.max_attribute_bytes);
    defer a.free(selection);
    var current = try @import("display_current_paragraphs.zig").read(a, part, session.options);
    defer current.deinit(a);
    const host = @import("protected_display_host.zig");
    for (part.tree.elements, 0..) |element, node| {
        if (!selection[node].active) continue;
        if (@import("run_anchor.zig").kind(&part.tree, node) != .character_composition) continue;
        const run = element.parent orelse return error.InvalidPartTree;
        const template = part.tree.elements[run].parent orelse return error.InvalidPartTree;
        const paragraph = host.currentAnchorOrdinal(current.paragraphs, part.first_paragraph, template, node) catch continue;
        const unit = host.anchorPosition(a, &part.tree, &current.paragraphs[paragraph - part.first_paragraph], node) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => continue,
        };
        var raw: [names.len]?@import("../xml/root.zig").attribute_value.Value = undefined;
        try part.tree.unprefixedAttributeValues(a, node, &names, &raw);
        const frame = trimmed(try attribute(owned, a, raw[0], options.max_attribute_bytes)) orelse "SHAPE_CIRCLE";
        const size = trimmed(try attribute(owned, a, raw[1], options.max_attribute_bytes)) orelse "0";
        const kind = trimmed(try attribute(owned, a, raw[2], options.max_attribute_bytes)) orelse "SPREAD";
        try items.append(owned, .{
            .node = node,
            .paragraph = paragraph,
            .anchor_unit = unit,
            .text = (try attribute(owned, a, raw[3], options.max_attribute_bytes)) orelse "",
            .frame = frame,
            .size_steps = std.fmt.parseInt(i32, size, 10) catch 0,
            .overlap = std.mem.eql(u8, kind, "OVERLAP"),
            .char_shape = try firstShape(a, &part.tree, node, options.max_attribute_bytes),
        });
    }
    return .{ .arena = arena, .items = items.items };
}

test "character composition sites keep their place, frame and first shape" {
    const a = std.testing.allocator;
    const body = "<p:p><p:run charPrIDRef='0'><p:t>가나</p:t><p:compose circleType='SHAPE_REVERSAL_RECTANGLE' charSz='-2' composeType='SPREAD' charPrCnt='2' composeText='12'><p:charPr prIDRef='0'/><p:charPr prIDRef='4294967295'/></p:compose><p:compose composeType='OVERLAP' composeText='A'><p:charPr prIDRef='4294967295'/></p:compose><p:t>다</p:t></p:run></p:p>";
    const input = try @import("test_formula_fixture.zig").zipWithParagraphs(a, body);
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    var report = try read(a, &session, 0);
    defer report.deinit();
    try std.testing.expectEqual(@as(usize, 2), report.items.len);
    try std.testing.expectEqual(@as(usize, 2), report.items[0].anchor_unit);
    try std.testing.expectEqualStrings("12", report.items[0].text);
    try std.testing.expectEqualStrings("SHAPE_REVERSAL_RECTANGLE", report.items[0].frame);
    try std.testing.expectEqual(@as(i32, -2), report.items[0].size_steps);
    try std.testing.expectEqual(false, report.items[0].overlap);
    try std.testing.expectEqual(@as(?u32, 0), report.items[0].char_shape);
    try std.testing.expectEqual(@as(usize, 3), report.items[1].anchor_unit);
    try std.testing.expectEqualStrings("SHAPE_CIRCLE", report.items[1].frame);
    try std.testing.expectEqual(true, report.items[1].overlap);
    try std.testing.expectEqual(@as(?u32, null), report.items[1].char_shape);
    try std.testing.expectError(error.InvalidSectionIndex, read(a, &session, 9));
}
