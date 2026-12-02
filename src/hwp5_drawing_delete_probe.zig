const std = @import("std");
const a = std.testing.allocator;
const edit = @import("hwp5/edit/style_preservation.zig");
const History = @import("hwp5/edit/history_v2.zig").History;

fn open(name: []const u8) !*edit.Session {
    const path = try std.fmt.allocPrint(a, "apps/docs/docs/public/editor/fixtures/{s}.hwp", .{name});
    defer a.free(path);
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(8 * 1024 * 1024));
    defer a.free(bytes);
    const session = try edit.Session.open(a, bytes);
    session.enableHistoryDelta();
    return session;
}

fn save(s: *edit.Session) ![]u8 {
    return (try s.save(a, .{ .allow_stale_layout = true })).bytes;
}

test "H5 drawing deletion preserves same-host rectangle and textbox peers" {
    const Cohort = struct { name: []const u8, component: usize, unit: u32, body: bool };
    for ([_]Cohort{
        .{ .name = "shaperect", .component = 13, .unit = 16, .body = false },
        .{ .name = "shaperect", .component = 16, .unit = 24, .body = true },
        .{ .name = "hwp5-textbox-outer-margins", .component = 12, .unit = 351, .body = true },
    }) |cohort| {
        const s = try open(cohort.name);
        defer s.close();
        const history = try History.create(a, s, .{});
        defer history.deinit();
        const request = try s.hwp5DrawingDeletionTarget(a, 0, cohort.component);
        try std.testing.expectEqual(cohort.unit, request.current_unit);
        try std.testing.expectEqual(cohort.body, request.owner.body != null);
        try std.testing.expectError(error.HistoryProtocol2Required, s.apply(.{ .delete_drawing = request }));
        const before = try save(s);
        defer a.free(before);
        const text = try s.copyText(a, 0, request.paragraph);
        defer a.free(text);
        const count = try s.paragraphCount(0);
        const peers = try s.drawingAnchors(a, 0);
        defer a.free(peers);
        try std.testing.expect(try history.applyBatch(s, &.{.{ .delete_drawing = request }}));
        try std.testing.expectError(error.StaleMutationEpoch, history.applyBatch(s, &.{.{ .delete_drawing = request }}));
        try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
        const after = try save(s);
        defer a.free(after);
        try @import("hwp5/chart/delete_verify.zig").verify(a, before, after, 0);
        const reopened = try edit.Session.open(a, after);
        defer reopened.close();
        const kept = try reopened.drawingAnchors(a, 0);
        defer a.free(kept);
        try std.testing.expectEqual(peers.len - 1, kept.len);
        var i: usize = 0;
        for (peers) |peer| {
            if (peer.control_node == request.control) continue;
            try std.testing.expectEqual(peer.current_unit - @as(u32, if (peer.paragraph == request.paragraph and peer.current_unit > cohort.unit) 8 else 0), kept[i].current_unit);
            i += 1;
        }
        try std.testing.expectEqual(count - @intFromBool(cohort.body), try reopened.paragraphCount(0));
        const text_after = try reopened.copyText(a, 0, request.paragraph);
        defer a.free(text_after);
        const offset = @as(usize, cohort.unit) * 2;
        try std.testing.expectEqualSlices(u8, text[0..offset], text_after[0..offset]);
        try std.testing.expectEqualSlices(u8, text[offset + 16 ..], text_after[offset..]);
        try std.testing.expect(try history.undo(s));
        const undone = try save(s);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);
        try std.testing.expect(try history.redo(s));
        const redone = try save(s);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, after, redone);
    }
}

test "H5 drawing deletion refuses captioned textbox and noncomponent selectors" {
    const captioned = try open("textbox");
    defer captioned.close();
    try std.testing.expectError(error.UnsupportedDrawingDeletionOwner, captioned.hwp5DrawingDeletionTarget(a, 0, 19));
    const rectangle = try open("shaperect");
    defer rectangle.close();
    try std.testing.expectError(error.UnsupportedDrawingDeletionOwner, rectangle.hwp5DrawingDeletionTarget(a, 0, 14));
}
