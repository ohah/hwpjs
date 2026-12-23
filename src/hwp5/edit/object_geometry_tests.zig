//! Native source/History tests, awaiting a coordinated compiler slot.
const std = @import("std");
const t = @import("../../model/object_geometry.zig");
const edit = @import("style_preservation.zig");
const History = @import("editor_history.zig").History;
const a = std.testing.allocator;
fn observe(s: *const edit.Session, revision: u64) !t.Observation {
    const rows = try s.drawingSources(a, 0);
    defer a.free(rows);
    for (rows) |row| if (row.kind_id == 0x24726563) return s.objectGeometry(a, .{ .kind = .drawing, .section = 0, .node = @intCast(row.component_node) }, revision, .{ .session = "native-test", .serial = "0" });
    return error.MissingTextbox;
}
fn request(value: t.Observation) t.Request {
    return .{ .selector = value.selector, .owner = value.owner, .expected = value.frame, .historyRevision = value.historyRevision, .binding = value.binding, .patch = .{ .width = 20000, .height = 12000, .horizontalOffset = -500, .verticalOffset = 300, .treatAsCharacter = false } };
}
test "object geometry H5 textbox geometry preserves live text and supports one history transaction save undo redo reopen" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/textbox.hwp", a, .limited(8_000_000));
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    var initial = try observe(s, h.revision());
    defer initial.deinit(a);
    try std.testing.expect(try h.apply(s, .{ .splice_text = .{ .section = 0, .paragraph = initial.owner.paragraph, .start_unit = 0, .end_unit = 0, .utf8 = "앞😀" } }));
    var before = try observe(s, h.revision());
    defer before.deinit(a);
    try std.testing.expectEqual(initial.owner.anchorUnit + 3, before.owner.anchorUnit);
    const saved_before = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved_before.bytes);
    const r = request(before);
    try std.testing.expect(try h.apply(s, .{ .edit_object_geometry = &r }));
    try std.testing.expectEqual(@as(u32, 2), h.revision());
    var after = try observe(s, h.revision());
    defer after.deinit(a);
    try std.testing.expectEqualDeep(try t.after(before.frame, r.patch), after.frame);
    try std.testing.expectEqual(before.owner.anchorUnit, after.owner.anchorUnit);
    const saved_after = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved_after.bytes);
    const reopened = try edit.Session.open(a, saved_after.bytes);
    defer reopened.close();
    var restored = try observe(reopened, 0);
    defer restored.deinit(a);
    try std.testing.expectEqualDeep(after.frame, restored.frame);
    try std.testing.expectEqual(after.owner.anchorUnit, restored.owner.anchorUnit);
    try std.testing.expect(try h.undo(s));
    const undo = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(undo.bytes);
    try std.testing.expectEqualSlices(u8, saved_before.bytes, undo.bytes);
    try std.testing.expect(try h.redo(s));
    const redo = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(redo.bytes);
    try std.testing.expectEqualSlices(u8, saved_after.bytes, redo.bytes);
    try std.testing.expectError(error.StaleObjectGeometryBinding, h.apply(s, .{ .edit_object_geometry = &r }));
}
test "object geometry H5 late allocation failures retain original source and revision" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/textbox.hwp", a, .limited(8_000_000));
    defer a.free(bytes);
    var tested: usize = 0;
    var completed = false;
    for (0..10000) |point| {
        var failing = std.testing.FailingAllocator.init(a, .{});
        const f = failing.allocator();
        const s = try edit.Session.open(f, bytes);
        defer s.close();
        s.enableHistoryDelta();
        var h = try History.initV2(f, s, .{});
        defer h.deinit();
        var before = try observe(s, h.revision());
        defer before.deinit(a);
        const saved_before = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved_before.bytes);
        const r = request(before);
        failing.fail_index = failing.alloc_index + point;
        const changed = h.apply(s, .{ .edit_object_geometry = &r }) catch |err| {
            failing.fail_index = std.math.maxInt(usize);
            if (err != error.OutOfMemory) return err;
            const after = try s.save(a, .{ .allow_stale_layout = true });
            defer a.free(after.bytes);
            try std.testing.expectEqualSlices(u8, saved_before.bytes, after.bytes);
            try std.testing.expectEqual(@as(u32, 0), h.revision());
            tested += 1;
            continue;
        };
        failing.fail_index = std.math.maxInt(usize);
        try std.testing.expect(changed);
        completed = true;
        break;
    }
    try std.testing.expect(completed and tested > 0);
}

comptime {
    _ = @import("chart_geometry_resize_tests.zig");
    _ = @import("chart_geometry_independent_tests.zig");
}

fn bareObservation(s: *const edit.Session, revision: u64) !t.Observation {
    return s.objectGeometry(a, .{ .kind = .drawing, .section = 0, .node = 13 }, revision, .{ .session = "native-test", .serial = "0" });
}

test "object geometry H5 bare rectangle edits fixed floating frame with exact peer preservation" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/shaperect.hwp", a, .limited(8_000_000));
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    var initial = try bareObservation(s, h.revision());
    defer initial.deinit(a);
    try std.testing.expectEqual(@as(u32, 12), initial.owner.ownerNode);
    try std.testing.expectEqual(@as(u32, 16), initial.owner.anchorUnit);
    try std.testing.expectEqualDeep(t.Editable{ .size = true, .position = true, .inlinePlacement = false }, initial.editable);
    const before = try s.save(a, .{});
    defer a.free(before.bytes);
    var rejected = request(initial);
    rejected.patch = .{ .treatAsCharacter = true };
    try std.testing.expectError(error.UnsupportedObjectGeometryInlinePlacement, h.apply(s, .{ .edit_object_geometry = &rejected }));
    try std.testing.expectEqual(@as(u32, 0), h.revision());
    var change = request(initial);
    change.patch = .{ .width = 12000, .height = 8300, .horizontalOffset = 11250, .verticalOffset = 11500 };
    try std.testing.expect(try h.apply(s, .{ .edit_object_geometry = &change }));
    try std.testing.expectEqual(@as(u32, 1), h.revision());
    try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
    const after = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(after.bytes);
    try @import("../chart/delete_verify.zig").verify(a, before.bytes, after.bytes, 0);
    const Source = @import("../text_source.zig").Source;
    var baseline = try Source.open(a, before.bytes);
    defer baseline.deinit();
    var result = try Source.open(a, after.bytes);
    defer result.deinit();
    const raw_before = try baseline.decodeSection(a, 0);
    defer a.free(raw_before);
    const raw_after = try result.decodeSection(a, 0);
    defer a.free(raw_after);
    const Iterator = @import("../record.zig").Iterator;
    var left = Iterator.init(raw_before, .{});
    var right = Iterator.init(raw_after, .{});
    var index: usize = 0;
    while (try left.next()) |prior| : (index += 1) {
        const next = (try right.next()) orelse return error.MissingGeometryPeer;
        try std.testing.expectEqual(prior.tag, next.tag);
        try std.testing.expectEqual(prior.level, next.level);
        if (index != 12 and index != 13) try std.testing.expectEqualSlices(u8, prior.raw, next.raw);
    }
    try std.testing.expect((try right.next()) == null);

    const reopened = try edit.Session.open(a, after.bytes);
    defer reopened.close();
    var current = try bareObservation(reopened, 0);
    defer current.deinit(a);
    try std.testing.expectEqualDeep(try t.after(initial.frame, change.patch), current.frame);
    try std.testing.expectEqual(initial.owner.anchorUnit, current.owner.anchorUnit);
    try std.testing.expectError(error.StaleObjectGeometryBinding, h.apply(s, .{ .edit_object_geometry = &change }));
    try std.testing.expect(try h.undo(s));
    const base = try s.save(a, .{});
    defer a.free(base.bytes);
    try std.testing.expectEqualSlices(u8, before.bytes, base.bytes);
    try std.testing.expect(try h.redo(s));
    const repeat = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(repeat.bytes);
    try std.testing.expectEqualSlices(u8, after.bytes, repeat.bytes);
}

test "object geometry H5 bare rectangle refuses a protected source apply" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/shaperect.hwp", a, .limited(8_000_000));
    defer a.free(bytes);
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const index = (try source.file.findExact("/FileHeader")).?;
    const header = try a.dupe(u8, source.file.entries[index].content);
    defer a.free(header);
    const flag: @import("../file_header.zig").Flag = .signature_preview;
    const value = std.mem.readInt(u32, header[36..40], .little) | (@as(u32, 1) << @backingInt(flag));
    std.mem.writeInt(u32, header[36..40], value, .little);
    const protected = try @import("../../cfb/stream_replace.zig").rebuildExact(a, &source.file, "/FileHeader", header, .{});
    defer a.free(protected);
    const s = try edit.Session.open(a, protected);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    var geometry = try bareObservation(s, h.revision());
    defer geometry.deinit(a);
    try std.testing.expectEqualDeep(t.Editable{ .size = false, .position = false, .inlinePlacement = false }, geometry.editable);
    var change = request(geometry);
    change.patch = .{ .width = 12000 };
    try std.testing.expectError(error.ObjectGeometryReadOnly, h.apply(s, .{ .edit_object_geometry = &change }));
    try std.testing.expectEqual(@as(u32, 0), h.revision());
    const unchanged = try s.save(a, .{});
    defer a.free(unchanged.bytes);
    try std.testing.expectEqualSlices(u8, protected, unchanged.bytes);
}
test "object geometry H5 picture moves without touching its size, pending resize or matrices" {
    for ([_]bool{ false, true }) |resized| {
        const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/anchored-picture.hwp", a, .limited(8_000_000));
        defer a.free(bytes);
        const s = try edit.Session.open(a, bytes);
        defer s.close();
        s.enableHistoryDelta();
        var h = try History.initV2(a, s, .{});
        defer h.deinit();
        if (resized) {
            const pictures = try s.pictureSources(a, 0, .base73);
            defer a.free(pictures);
            try std.testing.expect(try h.apply(s, .{ .resize_picture = .{ .section = 0, .picture_node = @intCast(pictures[0].picture_node), .width = 10000, .height = 6000 } }));
        }
        const rows = try s.drawingSources(a, 0);
        defer a.free(rows);
        try std.testing.expectEqual(@as(u32, 0x24706963), rows[0].kind_id);
        const selector: t.Selector = .{ .kind = .picture, .section = 0, .node = @intCast(rows[0].component_node) };
        const binding: t.Binding = .{ .session = "native-test", .serial = "0" };
        try std.testing.expectError(error.UnsupportedObjectGeometryKind, s.objectGeometry(a, .{ .kind = .drawing, .section = 0, .node = selector.node }, h.revision(), binding));
        var before = try s.objectGeometry(a, selector, h.revision(), binding);
        defer before.deinit(a);
        if (resized) try std.testing.expectEqualDeep([2]u32{ 10000, 6000 }, [2]u32{ before.frame.width, before.frame.height });
        try std.testing.expectEqualDeep(t.Editable{ .size = false, .position = true, .inlinePlacement = false }, before.editable);
        const saved_before = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved_before.bytes);
        const sized: t.Request = .{ .selector = before.selector, .owner = before.owner, .expected = before.frame, .historyRevision = before.historyRevision, .binding = before.binding, .patch = .{ .width = 20000 } };
        try std.testing.expectError(error.ObjectGeometryReadOnly, h.apply(s, .{ .edit_object_geometry = &sized }));
        var moved = sized;
        moved.patch = .{ .horizontalOffset = before.frame.horizontalOffset + 1500, .verticalOffset = -700 };
        try std.testing.expect(try h.apply(s, .{ .edit_object_geometry = &moved }));
        var after = try s.objectGeometry(a, selector, h.revision(), binding);
        defer after.deinit(a);
        try std.testing.expectEqualDeep(try t.after(before.frame, moved.patch), after.frame);
        const saved_after = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved_after.bytes);
        const reopened = try edit.Session.open(a, saved_after.bytes);
        defer reopened.close();
        const restored = try reopened.drawingSources(a, 0);
        defer a.free(restored);
        var expected = rows[0];
        expected.offset_x = after.frame.horizontalOffset;
        expected.offset_y = -700;
        try std.testing.expectEqualDeep(expected, restored[0]);
        try std.testing.expect(try h.undo(s));
        const undone = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(undone.bytes);
        try std.testing.expectEqualSlices(u8, saved_before.bytes, undone.bytes);
        try std.testing.expect(try h.redo(s));
        const redone = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(redone.bytes);
        try std.testing.expectEqualSlices(u8, saved_after.bytes, redone.bytes);
    }
}
