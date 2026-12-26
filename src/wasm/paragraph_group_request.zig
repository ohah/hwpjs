//! Empties several stretches of text, such as the cells of a block, as one change.
//! The paragraphs of each stretch become one.
const std = @import("std");
const Format = @import("../model/document.zig").Format;
const plans = @import("paragraph_replace_commands.zig");
const request = @import("paragraph_replace_request.zig");

/// `counts` holds how many ranges each group has, as little-endian u32. The groups come in
/// document order. `run` applies the commands as one edit or leaves the document as it was.
pub fn apply(comptime format: Format, a: std.mem.Allocator, session: anytype, bytes: []const u8, counts: []const u8, comptime run: anytype) !void {
    if (counts.len == 0 or counts.len % 4 != 0 or bytes.len % 16 != 0) return error.InvalidParagraphGroups;
    const prepared = try a.alloc(plans.Plan(format), counts.len / 4);
    var ready: usize = 0;
    defer {
        for (prepared[0..ready]) |plan| plan.deinit(a);
        a.free(prepared);
    }
    var cursor: usize = 0;
    var total: usize = 0;
    var previous: u64 = 0;
    for (prepared, 0..) |*plan, i| {
        const ranges: usize = std.mem.readInt(u32, counts[i * 4 ..][0..4], .little);
        if (ranges == 0 or ranges > (bytes.len - cursor) / 16) return error.InvalidParagraphGroups;
        const group = bytes[cursor..][0 .. ranges * 16];
        const first = place(group[0..16]);
        if (i != 0 and first < previous) return error.InvalidParagraphGroups;
        previous = place(group[group.len - 16 ..][0..16]);
        plan.* = try request.prepare(format, a, session, group, "");
        ready += 1;
        cursor += group.len;
        total += plan.commands.len;
    }
    if (cursor != bytes.len) return error.InvalidParagraphGroups;
    const commands = try a.alloc(plans.Command(format), total);
    defer a.free(commands);
    // A change moves the paragraphs behind it, so the last group goes first.
    var written: usize = 0;
    var left = prepared.len;
    while (left > 0) {
        left -= 1;
        @memcpy(commands[written..][0..prepared[left].commands.len], prepared[left].commands);
        written += prepared[left].commands.len;
    }
    try run(session, commands);
}
fn place(range: *const [16]u8) u64 {
    return @as(u64, std.mem.readInt(u32, range[0..4], .little)) << 32 | std.mem.readInt(u32, range[4..8], .little);
}

test "paragraph groups empty separate stretches as one HWPX edit with one undo" {
    const a = std.testing.allocator;
    const editor = @import("../hwpx/editor_session.zig");
    const History = @import("../hwpx/editor_history.zig").History;
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/charshape.hwpx", a, .limited(4_000_000));
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    var bytes: [64]u8 = @splat(0);
    for ([_]u32{ 2, 3, 5, 6 }, 0..) |paragraph, i| {
        const text = try session.anchorText(0, paragraph);
        defer a.free(text);
        const units = try std.unicode.utf8ToUtf16LeAlloc(a, text);
        defer a.free(units);
        std.mem.writeInt(u32, bytes[i * 16 + 4 ..][0..4], paragraph, .little);
        std.mem.writeInt(u32, bytes[i * 16 + 12 ..][0..4], @intCast(units.len), .little);
    }
    const kept = try session.anchorText(0, 4);
    defer a.free(kept);
    const Run = struct {
        var history: History = undefined;
        fn run(target: *editor.Session, commands: []const plans.Command(.hwpx)) anyerror!void {
            _ = try history.applyBatch(target, commands);
        }
    };
    Run.history = try History.init(&session, 4, 4_000_000);
    defer Run.history.deinit();
    var counts: [8]u8 = @splat(0);
    std.mem.writeInt(u32, counts[0..4], 2, .little);
    std.mem.writeInt(u32, counts[4..8], 3, .little);
    try std.testing.expectError(error.InvalidParagraphGroups, apply(.hwpx, a, &session, &bytes, &counts, Run.run));
    std.mem.writeInt(u32, counts[4..8], 2, .little);
    try apply(.hwpx, a, &session, &bytes, &counts, Run.run);
    for ([_]u32{ 2, 3, 4 }, [_][]const u8{ "", kept, "" }) |paragraph, expected| {
        const text = try session.anchorText(0, paragraph);
        defer a.free(text);
        try std.testing.expectEqualStrings(expected, text);
    }
    try std.testing.expect(try Run.history.undo(&session));
    const restored = try session.save();
    defer a.free(restored);
    try std.testing.expectEqualSlices(u8, input, restored);
}
