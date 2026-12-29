//! Derive standalone drawing test fixtures from the two standalone lines in shapeline.hwp.
const std = @import("std");

pub const Shape = enum { ellipse, specified_arc, alternate_arc, truncated_arc, polygon, curve, truncated_curve, observed_polygon, observed_curve, truncated_observed_curve };

pub fn derive(a: std.mem.Allocator, input: []const u8, shape: Shape) ![]u8 {
    const identity, const tag = switch (shape) {
        .ellipse => .{ "lle$lle$", @import("../body/shape_ellipse.zig").tag },
        .specified_arc, .alternate_arc, .truncated_arc => .{ "cra$cra$", @import("../body/shape_arc.zig").tag },
        .polygon, .observed_polygon => .{ "lop$lop$", @import("../body/shape_polygon.zig").tag },
        .curve, .truncated_curve, .observed_curve, .truncated_observed_curve => .{ "ruc$ruc$", @import("../body/shape_curve.zig").tag },
    };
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
            if (shape == .polygon or shape == .curve or shape == .truncated_curve) {
                std.mem.writeInt(i16, payload[0..2], 3, .little);
                const axes = [_]i32{ 250, 1250, 750, 500, 500, 1500 };
                for (axes, 0..) |value, i| std.mem.writeInt(i32, payload[2 + 4 * i ..][0..4], value, .little);
                payload[26..28].* = .{ 0, 1 };
            }
            // Raw layouts from sampled HWP5 polygon and curve leaves.
            const observed_polygon = "\x04\x00\x00\x00\xf6\x05\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\xf6\x05\x00\x00\xf6\x05\x00\x00\xf6\x05\x00\x00\xf6\x05\x00\x00\x00\x00\x00\x00\x0d\x00\x10\x00";
            const observed_curve = "\x03\x00\x00\x00\x92\x06\x00\x00\x00\x00\x00\x00\x06\x00\x00\x00\x56\x15\x00\x00\xc1\x08\x00\x00\x66\x2b\x00\x00\x01\x01\x00\x00\x00\x00";
            const drawing_payload = switch (shape) {
                .ellipse => &payload,
                .specified_arc => payload[0..28],
                .alternate_arc => payload[3..28],
                .truncated_arc => payload[3..27],
                .polygon => payload[0..26],
                .curve => payload[0..28],
                .truncated_curve => payload[0..27],
                .observed_polygon => observed_polygon,
                .observed_curve => observed_curve,
                .truncated_observed_curve => observed_curve[0 .. observed_curve.len - 1],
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
