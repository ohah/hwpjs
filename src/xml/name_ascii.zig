//! The ASCII part of the name productions as a table. Almost every name in a document is ASCII, and
//! deciding character by character through the full Unicode ranges dominated parsing.
const chars = @import("characters.zig");

const continues: [128]bool = table: {
    var values: [128]bool = undefined;
    for (&values, 0..) |*value, c| value.* = chars.nameContinue(c);
    break :table values;
};

/// How many leading bytes continue a name and are ASCII.
pub fn run(bytes: []const u8) usize {
    for (bytes, 0..) |byte, index| if (byte >= 0x80 or !continues[byte]) return index;
    return bytes.len;
}

test "ASCII name table agrees with the production for every byte" {
    const std = @import("std");
    for (0..256) |c| {
        const byte = [_]u8{@intCast(c)};
        try std.testing.expectEqual(@intFromBool(c < 0x80 and chars.nameContinue(@intCast(c))), run(&byte));
    }
    try std.testing.expectEqual(@as(usize, 6), run("hp:run id"));
    try std.testing.expectEqual(@as(usize, 0), run(""));
}
