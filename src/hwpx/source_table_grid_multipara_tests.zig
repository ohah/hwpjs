const std = @import("std");
const grid = @import("source_table_grid.zig");
const trees = @import("section_tree.zig");
const fields = @import("table_xml_fields.zig");
const a = std.testing.allocator;
const prefix = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:q='http://www.hancom.co.kr/hwpml/2011/paragraph'><q:p id='90000'><q:run><q:tbl rowCnt='";
const runs = "<q:run charPrIDRef='4'><q:t>한&amp;😀</q:t><q:t/><q:t>&#xAC00;&lt;</q:t></q:run><!--styles--><m:run xmlns:m='http://www.hancom.co.kr/hwpml/2011/paragr&#97;ph' charPrIDRef=\"27\"><m:t>乙&#13;B</m:t><q:t></q:t></m:run><q:run charPrIDRef='9'/><q:run charPrIDRef='10'></q:run>";
// Independent lexical oracle: no production writer, source spans, or replacement
// of input text is used to construct the expected blank cell. As in HWP5, it has
// one paragraph with the first character shape.
const blank = "<q:run charPrIDRef='4'><q:t/></q:run>";
const suffix = "</q:tbl></q:run></q:p><q:p id='90001'><q:run><q:t>OUTSIDE&amp;한</q:t></q:run></q:p></s:sec>";
const Spec = struct { id: u32, r: u32, c: u32, body: []const u8 = runs, later_count: u32 = 2, fresh: bool = false };
fn cell(alloc: std.mem.Allocator, out: *std.ArrayList(u8), spec: Spec) !void {
    try out.print(alloc, "<q:tc borderFillIDRef='7'><q:cellAddr rowAddr='{d}' colAddr='{d}'/><q:subList id='' vertAlign='CENTER'>{s}<q:p id='{d}' paraPrIDRef='3' styleIDRef='2'>{s}</q:p>{s}", .{ spec.r, spec.c, if (spec.fresh) "" else "\n<!--before-->", spec.id, spec.body, if (spec.fresh) "" else "<!--between-->\n" });
    for (0..spec.later_count) |j| {
        try out.print(alloc, "<z:p xmlns:z='http://www.hancom.co.kr/hwpml/2011/paragraph' id='{d}' paraPrIDRef='18' styleIDRef='6'><z:run charPrIDRef='32'><z:t>後&amp;한😀&#xAC00;</z:t><z:t/></z:run><z:run charPrIDRef='33'/></z:p><!--after-p-->\n", .{spec.id + (j + 1) * 10000});
    }
    try out.appendSlice(alloc, "</q:subList><q:cellSpan rowSpan='1' colSpan='1'/><q:cellSz width='20' height='10'/></q:tc>");
}
fn document(alloc: std.mem.Allocator, rows: u32, cols: u32, specs: []const Spec) ![]u8 {
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(alloc);
    try out.print(alloc, "{s}{d}' colCnt='{d}'><q:sz width='{d}' height='{d}' widthRelTo='ABSOLUTE' heightRelTo='ABSOLUTE'/>", .{ prefix, rows, cols, cols * 20, rows * 10 });
    for (0..rows) |r| {
        try out.appendSlice(alloc, "<q:tr>");
        for (specs[r * cols .. (r + 1) * cols]) |spec| try cell(alloc, &out, spec);
        try out.appendSlice(alloc, "</q:tr>");
    }
    try out.appendSlice(alloc, suffix);
    return out.toOwnedSlice(alloc);
}
fn request(source: []const u8, rows: u32, cols: u32, command: grid.Command, ids: []const u32) !grid.Request {
    var t = try trees.parse(a, source, 0, 0, .{});
    defer t.deinit(a);
    for (t.elements, 0..) |_, i| if (fields.childIs(&t, i, "tbl")) return .{ .target = .{ .element = i }, .expected_rows = rows, .expected_columns = cols, .command = command, .fresh_paragraph_ids = ids };
    return error.MissingTestTable;
}
const original = [_]Spec{ .{ .id = 1, .r = 0, .c = 0 }, .{ .id = 2, .r = 0, .c = 1 }, .{ .id = 3, .r = 1, .c = 0 }, .{ .id = 4, .r = 1, .c = 1 } };
const cases = [_]struct { cmd: grid.Command, rows: u32, cols: u32, ids: []const u32, specs: []const Spec }{
    .{ .cmd = .{ .insert_row = 1 }, .rows = 3, .cols = 2, .ids = &.{ 100, 101 }, .specs = &.{ original[0], original[1], .{ .id = 100, .r = 1, .c = 0, .body = blank, .later_count = 0, .fresh = true }, .{ .id = 101, .r = 1, .c = 1, .body = blank, .later_count = 0, .fresh = true }, .{ .id = 3, .r = 2, .c = 0 }, .{ .id = 4, .r = 2, .c = 1 } } },
    .{ .cmd = .{ .insert_column = 1 }, .rows = 2, .cols = 3, .ids = &.{ 100, 101 }, .specs = &.{ original[0], .{ .id = 100, .r = 0, .c = 1, .body = blank, .later_count = 0, .fresh = true }, .{ .id = 2, .r = 0, .c = 2 }, original[2], .{ .id = 101, .r = 1, .c = 1, .body = blank, .later_count = 0, .fresh = true }, .{ .id = 4, .r = 1, .c = 2 } } },
    .{ .cmd = .{ .delete_row = 0 }, .rows = 1, .cols = 2, .ids = &.{}, .specs = &.{ .{ .id = 3, .r = 0, .c = 0 }, .{ .id = 4, .r = 0, .c = 1 } } },
    .{ .cmd = .{ .delete_column = 0 }, .rows = 2, .cols = 1, .ids = &.{}, .specs = &.{ .{ .id = 2, .r = 0, .c = 0 }, .{ .id = 4, .r = 1, .c = 0 } } },
};
test "source grid multipara independent full XML all commands and future blank templates" {
    const source = try document(a, 2, 2, &original);
    defer a.free(source);

    for (cases) |case| {
        const output = try grid.prepare(a, source, try request(source, 2, 2, case.cmd, case.ids));
        defer a.free(output);
        const expected = try document(a, case.rows, case.cols, case.specs);
        defer a.free(expected);
        try std.testing.expectEqualStrings(expected, output);
        // Reparse and use the inserted blank run shells as the next template.
        if (case.ids.len != 0) {
            const row_edit = case.rows == 3;
            const cmd: grid.Command = if (row_edit) .{ .insert_row = 2 } else .{ .insert_column = 2 };
            const again = try grid.prepare(a, output, try request(output, case.rows, case.cols, cmd, &.{ 102, 103 }));
            defer a.free(again);
            var specs: std.ArrayList(Spec) = .empty;
            defer specs.deinit(a);
            const nr = case.rows + @as(u32, @intFromBool(row_edit));
            const nc = case.cols + @as(u32, @intFromBool(!row_edit));
            var fresh: u32 = 102;
            for (0..nr) |r| for (0..nc) |c| {
                const inserted = if (row_edit) r == 2 else c == 2;
                const sr = r - @intFromBool(row_edit and r > 2);
                const sc = c - @intFromBool(!row_edit and c > 2);
                var spec = if (inserted) Spec{ .id = fresh, .r = @intCast(r), .c = @intCast(c), .body = blank, .later_count = 0, .fresh = true } else case.specs[sr * case.cols + sc];
                if (inserted) fresh += 1;
                spec.r = @intCast(r);
                spec.c = @intCast(c);
                try specs.append(a, spec);
            };
            const expected_again = try document(a, nr, nc, specs.items);
            defer a.free(expected_again);
            try std.testing.expectEqualStrings(expected_again, again);
        }
    }
}

fn allocationCase(alloc: std.mem.Allocator, source: []const u8, req: grid.Request, expected: []const u8) !void {
    const baseline = try alloc.dupe(u8, source);
    defer alloc.free(baseline);
    defer std.testing.expectEqualStrings(baseline, source) catch @panic("source mutated");
    const result = try grid.prepare(alloc, source, req);
    defer alloc.free(result);
    try std.testing.expectEqualStrings(expected, result);
}

// A refusal oracle still owns an unexpected success; keep its full diagnostic
// while releasing returned bytes on the TestExpectedError path.
fn expectRefusal(expected: anyerror, source: []const u8, req: grid.Request) !void {
    const result = grid.prepare(a, source, req);
    defer {
        if (result) |owned| {
            a.free(owned);
        } else |_| {}
    }
    try std.testing.expectError(expected, result);
}

test "source grid multipara validates unsafe later paragraphs even in non-template and removed cells" {
    const source = try document(a, 2, 2, &original);
    defer a.free(source);
    // Only the LAST paragraph of the LAST cell changes. Insertions clone the
    // first row/column; deletions remove the last row/column in this test.
    const marker = "id='20004' paraPrIDRef='18' styleIDRef='6'>";
    const cases_bad = [_]struct { replacement: []const u8, err: anyerror }{
        .{ .replacement = "id='20004' paraPrIDRef='18' styleIDRef='6'><z:linesegarray opaque='unsafe'/>", .err = error.UnsupportedSourceLineCache },
        .{ .replacement = "id='20004' paraPrIDRef='18' styleIDRef='6'><z:linesegarray><z:lineseg/></z:linesegarray>", .err = error.UnsupportedSourceLineCache },
        .{ .replacement = "id='20004' paraPrIDRef='18' styleIDRef='6'><z:linesegarray><z:lineseg><z:t/></z:lineseg></z:linesegarray>", .err = error.UnsupportedSourceLineCache },
        .{ .replacement = "id='20004' paraPrIDRef='18' styleIDRef='6'><z:run><z:fieldBegin/></z:run>", .err = error.ProtectedFieldRange },
        .{ .replacement = "id='20004' paraPrIDRef='18' styleIDRef='6'>RAW", .err = error.UnsupportedSourceTableStructure },
        .{ .replacement = "id='20004' paraPrIDRef='18' styleIDRef='6'><x:run xmlns:x='urn:unknown'/>", .err = error.UnsupportedSourceTableStructure },
    };
    for (cases_bad) |bad| {
        const input = try std.mem.replaceOwned(u8, a, source, marker, bad.replacement);
        defer a.free(input);
        for ([_]grid.Command{ .{ .insert_row = 1 }, .{ .insert_column = 1 }, .{ .delete_row = 1 }, .{ .delete_column = 1 } }) |cmd| {
            const insert = switch (cmd) {
                .insert_row, .insert_column => true,
                else => false,
            };
            try expectRefusal(bad.err, input, try request(input, 2, 2, cmd, if (insert) &.{ 100, 101 } else &.{}));
        }
    }
}

test "source grid multipara keeps later paragraphs of surviving cells and drops them with a deleted cell" {
    const source = try document(a, 2, 2, &original);
    defer a.free(source);
    for ([_][]const u8{
        "id='20004' paraPrIDRef='18' styleIDRef='6'><z:run><z:tbl/></z:run>",
        "id='20004' paraPrIDRef='18' styleIDRef='6' pageBreak='1'>",
        "id='20004' paraPrIDRef='18' styleIDRef='6' opaqueID='kept'>",
        "id='20004' paraPrIDRef='18' styleIDRef='6'><z:run id='kept'/>",
        "id='20004' paraPrIDRef='18' styleIDRef='6'><z:run><z:t><z:tab/></z:t></z:run>",
    }) |replacement| {
        const input = try std.mem.replaceOwned(u8, a, source, "id='20004' paraPrIDRef='18' styleIDRef='6'>", replacement);
        defer a.free(input);
        for ([_]grid.Command{ .{ .insert_row = 2 }, .{ .insert_column = 2 }, .{ .delete_row = 1 }, .{ .delete_column = 1 } }) |cmd| {
            const insert = cmd == .insert_row or cmd == .insert_column;
            const output = try grid.prepare(a, input, try request(input, 2, 2, cmd, if (insert) &.{ 100, 101 } else &.{}));
            defer a.free(output);
            try std.testing.expectEqual(@as(usize, @intFromBool(insert)), std.mem.count(u8, output, replacement));
        }
    }
}

test "source grid multipara known empty later cache validates removes and preserves independent XML all commands OOM" {
    const source = try document(a, 2, 2, &original);
    defer a.free(source);
    const marker = "id='20004' paraPrIDRef='18' styleIDRef='6'>";
    const cached = try std.mem.replaceOwned(u8, a, source, marker, "id='20004' paraPrIDRef='18' styleIDRef='6'><z:linesegarray/>");
    defer a.free(cached);
    const front_column = [_]Spec{ original[0], .{ .id = 3, .r = 1, .c = 0 } };
    for (cases, 0..) |case, action| {
        const command: grid.Command = switch (action) {
            2 => .{ .delete_row = 1 },
            3 => .{ .delete_column = 1 },
            else => case.cmd,
        };
        const specs: []const Spec = switch (action) {
            2 => original[0..2],
            3 => &front_column,
            else => case.specs,
        };
        // Complete independent fixture output proves cache removal, surviving
        // paragraphs/styles/comments/owners, dimensions and fresh blank shells.
        const expected = try document(a, case.rows, case.cols, specs);
        defer a.free(expected);
        const req = try request(cached, 2, 2, command, case.ids);
        try allocationCase(a, cached, req, expected);
        try @import("../testing/allocation_failures.zig").check(allocationCase, .{ cached, req, expected });
    }
}

test "source grid multipara fresh ID inventory includes all later paragraphs" {
    const source = try document(a, 2, 2, &original);
    defer a.free(source);
    for ([_][]const u32{ &.{ 10001, 101 }, &.{ 20004, 101 }, &.{ 100, 100 }, &.{ 0, 101 }, &.{100}, &.{ 100, 101, 102, 103, 104, 105 } }) |ids| {
        try expectRefusal(error.InvalidTableParagraphIds, source, try request(source, 2, 2, .{ .insert_row = 1 }, ids));
    }
    const duplicate = try std.mem.replaceOwned(u8, a, source, "id='20004'", "id='10001'");
    defer a.free(duplicate);
    // Pre-existing IDs are metadata, not unique physical owners. The duplicate
    // in the removed final row disappears; all six fresh-ID refusals above stay.
    const req = try request(duplicate, 2, 2, .{ .delete_row = 1 }, &.{});
    const expected = try document(a, 1, 2, original[0..2]);
    defer a.free(expected);
    try allocationCase(a, duplicate, req, expected);
    try @import("../testing/allocation_failures.zig").check(allocationCase, .{ duplicate, req, expected });
}

test "source grid multipara explicit bare paragraph refusal first and later positions" {
    const source = try document(a, 2, 2, &original);
    defer a.free(source);
    // A paragraph must contain a direct plain run. Both self-closing and paired
    // empty runs are accepted elsewhere; bare p shells remain unsupported.
    var tree = try trees.parse(a, source, 0, 0, .{});
    defer tree.deinit(a);
    for (tree.elements, 0..) |_, i| {
        if (!fields.childIs(&tree, i, "p")) continue;
        const id = (try fields.optionalUnsigned(a, &tree, i, "id", 4096)).?;
        if (id != 1 and id != 20004) continue;
        for ([_][]const u8{ "<q:p id='700'/>", "<q:p id='700'> \n<!--empty--></q:p>" }) |empty| {
            const input = try std.mem.replaceOwned(u8, a, source, tree.sourceOf(i), empty);
            defer a.free(input);
            try expectRefusal(error.UnsupportedSourceTableStructure, input, try request(input, 2, 2, .{ .insert_row = 1 }, &.{ 100, 101 }));
        }
    }
    const no_p = try document(a, 1, 1, &.{.{ .id = 1, .r = 0, .c = 0, .later_count = 0 }});
    defer a.free(no_p);
    var one = try trees.parse(a, no_p, 0, 0, .{});
    defer one.deinit(a);
    for (one.elements, 0..) |_, i| {
        if (!fields.childIs(&one, i, "p")) continue;
        if ((try fields.optionalUnsigned(a, &one, i, "id", 4096)).? != 1) continue;
        const input = try std.mem.replaceOwned(u8, a, no_p, one.sourceOf(i), "");
        defer a.free(input);
        try expectRefusal(error.UnsupportedSourceTableStructure, input, try request(input, 1, 1, .{ .insert_row = 1 }, &.{100}));
    }
}
test "source grid multipara full shared allocation failure sweep all commands" {
    const source = try document(a, 2, 2, &original);
    defer a.free(source);
    const baseline = try a.dupe(u8, source);
    defer a.free(baseline);
    for (cases) |case| {
        const req = try request(source, 2, 2, case.cmd, case.ids);
        const expected = try document(a, case.rows, case.cols, case.specs);
        defer a.free(expected);
        try @import("../testing/allocation_failures.zig").check(allocationCase, .{ source, req, expected });
        try std.testing.expectEqualStrings(baseline, source);
    }
}

test "source grid multipara tall many run linear assembly with large text bytes" {
    var body: std.ArrayList(u8) = .empty;
    defer body.deinit(a);
    for (0..4) |_| try body.appendSlice(a, runs);
    var specs: std.ArrayList(Spec) = .empty;
    defer specs.deinit(a);
    for (0..1024) |r| try specs.append(a, .{ .id = @intCast(r + 1), .r = @intCast(r), .c = 0, .body = body.items, .later_count = 7 });
    const source = try document(a, 1024, 1, specs.items);
    defer a.free(source);
    const req = try request(source, 1024, 1, .{ .insert_row = 512 }, &.{80000});
    const output = try grid.prepare(a, source, req);
    defer a.free(output);
    try specs.insert(a, 512, .{ .id = 80000, .r = 512, .c = 0, .body = blank, .later_count = 0, .fresh = true });
    for (specs.items, 0..) |*spec, r| spec.r = @intCast(r);
    const expected = try document(a, 1025, 1, specs.items);
    defer a.free(expected);
    try std.testing.expectEqualStrings(expected, output);
}

test "source grid multipara accepts exclusively blank run shells on repeated edits" {
    const shells = "<q:run charPrIDRef='21'/><m:run xmlns:m='http://www.hancom.co.kr/hwpml/2011/paragraph' charPrIDRef='22'></m:run>";
    const first = "<q:run charPrIDRef='21'><q:t/></q:run>";
    const source = try document(a, 1, 1, &.{.{ .id = 1, .r = 0, .c = 0, .body = shells }});
    defer a.free(source);
    const output = try grid.prepare(a, source, try request(source, 1, 1, .{ .insert_column = 1 }, &.{100}));
    defer a.free(output);
    const expected = try document(a, 1, 2, &.{ .{ .id = 1, .r = 0, .c = 0, .body = shells }, .{ .id = 100, .r = 0, .c = 1, .body = first, .later_count = 0, .fresh = true } });
    defer a.free(expected);
    try std.testing.expectEqualStrings(expected, output);
    const again = try grid.prepare(a, output, try request(output, 1, 2, .{ .insert_column = 2 }, &.{101}));
    defer a.free(again);
    const expected_again = try document(a, 1, 3, &.{ .{ .id = 1, .r = 0, .c = 0, .body = shells }, .{ .id = 100, .r = 0, .c = 1, .body = first, .later_count = 0, .fresh = true }, .{ .id = 101, .r = 0, .c = 2, .body = first, .later_count = 0, .fresh = true } });
    defer a.free(expected_again);
    try std.testing.expectEqualStrings(expected_again, again);
}
