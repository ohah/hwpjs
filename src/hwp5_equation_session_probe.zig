const std = @import("std");

test "HWP5 equation session snapshot deletes only the selected public equation through History2" {
    const a = std.testing.allocator;
    const Session = @import("hwp5/edit/style_preservation.zig").Session;
    const History = @import("hwp5/edit/history_v2.zig").History;
    const Cohort = struct { name: []const u8, control: usize, leaf: usize, paragraph: usize, unit: u32, count: usize, archived: bool = false };
    for ([_]Cohort{
        // The current example carries two additional page-border records.
        .{ .name = "hwp5-equation-create", .control = 11, .leaf = 12, .paragraph = 0, .unit = 16, .count = 1 },
        .{ .name = "hwp5-equation-create", .control = 9, .leaf = 10, .paragraph = 0, .unit = 16, .count = 1, .archived = true },
        .{ .name = "latex", .control = 33, .leaf = 34, .paragraph = 5, .unit = 4, .count = 20 },
    }) |cohort| {
        const directory: []const u8 = if (cohort.archived) "tools/pages-demo/fixtures/legacy-170" else "apps/docs/docs/public/editor/fixtures";
        const path = try std.fmt.allocPrint(a, "{s}/{s}.hwp", .{ directory, cohort.name });
        defer a.free(path);
        const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(4_000_000));
        defer a.free(input);
        const session = try Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        const request = try session.hwp5EquationDeletionTarget(a, 0, cohort.leaf);
        try std.testing.expectEqual(cohort.control, request.control_node);
        try std.testing.expectEqual(cohort.paragraph, request.paragraph);
        try std.testing.expectEqual(cohort.unit, request.current_unit);
        try std.testing.expectError(error.UnsupportedEquationDeletionOwner, session.hwp5EquationDeletionTarget(a, 0, cohort.control));
        try std.testing.expectError(error.HistoryProtocol2Required, session.apply(.{ .delete_equation = request }));
        try std.testing.expect(try history.applyBatch(session, &.{.{ .delete_equation = request }}));
        try std.testing.expectError(error.StaleMutationEpoch, history.applyBatch(session, &.{.{ .delete_equation = request }}));
        try std.testing.expectError(error.LayoutReflowRequired, session.save(a, .{}));
        const sites = try session.equationSites(a, 0);
        defer a.free(sites);
        try std.testing.expectEqual(cohort.count - 1, sites.len);
        if (cohort.count == 20) {
            try std.testing.expectEqual(@as(usize, 32), sites[0].control_node);
            try std.testing.expectEqual(@as(usize, 33), sites[0].equation_node);
            try std.testing.expectEqual(@as(u32, 35), sites[0].current_unit);
        }
        const after = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(after.bytes);
        try @import("hwp5/chart/delete_verify.zig").verify(a, input, after.bytes, 0);
        const reopened = try Session.open(a, after.bytes);
        defer reopened.close();
        const reopened_sites = try reopened.equationSites(a, 0);
        defer a.free(reopened_sites);
        try std.testing.expectEqualDeep(sites, reopened_sites);
        try std.testing.expect(try history.undo(session));
        const restored = try session.save(a, .{});
        defer a.free(restored.bytes);
        try std.testing.expectEqualSlices(u8, input, restored.bytes);
        try std.testing.expect(try history.redo(session));
        const replayed = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(replayed.bytes);
        try std.testing.expectEqualSlices(u8, after.bytes, replayed.bytes);
    }
}

test "HWP5 equation session snapshot actual latex current owners and read-only saved bytes" {
    const a = std.testing.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/latex.hwp", a, .limited(4_000_000));
    defer a.free(input);
    const Session = @import("hwp5/edit/style_preservation.zig").Session;
    const s = try Session.open(a, input);
    defer s.close();
    var history = try @import("hwp5/edit/editor_history.zig").History.init(a, s, 8, 16 * 1024 * 1024);
    defer history.deinit();
    const before = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(before.bytes);
    const revision = history.revision();
    const stats = history.stats();
    var count: usize = 0;
    for (0..s.sectionCount()) |section| {
        const sites = try s.equationSites(a, section);
        defer a.free(sites);
        const bytes = try s.equationSnapshot(a, section, .version_only);
        defer a.free(bytes);
        var parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{});
        defer parsed.deinit();
        const rows = parsed.value.object.get("sources").?.array.items;
        try std.testing.expectEqual(sites.len, rows.len);
        for (rows, sites) |row, site| {
            const value = row.object.get("site").?.object;
            try std.testing.expectEqual(@as(i64, @intCast(site.paragraph)), value.get("paragraph").?.integer);
            try std.testing.expectEqual(@as(i64, @intCast(site.equation_node)), value.get("equation_node").?.integer);
            try std.testing.expectEqual(@as(i64, @intCast(site.current_unit)), value.get("current_unit").?.integer);
            count += 1;
        }
    }
    try std.testing.expect(count > 0);
    try std.testing.expectError(error.InvalidSection, s.equationSnapshot(a, s.sectionCount(), .version_only));
    const after = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(after.bytes);
    try std.testing.expectEqualSlices(u8, before.bytes, after.bytes);
    try std.testing.expectEqual(revision, history.revision());
    try std.testing.expectEqualDeep(stats, history.stats());
}
