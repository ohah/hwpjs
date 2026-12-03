const std = @import("std");
const query = @import("hwp5/edit/drawing_list_print_sources.zig");
const allocator = std.testing.allocator;

test "HWP5 grouped textbox print list proves only the observed zero-tail source" {
    // Recreate the verified one-text derivative of the public group in memory.
    const fixture = try std.Io.Dir.cwd().readFileAlloc(
        std.testing.io,
        "apps/docs/docs/public/editor/fixtures/shapecontainer-2.hwp",
        allocator,
        .limited(8_000_000),
    );
    defer allocator.free(fixture);
    var source = try @import("hwp5/text_source.zig").Source.open(allocator, fixture);
    defer source.deinit();
    const original = try source.decodeSection(allocator, 0);
    defer allocator.free(original);
    var records = @import("hwp5/record.zig").Iterator.init(original, .{});
    var decoded: std.ArrayList(u8) = .empty;
    defer decoded.deinit(allocator);
    var tail: usize = undefined;
    for (0..26) |index| {
        const record = (try records.next()) orelse return error.IncompleteTestFixture;
        if (index == 18) {
            const nested = record.payload;
            try std.testing.expectEqualSlices(u8, "\x02\x00cer$cer$\xf1\xb5\xac\x3c", nested[288..]);
            var body: [298]u8 = undefined;
            @memcpy(body[0..294], nested[0..294]);
            body[288] = 1;
            @memcpy(body[294..], nested[298..302]);
            try @import("hwp5/record_writer.zig").append(allocator, &decoded, record.tag, record.level, &body, 8_000_000);
        } else {
            if (index == 20) tail = decoded.items.len + record.raw.len - record.payload.len + 20;
            try decoded.appendSlice(allocator, record.raw);
        }
    }
    const version = source.header.version();
    var current = try @import("hwp5/model_projection.zig").fromDecodedSections(allocator, version, &.{decoded.items});
    defer current.deinit(allocator);
    const paragraphs = current.sections[0].paragraphs;
    const rows = try query.read(allocator, decoded.items, version, paragraphs);
    defer allocator.free(rows);
    try std.testing.expectEqualDeep(@as([]const query.Source, &.{.{
        .control_node = 12,
        .root_node = 13,
        .parent_container_node = 18,
        .owner_node = 19,
        .list_node = 20,
        .paragraph_node = 21,
        .paragraph = 1,
    }}), rows);
    for ([_]usize{ 0, 12 }) |offset| {
        const byte = &decoded.items[tail + offset];
        try std.testing.expectEqual(@as(u8, 0), byte.*);
        byte.* = 1;
        defer byte.* = 0;
        const absent = try query.read(allocator, decoded.items, version, paragraphs);
        defer allocator.free(absent);
        try std.testing.expectEqual(@as(usize, 0), absent.len);
    }
    const glyph = &paragraphs[1].tokens[0].raw[0];
    glyph.* ^= 1;
    defer glyph.* ^= 1;
    const stale = try query.read(allocator, decoded.items, version, paragraphs);
    defer allocator.free(stale);
    try std.testing.expectEqual(@as(usize, 0), stale.len);
}
