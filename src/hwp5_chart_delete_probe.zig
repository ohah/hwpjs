const std = @import("std");
const a = std.testing.allocator;
const edit = @import("hwp5/edit/style_preservation.zig");
const History = @import("hwp5/edit/history_v2.zig").History;
const verify = @import("hwp5/chart/delete_verify.zig").verify;

fn saved(session: *edit.Session) ![]u8 {
    return (try session.save(a, .{ .allow_stale_layout = true })).bytes;
}

test "H5 chart deletion saves and reopens public shared and dual axis combo files" {
    for ([_][]const u8{
        "tools/pages-demo/fixtures/hwp5-editable-shared-axis-combo.hwp",
        "tools/pages-demo/fixtures/hwp5-editable-dual-axis-combo.hwp",
    }) |path| {
        const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(64 * 1024 * 1024));
        defer a.free(bytes);
        const session = try edit.Session.open(a, bytes);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        const rows = try session.hwp5ChartCandidates(a);
        defer a.free(rows);
        try std.testing.expectEqual(@as(usize, 1), rows.len);
        const section = rows[0].section;
        const owner = rows[0].owner;
        const text_before = try session.copyText(a, section, owner.paragraph);
        defer a.free(text_before);
        const paragraph_count = try session.paragraphCount(section);
        const before = try saved(session);
        defer a.free(before);
        const request = try session.hwp5ChartDeletionTarget(a, section, owner.control_node);
        try std.testing.expectError(error.HistoryProtocol2Required, session.apply(.{ .delete_chart = request }));
        var forged = request;
        forged.target.resource_sha256[0] ^= 1;
        try std.testing.expectError(error.SourceBindingMismatch, history.applyBatch(session, &.{.{ .delete_chart = forged }}));
        const after_refusal = try saved(session);
        defer a.free(after_refusal);
        try std.testing.expectEqualSlices(u8, before, after_refusal);

        const fresh = try session.hwp5ChartDeletionTarget(a, section, owner.control_node);
        try std.testing.expect(try history.applyBatch(session, &.{.{ .delete_chart = fresh }}));
        try std.testing.expectError(error.StaleMutationEpoch, history.applyBatch(session, &.{.{ .delete_chart = fresh }}));
        const after = try saved(session);
        defer a.free(after);
        try verify(a, before, after, section);
        var tmp = std.testing.tmpDir(.{});
        defer tmp.cleanup();
        try tmp.dir.writeFile(std.testing.io, .{ .sub_path = "deleted.hwp", .data = after });
        const disk = try tmp.dir.readFileAlloc(std.testing.io, "deleted.hwp", a, .limited(64 * 1024 * 1024));
        defer a.free(disk);
        const reopened = try edit.Session.open(a, disk);
        defer reopened.close();
        const remaining = try reopened.hwp5ChartCandidates(a);
        defer a.free(remaining);
        try std.testing.expectEqual(@as(usize, 0), remaining.len);
        try std.testing.expectEqual(paragraph_count, try reopened.paragraphCount(section));
        const text_after = try reopened.copyText(a, section, owner.paragraph);
        defer a.free(text_after);
        const marker = @as(usize, owner.current_unit) * 2;
        try std.testing.expectEqual(@as(u16, 11), std.mem.readInt(u16, text_before[marker..][0..2], .little));
        try std.testing.expectEqualSlices(u8, text_before[0..marker], text_after[0..marker]);
        try std.testing.expectEqualSlices(u8, text_before[marker + 16 ..], text_after[marker..]);

        try std.testing.expect(try history.undo(session));
        const undone = try saved(session);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);
        try std.testing.expect(try history.redo(session));
        const redone = try saved(session);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, after, redone);
    }
}

test "H5 chart deletion refuses a signature-preview file at capture" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "tools/pages-demo/fixtures/hwp5-editable-shared-axis-combo.hwp", a, .limited(64 * 1024 * 1024));
    defer a.free(bytes);
    var source = try @import("hwp5/text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const header = try a.dupe(u8, try source.file.readStream(a, "/FileHeader"));
    defer a.free(header);
    const flag: @import("hwp5/file_header.zig").Flag = .signature_preview;
    const flags = std.mem.readInt(u32, header[36..40], .little) | (@as(u32, 1) << @backingInt(flag));
    std.mem.writeInt(u32, header[36..40], flags, .little);
    const protected = try @import("cfb/stream_replace.zig").rebuildExact(a, &source.file, "/FileHeader", header, .{});
    defer a.free(protected);
    const session = try edit.Session.open(a, protected);
    defer session.close();
    const rows = try session.hwp5ChartCandidates(a);
    defer a.free(rows);
    try std.testing.expectEqual(@as(usize, 1), rows.len);
    try std.testing.expectError(error.UnsupportedChartSaveFeatures, session.hwp5ChartDeletionTarget(a, rows[0].section, rows[0].owner.control_node));
}
