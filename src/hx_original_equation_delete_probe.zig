const std = @import("std");
const editor = @import("hwpx/editor_session.zig");
const histories = @import("hwpx/editor_history.zig");
const delete = @import("hwpx/equation_delete.zig");
const a = std.testing.allocator;

fn load(comptime name: []const u8) ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/" ++ name ++ ".hwpx", a, .limited(8 * 1024 * 1024));
}

fn command(binding: *const delete.Binding) histories.Command {
    return .{ .kind = .equation_delete, .section = binding.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .equation_delete = binding };
}

fn expectSave(s: *const editor.Session, expected: []const u8) !void {
    const bytes = try s.save();
    defer a.free(bytes);
    try std.testing.expectEqualSlices(u8, expected, bytes);
}

test "HWPX original equation deletion retains adjacent text and equation peers with managed history" {
    inline for (.{ .{ "equation-edit", 17, 0 }, .{ "latex", 78, 19 } }) |fixture| {
        const input = try load(fixture[0]);
        defer a.free(input);
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var history = try histories.History.initV2(&s, .{});
        defer history.deinit();
        const binding = try history.captureEquationDelete(&s, a, 0, fixture[1]);
        try std.testing.expect(try history.apply(&s, command(&binding)));
        try std.testing.expectEqual(@as(u32, 1), history.revision());
        try std.testing.expectError(error.StaleEquationDeleteCapture, history.apply(&s, command(&binding)));
        const sites = try @import("hwpx/equation_display_sites.zig").read(a, &s, 0);
        defer a.free(sites);
        try std.testing.expectEqual(@as(usize, fixture[2]), sites.len);
        const edited = try s.save();
        defer a.free(edited);
        try std.testing.expect(try history.undo(&s));
        try expectSave(&s, input);
        try std.testing.expect(try history.redo(&s));
        try expectSave(&s, edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        try expectSave(&reopened, edited);
    }
}

test "HWPX original equation deletion refuses locked ambiguous and referenced atoms" {
    const input = try load("equation-edit");
    defer a.free(input);
    const package = @import("hwpx/package.zig");
    var doc = try package.inspectDocument(a, input, .{});
    defer doc.deinit(a);
    var tree = try doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const e = tree.elements[17];
    const raw = tree.sourceOf(17);
    const locked = try std.mem.replaceOwned(u8, a, raw, "lock=\"0\"", "lock=\"1\"");
    defer a.free(locked);
    const alias = try std.mem.replaceOwned(u8, a, raw, "id=\"200\"", "id=\"+0200\"");
    defer a.free(alias);
    const duplicate = try std.mem.concat(a, u8, &.{ raw, alias });
    defer a.free(duplicate);
    const connector = try std.mem.concat(a, u8, &.{ raw, "<hp:connectLine><hp:startPt subjectIDRef='+0200'/></hp:connectLine>" });
    defer a.free(connector);
    const field = try std.mem.concat(a, u8, &.{ raw, "<hp:ctrl><hp:fieldBegin id='50' type='CROSSREF' editable='0' fieldid='51'/></hp:ctrl><hp:t>1</hp:t><hp:ctrl><hp:fieldEnd beginIDRef='50' fieldid='51'/></hp:ctrl>" });
    defer a.free(field);
    const publication = @import("hwpx/original_object_delete_package.zig");
    const entry = try publication.sectionEntry(&doc, &tree, error.AmbiguousEquationDeleteOwner);
    for ([_][]const u8{ locked, duplicate, connector, field }, [_]anyerror{
        error.ProtectedEquationDeleteOwner,  error.AmbiguousEquationDeleteOwner,
        error.ReferencedEquationDeleteOwner, error.ReferencedEquationDeleteOwner,
    }) |replacement, refusal| {
        const section = try std.mem.concat(a, u8, &.{ tree.source[0..e.start_tag.start], replacement, tree.source[e.end..] });
        defer a.free(section);
        const bytes = try @import("zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = entry, .bytes = section }}, .{});
        defer a.free(bytes);
        var s = try editor.open(a, bytes, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var history = try histories.History.initV2(&s, .{});
        defer history.deinit();
        try std.testing.expectError(refusal, history.captureEquationDelete(&s, a, 0, 17));
        try expectSave(&s, bytes);
    }
}

test "HWPX original equation deletion binds an unprotected cell and discards only both owning lines" {
    try checkCellDelete(false, false);
}

test "HWPX original equation deletion binds the whole merged range and preserves peers" {
    try checkCellDelete(false, true);
}

test "HWPX original equation and chart deletes enforce the same cell and table protections" {
    try checkCellDelete(true, false);
}

fn checkCellDelete(comptime chart: bool, comptime merged: bool) !void {
    const input = try load(if (chart) "chart-create-barChart" else "equation-edit");
    defer a.free(input);
    var doc = try @import("hwpx/package.zig").inspectDocument(a, input, .{});
    defer doc.deinit(a);
    var tree = try doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const entry = try @import("hwpx/original_object_delete_package.zig").sectionEntry(&doc, &tree, error.SourceBindingMismatch);
    const object = if (chart) try a.dupe(u8, tree.sourceOf(12)) else try @import("hwpx/equation_insert.zig").createXml(a, .{
        .expected_source_sha256 = @splat(0),
        .target = .{ .section = 0, .paragraph = 2, .unit = 2, .expected_text = "😀" },
        .script = "x over y",
        .width = 6000,
        .height = 2000,
        .base_unit = 1000,
        .base_line = 85,
        .version = "Equation Version 60",
        .font = "HYhwpEQ",
    }, 2, .{});
    defer a.free(object);
    const cache = "<p:linesegarray><p:lineseg textpos='0' vertpos='0' vertsize='20' textheight='20' baseline='12' spacing='0' horzpos='0' horzsize='400' flags='0'/></p:linesegarray>";
    const counts = if (merged) "rowCnt='2' colCnt='2'" else "rowCnt='1' colCnt='1'";
    const spans = if (merged) "colSpan='2' rowSpan='2'" else "colSpan='1' rowSpan='1'";
    const covered_row = if (merged) "<p:tr/>" else "";
    const head = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'>" ++
        "<p:p><p:run><p:t>표</p:t><p:tbl id='1' lock='0' " ++ counts ++ "><p:sz protect='0'/><p:pos treatAsChar='1'/>" ++
        "<p:tr><p:tc protect='0'><p:subList id='' textDirection='HORIZONTAL' lineWrap='BREAK' vertAlign='TOP' linkListIDRef='0' linkListNextIDRef='0' hasTextRef='0' hasNumRef='0'>" ++
        "<p:p><p:run><p:t>😀</p:t>";
    const after = "<p:t>옆</p:t></p:run>";
    const body = "</p:p></p:subList><p:cellAddr colAddr='0' rowAddr='0'/><p:cellSpan " ++ spans ++ "/><p:cellSz width='9000' height='4500'/></p:tc></p:tr>" ++ covered_row ++ "</p:tbl></p:run>";
    const tail = "</p:p><p:p><p:run><p:t>유지</p:t></p:run>" ++ cache ++ "</p:p></s:sec>";
    const peer = "<p:p><p:run><p:t>새</p:t></p:run>" ++ cache ++ "</p:p>";
    const original = try std.mem.concat(a, u8, &.{ head, object, after, cache, body, cache, tail });
    defer a.free(original);
    const Case = struct { []const u8, []const u8, ?anyerror };
    for ([_]Case{
        .{ head, head, null },
        .{ counts, if (merged) "rowCnt='2' colCnt='3'" else "rowCnt='1' colCnt='2'", error.InvalidSourceTableGrid },
        .{ "textDirection='HORIZONTAL'", "textDirection='VERTICAL'", error.UnsupportedEquationDeleteOwner },
        .{ "lineWrap='BREAK'", "lineWrap='SQUEEZE'", error.UnsupportedEquationDeleteOwner },
        .{ "tc protect='0'", "tc protect='1'", error.ProtectedInlineObjectOwner },
        .{ "lock='0'", "lock='1'", error.ProtectedInlineObjectOwner },
        .{ "sz protect='0'", "sz protect='1'", error.ProtectedInlineObjectOwner },
        .{ "hasNumRef='0'", "hasNumRef='1'", if (chart) error.UnsupportedInlineObjectOwner else error.UnsupportedEquationDeleteOwner },
        .{ "treatAsChar='1'", "treatAsChar='0'", error.UnsupportedInlineObjectOwner },
        .{ "</p:subList>", peer ++ "</p:subList>", null },
        .{ "</p:subList>", "<p:unknown/>" ++ peer ++ "</p:subList>", error.UnsupportedEquationDeleteOwner },
        .{ "</p:subList>", "<!--opaque-->" ++ peer ++ "</p:subList>", error.UnsupportedEquationDeleteOwner },
        .{ "</p:tbl></p:run>" ++ cache, "</p:tbl></p:run><p:linesegarray other='1'/>", error.UnsupportedSourceLineCache },
    }) |case| {
        const source = try std.mem.replaceOwned(u8, a, original, case[0], case[1]);
        defer a.free(source);
        const bytes = try @import("zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = entry, .bytes = source }}, .{});
        defer a.free(bytes);
        var s = try editor.open(a, bytes, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var history = try histories.History.initV2(&s, .{});
        defer history.deinit();
        if (chart) {
            const sites = try @import("hwpx/chart_display_sites.zig").read(a, &s, 0);
            defer a.free(sites);
            try std.testing.expectEqual(@as(usize, 1), sites.len);
            const observe = @import("hwpx/chart_delete.zig").observe;
            const wrapper = sites[0].wrapper;
            if (case[2]) |refusal| {
                if (refusal == error.UnsupportedEquationDeleteOwner) continue;
                try std.testing.expectError(refusal, observe(a, &s, history.revision(), 0, wrapper));
                try expectSave(&s, bytes);
                continue;
            }
            const binding = try observe(a, &s, history.revision(), 0, wrapper);
            try std.testing.expect(try history.apply(&s, .{ .kind = .chart_delete, .section = 0, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .chart_delete = &binding }));
        } else {
            const sites = try @import("hwpx/equation_display_sites.zig").read(a, &s, 0);
            defer a.free(sites);
            try std.testing.expectEqual(@as(usize, 1), sites.len);
            const node: u32 = @intCast(sites[0].source.node);
            if (case[2]) |refusal| {
                try std.testing.expect(!std.mem.eql(u8, original, source));
                try std.testing.expectError(refusal, history.captureEquationDelete(&s, a, 0, node));
                try expectSave(&s, bytes);
                continue;
            }
            const binding = try history.captureEquationDelete(&s, a, 0, node);
            try std.testing.expect(try history.apply(&s, command(&binding)));
        }
        const expected = try std.mem.replaceOwned(u8, a, head ++ after ++ body ++ tail, case[0], case[1]);
        defer a.free(expected);
        try std.testing.expectEqualStrings(expected, s.sections[0].tree.source);
        const result = try s.save();
        defer a.free(result);
        try std.testing.expect(try history.undo(&s));
        try expectSave(&s, bytes);
        try std.testing.expect(try history.redo(&s));
        try expectSave(&s, result);
    }
}
