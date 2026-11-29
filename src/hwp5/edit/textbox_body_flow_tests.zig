const std = @import("std");
const a = std.testing.allocator;
const flow = @import("textbox_body_flow.zig");
const Session = @import("style_preservation.zig").Session;
const History = @import("editor_history.zig").History;
const Source = @import("../text_source.zig").Source;
const selector: @import("object_outer_margins.zig").Selector = .{ .section = 0, .kind = .textbox, .node = 12 };

fn fixture(name: []const u8) ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, name, a, .limited(1024 * 1024));
}

fn expectOnlyFlow(before: []const u8, after: []const u8, expected: flow.Mode, side: flow.Side, mask: u32) !void {
    var old = try Source.open(a, before);
    defer old.deinit();
    var next = try Source.open(a, after);
    defer next.deinit();
    const x = try old.decodeSection(a, 0);
    defer a.free(x);
    const y = try next.decodeSection(a, 0);
    defer a.free(y);
    const flags_offset = 1005; // Independently framed Section0, control11.
    try std.testing.expectEqual(x.len, y.len);
    try std.testing.expectEqualSlices(u8, x[0..flags_offset], y[0..flags_offset]);
    try std.testing.expectEqualSlices(u8, x[flags_offset + 4 ..], y[flags_offset + 4 ..]);
    const flags = std.mem.readInt(u32, x[flags_offset..][0..4], .little);
    const changed = std.mem.readInt(u32, y[flags_offset..][0..4], .little);
    try std.testing.expectEqual(flags & ~mask, changed & ~mask);
    try std.testing.expectEqual(@as(u32, @backingInt(expected)), (changed >> 21) & 7);
    try std.testing.expectEqual(@as(u32, @backingInt(side)), (changed >> 24) & 3);
    var old_count: usize = 0;
    var new_count: usize = 0;
    for (old.file.entries, 0..) |entry, index| {
        if (entry.kind != 2) continue;
        old_count += 1;
        const path = try old.file.rootRelativePath(index);
        if (std.mem.eql(u8, path, "/BodyText/Section0")) continue;
        const saved = try next.file.readStream(a, path);
        try std.testing.expectEqualSlices(u8, entry.content, saved);
    }
    for (next.file.entries) |entry| if (entry.kind == 2) {
        new_count += 1;
    };
    try std.testing.expectEqual(old_count, new_count);
}

test "H5 textbox body flow Table70 flag only roundtrip history and reopen" {
    const bytes = try fixture("tools/pages-demo/fixtures/hwp5-textbox-outer-margins.hwp");
    defer a.free(bytes);
    const s = try Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var history = try History.initV2(a, s, .{});
    defer history.deinit();
    const before = try s.textboxBodyFlow(selector);
    try std.testing.expect(before.editable);
    try std.testing.expectEqual(@as(?flow.Mode, .square), before.mode);
    try std.testing.expectEqual(@as(u32, 11), before.target.control_node);
    const baseline = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(baseline.bytes);
    const change: flow.Request = .{ .target = before.target, .expected = .square, .expected_side = before.side, .mode = .top_and_bottom, .side = before.side };
    try std.testing.expect(try history.apply(s, .{ .edit_textbox_body_flow = change }));
    try std.testing.expectEqual(@as(u32, 1), history.revision());
    try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
    const edited = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(edited.bytes);
    try expectOnlyFlow(baseline.bytes, edited.bytes, .top_and_bottom, before.side, 7 << 21);

    const reopened = try Session.open(a, edited.bytes);
    defer reopened.close();
    reopened.enableHistoryDelta();
    var reopened_history = try History.initV2(a, reopened, .{});
    defer reopened_history.deinit();
    const reread = try reopened.textboxBodyFlow(selector);
    try std.testing.expect(reread.editable);
    try std.testing.expectEqual(@as(?flow.Mode, .top_and_bottom), reread.mode);
    try std.testing.expect(try reopened_history.apply(reopened, .{ .edit_textbox_body_flow = .{
        .target = reread.target,
        .expected = .top_and_bottom,
        .expected_side = reread.side,
        .mode = .square,
        .side = reread.side,
    } }));
    const reversed = try reopened.save(a, .{ .allow_stale_layout = true });
    defer a.free(reversed.bytes);
    try expectOnlyFlow(edited.bytes, reversed.bytes, .square, reread.side, 7 << 21);

    try std.testing.expect(try history.undo(s));
    try std.testing.expectError(error.StaleMutationEpoch, history.apply(s, .{ .edit_textbox_body_flow = change }));
    const restored = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(restored.bytes);
    try std.testing.expectEqualSlices(u8, baseline.bytes, restored.bytes);
    try std.testing.expect(try history.redo(s));
    const redone = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try std.testing.expectEqualSlices(u8, edited.bytes, redone.bytes);
}

test "H5 textbox body flow raw1 fixture does not authorize Table70 edit" {
    const bytes = try fixture("tools/pages-demo/fixtures/hwp5-textbox-vertical-margins.hwp");
    defer a.free(bytes);
    const s = try Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var history = try History.initV2(a, s, .{});
    defer history.deinit();
    const before = try s.textboxBodyFlow(selector);
    try std.testing.expectEqual(@as(u32, 2753296), before.flags);
    try std.testing.expect(before.mode == null and !before.editable);
    try std.testing.expectError(error.TextboxBodyFlowReadOnly, history.apply(s, .{ .edit_textbox_body_flow = .{
        .target = before.target,
        .expected = .top_and_bottom,
        .expected_side = before.side,
        .mode = .square,
        .side = before.side,
    } }));
    try std.testing.expectEqual(@as(u32, 0), history.revision());
}

test "H5 textbox body flow Square direction writes and dormant direction roundtrip" {
    const bytes = try fixture("tools/pages-demo/fixtures/hwp5-textbox-outer-margins.hwp");
    defer a.free(bytes);
    const s = try Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var history = try History.initV2(a, s, .{});
    defer history.deinit();

    for ([_]flow.Side{ .left_only, .right_only, .both_sides, .largest_only }) |side| {
        const observed = try s.textboxBodyFlow(selector);
        const baseline = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(baseline.bytes);
        const request: flow.Request = .{ .target = observed.target, .expected = .square, .expected_side = observed.side, .mode = .square, .side = side };
        try std.testing.expect(try history.apply(s, .{ .edit_textbox_body_flow = request }));
        const edited = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(edited.bytes);
        try expectOnlyFlow(baseline.bytes, edited.bytes, .square, side, 3 << 24);
        try std.testing.expectEqual(side, (try s.textboxBodyFlow(selector)).side);
    }

    const square = try s.textboxBodyFlow(selector);
    var request: flow.Request = .{ .target = square.target, .expected = .square, .expected_side = .largest_only, .mode = .top_and_bottom, .side = .both_sides };
    try std.testing.expectError(error.UnsupportedTextboxBodyFlowSide, history.apply(s, .{ .edit_textbox_body_flow = request }));
    request.side = .largest_only;
    try std.testing.expect(try history.apply(s, .{ .edit_textbox_body_flow = request }));
    const dormant = try s.textboxBodyFlow(selector);
    try std.testing.expectEqual(@as(?flow.Mode, .top_and_bottom), dormant.mode);
    try std.testing.expectEqual(flow.Side.largest_only, dormant.side);
    request = .{ .target = dormant.target, .expected = .top_and_bottom, .expected_side = .largest_only, .mode = .top_and_bottom, .side = .both_sides };
    try std.testing.expectError(error.UnsupportedTextboxBodyFlowSide, history.apply(s, .{ .edit_textbox_body_flow = request }));
    request.mode = .square;
    try std.testing.expectError(error.UnsupportedTextboxBodyFlowSide, history.apply(s, .{ .edit_textbox_body_flow = request }));
    request.side = .largest_only;
    try std.testing.expect(try history.apply(s, .{ .edit_textbox_body_flow = request }));
    try std.testing.expectEqual(flow.Side.largest_only, (try s.textboxBodyFlow(selector)).side);
}
