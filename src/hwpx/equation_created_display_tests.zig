const std = @import("std");
const t = std.testing;
const fixture = @import("editor_history_test_fixture.zig");
const sites = @import("equation_display_sites.zig");

fn createdSection(a: std.mem.Allocator, base_unit: u32) ![]u8 {
    const object = try @import("equation_insert.zig").createXml(a, .{
        .expected_source_sha256 = @splat(0),
        .target = .{ .section = 0, .paragraph = 1, .unit = 2, .expected_text = "😀" },
        .script = "cos theta",
        .width = 6000,
        .height = 2000,
        .base_unit = base_unit,
        .base_line = 85,
        .version = "Equation Version 60",
        .font = "HYhwpEQ",
    }, 2, .{});
    defer a.free(object);
    return std.mem.concat(a, u8, &.{
        "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'><p:p><p:run><p:t>😀</p:t>",
        object,
        "</p:run></p:p></s:sec>",
    });
}

fn checkSite(a: std.mem.Allocator, session: *const @import("editor_session.zig").Session, accepted: bool) !void {
    const rows = try sites.read(a, session, 0);
    defer a.free(rows);
    try t.expectEqual(@as(usize, 1), rows.len);
    const row = rows[0];
    try t.expect(row.source.issue == null and row.error_name == null);
    try t.expectEqual(@as(?usize, 1), row.paragraph);
    try t.expectEqual(@as(?usize, 2), row.anchor_unit);
    try t.expectEqual(accepted, row.inline_print_source);
    try t.expect(row.floating_print_source == null);
}

test "equation display sites certify the paragraph-relative insertion writer" {
    const a = t.allocator;
    for ([_]u32{ 1000, 1200 }) |base_unit| {
        const source = try createdSection(a, base_unit);
        defer a.free(source);
        var session = try fixture.open(a, source, 1);
        defer session.deinit();
        if (base_unit == 1000) try @import("../testing/allocation_failures.zig").check(checkSite, .{ &session, true });
        try checkSite(a, &session, true);
    }
}

test "equation display sites keep incomplete insertion profiles readable but uncertified" {
    const a = t.allocator;
    const source = try createdSection(a, 1000);
    defer a.free(source);
    const cases = [_][2][]const u8{
        .{ "affectLSpacing=\"1\"", "affectLSpacing=\"0\"" },
        .{ "affectLSpacing=\"1\"", "" },
        .{ "horzOffset=\"0\"", "horzOffset=\"1\"" },
        .{ "left=\"0\"", "left=\"56\"" },
        .{ "right=\"0\"", "" },
        .{ "width=\"6000\"", "width=\"2147483648\"" },
        .{ "height=\"2000\"", "height=\"0\"" },
        .{ "protect=\"0\"", "protect=\"1\"" },
        .{ "zOrder=\"0\"", "zOrder=\"1\"" },
        .{ "baseUnit=\"1000\"", "baseUnit=\"0\"" },
        .{ "baseUnit=\"1000\"", "baseUnit=\"2147483648\"" },
        .{ "baseLine=\"85\"", "baseLine=\"101\"" },
        .{ "font=\"HYhwpEQ\"", "font=\"Other\"" },
        .{ "<hp:script>", "<hp:shapeComment>수식입니다.</hp:shapeComment><hp:script>" },
        .{ "<hp:script>", "<hp:caption/><hp:script>" },
        .{ "<hp:script>", "<hp:script unknown='1'>" },
    };
    for (cases) |pair| {
        const changed = try std.mem.replaceOwned(u8, a, source, pair[0], pair[1]);
        defer a.free(changed);
        try t.expect(!std.mem.eql(u8, changed, source));
        var session = try fixture.open(a, changed, 1);
        defer session.deinit();
        try checkSite(a, &session, false);
    }
}

test "equation display sites accept the editor RGB grammar independently of placement" {
    const a = t.allocator;
    const source = try createdSection(a, 1000);
    defer a.free(source);
    for ([_][]const u8{ "#12a4c8", "#A0bC34", "#FFFFFF", "#000", "12a4c8", "#12a4c8ff", "#12a4g8", "none", "&#35;12a4c8" }, 0..) |color, i| {
        const changed = try std.mem.replaceOwned(u8, a, source, "#000000", color);
        defer a.free(changed);
        try t.expect(!std.mem.eql(u8, changed, source));
        var session = try fixture.open(a, changed, 1);
        defer session.deinit();
        try checkSite(a, &session, i < 3);
    }
}
