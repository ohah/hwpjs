//! Tab and line break typed, saved as elements and deleted again in HWPX.
const std = @import("std");
const a = std.testing.allocator;
const editor = @import("editor_session.zig");
const history_mod = @import("editor_history.zig");
const tab = "<hp:tab width=\"4000\" leader=\"0\" type=\"1\"/>";

fn splice(start: u32, deleted: u32, inserted: []const u8) history_mod.Command {
    return .{ .kind = .plain, .paragraph = 1, .start = start, .deleted = deleted, .inserted = inserted };
}
fn expectText(session: *const editor.Session, expected: []const u8) !void {
    const text = try session.anchorText(0, 1);
    defer a.free(text);
    try std.testing.expectEqualStrings(expected, text);
}
/// Saves, checks the written hp:t and the text of the reopened file.
fn expectSaved(session: *const editor.Session, text: []const u8, content: []const u8) ![]u8 {
    const bytes = try session.save();
    errdefer a.free(bytes);
    var reopened = try editor.open(a, bytes, .{});
    defer reopened.deinit();
    try expectText(&reopened, text);
    if (std.mem.indexOf(u8, reopened.sections[0].tree.source, content) == null) {
        std.debug.print("\n{s}\n", .{reopened.sections[0].tree.source});
        return error.MissingInlineElement;
    }
    return bytes;
}

test "typed tabs and line breaks save as elements and delete through undo and redo" {
    const input = try @import("../new_document/root.zig").hwpx(a);
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    var history = try history_mod.History.initV2(&session, .{});
    defer history.deinit();
    const texts = [_][]const u8{ "", "가", "가\t", "가\t나", "가\t나\n다", "가\t나다", "가나다" };
    const commands = [_]history_mod.Command{ splice(0, 0, "가"), splice(1, 0, "\t"), splice(2, 0, "나"), splice(3, 0, "\n다"), splice(3, 1, ""), splice(1, 1, "") };
    for (commands, 1..) |command, i| {
        try std.testing.expect(try history.apply(&session, command));
        try expectText(&session, texts[i]);
        if (i == 4) a.free(try expectSaved(&session, texts[i], "<hp:t>가" ++ tab ++ "나<hp:lineBreak/>다</hp:t>"));
    }
    var i = commands.len;
    while (i > 0) {
        i -= 1;
        try std.testing.expect(try history.undo(&session));
        try expectText(&session, texts[i]);
    }
    const restored = try session.save();
    defer a.free(restored);
    try std.testing.expectEqualSlices(u8, input, restored);
    for (commands, 1..) |_, next| {
        try std.testing.expect(try history.redo(&session));
        try expectText(&session, texts[next]);
    }
}

test "tab and line break elements of an opened file delete alone and inside a range" {
    const input = try @import("../new_document/root.zig").hwpx(a);
    defer a.free(input);
    var first = try editor.open(a, input, .{});
    defer first.deinit();
    try std.testing.expect(try first.splice(0, 1, 0, 0, "가\t나\n\t다😀라"));
    const bytes = try expectSaved(&first, "가\t나\n\t다😀라", "가" ++ tab ++ "나<hp:lineBreak/>" ++ tab ++ "다😀라");
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    var history = try history_mod.History.initV2(&session, .{});
    defer history.deinit();
    const texts = [_][]const u8{ "가\t나\n\t다😀라", "가나\n\t다😀라", "가나\t다😀라", "가X\nY라", "가X\nY\t라", "가X라", "" };
    const commands = [_]history_mod.Command{ splice(1, 1, ""), splice(2, 1, ""), splice(1, 5, "X\nY"), splice(4, 0, "\t"), splice(2, 3, ""), splice(0, 3, "") };
    for (commands, 1..) |command, i| {
        try std.testing.expect(try history.apply(&session, command));
        try expectText(&session, texts[i]);
        const saved = try session.save();
        defer a.free(saved);
        var reopened = try editor.open(a, saved, .{});
        defer reopened.deinit();
        try expectText(&reopened, texts[i]);
    }
    var i = commands.len;
    while (i > 0) {
        i -= 1;
        try std.testing.expect(try history.undo(&session));
        try expectText(&session, texts[i]);
    }
    const restored = try session.save();
    defer a.free(restored);
    try std.testing.expectEqualSlices(u8, bytes, restored);
    try std.testing.expectError(error.SplitSurrogatePair, history.apply(&session, splice(3, 4, "")));
    try expectText(&session, texts[0]);
}

test "deleting an inline element leaves the session unchanged at every allocation failure" {
    const input = try @import("../new_document/root.zig").hwpx(a);
    defer a.free(input);
    var first = try editor.open(a, input, .{});
    defer first.deinit();
    try std.testing.expect(try first.splice(0, 1, 0, 0, "가\t나"));
    const bytes = try first.save();
    defer a.free(bytes);
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(allocator: std.mem.Allocator, source: []const u8) !void {
            var session = try editor.open(allocator, source, .{});
            defer session.deinit();
            const changed = session.splice(0, 1, 0, 2, "") catch |err| {
                try std.testing.expectEqualStrings("가", session.sections[0].sites.items[session.sections[0].sites.items.len - 2].text);
                return err;
            };
            try std.testing.expect(changed);
        }
    }.run, .{bytes});
}
