//! Characters laid over each other or inside a frame (tcps): where the current text holds them and
//! what they show. Their payload is read-only here.
const std = @import("std");
const rules = @import("../body/control_rules.zig");
const payload = @import("../body/char_overlap.zig");

pub const Source = struct {
    control_node: usize,
    paragraph: usize,
    current_unit: u32,
    text: []const u8,
    frame: u8 = 0,
    size_steps: i32 = 0,
    overlap: bool = true,
    char_shape: ?u32 = null,
};
pub const Report = struct {
    arena: std.heap.ArenaAllocator,
    items: []const Source,
    pub fn deinit(self: *Report) void {
        self.arena.deinit();
        self.* = undefined;
    }
};
/// Files before 5.0.3.0 hold the characters only.
const framed_version = 0x05000300;

pub fn utf8(a: std.mem.Allocator, raw: []const u8) ![]u8 {
    const units = try a.alloc(u16, raw.len / 2);
    defer a.free(units);
    for (units, 0..) |*unit, index| unit.* = std.mem.readInt(u16, raw[index * 2 ..][0..2], .little);
    return std.unicode.utf16LeToUtf8Alloc(a, units) catch |err| switch (err) {
        error.OutOfMemory => err,
        else => a.alloc(u8, 0),
    };
}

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
        if (link.header_id != rules.id("tcps")) continue;
        const paragraph = owners.get(@intCast(link.paragraph_node)) orelse continue;
        const unit = @import("current_control_anchor.zig").position(links.items, index, paragraphs[paragraph]) catch continue;
        const layout: payload.Layout = if (version.raw < framed_version) .text_only else .full;
        const value = payload.Properties.parse(tree.nodes[link.control_node].record.value.control_header.properties, layout) catch continue;
        var row: Source = .{ .control_node = link.control_node, .paragraph = paragraph, .current_unit = unit, .text = try utf8(owned, value.text) };
        if (value.attributes) |attributes| {
            row.frame = attributes.border;
            row.size_steps = attributes.inner_size;
            row.overlap = attributes.expansion != 0;
            if (attributes.shapes.get(0)) |shape| if (shape.id != std.math.maxInt(u32)) {
                row.char_shape = shape.id;
            };
        }
        try items.append(owned, row);
    }
    return .{ .arena = arena, .items = items.items };
}

fn record(out: *std.ArrayList(u8), a: std.mem.Allocator, tag: u32, level: u32, payload_bytes: []const u8) !void {
    var header: [4]u8 = undefined;
    std.mem.writeInt(u32, &header, tag | (level << 10) | (@as(u32, @intCast(payload_bytes.len)) << 20), .little);
    try out.appendSlice(a, &header);
    try out.appendSlice(a, payload_bytes);
}

test "HWP5 overlapping characters keep their current place, frame and version layout" {
    const a = std.testing.allocator;
    const id = rules.id("tcps");
    var control = @as([16]u8, @splat(0));
    std.mem.writeInt(u16, control[0..2], 23, .little);
    std.mem.writeInt(u32, control[2..6], id, .little);
    std.mem.writeInt(u16, control[14..16], 23, .little);
    var raw: std.ArrayList(u8) = .empty;
    defer raw.deinit(a);
    var header = @as([22]u8, @splat(0));
    std.mem.writeInt(u32, header[0..4], 9, .little);
    try record(&raw, a, 66, 0, &header);
    var text: [18]u8 = undefined;
    @memcpy(text[0..16], &control);
    std.mem.writeInt(u16, text[16..18], 13, .little);
    try record(&raw, a, 67, 1, &text);
    var value = @as([16]u8, @splat(0));
    std.mem.writeInt(u32, value[0..4], id, .little);
    std.mem.writeInt(u16, value[4..6], 1, .little);
    std.mem.writeInt(u16, value[6..8], '7', .little);
    value[8] = 2;
    value[9] = @bitCast(@as(i8, -3));
    value[11] = 1;
    std.mem.writeInt(u32, value[12..16], 5, .little);
    try record(&raw, a, 71, 1, &value);
    // Two letters typed in front of the control move it without touching the source.
    var typed = [_]u8{ 'a', 0, 'b', 0 };
    var tokens = [_]@import("../../model/document.zig").Token{
        .{ .start_unit = 0, .kind = .text, .encoding = .utf16le, .raw = &typed },
        .{ .start_unit = 2, .kind = .control, .encoding = .utf16le, .raw = &control },
    };
    const paragraphs = [_]@import("../../model/document.zig").Paragraph{.{ .source_node = 0, .parent_node = null, .declared_units = 11, .text_present = true, .para_shape_id = 0, .style_id = 0, .tokens = &tokens, .character_runs = &.{}, .deferred_direct_records = 0 }};
    var framed = try read(a, raw.items, .{ .raw = 0x05010001 }, &paragraphs);
    defer framed.deinit();
    try std.testing.expectEqual(@as(usize, 1), framed.items.len);
    const item = framed.items[0];
    try std.testing.expectEqualStrings("7", item.text);
    try std.testing.expectEqual(@as(u32, 2), item.current_unit);
    try std.testing.expectEqual(@as(u8, 2), item.frame);
    try std.testing.expectEqual(@as(i32, -3), item.size_steps);
    try std.testing.expectEqual(false, item.overlap);
    try std.testing.expectEqual(@as(?u32, 5), item.char_shape);
    // Before 5.0.3.0 the bytes after the characters mean nothing.
    var plain = try read(a, raw.items, .{ .raw = 0x05000205 }, &paragraphs);
    defer plain.deinit();
    try std.testing.expectEqual(@as(u8, 0), plain.items[0].frame);
    try std.testing.expectEqual(true, plain.items[0].overlap);
    try std.testing.expectEqual(@as(?u32, null), plain.items[0].char_shape);
}
