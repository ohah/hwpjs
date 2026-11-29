//! Derive standalone drawing test fixtures from the two standalone lines in shapeline.hwp.
const std = @import("std");

pub const Shape = enum { ellipse, specified_arc, alternate_arc };

pub fn derive(a: std.mem.Allocator, input: []const u8, shape: Shape) ![]u8 {
    const ellipse = @import("../body/shape_ellipse.zig");
    const arc = @import("../body/shape_arc.zig");
    const identity = if (shape == .ellipse) "lle$lle$" else "cra$cra$";
    const tag = if (shape == .ellipse) ellipse.tag else arc.tag;
    var source = try @import("../text_source.zig").Source.open(a, input);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var records = @import("../record.zig").Iterator.init(raw, .{});
    var next: std.ArrayList(u8) = .empty;
    defer next.deinit(a);
    const append = @import("../record_writer.zig").append;
    const max = 2 * 1024 * 1024;
    var components: usize = 0;
    var drawings: usize = 0;
    while (try records.next()) |record| {
        if (record.tag == 76 and std.mem.startsWith(u8, record.payload, "nil$nil$")) {
            const component = try a.dupe(u8, record.payload);
            defer a.free(component);
            @memcpy(component[0..8], identity);
            try append(a, &next, 76, record.level, component, max);
            components += 1;
        } else if (record.tag == 78) {
            var payload: [60]u8 = @splat(0);
            const words = [_]i32{ 0, 1000, 1000, 2000, 1000, 1000, 2000 };
            for (words, 0..) |value, i| std.mem.writeInt(i32, payload[4 * i ..][0..4], value, .little);
            const drawing_payload = switch (shape) {
                .ellipse => &payload,
                .specified_arc => payload[0..28],
                .alternate_arc => payload[3..28],
            };
            try append(a, &next, tag, record.level, drawing_payload, max);
            drawings += 1;
        } else {
            try next.appendSlice(a, record.raw);
        }
    }
    if (drawings != 2 or components != drawings) return error.UnexpectedFixture;
    const encoded = if (source.header.has(.compressed)) try @import("../../compression/raw_deflate.zig").encodeStored(a, next.items, max) else try a.dupe(u8, next.items);
    defer a.free(encoded);
    return @import("../../cfb/stream_replace.zig").rebuildExact(a, &source.file, "/BodyText/Section0", encoded, .{ .max_output_bytes = max });
}
