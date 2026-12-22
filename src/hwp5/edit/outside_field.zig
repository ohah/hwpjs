//! An object goes next to a field, not into its edge. Right after a start marker
//! and right before an end marker there is no field text to stay in.
const std = @import("std");
const model = @import("../../model/document.zig");
const Iterator = @import("../body/text.zig").Iterator;
const marker_units = 8;

pub fn unit(a: std.mem.Allocator, paragraph: model.Paragraph, requested: u32) !u32 {
    const bytes = try @import("plain_text_content.zig").editableTextBytes(a, paragraph);
    defer a.free(bytes);
    var place = requested;
    while (try step(bytes, place)) |next| place = next;
    return place;
}

/// Another field can start or end at the place outside the first one. A step
/// never leads back: the markers it passes face away from the new place.
fn step(bytes: []const u8, place: u32) !?u32 {
    var tokens = try Iterator.init(bytes);
    while (try tokens.next()) |token| {
        const start = std.math.cast(u32, token.start_unit) orelse return error.LimitExceeded;
        if (start > place) return null;
        if (token.value != .control) continue;
        switch (token.value.control.code) {
            3 => if (start + marker_units == place) return start,
            4 => if (start == place) return start + marker_units,
            else => {},
        }
    }
    return null;
}

test "an object at the edge of a field goes outside every field that starts or ends there" {
    const t = std.testing;
    // Two fields share both edges, and an empty field follows them.
    const codes = [_]u16{ 'a', 3, 3, 'b', 4, 4, 3, 4, 'c', 13 };
    var bytes: std.ArrayList(u8) = .empty;
    defer bytes.deinit(t.allocator);
    for (codes) |code| {
        const units: usize = if (code == 3 or code == 4) marker_units else 1;
        const text = try bytes.addManyAsSlice(t.allocator, units * 2);
        @memset(text, 0);
        std.mem.writeInt(u16, text[0..2], code, .little);
        std.mem.writeInt(u16, text[(units - 1) * 2 ..][0..2], code, .little);
    }
    for ([_][2]u32{
        .{ 0, 0 },   .{ 1, 1 },   .{ 9, 1 },   .{ 17, 1 },
        .{ 18, 34 }, .{ 26, 34 }, .{ 34, 34 }, .{ 42, 34 },
        .{ 50, 50 }, .{ 51, 51 },
    }) |case| {
        var place = case[0];
        while (try step(bytes.items, place)) |next| place = next;
        try t.expectEqual(case[1], place);
    }
}
