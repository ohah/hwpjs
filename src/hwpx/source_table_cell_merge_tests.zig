const std = @import("std");
const editor = @import("editor_session.zig");
const history = @import("editor_history.zig");
const fields = @import("table_xml_fields.zig");
const a = std.testing.allocator;
const distinct_ids = [2][]const u8{ " id='1'", " id='2'" };

fn authoredTable(comptime cache: []const u8, comptime outside: []const u8, comptime keep_cell: []const u8, comptime ids: [2][]const u8) ![]u8 {
    const blank = try @import("../new_document/hwpx.zig").create(a);
    defer a.free(blank);
    var document = try @import("package.zig").inspectDocument(a, blank, .{});
    defer document.deinit(a);
    for (document.archive.entries, 0..) |entry, i| {
        if (!std.mem.eql(u8, entry.name, "Contents/section0.xml")) continue;
        const source = try document.archive.decode(entry, 1024 * 1024);
        defer a.free(source);
        const table = comptime "<hp:p id='10' paraPrIDRef='0' styleIDRef='0'><hp:run charPrIDRef='0'>" ++
            (if (keep_cell.len == 0)
                "<hp:tbl id='20' rowCnt='1' colCnt='2'><hp:sz width='300' height='100' widthRelTo='ABSOLUTE' heightRelTo='ABSOLUTE'/>"
            else
                "<hp:tbl id='20' rowCnt='1' colCnt='3'><hp:sz width='400' height='100' widthRelTo='ABSOLUTE' heightRelTo='ABSOLUTE'/>") ++
            "<hp:tr>" ++ cell(ids[0], 0, 100, "A😀", cache) ++ cell(ids[1], 1, 200, "B<hp:tab width='100'/>C", cache) ++ keep_cell ++
            "</hp:tr></hp:tbl></hp:run></hp:p>" ++ outside ++ "</hs:sec>";
        const updated = try std.mem.replaceOwned(u8, a, source, "</hs:sec>", table);
        defer a.free(updated);
        return @import("../zip/replace_writer.zig").write(a, blank, &.{.{ .entry_index = i, .bytes = updated }}, .{});
    }
    return error.MissingTestSection;
}

fn cell(comptime id: []const u8, comptime column: u32, comptime width: u32, comptime text: []const u8, comptime cache: []const u8) []const u8 {
    return std.fmt.comptimePrint("<hp:tc borderFillIDRef='1'><hp:subList id=''><hp:p{s} paraPrIDRef='0' styleIDRef='0'><hp:run charPrIDRef='0'><hp:t>{s}</hp:t></hp:run>{s}</hp:p></hp:subList><hp:cellAddr colAddr='{d}' rowAddr='0'/><hp:cellSpan rowSpan='1' colSpan='1'/><hp:cellSz width='{d}' height='100'/></hp:tc>", .{ id, text, cache, column, width });
}

fn mergeCommand(session: *const editor.Session) !history.Command {
    const tree = &session.sections[0].tree;
    for (tree.elements, 0..) |_, i| {
        if (fields.childIs(tree, i, "tbl")) return .{
            .kind = .source_table_cell_merge,
            .paragraph = 0,
            .start = 0,
            .deleted = 0,
            .inserted = "",
            .source_grid_node = i,
            .source_grid_expected_rows = 1,
            .source_grid_expected_columns = 2,
            .source_merge_rectangle = .{ .top = 0, .left = 0, .bottom = 1, .right = 2 },
        };
    }
    return error.MissingTestTable;
}

test "HWPX source cell merge samples allocation failure through the actual owned History" {
    const authored = try authoredTable("", "", "", distinct_ids);
    defer a.free(authored);
    const probes = [_]usize{ 0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233 };
    var total: usize = 0;
    for (0..probes.len + 5) |sample| {
        var fault = std.testing.FailingAllocator.init(a, .{});
        const alloc = fault.allocator();
        var session = try editor.open(alloc, authored, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var h = try history.History.initV2(&session, .{});
        defer h.deinit();
        try std.testing.expect(try h.apply(&session, .{ .paragraph = 1, .start = 0, .deleted = 0, .inserted = "prior" }));
        const redo = try session.save();
        defer alloc.free(redo);
        try std.testing.expect(try h.undo(&session));
        const before = try session.save();
        defer alloc.free(before);
        const original = session.sections[0].original_basis;
        const pointer = session.source.ptr;
        const command = try mergeCommand(&session);
        const start = fault.alloc_index;
        if (sample == 0) {
            try std.testing.expect(try h.apply(&session, command));
            total = fault.alloc_index - start;
            try std.testing.expect(total > probes[probes.len - 1]);
            std.debug.print("successful merge used {d} allocation attempts\n", .{total});
            // The abandoned redo already used revision 1.
            try std.testing.expectEqual(@as(u32, 2), h.revision());
            const report = try @import("table_geometry.zig").inspectElement(alloc, &session.sections[0].tree, command.source_grid_node, .{});
            try std.testing.expectEqual(@as(usize, 1), report.cells);
            try std.testing.expectEqual(@as(u64, 300), report.cell_fields.size_sum[0]);
            const after = try session.save();
            defer alloc.free(after);
            try std.testing.expect(try h.undo(&session));
            const undone = try session.save();
            defer alloc.free(undone);
            try std.testing.expectEqualSlices(u8, before, undone);
            try std.testing.expect(try h.redo(&session));
            const redone = try session.save();
            defer alloc.free(redone);
            try std.testing.expectEqualSlices(u8, after, redone);
            continue;
        }
        const offset = if (sample <= probes.len) probes[sample - 1] else total - (probes.len + 5 - sample);
        fault.fail_index = start + offset;
        const result = h.apply(&session, command);
        fault.fail_index = std.math.maxInt(usize);
        try std.testing.expectError(error.OutOfMemory, result);
        try std.testing.expectEqual(@as(u32, 0), h.revision());
        try std.testing.expectEqual(pointer, session.source.ptr);
        try std.testing.expectEqual(original, session.sections[0].original_basis);
        const after = try session.save();
        defer alloc.free(after);
        try std.testing.expectEqualSlices(u8, before, after);
        try std.testing.expect(try h.redo(&session));
        const recovered = try session.save();
        defer alloc.free(recovered);
        try std.testing.expectEqualSlices(u8, redo, recovered);
    }
}

test "HWPX source cell merge invalidates only selected paragraph caches" {
    const outside = "<hp:p id='30' paraPrIDRef='0' styleIDRef='0'><hp:run charPrIDRef='0'><hp:t>outside</hp:t></hp:run><hp:linesegarray opaque='1'/></hp:p>";
    const known = "<hp:linesegarray><hp:lineseg textpos='0' vertpos='0' vertsize='100' textheight='100' baseline='80' spacing='0' horzpos='0' horzsize='500' flags='0'/></hp:linesegarray>";
    const keep_cell = comptime cell(" id='3'", 2, 100, "unselected", known);
    const source = try authoredTable(known, outside, keep_cell, distinct_ids);
    defer a.free(source);
    var session = try editor.open(a, source, .{});
    defer session.deinit();
    var h = try history.History.initV2(&session, .{});
    defer h.deinit();
    var command = try mergeCommand(&session);
    command.source_grid_expected_columns = 3;
    try std.testing.expect(try h.apply(&session, command));
    const output = try session.save();
    defer a.free(output);
    var saved = try editor.open(a, output, .{});
    defer saved.deinit();
    const xml = saved.sections[0].tree.source;
    try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, xml, "<hp:linesegarray"));
    try std.testing.expect(std.mem.indexOf(u8, xml, keep_cell) != null);
    try std.testing.expect(std.mem.indexOf(u8, xml, outside) != null);
    const anchor = std.mem.indexOf(u8, xml, "A😀") orelse return error.MissingAnchorText;
    const donor = std.mem.indexOf(u8, xml, "B<hp:tab width='100'/>C") orelse return error.MissingDonorText;
    try std.testing.expect(anchor < donor);
    try std.testing.expect(try h.undo(&session));
    const undone = try session.save();
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, source, undone);

    const unknown = try authoredTable("<hp:linesegarray opaque='1'/>", "", "", distinct_ids);
    defer a.free(unknown);
    var rejected = try editor.open(a, unknown, .{});
    defer rejected.deinit();
    var rejected_history = try history.History.initV2(&rejected, .{});
    defer rejected_history.deinit();
    try std.testing.expectError(error.UnsupportedSourceLineCache, rejected_history.apply(&rejected, try mergeCommand(&rejected)));
    const unchanged = try rejected.save();
    defer a.free(unchanged);
    try std.testing.expectEqualSlices(u8, unknown, unchanged);
}

test "HWPX source cell merge leaves no paragraph for an empty cell" {
    const bodies = .{
        .{ "<hp:run charPrIDRef='0'><hp:t></hp:t></hp:run>", false },
        .{ "<hp:run charPrIDRef='0'><hp:t/></hp:run><hp:run charPrIDRef='0'/>", false },
        .{ "<hp:run charPrIDRef='0'/>", false },
        .{ "<hp:run charPrIDRef='0'><hp:t> </hp:t></hp:run>", true },
        .{ "<hp:run charPrIDRef='0'><hp:t><hp:tab/></hp:t></hp:run>", true },
        .{ "<hp:run charPrIDRef='0'/></hp:p><hp:p id='3' paraPrIDRef='0' styleIDRef='0'><hp:run charPrIDRef='0'/>", true },
    };
    const text = "<hp:run charPrIDRef='0'><hp:t>B<hp:tab width='100'/>C</hp:t></hp:run>";
    const source = try authoredTable("", "", "", distinct_ids);
    defer a.free(source);
    inline for (bodies) |case| {
        for ([_][]const u8{ "A😀", "" }) |anchor| {
            var document = try @import("package.zig").inspectDocument(a, source, .{});
            defer document.deinit(a);
            const input = for (document.archive.entries, 0..) |entry, i| {
                if (!std.mem.eql(u8, entry.name, "Contents/section0.xml")) continue;
                const xml = try document.archive.decode(entry, 1024 * 1024);
                defer a.free(xml);
                const donor = try std.mem.replaceOwned(u8, a, xml, text, case[0]);
                defer a.free(donor);
                const updated = try std.mem.replaceOwned(u8, a, donor, "A😀", anchor);
                defer a.free(updated);
                break try @import("../zip/replace_writer.zig").write(a, source, &.{.{ .entry_index = i, .bytes = updated }}, .{});
            } else return error.MissingTestSection;
            defer a.free(input);
            var session = try editor.open(a, input, .{});
            defer session.deinit();
            var h = try history.History.initV2(&session, .{});
            defer h.deinit();
            try std.testing.expect(try h.apply(&session, try mergeCommand(&session)));
            const output = try session.save();
            defer a.free(output);
            var saved = try editor.open(a, output, .{});
            defer saved.deinit();
            const xml = saved.sections[0].tree.source;
            // The first cell always keeps its paragraph.
            try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, "<hp:p id='1'"));
            try std.testing.expectEqual(@as(usize, @intFromBool(case[1])), std.mem.count(u8, xml, "<hp:p id='2'"));
            try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, xml, "<hp:tc "));
            try std.testing.expect(try h.undo(&session));
            const undone = try session.save();
            defer a.free(undone);
            try std.testing.expectEqualSlices(u8, input, undone);
        }
    }
}

test "HWPX source cell merge preserves original paragraph ID metadata" {
    const cases = .{
        [2][]const u8{ " id='0'", " id='0'" },
        [2][]const u8{ " id='7'", " id='007'" },
        [2][]const u8{ "", " id='0'" },
    };
    inline for (cases) |ids| {
        const outside = "<hp:p id='7' paraPrIDRef='0' styleIDRef='0'><hp:run charPrIDRef='0'><hp:t>outside</hp:t></hp:run></hp:p>";
        const source = try authoredTable("", outside, "", ids);
        defer a.free(source);
        var session = try editor.open(a, source, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var h = try history.History.initV2(&session, .{});
        defer h.deinit();
        try std.testing.expect(try h.apply(&session, try mergeCommand(&session)));
        const output = try session.save();
        defer a.free(output);
        var saved = try editor.open(a, output, .{});
        defer saved.deinit();
        const xml = saved.sections[0].tree.source;
        const anchor = std.mem.indexOf(u8, xml, "<hp:p" ++ ids[0] ++ " paraPrIDRef='0' styleIDRef='0'><hp:run charPrIDRef='0'><hp:t>A😀") orelse return error.MissingAnchorText;
        const donor = std.mem.indexOf(u8, xml, "<hp:p" ++ ids[1] ++ " paraPrIDRef='0' styleIDRef='0'><hp:run charPrIDRef='0'><hp:t>B") orelse return error.MissingDonorText;
        try std.testing.expect(anchor < donor);
        try std.testing.expect(std.mem.indexOf(u8, xml, outside) != null);
        try std.testing.expect(try h.undo(&session));
        const undone = try session.save();
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, source, undone);
        try std.testing.expect(try h.redo(&session));
        const redone = try session.save();
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, output, redone);
    }
}

test "HWPX source cell merge still rejects invalid numeric paragraph IDs" {
    const cases = .{
        .{ " id='unknown'", error.InvalidNonNegativeInteger },
        .{ " id='-1'", error.InvalidNonNegativeInteger },
        .{ " id='4294967296'", error.InvalidUnsigned32 },
    };
    inline for (cases) |case| {
        const source = try authoredTable("", "", "", .{ distinct_ids[0], case[0] });
        defer a.free(source);
        var session = try editor.open(a, source, .{});
        defer session.deinit();
        var h = try history.History.initV2(&session, .{});
        defer h.deinit();
        try std.testing.expectError(case[1], h.apply(&session, try mergeCommand(&session)));
        try std.testing.expectEqual(@as(u32, 0), h.revision());
        const unchanged = try session.save();
        defer a.free(unchanged);
        try std.testing.expectEqualSlices(u8, source, unchanged);
    }
}
