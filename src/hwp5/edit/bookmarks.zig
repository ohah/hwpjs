//! The bookmarks of a section: their names, and where they stand in the text it holds now.
const std = @import("std");
const rules = @import("../body/control_rules.zig");

/// `unit` counts the stored text, where a control takes eight units.
pub const Row = struct { section: usize, paragraph: usize, unit: u32, name: []const u8 };

/// Adds the rows with memory of `owned`, an arena.
pub fn read(a: std.mem.Allocator, owned: std.mem.Allocator, rows: *std.ArrayList(Row), section: usize, raw: []const u8, version: @import("../version.zig").Version, paragraphs: []const @import("../../model/document.zig").Paragraph) !void {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    var owners = try @import("current_paragraph_sources.zig").build(a, paragraphs);
    defer owners.deinit(a);
    for (links.items, 0..) |link, index| {
        if (link.header_id != rules.id("bokm")) continue;
        // A paragraph that was deleted takes its bookmark along.
        const paragraph = owners.get(@intCast(link.paragraph_node)) orelse continue;
        const unit = @import("current_control_anchor.zig").position(links.items, index, paragraphs[paragraph]) catch continue;
        const name = try nameOf(a, owned, tree, link.control_node) orelse continue;
        try rows.append(owned, .{ .section = section, .paragraph = paragraph, .unit = unit, .name = name });
    }
}

fn nameOf(a: std.mem.Allocator, owned: std.mem.Allocator, tree: @import("../body/tree.zig").Tree, control: usize) !?[]const u8 {
    for (tree.nodes[control + 1 .. tree.nodes[control].subtree_end]) |node| {
        if (node.parent != control or node.record.framing.tag != 87) continue;
        var data = @import("../parameters/parser.zig").Document.parse(a, node.record.framing.payload, .{ .header_layout = .observed6, .null_layout = .observed_empty }) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => return null,
        };
        defer data.deinit(a);
        const found = @import("../parameters/field_name.zig").fromDocument(data) catch return null;
        const raw = found.field_name_utf16 orelse return null;
        const units = try a.alloc(u16, raw.len / 2);
        defer a.free(units);
        for (units, 0..) |*unit, index| unit.* = std.mem.readInt(u16, raw[index * 2 ..][0..2], .little);
        return std.unicode.utf16LeToUtf8Alloc(owned, units) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => return null,
        };
    }
    return null;
}
