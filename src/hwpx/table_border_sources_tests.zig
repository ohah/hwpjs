const std = @import("std");
const t = std.testing;
const sources = @import("table_border_sources.zig");
const prefix = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'>";
test "table border sources share style identity preserve absence and clean up all failures" {
    var section = try @import("section_tree.zig").parse(t.allocator, prefix ++ "<p:tbl><p:tr><p:tc borderFillIDRef='4'><p:subList/></p:tc><p:tc borderFillIDRef='4'><p:subList/></p:tc><p:tc><p:subList/></p:tc></p:tr></p:tbl></s:sec>", 0, 0, .{});
    defer section.deinit(t.allocator);
    var header = try @import("header_tree.zig").parse(t.allocator, "<h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head'><h:refList><h:borderFills><h:borderFill id='4'><h:leftBorder type='NONE'/></h:borderFill></h:borderFills></h:refList></h:head>", 0, .{});
    defer header.deinit(t.allocator);
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(a: std.mem.Allocator, body: *@import("section_tree.zig").Tree, head: *@import("header_tree.zig").Tree) !void {
            var report = try sources.readTrees(a, body, head);
            defer report.deinit(a);
            try t.expectEqual(@as(usize, 3), report.cells.len);
            try t.expectEqual(@as(usize, 1), report.styles.len);
            try t.expectEqual(@as(?usize, 0), report.cells[0].style_index);
            try t.expectEqual(report.cells[0].style_index, report.cells[1].style_index);
            try t.expect(report.cells[2].border_fill_id == null and report.cells[2].style_index == null);
            try t.expect(report.cells[0].list_node != report.cells[1].list_node);
            const encoded = try std.json.Stringify.valueAlloc(a, report, .{});
            defer a.free(encoded);
            try t.expect(std.mem.indexOf(u8, encoded, "arena") == null);
            try t.expect(std.mem.indexOf(u8, encoded, "NONE") != null);
        }
    }.run, .{ &section, &header });
}
test "table border sources reject detached duplicate-list and missing-style cells" {
    var header = try @import("header_tree.zig").parse(t.allocator, "<h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head'><h:refList><h:borderFills><h:borderFill id='0'/></h:borderFills></h:refList></h:head>", 0, .{});
    defer header.deinit(t.allocator);
    inline for (.{
        .{ "<p:tc><p:subList/></p:tc>", error.InvalidTableBorderCell },
        .{ "<p:tbl><p:tr><p:tc/></p:tr></p:tbl>", error.InvalidTableBorderCell },
        .{ "<p:tbl><p:tr><p:tc><p:subList/><p:subList/></p:tc></p:tr></p:tbl>", error.InvalidTableBorderCell },
        .{ "<p:tbl><p:tr><p:tc borderFillIDRef='7'><p:subList/></p:tc></p:tr></p:tbl>", error.MissingBorderFillId },
    }) |case| {
        var section = try @import("section_tree.zig").parse(t.allocator, prefix ++ case[0] ++ "</s:sec>", 0, 0, .{});
        defer section.deinit(t.allocator);
        try t.expectError(case[1], sources.readTrees(t.allocator, &section, &header));
    }
    var zero = try @import("section_tree.zig").parse(t.allocator, prefix ++ "<p:tbl><p:tr><p:tc borderFillIDRef='0'><p:subList/></p:tc></p:tr></p:tbl></s:sec>", 0, 0, .{});
    defer zero.deinit(t.allocator);
    var report = try sources.readTrees(t.allocator, &zero, &header);
    defer report.deinit(t.allocator);
    try t.expectEqual(@as(?u32, 0), report.cells[0].border_fill_id);
    try t.expectEqual(@as(?usize, 0), report.cells[0].style_index);
}

test "table border sources verify the exact default grid on the public 25-cell HWPX fixture" {
    const a = t.allocator;
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "tools/pages-demo/fixtures/hwpx-table-insert-default-border.hwpx", a, .limited(4_000_000));
    defer a.free(bytes);
    var session = try @import("editor_session.zig").open(a, bytes, .{});
    defer session.deinit();

    var single = try sources.read(a, &session, 0);
    defer single.deinit(a);
    var batch = try @import("table_border_sources_batch.zig").read(a, &session, &.{0});
    defer batch.deinit(a);
    for ([_]*const sources.Report{ &single, &batch.entries[0].result.value }) |report| {
        try t.expectEqual(@as(usize, 25), report.cells.len);
        try t.expectEqual(@as(usize, 1), report.styles.len);
        for (report.cells) |cell| {
            try t.expectEqual(@as(usize, 13), cell.table_node);
            try t.expectEqual(@as(?u32, 0), cell.border_fill_id);
            try t.expectEqual(@as(?usize, 0), cell.style_index);
        }
        const style = report.styles[0];
        try t.expect(style.created_cell_blank_diagonal);
        try t.expect(style.diagonal == null and style.slash_node == null and style.back_slash_node == null);
        const encoded = try std.json.Stringify.valueAlloc(a, report.*, .{});
        defer a.free(encoded);
        try t.expect(std.mem.indexOf(u8, encoded, "\"created_cell_blank_diagonal\":true") != null);
    }
    const saved = try session.save();
    defer a.free(saved);
    try t.expectEqualSlices(u8, bytes, saved);
}

test "table border sources withhold omitted diagonal proof from opaque or partial resources" {
    const a = t.allocator;
    var section = try @import("section_tree.zig").parse(a, prefix ++ "<p:tbl><p:tr><p:tc borderFillIDRef='0'><p:subList/></p:tc></p:tr></p:tbl></s:sec>", 0, 0, .{});
    defer section.deinit(a);

    const start = "<h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head'><h:refList><h:borderFills><h:borderFill id='0' threeD='0' shadow='0' centerLine='NONE' breakCellSeparateLine='0'>";
    const end = "</h:borderFill></h:borderFills></h:refList></h:head>";
    const left = "<h:leftBorder type='SOLID' width='0.12 mm' color='#000000'/>";
    const right = "<h:rightBorder type='SOLID' width='0.12 mm' color='#000000'/>";
    const top_bottom = "<h:topBorder type='SOLID' width='0.12 mm' color='#000000'/><h:bottomBorder type='SOLID' width='0.12 mm' color='#000000'/>";
    const empty_grid = "<h:leftBorder type='NONE' width='0.1 mm' color='#000000'/><h:rightBorder type='NONE' width='0.1 mm' color='#000000'/><h:topBorder type='NONE' width='0.1 mm' color='#000000'/><h:bottomBorder type='NONE' width='0.1 mm' color='#000000'/>";
    const cases = [_][]const u8{
        left ++ right ++ top_bottom,
        empty_grid,
        "<h:leftBorder type='SOLID' width='0.12 mm' color='#000000'><h:extension/></h:leftBorder>" ++ right ++ top_bottom,
        "<h:leftBorder type='SOLID' width='0.12 mm' color='#000000'>opaque</h:leftBorder>" ++ right ++ top_bottom,
        right ++ left ++ top_bottom,
        left ++ right ++ top_bottom ++ "<h:slash type='NONE'/>",
        left ++ right ++ top_bottom ++ "<h:diagonal type='NONE' width='0.1 mm' color='#000000'/>",
        left ++ right ++ top_bottom ++ "<h:extension/>",
    };
    for (cases, 0..) |body, i| {
        const bytes = try std.mem.concat(a, u8, &.{ start, body, end });
        defer a.free(bytes);
        var header = try @import("header_tree.zig").parse(a, bytes, 0, .{});
        defer header.deinit(a);
        var report = try sources.readTrees(a, &section, &header);
        defer report.deinit(a);
        try t.expectEqual(i < 2, report.styles[0].created_cell_blank_diagonal);
        const encoded = try std.json.Stringify.valueAlloc(a, report, .{});
        defer a.free(encoded);
        try t.expectEqual(i < 2, std.mem.indexOf(u8, encoded, "\"created_cell_blank_diagonal\"") != null);
    }
}
