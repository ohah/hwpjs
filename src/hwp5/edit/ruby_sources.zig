//! Words with small letters above or below them (tdut): where the current text holds them and what
//! they show. Their payload is read-only here.
const std = @import("std");
const rules = @import("../body/control_rules.zig");
const utf8 = @import("character_overlap_sources.zig").utf8;

pub const Source = struct {
    control_node: usize,
    paragraph: usize,
    current_unit: u32,
    main_text: []const u8,
    sub_text: []const u8,
    position: u32,
    size_ratio: u32,
    option: u32,
    alignment: u32,
};
pub const Report = struct {
    arena: std.heap.ArenaAllocator,
    items: []const Source,
    pub fn deinit(self: *Report) void {
        self.arena.deinit();
        self.* = undefined;
    }
};

pub fn read(a: std.mem.Allocator, raw: []const u8, version: @import("../version.zig").Version, paragraphs: []const @import("../../model/document.zig").Paragraph) !Report {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    var owners = try @import("current_paragraph_sources.zig").build(a, paragraphs);
    defer owners.deinit(a);
    var arena = std.heap.ArenaAllocator.init(a);
    errdefer arena.deinit();
    const owned = arena.allocator();
    var items: std.ArrayList(Source) = .empty;
    for (links.items, 0..) |link, index| {
        if (link.header_id != rules.id("tdut")) continue;
        const paragraph = owners.get(@intCast(link.paragraph_node)) orelse continue;
        const unit = @import("current_control_anchor.zig").position(links.items, index, paragraphs[paragraph]) catch continue;
        const value = @import("../body/ruby.zig").Properties.parse(tree.nodes[link.control_node].record.value.control_header.properties) catch continue;
        try items.append(owned, .{
            .control_node = link.control_node,
            .paragraph = paragraph,
            .current_unit = unit,
            .main_text = try utf8(owned, value.main_text),
            .sub_text = try utf8(owned, value.sub_text),
            .position = value.position,
            .size_ratio = value.size_ratio,
            .option = value.option,
            .alignment = value.alignment,
        });
    }
    return .{ .arena = arena, .items = items.items };
}
