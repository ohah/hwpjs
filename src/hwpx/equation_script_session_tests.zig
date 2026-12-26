const std = @import("std");
const editor = @import("editor_session.zig");
const history = @import("editor_history.zig");
const prefix = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'>";
const body = "<p:p><p:run><p:t>body</p:t><p:equation baseLine='7'><p:script>A</p:script></p:equation><p:dutmal><p:mainText>M</p:mainText><p:subText>S</p:subText></p:dutmal></p:run><p:linesegarray/></p:p><p:p><p:run><p:t>other</p:t></p:run></p:p>";

fn find(session: *const editor.Session, kind: @import("run_anchor.zig").Kind) !usize {
    for (session.sections[0].tree.elements, 0..) |_, index| {
        if (@import("run_anchor.zig").kind(&session.sections[0].tree, index) == kind) return index;
    }
    return error.MissingEquationNode;
}

test "equation script session history save reopen no-op and refused edit preserves redo" {
    const a = std.testing.allocator;
    const input = try @import("test_formula_fixture.zig").zipWithSection(a, prefix ++ body ++ "</s:sec>");
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    const node = try find(&session, .equation);
    var h = try history.History.init(&session, 8, 1_000_000);
    defer h.deinit();
    const command: history.Command = .{ .kind = .equation_script, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "{a+b} over c😀<&", .equation_node = node };
    const initial_size = try @import("editor_checkpoint.zig").size(&session, 1_000_000);
    try std.testing.expect(try h.apply(&session, command));
    try std.testing.expectEqual(@as(u32, 1), h.stack.revision);
    try std.testing.expect((try @import("editor_checkpoint.zig").size(&session, 1_000_000)) > initial_size);
    try std.testing.expect(!try h.apply(&session, command));
    try std.testing.expectEqual(@as(u32, 1), h.stack.revision);
    const changed = try session.save();
    defer a.free(changed);
    var reopened = try editor.open(a, changed, .{});
    defer reopened.deinit();
    const text = try reopened.equationScript(0, try find(&reopened, .equation));
    defer a.free(text);
    try std.testing.expectEqualStrings(command.inserted, text);
    try std.testing.expect(try h.undo(&session));
    const undone = try session.save();
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, input, undone);
    var invalid = command;
    invalid.inserted = &.{0};
    try std.testing.expectError(error.InvalidXmlCharacter, h.apply(&session, invalid));
    try std.testing.expectEqual(@as(u32, 0), h.stack.revision);
    try std.testing.expectEqual(@as(usize, 1), h.stack.redo.items.len);
    try std.testing.expect(try h.redo(&session));
    const redone = try session.save();
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, changed, redone);
    invalid = command;
    invalid.start = 1;
    try std.testing.expectError(error.InvalidEquationScriptCommand, h.apply(&session, invalid));
    try std.testing.expectError(error.InvalidSectionIndex, session.setEquationScript(999, node, "x"));
    try std.testing.expect(try session.setEquationScript(0, node, "A"));
    try std.testing.expectEqual(@as(usize, 0), session.sections[0].equation_scripts.entries.items.len);
    const restored = try session.save();
    defer a.free(restored);
    try std.testing.expectEqualSlices(u8, input, restored);
    try std.testing.expect(try session.setEquationScript(0, node, "pending"));
    try std.testing.expectError(error.UnsupportedEquationStructuralSave, session.splitParagraph(0, 2, 1, 0));
    try std.testing.expect(!try session.canSplitParagraph(0, 2, 1, 0));
    try std.testing.expect(session.sections[0].structure_values == null);
    try std.testing.expect(try session.setEquationScript(0, node, "A"));
    try std.testing.expect(try session.splitParagraph(0, 2, 1, 0));
    try std.testing.expectError(error.UnsupportedEquationStructuralSave, session.setEquationScript(0, node, "blocked"));
    try std.testing.expectEqual(@as(usize, 0), session.sections[0].equation_scripts.entries.items.len);
}

test "equation script session field invalidation shared with dutmal and protected field refusals" {
    const a = std.testing.allocator;
    for ([_]struct { kind: []const u8, closed: bool, failure: ?anyerror }{
        .{ .kind = "CLICK_HERE", .closed = true, .failure = null },
        .{ .kind = "DATE", .closed = true, .failure = error.UnsupportedEquationFieldEdit },
        .{ .kind = "CLICK_HERE", .closed = false, .failure = error.ProtectedFieldRange },
    }) |case| {
        const xml = try std.fmt.allocPrint(a, "{s}<p:p><p:run><p:ctrl><p:fieldBegin id='1' type='{s}' dirty='0'/></p:ctrl><p:equation><p:script>A</p:script></p:equation><p:dutmal><p:mainText>M</p:mainText><p:subText>S</p:subText></p:dutmal>{s}</p:run><p:linesegarray/></p:p></s:sec>", .{ prefix, case.kind, if (case.closed) "<p:ctrl><p:fieldEnd beginIDRef='1'/></p:ctrl>" else "" });
        defer a.free(xml);
        const input = try @import("test_formula_fixture.zig").zipWithSection(a, xml);
        defer a.free(input);
        var session = try editor.open(a, input, .{});
        defer session.deinit();
        const node = try find(&session, .equation);
        if (case.failure) |failure| {
            try std.testing.expectError(failure, session.setEquationScript(0, node, "new"));
            try std.testing.expectEqual(@as(usize, 0), session.sections[0].equation_scripts.entries.items.len);
            const saved = try session.save();
            defer a.free(saved);
            try std.testing.expectEqualSlices(u8, input, saved);
        } else {
            try std.testing.expect(try session.setDutmalText(0, try find(&session, .dutmal), .sub_text, "new sub"));
            try std.testing.expect(try session.setEquationScript(0, node, "new equation"));
            const dirty = try @import("equation_script_session.zig").fieldDirty(&session, 0);
            defer a.free(dirty);
            try std.testing.expectEqual(@as(usize, 1), dirty.len);
            try std.testing.expect(dirty[0].dirty);
            const saved = try session.save();
            defer a.free(saved);
            var reopened = try editor.open(a, saved, .{});
            defer reopened.deinit();
            try std.testing.expect(reopened.source_fields.?.report.markers[0].begin.?.dirty.?);
        }
        try std.testing.expectEqual(@as(usize, 0), session.sections[0].field_dirty.items.len);
    }
}

test "equation script session full allocation failure leaves original and history unchanged" {
    const base = std.testing.allocator;
    const input = try @import("test_formula_fixture.zig").zipWithSection(base, prefix ++ body ++ "</s:sec>");
    defer base.free(input);
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(a: std.mem.Allocator, source: []const u8) !void {
            var session = try editor.open(a, source, .{});
            defer session.deinit();
            var h = try history.History.init(&session, 2, 1_000_000);
            defer h.deinit();
            _ = h.apply(&session, .{ .kind = .equation_script, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "new😀<&", .equation_node = try find(&session, .equation) }) catch |err| {
                try std.testing.expectEqual(@as(usize, 0), session.sections[0].equation_scripts.entries.items.len);
                try std.testing.expectEqual(@as(u32, 0), h.stack.revision);
                try std.testing.expectEqual(@as(u32, 1), h.stack.next_revision);
                try std.testing.expectEqual(@as(usize, 0), h.stack.undo.items.len);
                var proxy = session;
                proxy.allocator = std.testing.allocator;
                const saved = try proxy.save();
                defer std.testing.allocator.free(saved);
                try std.testing.expectEqualSlices(u8, source, saved);
                return err;
            };
            try std.testing.expectEqual(@as(u32, 1), h.stack.revision);
        }
    }.run, .{input});
}

test "equation script session shared text budget cannot be bypassed by dutmal order" {
    const a = std.testing.allocator;
    const input = try @import("test_formula_fixture.zig").zipWithSection(a, prefix ++ body ++ "</s:sec>");
    defer a.free(input);
    const text: [200]u8 = @splat('X');
    for ([_]bool{ false, true }) |equation_first| {
        var session = try editor.open(a, input, .{});
        defer session.deinit();
        session.options.max_text_bytes = 400;
        const equation = try find(&session, .equation);
        const dutmal = try find(&session, .dutmal);
        if (equation_first) {
            try std.testing.expect(try session.setEquationScript(0, equation, &text));
        } else {
            try std.testing.expect(try session.setDutmalText(0, dutmal, .main_text, &text));
        }
        const before = try session.save();
        defer a.free(before);
        if (equation_first) {
            try std.testing.expectError(error.LimitExceeded, session.setDutmalText(0, dutmal, .main_text, &text));
        } else {
            try std.testing.expectError(error.LimitExceeded, session.setEquationScript(0, equation, &text));
        }
        const after = try session.save();
        defer a.free(after);
        try std.testing.expectEqualSlices(u8, before, after);
    }
}

test "equation script session refuses locked content without changing history or script reads" {
    const t = std.testing;
    const a = t.allocator;
    const input = try @import("test_formula_fixture.zig").zipWithSection(a, prefix ++ "<p:p><p:run><p:equation lock='true'><p:script>A</p:script></p:equation></p:run></p:p></s:sec>");
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    const node = try find(&session, .equation);
    var h = try history.History.init(&session, 8, 1_000_000);
    defer h.deinit();
    const command: history.Command = .{ .kind = .equation_script, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "B", .equation_node = node };
    try t.expectError(error.ProtectedEquationScriptOwner, h.apply(&session, command));
    try t.expectEqual(@as(u32, 0), h.stack.revision);
    try t.expect(!try session.setEquationScript(0, node, "A"));
    const text = try session.equationScript(0, node);
    defer a.free(text);
    try t.expectEqualStrings("A", text);
    const saved = try session.save();
    defer a.free(saved);
    try t.expectEqualSlices(u8, input, saved);
}

test "equation script protection follows outer physical cells through a nested table" {
    const t = std.testing;
    const a = t.allocator;
    const writer = @import("equation_script_write.zig");
    inline for (.{ "protect='1'", "protect='0'", "" }) |flag| {
        const xml = prefix ++ "<p:tbl><p:tr><p:tc " ++ flag ++ "><p:subList><p:p><p:run><p:tbl><p:tr><p:tc protect='0'><p:subList>" ++ body ++ "</p:subList></p:tc></p:tr></p:tbl></p:run></p:p></p:subList></p:tc></p:tr></p:tbl></s:sec>";
        var tree = try @import("xml_part_tree.zig").parse(a, xml, .section, 0, 0, .{});
        defer tree.deinit(a);
        const node = for (tree.elements, 0..) |_, index| {
            if (@import("run_anchor.zig").kind(&tree, index) == .equation) break index;
        } else return error.MissingEquationNode;
        const unchanged = try writer.write(a, &tree, node, "A", .{});
        defer a.free(unchanged);
        try t.expectEqualSlices(u8, xml, unchanged);
        if (std.mem.eql(u8, flag, "protect='0'")) {
            const updated = try writer.write(a, &tree, node, "B", .{});
            defer a.free(updated);
            try t.expect(std.mem.indexOf(u8, updated, "<p:script>B</p:script>") != null);
        } else {
            try t.expectError(if (flag.len == 0) error.UnsupportedInlineObjectOwner else error.ProtectedEquationScriptOwner, writer.write(a, &tree, node, "B", .{}));
        }
    }
}

test "HWPX equation takes the frame of its new text along in one step of the history" {
    const a = std.testing.allocator;
    const sized = "<p:equation version='Equation Version 60' baseLine='85' baseUnit='1000' font='HYhwpEQ'><p:sz width='10' widthRelTo='ABSOLUTE' height='20' heightRelTo='ABSOLUTE' protect='0'/><p:script>A</p:script></p:equation>";
    const input = try @import("test_formula_fixture.zig").zipWithSection(a, prefix ++ "<p:p><p:run>" ++ sized ++ "</p:run></p:p></s:sec>");
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    const node = try find(&session, .equation);
    var h = try history.History.init(&session, 8, 1_000_000);
    defer h.deinit();
    var command: history.Command = .{ .kind = .equation_script, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "x over y", .equation_node = node, .equation_box = .{ .width = 1234, .height = 2300, .base_line = 66 } };
    try std.testing.expect(try h.apply(&session, command));
    try std.testing.expect(!try h.apply(&session, command));
    var report = try @import("equation_display_styles.zig").read(a, &session, 0);
    defer report.deinit();
    try std.testing.expectEqualStrings("66", report.rows[0].base_line.?);
    try std.testing.expectEqualStrings("1234", report.rows[0].source_size.?.width.?);
    const changed = try session.save();
    defer a.free(changed);
    var reopened = try editor.open(a, changed, .{});
    defer reopened.deinit();
    const saved = reopened.sections[0].tree.source;
    try std.testing.expect(std.mem.indexOf(u8, saved, "baseLine='66' baseUnit='1000'") != null);
    try std.testing.expect(std.mem.indexOf(u8, saved, "<p:sz width='1234' widthRelTo='ABSOLUTE' height='2300' heightRelTo='ABSOLUTE' protect='0'/><p:script>x over y</p:script>") != null);
    command.equation_box.?.height = 0;
    try std.testing.expectError(error.InvalidEquationBox, h.apply(&session, command));
    try std.testing.expect(try h.undo(&session));
    const undone = try session.save();
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, input, undone);
}
