const std = @import("std");
const a = std.testing.allocator;

test "cell background HWP5 explicit no-fill construction derives RGB including black" {
    for ([_]usize{ 36, 40 }) |length| for ([_]u32{ 0, 0x123456 }) |color| {
        const original: [40]u8 = @splat(0);
        const input = original[0..length];
        const patch = try @import("cell_background_values.zig").solidPatch(input, color);
        try std.testing.expectEqual(@as(?u32, color), patch.background.?.solid.hatch_color);
        const output = try @import("border_fill_payload_patch.zig").write(a, input, patch, 4096);
        defer a.free(output);
        const same = try @import("border_fill_payload_patch.zig").write(a, input, .{ .background = .{ .solid = .{ .color = color } } }, 4096);
        defer a.free(same);
        try std.testing.expectEqualSlices(u8, output, same);
        const wire = ((color >> 16) & 255) | (color & 0xff00) | ((color & 255) << 16);
        try std.testing.expectEqual(length + 12, output.len);
        try std.testing.expectEqualSlices(u8, input[0..32], output[0..32]);
        try std.testing.expectEqual(@as(u32, 1), std.mem.readInt(u32, output[32..36], .little));
        try std.testing.expectEqual(wire, std.mem.readInt(u32, output[36..40], .little));
        try std.testing.expectEqual(wire, std.mem.readInt(u32, output[40..44], .little));
        try std.testing.expectEqual(@as(i32, -1), std.mem.readInt(i32, output[44..48], .little));
        try std.testing.expectEqualSlices(u8, input[36..], output[48..]);
        try std.testing.expectEqualSlices(u8, &@as([40]u8, @splat(0)), &original);
    };
}

test "cell background HWP5 a new fill replaces every kind of old fill" {
    // Fill kinds: unknown, none with a stray byte, none with an extension, picture, radial gradient.
    var unknown: [41]u8 = @splat(0);
    std.mem.writeInt(u32, unknown[32..36], 8, .little);
    var stray: [41]u8 = @splat(0);
    stray[40] = 1;
    var extended: [41]u8 = @splat(0);
    std.mem.writeInt(u32, extended[36..40], 1, .little);
    var image: [46]u8 = @splat(0);
    std.mem.writeInt(u32, image[32..36], 2, .little);
    var radial: [70]u8 = @splat(0);
    std.mem.writeInt(u32, radial[32..36], 4, .little);
    radial[36] = 2;
    std.mem.writeInt(u32, radial[53..57], 2, .little);
    std.mem.writeInt(u32, radial[65..69], 1, .little);
    const write = @import("border_fill_payload_patch.zig").write;
    for ([_][]const u8{ &unknown, &stray, &extended, &image, &radial }) |original| {
        const patch = try @import("cell_background_values.zig").solidPatch(original, 0x123456);
        const solid = try write(a, original, patch, 4096);
        defer a.free(solid);
        try std.testing.expectEqualSlices(u8, original[0..32], solid[0..32]);
        try std.testing.expectEqualSlices(u8, &.{ 1, 0, 0, 0, 0x12, 0x34, 0x56, 0, 0x12, 0x34, 0x56, 0, 0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0 }, solid[32..]);
        const cleared = try write(a, original, .{ .background = .none }, 4096);
        defer a.free(cleared);
        try std.testing.expectEqualSlices(u8, &@as([8]u8, @splat(0)), cleared[32..]);
    }
}

test "cell background HWP5 COW preserves source and borders under allocation failures" {
    try std.testing.checkAllAllocationFailures(a, struct {
        fn run(alloc: std.mem.Allocator) !void {
            var original: std.ArrayList(u8) = .empty;
            defer original.deinit(alloc);
            var mapping: [60]u8 = @splat(0);
            std.mem.writeInt(i32, mapping[32..36], 1, .little);
            var payload: [48]u8 = @splat(0);
            std.mem.writeInt(u32, payload[32..36], 1, .little);
            std.mem.writeInt(u32, payload[36..40], 0x112233, .little);
            std.mem.writeInt(u32, payload[40..44], 0x445566, .little);
            std.mem.writeInt(i32, payload[44..48], -1, .little);
            try @import("../record_writer.zig").append(alloc, &original, 17, 0, &mapping, 4096);
            try @import("../record_writer.zig").append(alloc, &original, 20, 1, &payload, 4096);
            const entries = [_]@import("cell_background_values.zig").Entry{.{ .edit = .{ .section = 0, .table_node = 1, .list_node = 2, .color = 0x123456 }, .source_id = 1 }};
            var result = try @import("cell_background_write.zig").info(alloc, original.items, .{ .raw = 0x05000000 }, &entries, 4096);
            defer result.deinit(alloc);
            try std.testing.expectEqual(@as(u16, 2), result.refs[0].id);
            const original_resource = try @import("border_fill_docinfo_patch.zig").resource(result.bytes, 1);
            try std.testing.expectEqualSlices(u8, &payload, original_resource);
            const changed = try @import("border_fill_docinfo_patch.zig").resource(result.bytes, 2);
            var expected = payload;
            std.mem.writeInt(u32, expected[36..40], 0x563412, .little);
            try std.testing.expectEqualSlices(u8, &expected, changed);
        }
    }.run, .{});
}

test "cell background HWP5 batch deduplicates many shared owners into one clone" {
    var original: std.ArrayList(u8) = .empty;
    defer original.deinit(a);
    var mapping: [60]u8 = @splat(0);
    std.mem.writeInt(i32, mapping[32..36], 1, .little);
    var payload: [48]u8 = @splat(0);
    std.mem.writeInt(u32, payload[32..36], 1, .little);
    std.mem.writeInt(u32, payload[36..40], 0x112233, .little);
    std.mem.writeInt(u32, payload[40..44], 0x445566, .little);
    std.mem.writeInt(i32, payload[44..48], -1, .little);
    try @import("../record_writer.zig").append(a, &original, 17, 0, &mapping, 4096);
    try @import("../record_writer.zig").append(a, &original, 20, 1, &payload, 4096);
    var entries: [128]@import("cell_background_values.zig").Entry = undefined;
    for (&entries, 0..) |*entry, index| entry.* = .{ .edit = .{ .section = index % 4, .table_node = 1, .list_node = @intCast(index + 2), .color = 0x123456 }, .source_id = 1 };
    var prepared = try @import("cell_background_write.zig").info(a, original.items, .{ .raw = 0x05000000 }, &entries, 4096);
    defer prepared.deinit(a);
    try std.testing.expectEqual(@as(usize, 4), prepared.sections.count());
    try std.testing.expectEqual(original.items.len + 52, prepared.bytes.len);
    for (entries) |entry| try std.testing.expectEqual(@as(?u16, 2), prepared.lookup(entry.edit.section, entry.edit.table_node, entry.edit.list_node));
}
