const std = @import("std");
const editor = @import("editor_session.zig");

fn attempt(a: std.mem.Allocator, base: *const editor.Session, begin: usize, expected: []const u8) !void {
    // Borrow immutable authority; only the override container is privately owned.
    const sections = try a.dupe(editor.Section, base.sections);
    defer a.free(sections);
    sections[0].formula_result_overrides = try base.sections[0].formula_result_overrides.clone(a);
    defer sections[0].formula_result_overrides.deinit(a);
    var candidate = base.*;
    candidate.allocator = a;
    candidate.sections = sections;
    _ = candidate.setManualFormulaResult(0, begin, "바꿈😀<&") catch |err| {
        try std.testing.expectEqualStrings("기존😀", sections[0].formula_result_overrides.get(begin).?);
        // Observe through a non-failing allocator, not a second injected failure.
        try @import("../testing/checked_allocator.zig").run(struct {
            fn run(observer_allocator: std.mem.Allocator, observed: *const editor.Session, expected_bytes: []const u8) !void {
                var observer = observed.*;
                observer.allocator = observer_allocator;
                const saved = try observer.save();
                defer observer_allocator.free(saved);
                try std.testing.expectEqualSlices(u8, expected_bytes, saved);
            }
        }.run, .{ &candidate, expected });
        try std.testing.expectEqualSlices(u8, base.source, candidate.source);
        return err;
    };
    try std.testing.expectEqualStrings("바꿈😀<&", sections[0].formula_result_overrides.get(begin).?);
    try std.testing.expectEqualStrings("기존😀", base.sections[0].formula_result_overrides.get(begin).?);
}

test "pending created table manual result transaction every allocation failure preserves saved authority" {
    const a = std.testing.allocator;
    const fixture = @import("test_formula_fixture.zig");
    const header = "<h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head' secCnt='1'><h:refList>" ++
        "<h:paraProperties itemCnt='1'><h:paraPr id='0'/></h:paraProperties><h:charProperties itemCnt='1'><h:charPr id='0'/></h:charProperties>" ++
        "<h:styles itemCnt='1'><h:style id='0'/></h:styles><h:borderFills itemCnt='1'><h:borderFill id='1'/></h:borderFills></h:refList></h:head>";
    const boundary = comptime std.mem.indexOf(u8, fixture.section, "<p:tbl").?;
    const xml = fixture.section[0..boundary] ++ "<p:p id='10' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:t>본문</p:t></p:run></p:p>" ++ fixture.section[boundary..];
    const input = try fixture.zipWithSectionHeader(a, xml, header);
    defer a.free(input);
    try verify(input, 3, true);
}

test "pending created table manual result transaction retains real chart on allocation failure" {
    const a = std.testing.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/chart.hwpx", a, .limited(4000000));
    defer a.free(input);
    const opt = std.testing.environ.getAlloc(a, "HWPJS_FULL_CHART_FORMULA_OOM") catch |err| switch (err) {
        error.EnvironmentVariableMissing => null,
        else => return err,
    };
    defer if (opt) |value| a.free(value);
    try verify(input, 24, opt != null and std.mem.eql(u8, opt.?, "1"));
}

fn verify(input: []const u8, paragraph: usize, exhaustive: bool) !void {
    const a = std.testing.allocator;
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    var table = try @import("created_table_prepare.zig").prepare(&session, 0, 1, 0, 1, 1, 100, 17, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 1 });
    defer table.deinit(a);
    try std.testing.expect(try @import("created_table_session.zig").stage(&session, 0, 1, 0, &table));
    const target = (try @import("formula_result_targets.zig").select(&session, 0, paragraph, 0, 0)).?;
    try std.testing.expect(try session.setManualFormulaResult(0, target.begin_element, "기존😀"));
    const before = try session.save();
    defer a.free(before);
    if (exhaustive) {
        try @import("../testing/allocation_failures.zig").check(attempt, .{ &session, target.begin_element, before });
    } else {
        // A real package save runs after each failed edit. Cover the beginning,
        // middle and final allocation here, and every index on the small input.
        try attempt(a, &session, target.begin_element, before);
        var stable = @import("../testing/no_resize_allocator.zig").NoResize{ .backing = a };
        var count = std.testing.FailingAllocator.init(stable.allocator(), .{});
        try attempt(count.allocator(), &session, target.begin_element, before);
        try std.testing.expect(count.alloc_index >= 3);
        try std.testing.expectEqual(count.allocated_bytes, count.freed_bytes);
        for ([_]usize{ 0, count.alloc_index / 2, count.alloc_index - 1 }) |index| {
            var fail = std.testing.FailingAllocator.init(stable.allocator(), .{ .fail_index = index });
            try std.testing.expectError(error.OutOfMemory, attempt(fail.allocator(), &session, target.begin_element, before));
            try std.testing.expect(fail.has_induced_failure);
            try std.testing.expectEqual(fail.allocated_bytes, fail.freed_bytes);
        }
    }
    const after = try session.save();
    defer a.free(after);
    try std.testing.expectEqualSlices(u8, before, after);
    try std.testing.expectEqualSlices(u8, input, session.source);
}
