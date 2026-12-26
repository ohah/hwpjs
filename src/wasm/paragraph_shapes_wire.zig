//! HPS2 to HPS9 scalar resources; no parsing or layout policy. Each version appends to the last.
const std = @import("std");
pub const Version = enum {
    shapes,
    heading,
    placement,
    page_flow,
    tabs,
    attributes,
    second_attributes,
    heading_picture,

    fn includes(self: Version, part: Version) bool {
        return @backingInt(self) >= @backingInt(part);
    }
};
pub fn encode(a: std.mem.Allocator, shapes: anytype, version: Version) ![]u8 {
    if (shapes.len > 100_000) return error.LimitExceeded;
    const stride: usize = switch (version) {
        .shapes => 72,
        .heading => 76,
        .placement => 92,
        .page_flow => 96,
        .tabs => 100,
        .attributes => 104,
        .second_attributes => 108,
        .heading_picture => 112,
    };
    const bytes = try a.alloc(u8, 8 + shapes.len * stride);
    errdefer a.free(bytes);
    @memcpy(bytes[0..4], switch (version) {
        .shapes => "HPS2",
        .heading => "HPS3",
        .placement => "HPS4",
        .page_flow => "HPS5",
        .tabs => "HPS6",
        .attributes => "HPS7",
        .second_attributes => "HPS8",
        .heading_picture => "HPS9",
    });
    std.mem.writeInt(u32, bytes[4..8], @intCast(shapes.len), .little);
    for (shapes, 0..) |shape, index| {
        if (shape.id != index) return error.InvalidParagraphShapes;
        const row = bytes[8 + index * stride ..][0..stride];
        std.mem.writeInt(u32, row[0..4], shape.id, .little);
        std.mem.writeInt(u32, row[4..8], shape.alignment, .little);
        const values = [_]i32{ shape.left, shape.right, shape.indent, shape.before, shape.after };
        for (values, 0..) |value, field| std.mem.writeInt(i32, row[8 + field * 4 ..][0..4], value, .little);
        std.mem.writeInt(u32, row[28..32], shape.legacy_spacing_kind, .little);
        std.mem.writeInt(i32, row[32..36], shape.legacy_spacing, .little);
        std.mem.writeInt(u32, row[36..40], @intFromBool(shape.modern_spacing != null), .little);
        std.mem.writeInt(u32, row[40..44], if (shape.modern_spacing) |value| value.attributes else 0, .little);
        std.mem.writeInt(i32, row[44..48], if (shape.modern_spacing) |value| value.value else 0, .little);
        std.mem.writeInt(u32, row[48..52], shape.heading_kind, .little);
        std.mem.writeInt(u32, row[52..56], shape.heading_id, .little);
        std.mem.writeInt(u32, row[56..60], shape.packed_heading_level, .little);
        std.mem.writeInt(u32, row[60..64], @intFromBool(shape.extended_heading_level != null), .little);
        std.mem.writeInt(u32, row[64..68], shape.extended_heading_level orelse 0, .little);
        std.mem.writeInt(u32, row[68..72], shape.heading_level, .little);
        if (version.includes(.heading)) std.mem.writeInt(u32, row[72..76], shape.heading_marker, .little);
        if (version.includes(.placement)) {
            @memset(row[76..92], 0);
            if (shape.heading_head) |head| {
                std.mem.writeInt(u32, row[76..80], head.attributes, .little);
                std.mem.writeInt(i32, row[80..84], head.width_adjustment, .little);
                std.mem.writeInt(i32, row[84..88], head.text_distance, .little);
                std.mem.writeInt(u32, row[88..92], head.char_shape_id, .little);
            }
        }
        if (version.includes(.page_flow)) std.mem.writeInt(u32, row[92..96], @intFromBool(shape.page_break_before), .little);
        if (version.includes(.tabs)) std.mem.writeInt(u32, row[96..100], shape.tab_definition_id, .little);
        if (version.includes(.attributes)) std.mem.writeInt(u32, row[100..104], shape.attributes, .little);
        if (version.includes(.second_attributes)) std.mem.writeInt(u32, row[104..108], shape.second_attributes, .little);
        if (version.includes(.heading_picture)) std.mem.writeInt(u32, row[108..112], shape.heading_picture, .little);
    }
    return bytes;
}

fn allocationCase(a: std.mem.Allocator) !void {
    const Shape = @import("../hwp5/edit/paragraph_display_shapes.zig").Shape;
    const shapes = [_]Shape{.{ .id = 0, .alignment = 7, .left = 0, .right = 0, .indent = -720, .before = 0, .after = 0, .legacy_spacing_kind = 2, .legacy_spacing = 160, .modern_spacing = .{ .attributes = 3, .value = 0 } }};
    const bytes = try encode(a, &shapes, .shapes);
    defer a.free(bytes);
    try std.testing.expectEqualStrings("HPS2", bytes[0..4]);
    try std.testing.expectEqual(@as(usize, 80), bytes.len);
    try std.testing.expectEqual(@as(i32, -720), std.mem.readInt(i32, bytes[24..28], .little));
    try std.testing.expectEqual(@as(u32, 1), std.mem.readInt(u32, bytes[44..48], .little));
    try std.testing.expectEqual(@as(i32, 0), std.mem.readInt(i32, bytes[52..56], .little));
    var bullet = shapes;
    bullet[0].heading_kind = 3;
    bullet[0].heading_id = 1;
    bullet[0].heading_marker = 0x25b6;
    const extended = try encode(a, &bullet, .heading);
    defer a.free(extended);
    try std.testing.expectEqualStrings("HPS3", extended[0..4]);
    try std.testing.expectEqual(@as(usize, 84), extended.len);
    try std.testing.expectEqual(@as(u32, 0x25b6), std.mem.readInt(u32, extended[80..84], .little));
    bullet[0].heading_head = .{ .attributes = 14, .width_adjustment = 1500, .text_distance = 50, .char_shape_id = 0xffffffff };
    const placed = try encode(a, &bullet, .placement);
    defer a.free(placed);
    try std.testing.expectEqualStrings("HPS4", placed[0..4]);
    try std.testing.expectEqual(@as(usize, 100), placed.len);
    try std.testing.expectEqual(@as(u32, 14), std.mem.readInt(u32, placed[84..88], .little));
    try std.testing.expectEqual(@as(i32, 1500), std.mem.readInt(i32, placed[88..92], .little));
    try std.testing.expectEqual(@as(i32, 50), std.mem.readInt(i32, placed[92..96], .little));
    try std.testing.expectEqual(@as(u32, 0xffffffff), std.mem.readInt(u32, placed[96..100], .little));
    bullet[0].page_break_before = true;
    bullet[0].tab_definition_id = 7;
    const tabbed = try encode(a, &bullet, .tabs);
    defer a.free(tabbed);
    try std.testing.expectEqualStrings("HPS6", tabbed[0..4]);
    try std.testing.expectEqual(@as(usize, 108), tabbed.len);
    try std.testing.expectEqualSlices(u8, placed[8..], tabbed[8..100]);
    try std.testing.expectEqual(@as(u32, 1), std.mem.readInt(u32, tabbed[100..104], .little));
    try std.testing.expectEqual(@as(u32, 7), std.mem.readInt(u32, tabbed[104..108], .little));
    bullet[0].attributes = 0x1a080;
    const settings = try encode(a, &bullet, .attributes);
    defer a.free(settings);
    try std.testing.expectEqualStrings("HPS7", settings[0..4]);
    try std.testing.expectEqualSlices(u8, tabbed[8..], settings[8..108]);
    try std.testing.expectEqual(@as(u32, 0x1a080), std.mem.readInt(u32, settings[108..112], .little));
    bullet[0].second_attributes = 1;
    const both = try encode(a, &bullet, .second_attributes);
    defer a.free(both);
    try std.testing.expectEqualStrings("HPS8", both[0..4]);
    try std.testing.expectEqualSlices(u8, settings[8..], both[8..112]);
    try std.testing.expectEqual(@as(u32, 1), std.mem.readInt(u32, both[112..116], .little));
    bullet[0].heading_marker = 0;
    bullet[0].heading_picture = 2;
    const picture = try encode(a, &bullet, .heading_picture);
    defer a.free(picture);
    try std.testing.expectEqualStrings("HPS9", picture[0..4]);
    try std.testing.expectEqualSlices(u8, both[84..], picture[84..116]);
    try std.testing.expectEqual(@as(u32, 2), std.mem.readInt(u32, picture[116..120], .little));
}
test "HWP5 paragraph shapes wire preserves signed and optional zero with allocation failures" {
    try @import("../testing/allocation_failures.zig").check(allocationCase, .{});
}
