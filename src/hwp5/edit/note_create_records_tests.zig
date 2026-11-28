const std = @import("std");
const records = @import("note_create_records.zig");
const RecordIterator = @import("../record.zig").Iterator;
const a = std.testing.allocator;
const modern = @import("../version.zig").Version{ .raw = 0x05010001 };

fn options() records.Options {
    return .{
        .kind = .footnote,
        .number = 1,
        .instance_id = 0x7cacaf75,
        .paragraph_shape = 10,
        .character_shape = 4,
        .style = 11,
        .body = "각주입니다.",
    };
}

test "HWP5 note fragment exact observed footnote bytes and no line cache" {
    var fragment = try records.create(a, modern, options(), 0, 4096);
    defer fragment.deinit();
    try std.testing.expectEqualSlices(u8, &.{ 17, 0, 32, 32, 'n', 'f', 0, 0, 0, 0, 0, 0, 0, 0, 17, 0 }, &fragment.anchor_bytes);
    const tags = [_]u10{ 71, 72, 66, 67, 68, 71 };
    const levels = [_]u10{ 1, 2, 2, 3, 3, 3 };
    const expected = [_][]const u8{
        "20206e6601000000000029000000000075afac7c",
        "01000000000000000000000000000000",
        "10000080000004000a000b00010000000000000000000000",
        "12006f6e746100000000000000001200200001acfcc885c7c8b2e4b22e000d00",
        "0000000004000000",
        "6f6e7461010000000100000000002900",
    };
    var it = RecordIterator.init(fragment.records, .{});
    for (tags, levels, expected) |tag, level, hex| {
        const item = (try it.next()).?;
        try std.testing.expectEqual(tag, item.tag);
        try std.testing.expectEqual(level, item.level);
        var bytes: [32]u8 = undefined;
        try std.testing.expectEqualSlices(u8, try std.fmt.hexToBytes(&bytes, hex), item.payload);
    }
    try std.testing.expectEqual(null, try it.next());
}

test "HWP5 note fragment endnote numbering, invalid body, limits and allocation failures" {
    var opts = options();
    opts.kind = .endnote;
    opts.number = 42;
    opts.body = "끝😀";
    var fragment = try records.create(a, modern, opts, 1, 4096);
    defer fragment.deinit();
    try std.testing.expectEqualSlices(u8, "  ne", fragment.anchor_bytes[2..6]);
    var it = RecordIterator.init(fragment.records, .{});
    for (0..5) |_| _ = (try it.next()).?;
    const numbering = (try it.next()).?;
    const auto = try @import("../body/number_control.zig").Auto.parse(numbering.payload[4..]);
    try std.testing.expectEqual(@as(u4, 2), auto.header.kind());
    try std.testing.expectEqual(@as(u16, 42), auto.header.number);
    try std.testing.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator, valid: records.Options) !void {
            var result = try records.create(allocator, modern, valid, 1, 4096);
            result.deinit();
        }
    }.run, .{opts});
    try std.testing.expectError(error.UnsupportedNoteCreationProfile, records.create(a, .{ .raw = 0x05000300 }, opts, 0, 4096));
    try std.testing.expectError(error.LimitExceeded, records.create(a, modern, opts, 1022, 4096));
    try std.testing.expectError(error.LimitExceeded, records.create(a, modern, opts, 0, fragment.records.len - 1));
    opts.body = "한\n줄";
    try std.testing.expectError(error.InvalidNoteBody, records.create(a, modern, opts, 0, 4096));
}
