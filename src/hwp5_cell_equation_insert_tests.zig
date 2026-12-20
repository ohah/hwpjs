//! Existing project-authored HWP5 grid. A LIST record and its member header
//! share the table control as parent. No fixture uses an absolute byte offset.
const std = @import("std");
const t = std.testing;
const a = t.allocator;
const Session = @import("hwp5/edit/style_preservation.zig").Session;
const History = @import("hwp5/edit/history_v2.zig").History;
const Request = @import("hwp5/edit/equation_create_request.zig").Request;

fn fixture() ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp", a, .limited(2 * 1024 * 1024));
}

fn request(session: *Session, index: usize, unit: u32) !Request {
    const p = try session.paragraph(0, index);
    try t.expect(p.parent_node == 9);
    return .{
        .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = .{ .original_node = p.source_node.? }, .unit = unit } },
        .script = "x over y",
        .font_size = 1000,
        .box = .{ .width = 6000, .height = 2000 },
        .color_rgb = 0x12a4c8,
        .baseline = 85,
        .line_mode = false,
        .profile = .observed_eq60_hyhwpEQ_zero_word,
    };
}

fn inspect(session: *Session, index: usize, unit: u32) !void {
    const sites = try session.equationSites(a, 0);
    defer a.free(sites);
    try t.expect(sites.len == 1 and sites[0].paragraph == index and sites[0].current_unit == unit);
    const p = try session.paragraph(0, index);
    try t.expect(p.parent_node == 9 and sites[0].equation_node == p.source_node.? + 4);
}

test "HWP5 cell equation insert in an original empty cell and at a text boundary round trips" {
    const input = try fixture();
    defer a.free(input);
    for ([_]usize{ 2, 1, 6 }, [_]u32{ 0, 3, 1 }) |index, unit| {
        const session = try Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        const req = try request(session, index, unit);
        try t.expect(try history.applyBatch(session, &.{.{ .insert_equation = req }}));
        try inspect(session, index, unit);
        try t.expectError(error.LayoutReflowRequired, session.save(a, .{}));
        const saved = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved.bytes);
        const fresh = try Session.open(a, saved.bytes);
        defer fresh.close();
        try inspect(fresh, index, unit);
        try t.expect(try history.undo(session));
        try t.expectError(error.StaleMutationEpoch, history.applyBatch(session, &.{.{ .insert_equation = req }}));
        const undone = try session.save(a, .{});
        defer a.free(undone.bytes);
        try t.expectEqualSlices(u8, input, undone.bytes);
        try t.expect(try history.redo(session));
        const redone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(redone.bytes);
        try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
    }
}

test "HWP5 cell equation insert requires inline mode and a box inside the current cell" {
    const input = try fixture();
    defer a.free(input);
    const session = try Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try History.create(a, session, .{});
    defer history.deinit();
    var req = try request(session, 2, 0);
    req.line_mode = true;
    try t.expectError(error.UnsupportedEquationHost, history.applyBatch(session, &.{.{ .insert_equation = req }}));
    req.line_mode = false;
    req.box.width = 12001;
    try t.expectError(error.InvalidEquationBox, history.applyBatch(session, &.{.{ .insert_equation = req }}));
    req.box = .{ .width = 12000, .height = 3201 };
    try t.expectError(error.InvalidEquationBox, history.applyBatch(session, &.{.{ .insert_equation = req }}));
    const same = try session.save(a, .{});
    defer a.free(same.bytes);
    try t.expectEqualSlices(u8, input, same.bytes);
    req.box.height = 3200;
    try t.expect(try history.applyBatch(session, &.{.{ .insert_equation = req }}));
    try inspect(session, 2, 0);
}
