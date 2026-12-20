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

test "equation display sites bind only direct unlinked created cell math to table and list" {
    const a = t.allocator;
    const body = try createdSection(a, 1000);
    defer a.free(body);
    const begin = std.mem.indexOf(u8, body, "<p:p>") orelse return error.TestUnexpectedResult;
    const end = std.mem.indexOf(u8, body, "</s:sec>") orelse return error.TestUnexpectedResult;
    const prefix = "<p:p><p:run><p:tbl><p:tr><p:tc><p:subList linkListIDRef='0' linkListNextIDRef='0' hasTextRef='0' hasNumRef='0'>";
    const suffix = "</p:subList></p:tc></p:tr></p:tbl></p:run></p:p>";
    const source = try std.mem.concat(a, u8, &.{ body[0..begin], prefix, body[begin..end], suffix, body[end..] });
    defer a.free(source);
    const cases = [_][2][]const u8{
        .{ "baseLine=\"85\"", "baseLine=\"85\"" },
        .{ "hasNumRef='0'", "hasNumRef='1'" },
        .{ "linkListNextIDRef='0'", "" },
        .{ "linkListIDRef='0'", "linkListIDRef='9'" },
        .{ "horzOffset=\"0\"", "horzOffset=\"1\"" },
        .{ "horzRelTo=\"PARA\"", "horzRelTo=\"COLUMN\"" },
        .{ "left=\"0\"", "left=\"2\"" },
        .{ "<hp:script>", "<hp:caption/><hp:script>" },
        .{ "p:tc", "p:caption" },
    };
    for (cases, 0..) |pair, i| {
        const xml = try std.mem.replaceOwned(u8, a, source, pair[0], pair[1]);
        defer a.free(xml);
        if (i != 0) try t.expect(!std.mem.eql(u8, xml, source));
        var session = try fixture.open(a, xml, 2);
        defer session.deinit();
        const rows = try sites.read(a, &session, 0);
        defer a.free(rows);
        try t.expectEqual(@as(usize, 1), rows.len);
        const row = rows[0];
        try t.expect(row.source.issue == null and row.error_name == null);
        try t.expectEqual(@as(?usize, 2), row.paragraph);
        try t.expectEqual(@as(?usize, 2), row.anchor_unit);
        try t.expect(!row.inline_print_source and row.floating_print_source == null);
        const expected: ?sites.CellPrintSource = if (i == 0) .{ .table_node = 3, .list_node = 6 } else null;
        try t.expectEqual(expected, row.cell_inline_print_source);
    }
}
