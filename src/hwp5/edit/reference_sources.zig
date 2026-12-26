//! Captions, notes, cross references and the styles of paragraphs, for references and tables of contents.
const std = @import("std");
const model = @import("../../model/reference_source.zig");
const rules = @import("../body/control_rules.zig");
const common = @import("../body/object_common.zig");
const xref = @import("click_field_records.zig").reference_id;

pub const Lists = struct {
    targets: std.ArrayList(model.Target) = .empty,
    references: std.ArrayList(model.Reference) = .empty,
    styles: std.ArrayList(model.Paragraph) = .empty,
    formulas: std.ArrayList(usize) = .empty,
    notes: [2]u32 = @splat(0),
};

/// Adds the rows of a section with memory of `owned`, an arena. `start` and `end` of a reference count
/// the stored text, where a mark takes eight units.
pub fn read(a: std.mem.Allocator, owned: std.mem.Allocator, lists: *Lists, index: usize, raw: []const u8, version: @import("../version.zig").Version, section: @import("../../model/document.zig").Section) !void {
    for (section.paragraphs, 0..) |paragraph, order| try lists.styles.append(owned, .{ .section = index, .paragraph = order, .style = paragraph.style_id, .id = paragraph.instance_id });
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    var owners = try @import("current_paragraph_sources.zig").build(a, section.paragraphs);
    defer owners.deinit(a);
    for (links.items) |link| if (link.header_id == rules.id("%fmu")) {
        try lists.formulas.append(owned, index);
        break;
    };
    for (links.items, 0..) |link, order| {
        const owner = owners.get(@intCast(link.paragraph_node)) orelse continue;
        const header = tree.nodes[link.control_node].record.framing.payload;
        if (link.header_id == xref) {
            const properties = @import("../body/field_start.zig").Properties.parse(header[4..]) catch continue;
            const start = (@import("current_control_anchor.zig").position(links.items, order, section.paragraphs[owner]) catch continue) + 8;
            const end = endOf(section.paragraphs[owner], start) orelse continue;
            const units = try owned.alloc(u16, properties.command.len / 2);
            for (units, 0..) |*unit, at| unit.* = std.mem.readInt(u16, properties.command[at * 2 ..][0..2], .little);
            const command = std.unicode.utf16LeToUtf8Alloc(owned, units) catch |err| if (err == error.OutOfMemory) return error.OutOfMemory else continue;
            try lists.references.append(owned, .{ .section = index, .paragraph = owner, .start = start, .end = end, .command = command });
            continue;
        }
        const note = @import("../body/note_control.zig").kind(link.header_id);
        if (note) |kind| lists.notes[@backingInt(kind)] += 1;
        const first = owners.get(@intCast(firstParagraph(tree, link.control_node, note == null) orelse continue)) orelse continue;
        if (note) |kind| {
            try lists.targets.append(owned, .{ .kind = if (kind == .footnote) .footnote else .endnote, .id = lists.notes[@backingInt(kind)], .section = index, .paragraph = first });
            continue;
        }
        if (!common.supports(link.header_id)) continue;
        const properties = common.parseControl(tree.nodes[link.control_node].record.value.control_header) catch continue;
        try lists.targets.append(owned, .{
            .kind = if (link.header_id == rules.table_id) .table else if (link.header_id == rules.equation_id) .equation else .picture,
            .id = properties.instance_id,
            .section = index,
            .paragraph = first,
        });
    }
}

/// The caption of an object stands before the record of the object itself.
fn firstParagraph(tree: @import("../body/tree.zig").Tree, control: usize, caption: bool) ?usize {
    var listed = false;
    for (tree.nodes[control + 1 .. tree.nodes[control].subtree_end], control + 1..) |node, at| {
        if (node.parent != control) continue;
        switch (node.record.framing.tag) {
            72 => listed = true,
            66 => return if (listed) at else null,
            else => if (caption) return null,
        }
    }
    return null;
}

/// The mark that ends the innermost field open at `start`.
fn endOf(paragraph: @import("../../model/document.zig").Paragraph, start: u32) ?u32 {
    var depth: usize = 0;
    for (paragraph.tokens) |token| {
        if (token.start_unit < start or token.kind != .control or token.raw.len < 2) continue;
        switch (std.mem.readInt(u16, token.raw[0..2], .little)) {
            3 => depth += 1,
            4 => if (depth == 0) return token.start_unit else {
                depth -= 1;
            },
            else => {},
        }
    }
    return null;
}
