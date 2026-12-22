//! Split and join of a paragraph that owns section settings and an equation.
const std = @import("std");
const a = std.testing.allocator;
const physical = @import("object_paragraph_structure.zig");
const Session = @import("style_preservation.zig").Session;
const History = @import("editor_history.zig").History;
const fixture = @embedFile("test_fixtures/own-equation-create-ad090cb4.hwp");
const limits: physical.Limits = .{ .char_shapes = 1000, .max_bytes = 4_000_000 };

const Source = struct {
    bytes: []u8,
    version: @import("../version.zig").Version,

    fn open() !Source {
        var source = try @import("../text_source.zig").Source.open(a, fixture);
        defer source.deinit();
        return .{ .bytes = try source.decodeSection(a, 0), .version = source.header.version() };
    }
};
const Shape = struct { units: u32, controls: usize, lines: u16, last: bool };
fn shapes(bytes: []const u8, out: []Shape) !usize {
    var count: usize = 0;
    var records = @import("../record.zig").Iterator.init(bytes, .{});
    while (try records.next()) |row| {
        if (row.tag == 66) {
            const units = std.mem.readInt(u32, row.payload[0..4], .little);
            out[count] = .{ .units = units & 0x7fffffff, .controls = 0, .lines = std.mem.readInt(u16, row.payload[16..18], .little), .last = units >> 31 == 1 };
            count += 1;
        } else if (row.tag == 71 and row.level == 1) out[count - 1].controls += 1;
    }
    return count;
}
fn there(allocator: std.mem.Allocator, source: Source, unit: u32) !void {
    const cut = try physical.split(allocator, source.bytes, source.version, .{ .paragraph = 0, .unit = unit, .instance_id = 0x7001 }, limits);
    defer allocator.free(cut);
    const back = try physical.join(allocator, cut, source.version, 0, limits);
    defer allocator.free(back);
    // Nothing is on the right side, so even the line cache comes back.
    if (unit == 24) try std.testing.expectEqualSlices(u8, source.bytes, back);
}

test "object paragraph gives every control to the side of its anchor" {
    const source = try Source.open();
    defer a.free(source.bytes);
    var rows: [4]Shape = undefined;
    try std.testing.expectEqual(@as(usize, 1), try shapes(source.bytes, &rows));
    const whole = rows[0];
    try std.testing.expectEqual(@as(usize, 3), whole.controls);
    for ([_]struct { unit: u32, left: Shape, right: Shape }{
        .{ .unit = 16, .left = .{ .units = 17, .controls = 2, .lines = 0, .last = false }, .right = .{ .units = 9, .controls = 1, .lines = 0, .last = true } },
        .{ .unit = 24, .left = .{ .units = 25, .controls = 3, .lines = whole.lines, .last = false }, .right = .{ .units = 1, .controls = 0, .lines = 0, .last = true } },
    }) |case| {
        const cut = try physical.split(a, source.bytes, source.version, .{ .paragraph = 0, .unit = case.unit, .instance_id = 0x7001 }, limits);
        defer a.free(cut);
        try std.testing.expectEqual(@as(usize, 2), try shapes(cut, &rows));
        try std.testing.expectEqualDeep(case.left, rows[0]);
        try std.testing.expectEqualDeep(case.right, rows[1]);
        try there(a, source, case.unit);
    }
}

test "object paragraph structure frees everything at each allocation failure" {
    const source = try Source.open();
    defer a.free(source.bytes);
    try std.testing.checkAllAllocationFailures(a, there, .{ source, 16 });
}

test "object paragraph structure refuses places that would move settings or cut a control" {
    const source = try Source.open();
    defer a.free(source.bytes);
    for ([_]struct { unit: u32, id: u32 = 0x7001, expected: anyerror }{
        .{ .unit = 0, .expected = error.UnsupportedSectionAnchorRelocation },
        .{ .unit = 8, .expected = error.UnsupportedColumnAnchorRelocation },
        .{ .unit = 20, .expected = error.SplitControlToken },
        .{ .unit = 25, .expected = error.InvalidTextPosition },
        .{ .unit = 24, .id = 0, .expected = error.InvalidParagraphInstanceId },
    }) |case| try std.testing.expectError(case.expected, physical.split(a, source.bytes, source.version, .{ .paragraph = 0, .unit = case.unit, .instance_id = case.id }, limits));
    try std.testing.expectError(error.InvalidParagraph, physical.split(a, source.bytes, source.version, .{ .paragraph = 1, .unit = 0, .instance_id = 0x7001 }, limits));
    try std.testing.expectError(error.LimitExceeded, physical.split(a, source.bytes, source.version, .{ .paragraph = 0, .unit = 24, .instance_id = 0x7001 }, .{ .char_shapes = 1000, .max_bytes = source.bytes.len }));
    try std.testing.expectError(error.ParagraphOwnerMismatch, physical.join(a, source.bytes, source.version, 0, limits));
}

test "object paragraph split restores unsaved text and history at each allocation failure" {
    var step: usize = 0;
    while (true) : (step += 1) {
        var failing = std.testing.FailingAllocator.init(a, .{});
        const session = try Session.open(failing.allocator(), fixture);
        defer session.close();
        var history = try History.init(failing.allocator(), session, 8, 8_000_000);
        defer history.deinit();
        try std.testing.expect(try history.apply(session, .{ .splice_text = .{ .section = 0, .paragraph = 0, .start_unit = 24, .end_unit = 24, .utf8 = "뒤 글" } }));
        const before = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(before.bytes);
        failing.fail_index = failing.alloc_index + step;
        // One character is selected, so the split first deletes it.
        const done = history.apply(session, .{ .split_paragraph = .{ .section = 0, .paragraph = 0, .at_unit = 24, .end_unit = 25 } });
        failing.fail_index = std.math.maxInt(usize);
        if (done) |changed| {
            try std.testing.expect(changed);
            try std.testing.expectEqual(@as(usize, 2), try session.paragraphCount(0));
            try std.testing.expect(try history.undo(session));
        } else |err| try std.testing.expectEqual(error.OutOfMemory, err);
        try std.testing.expectEqual(@as(usize, 1), try session.paragraphCount(0));
        const after = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(after.bytes);
        try std.testing.expectEqualSlices(u8, before.bytes, after.bytes);
        if (done) |_| break else |_| {}
    }
    try std.testing.expect(step > 100);
}
