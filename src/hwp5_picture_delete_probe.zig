const std = @import("std");
const a = std.testing.allocator;
const edit = @import("hwp5/edit/style_preservation.zig");
const History = @import("hwp5/edit/history_v2.zig").History;
const Source = @import("hwp5/text_source.zig").Source;
const source_tree = @import("hwp5/edit/source_tree.zig");

fn input(path: []const u8) ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(8 * 1024 * 1024));
}

fn saved(s: *edit.Session) ![]u8 {
    return (try s.save(a, .{ .allow_stale_layout = true })).bytes;
}

test "H5 picture deletion preserves standalone public fixture resources, UTF16 anchor and History" {
    const paths = [_][]const u8{
        "tools/pages-demo/fixtures/anchored-picture.hwp",
        "apps/docs/docs/public/editor/fixtures/picture-resize.hwp",
        "apps/docs/docs/public/editor/fixtures/shapepict-scaled.hwp",
    };
    for (paths, [_]usize{ 11, 11, 14 }, [_]u32{ 351, 16, 16 }) |path, picture, unit| {
        const bytes = try input(path);
        defer a.free(bytes);
        const s = try edit.Session.open(a, bytes);
        defer s.close();
        s.enableHistoryDelta();
        const h = try History.create(a, s, .{});
        defer h.deinit();
        const before = try saved(s);
        defer a.free(before);
        const original_pictures = try s.pictureSources(a, 0, .base73);
        defer a.free(original_pictures);
        const request = try s.hwp5PictureDeletionTarget(a, 0, picture);
        try std.testing.expectEqual(unit, request.current_unit);
        try std.testing.expectEqual(@as(u16, 1), request.resource_ordinal);
        const text = try s.copyText(a, 0, request.paragraph);
        defer a.free(text);
        try std.testing.expectError(error.HistoryProtocol2Required, s.apply(.{ .delete_picture = request }));
        var forged = request;
        forged.resource_ordinal += 1;
        try std.testing.expectError(error.SourceBindingMismatch, h.applyBatch(s, &.{.{ .delete_picture = forged }}));
        const refused = try saved(s);
        defer a.free(refused);
        try std.testing.expectEqualSlices(u8, before, refused);

        const fresh = try s.hwp5PictureDeletionTarget(a, 0, picture);
        try std.testing.expect(try h.applyBatch(s, &.{.{ .delete_picture = fresh }}));
        try std.testing.expectError(error.StaleMutationEpoch, h.applyBatch(s, &.{.{ .delete_picture = fresh }}));
        try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
        const after = try saved(s);
        defer a.free(after);
        try @import("hwp5/chart/delete_verify.zig").verify(a, before, after, 0);
        const reopened = try edit.Session.open(a, after);
        defer reopened.close();
        const remaining = try reopened.pictureSources(a, 0, .base73);
        defer a.free(remaining);
        try std.testing.expectEqual(original_pictures.len - 1, remaining.len);
        for (remaining, original_pictures[1..]) |next, old| {
            try std.testing.expectEqual(old.bin_data_id, next.bin_data_id);
            try std.testing.expectEqualDeep(old.points, next.points);
        }
        const next_text = try reopened.copyText(a, 0, request.paragraph);
        defer a.free(next_text);
        const offset = @as(usize, unit) * 2;
        try std.testing.expectEqualSlices(u8, text[0..offset], next_text[0..offset]);
        try std.testing.expectEqualSlices(u8, text[offset + 16 ..], next_text[offset..]);

        var source = try Source.open(a, after);
        defer source.deinit();
        const decoded = try source.decodeSection(a, 0);
        defer a.free(decoded);
        var tree = try source_tree.parse(a, decoded, source.header.version(), .{});
        defer tree.deinit(a);
        const mask = tree.nodes[request.paragraph_node].record.value.header.control_mask;
        const anchors = try reopened.drawingAnchors(a, 0);
        defer a.free(anchors);
        var needs_drawing_bit = false;
        for (anchors) |anchor| needs_drawing_bit = needs_drawing_bit or anchor.paragraph == request.paragraph;
        try std.testing.expectEqual(needs_drawing_bit, mask & (@as(u32, 1) << 11) != 0);
        try std.testing.expectEqual(@as(u16, 0), tree.nodes[request.paragraph_node].record.value.header.line_segment_count);

        try std.testing.expect(try h.undo(s));
        const undone = try saved(s);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);
        try std.testing.expect(try h.redo(s));
        const redone = try saved(s);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, after, redone);
    }
}

test "H5 picture deletion refuses protected file and nonpicture selector" {
    const bytes = try input("tools/pages-demo/fixtures/anchored-picture.hwp");
    defer a.free(bytes);
    const plain = try edit.Session.open(a, bytes);
    plain.enableHistoryDelta();

    defer plain.close();
    try std.testing.expectError(error.UnsupportedPictureDeletionOwner, plain.hwp5PictureDeletionTarget(a, 0, 10));
    var source = try Source.open(a, bytes);
    defer source.deinit();
    const index = (try source.file.findExact("/FileHeader")).?;
    const header = try a.dupe(u8, source.file.entries[index].content);
    defer a.free(header);
    const flag: @import("hwp5/file_header.zig").Flag = .signature_preview;
    const flags = std.mem.readInt(u32, header[36..40], .little) | (@as(u32, 1) << @backingInt(flag));
    std.mem.writeInt(u32, header[36..40], flags, .little);
    const protected = try @import("cfb/stream_replace.zig").rebuildExact(a, &source.file, "/FileHeader", header, .{});
    defer a.free(protected);
    const s = try edit.Session.open(a, protected);
    defer s.close();
    try std.testing.expectError(error.UnsupportedPictureDeletionSaveFeatures, s.hwp5PictureDeletionTarget(a, 0, 11));
}

test "H5 picture deletion removes only one direct child and its descriptor" {
    const bytes = try input("apps/docs/docs/public/editor/fixtures/shapecontainer-2.hwp");
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    const history = try History.create(a, s, .{});
    defer history.deinit();
    const request = try s.hwp5PictureDeletionTarget(a, 0, 17);
    try std.testing.expect(request.grouped);
    try std.testing.expectEqual(@as(usize, 12), request.control_node);
    try std.testing.expect(try history.applyBatch(s, &.{.{ .delete_picture = request }}));
    const result = try saved(s);
    defer a.free(result);
    try @import("hwp5/chart/delete_verify.zig").verify(a, bytes, result, 0);
    var original = try Source.open(a, bytes);
    defer original.deinit();
    const decoded = try original.decodeSection(a, 0);
    defer a.free(decoded);
    // Fixed offset oracle from the published fixture, independent of the writer.
    const expected = try std.mem.concat(a, u8, &.{
        decoded[0..417],
        &.{ 0x4c, 0x08, 0x20, 0x0d },
        decoded[421..617],
        &.{ 2, 0 },
        decoded[619..623],
        decoded[627..1020],
        decoded[1407..],
    });
    defer a.free(expected);
    var changed = try Source.open(a, result);
    defer changed.deinit();
    const actual = try changed.decodeSection(a, 0);
    defer a.free(actual);
    try std.testing.expectEqualSlices(u8, expected, actual);
    try std.testing.expect(try history.undo(s));
    const undone = try saved(s);
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, bytes, undone);
}

fn resizePicture(h: *History, s: *edit.Session, node: u32, width: u32, height: u32) !void {
    try std.testing.expect(try h.applyBatch(s, &.{.{ .resize_picture = .{ .section = 0, .picture_node = node, .width = width, .height = height } }}));
}

test "H5 picture deletion drops only the pending size of the removed picture" {
    for ([_][]const u8{
        "apps/docs/docs/public/editor/fixtures/picture-resize.hwp",
        "tools/pages-demo/fixtures/anchored-picture.hwp",
    }) |path| {
        const bytes = try input(path);
        defer a.free(bytes);
        const s = try edit.Session.open(a, bytes);
        defer s.close();
        s.enableHistoryDelta();
        const h = try History.create(a, s, .{});
        defer h.deinit();
        const pictures = try s.pictureSources(a, 0, .base73);
        defer a.free(pictures);
        // Resize every picture, including the selected one twice.
        for (pictures, 0..) |row, i| {
            const node: u32 = @intCast(row.picture_node);
            const step: u32 = @intCast(i);
            if (i == 0) try resizePicture(h, s, node, 5000, 4000);
            try resizePicture(h, s, node, 3333 + step, 1777 + step);
        }
        const resized = try saved(s);
        defer a.free(resized);
        const node = pictures[0].picture_node;
        const request = try s.hwp5PictureDeletionTarget(a, 0, node);
        var forged = request;
        forged.resource_ordinal += 1;
        try std.testing.expectError(error.SourceBindingMismatch, h.applyBatch(s, &.{.{ .delete_picture = forged }}));
        const refused = try saved(s);
        defer a.free(refused);
        try std.testing.expectEqualSlices(u8, resized, refused);

        try std.testing.expect(try h.applyBatch(s, &.{.{ .delete_picture = try s.hwp5PictureDeletionTarget(a, 0, node) }}));
        const live = try saved(s);
        defer a.free(live);
        try @import("hwp5/chart/delete_verify.zig").verify(a, resized, live, 0);

        // The same deletion after save and reopen has no pending sizes at all.
        const reopened = try edit.Session.open(a, resized);
        defer reopened.close();
        reopened.enableHistoryDelta();
        const other = try History.create(a, reopened, .{});
        defer other.deinit();
        try std.testing.expect(try other.applyBatch(reopened, &.{.{ .delete_picture = try reopened.hwp5PictureDeletionTarget(a, 0, node) }}));
        const expected = try saved(reopened);
        defer a.free(expected);
        try std.testing.expectEqualSlices(u8, expected, live);

        try std.testing.expect(try h.undo(s));
        const undone = try saved(s);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, resized, undone);
        for (0..pictures.len + 1) |_| try std.testing.expect(try h.undo(s));
        const initial = try saved(s);
        defer a.free(initial);
        try std.testing.expectEqualSlices(u8, bytes, initial);
        for (0..pictures.len + 2) |_| try std.testing.expect(try h.redo(s));
        const redone = try saved(s);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, live, redone);
    }
}

test "H5 picture deletion restores the pending size after every failed allocation" {
    const bytes = try input("apps/docs/docs/public/editor/fixtures/picture-resize.hwp");
    defer a.free(bytes);
    var failing = std.testing.FailingAllocator.init(a, .{});
    const s = try edit.Session.open(failing.allocator(), bytes);
    defer s.close();
    s.enableHistoryDelta();
    const h = try History.create(failing.allocator(), s, .{});
    defer h.deinit();
    try resizePicture(h, s, 11, 3333, 1777);
    const resized = try saved(s);
    defer a.free(resized);
    var failures: usize = 0;
    var next: usize = 0;
    while (true) : (next += if (next < 64) 1 else 13) {
        const request = try s.hwp5PictureDeletionTarget(a, 0, 11);
        failing.has_induced_failure = false;
        failing.fail_index = failing.alloc_index + next;
        const result = h.applyBatch(s, &.{.{ .delete_picture = request }});
        failing.fail_index = std.math.maxInt(usize);
        if (result) |changed| {
            try std.testing.expect(changed and !failing.has_induced_failure);
            break;
        } else |err| {
            try std.testing.expect(failing.has_induced_failure);
            try std.testing.expectEqual(error.OutOfMemory, err);
            failures += 1;
            const current = try saved(s);
            defer a.free(current);
            try std.testing.expectEqualSlices(u8, resized, current);
        }
    }
    try std.testing.expect(failures > 64);
    try std.testing.expect(try h.undo(s));
    const undone = try saved(s);
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, resized, undone);
}

const Removal = enum { member, group, sibling };

fn removal(s: *edit.Session, kind: Removal) !edit.Command {
    return switch (kind) {
        .member => .{ .delete_picture = try s.hwp5PictureDeletionTarget(a, 0, 17) },
        .group => .{ .delete_drawing = try s.hwp5DrawingDeletionTarget(a, 0, 13) },
        .sibling => .{ .delete_drawing = try s.hwp5DrawingDeletionTarget(a, 0, 14) },
    };
}

test "H5 picture deletion matches save and reopen for a resized group member" {
    for (std.enums.values(Removal)) |kind| try resizedGroupRemoval(kind);
}

fn resizedGroupRemoval(kind: Removal) !void {
    const bytes = try input("apps/docs/docs/public/editor/fixtures/shapecontainer-2.hwp");
    defer a.free(bytes);
    const s = try edit.Session.open(a, bytes);
    defer s.close();
    s.enableHistoryDelta();
    const h = try History.create(a, s, .{});
    defer h.deinit();
    try resizePicture(h, s, 17, 3333, 1777);
    const resized = try saved(s);
    defer a.free(resized);
    try std.testing.expect(try h.applyBatch(s, &.{try removal(s, kind)}));
    const live = try saved(s);
    defer a.free(live);
    const reopened = try edit.Session.open(a, resized);
    defer reopened.close();
    reopened.enableHistoryDelta();
    const other = try History.create(a, reopened, .{});
    defer other.deinit();
    try std.testing.expect(try other.applyBatch(reopened, &.{try removal(reopened, kind)}));
    const expected = try saved(reopened);
    defer a.free(expected);
    try std.testing.expectEqualSlices(u8, expected, live);
    try std.testing.expect(try h.undo(s));
    const undone = try saved(s);
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, resized, undone);
    try std.testing.expect(try h.redo(s));
    const redone = try saved(s);
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, live, redone);
}
