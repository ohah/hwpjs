//! Tab and line break typed, pasted and deleted as characters of one paragraph.
const std = @import("std");
const a = std.testing.allocator;
const edit = @import("style_preservation.zig");
const History = @import("editor_history.zig").History;

const at = 16; // The first paragraph of a new document starts with two section controls.
const tab = [_]u16{ 9, 4000, 0, 256, 0, 0, 0, 9 };

fn splice(start: u32, end: u32, utf8: []const u8) edit.Command {
    return .{ .splice_text = .{ .section = 0, .paragraph = 0, .start_unit = at + start, .end_unit = at + end, .utf8 = utf8 } };
}
fn expectBody(session: *edit.Session, expected: []const u16) !void {
    const bytes = try session.copyText(a, 0, 0);
    defer a.free(bytes);
    const units = try a.alloc(u16, bytes.len / 2);
    defer a.free(units);
    for (units, 0..) |*unit, i| unit.* = std.mem.readInt(u16, bytes[i * 2 ..][0..2], .little);
    try std.testing.expectEqualSlices(u16, expected, units[at .. units.len - 1]);
    try std.testing.expectEqual(@as(u16, 13), units[units.len - 1]);
}
fn saved(session: *edit.Session) ![]u8 {
    return (try session.save(a, .{ .allow_stale_layout = true })).bytes;
}

test "typed tab and line break become HWP5 controls through save undo and redo" {
    const input = try @import("../../new_document/root.zig").hwp5(a);
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    const states = [_][]const u16{
        &.{},
        &.{'A'},
        &([_]u16{'A'} ++ tab),
        &([_]u16{'A'} ++ tab ++ [_]u16{'B'}),
        &([_]u16{'A'} ++ tab ++ [_]u16{ 'B', 10 }),
        &([_]u16{'A'} ++ tab ++ [_]u16{ 'B', 10, 'C' }),
        &([_]u16{'A'} ++ tab ++ [_]u16{ 'B', 'C' }),
        &.{ 'A', 'B', 'C' },
        &([_]u16{ 'A', 'x' } ++ tab ++ [_]u16{ 'y', 10, 'z', 'C' }),
        &.{ 'A', 'Q' },
    };
    const commands = [_]edit.Command{
        splice(0, 0, "A"),
        splice(1, 1, "\t"),
        splice(9, 9, "B"),
        splice(10, 10, "\n"),
        splice(11, 11, "C"),
        splice(10, 11, ""),
        splice(1, 9, ""),
        splice(1, 2, "x\ty\nz"),
        splice(1, 14, "Q"),
    };
    for (commands, 1..) |command, i| {
        try std.testing.expect(try history.apply(session, command));
        try expectBody(session, states[i]);
        const bytes = try saved(session);
        defer a.free(bytes);
        const reopened = try edit.Session.open(a, bytes);
        defer reopened.close();
        try expectBody(reopened, states[i]);
    }
    const last = try saved(session);
    defer a.free(last);
    var i = commands.len;
    while (i > 0) {
        i -= 1;
        try std.testing.expect(try history.undo(session));
        try expectBody(session, states[i]);
    }
    const first = try saved(session);
    defer a.free(first);
    try std.testing.expectEqualSlices(u8, input, first);
    for (commands, 1..) |_, next| {
        try std.testing.expect(try history.redo(session));
        try expectBody(session, states[next]);
    }
    const redone = try saved(session);
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, last, redone);
}

test "tabs of an opened file delete whole and refuse a cut inside" {
    const input = try @import("../../new_document/root.zig").hwp5(a);
    defer a.free(input);
    const first = try edit.Session.open(a, input);
    defer first.close();
    try first.apply(splice(0, 0, "가\t나\n다"));
    const bytes = try saved(first);
    defer a.free(bytes);
    const session = try edit.Session.open(a, bytes);
    defer session.close();
    session.enableHistoryDelta();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    try std.testing.expectError(error.SplitControlToken, history.apply(session, splice(0, 4, "")));
    try std.testing.expectError(error.SplitControlToken, history.apply(session, splice(5, 5, "x")));
    try std.testing.expectError(error.UnsupportedTextControl, history.apply(session, splice(0, 0, "a\rb")));
    try std.testing.expectEqual(@as(u32, 0), history.revision());
    // The two section controls before the text stay protected.
    try std.testing.expectError(error.UnsupportedControlDeletion, history.apply(session, .{ .splice_text = .{ .section = 0, .paragraph = 0, .start_unit = 0, .end_unit = at + 9, .utf8 = "" } }));
    try std.testing.expect(try history.apply(session, splice(0, 10, "")));
    try expectBody(session, &.{ 10, '다' });
    try std.testing.expect(try history.apply(session, splice(0, 1, "\t")));
    try expectBody(session, &(tab ++ [_]u16{'다'}));
    try std.testing.expect(try history.undo(session));
    try std.testing.expect(try history.undo(session));
    const restored = try saved(session);
    defer a.free(restored);
    try std.testing.expectEqualSlices(u8, bytes, restored);
}
