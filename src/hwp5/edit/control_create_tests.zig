//! Drawings, headers and footers created in a saved Hancom Office file.
const std = @import("std");
const edit = @import("style_preservation.zig");
const History = @import("editor_history.zig").History;
const values = @import("../../model/control_insertion.zig");
const records = @import("control_create_records.zig");
const t = std.testing;
const saved_version: @import("../version.zig").Version = .{ .raw = 0x05010001 };
const box: values.Box = .{ .width = 8504, .height = 5669, .x = 12000, .y = -40 };
const area: values.Area = .{ .width = 42520, .height = 4252, .pages = .even };

fn save(session: *edit.Session) ![]u8 {
    return (try session.save(t.allocator, .{ .allow_stale_layout = true })).bytes;
}

test "HWP5 new drawings headers and footers save reopen and undo exactly" {
    // 5.1.0.1, 5.0.3.0 and 5.0.1.7. The last two have a shorter paragraph header.
    for ([_][]const u8{ "footnote-endnote", "charshape", "aligns" }) |name| try saveReopenUndo(name);
}

fn saveReopenUndo(name: []const u8) !void {
    const a = t.allocator;
    const path = try std.fmt.allocPrint(a, "legacy/rust/crates/hwp-core/tests/fixtures/{s}.hwp", .{name});
    defer a.free(path);
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, path, a, .limited(4_000_000));
    defer a.free(input);
    const original = try edit.Session.open(a, input);
    defer original.close();
    const existing = try original.drawingSources(a, 0);
    defer a.free(existing);
    for ([_]values.Values{
        .{ .kind = .rectangle, .box = box },
        .{ .kind = .ellipse, .box = box },
        .{ .kind = .line, .box = .{ .width = 8504, .height = 0, .x = 12000, .y = -40 } },
        .{ .kind = .textbox, .box = box },
        .{ .kind = .textbox, .box = .{ .width = 8504, .height = 5669, .in_line = true } },
        .{ .kind = .header, .area = area },
        .{ .kind = .footer, .area = area },
        .{ .kind = .memo, .memo = .{ .length = 1, .author = "검토자", .created = 1776170204841 } },
    }) |value| {
        // The first paragraph of this sample holds no text.
        if (value.kind == .memo and std.mem.eql(u8, name, "aligns")) continue;
        const session = try edit.Session.open(a, input);
        defer session.close();
        var history = try History.initV2(a, session, .{});
        defer history.deinit();
        const paragraphs = try session.paragraphCount(0);
        const alive = try session.currentSourceParagraphReference(0, 0);
        var placed: ?usize = 999;
        const insert: edit.Command = .{ .insert_control = .{ .section = 0, .anchor = .{ .host = alive.source.host, .unit = 16 }, .value = value, .placed = &placed } };
        try t.expect(try history.apply(session, insert));
        try t.expectEqual(value.kind.text(), placed != null);
        try t.expectEqual(paragraphs + @intFromBool(value.kind.text()), try session.paragraphCount(0));

        if (value.kind == .memo) {
            // The text inside and behind a memo is still text, and its marks stay.
            const references = try session.paragraphCount(0);
            for ([_]u32{ 24, 25, 35 }) |unit| try t.expect(try history.apply(session, .{ .splice_text = .{ .section = 0, .paragraph = 0, .start_unit = unit, .end_unit = unit, .utf8 = "글" } }));
            try t.expectError(error.UnsupportedControlDeletion, history.apply(session, .{ .splice_text = .{ .section = 0, .paragraph = 0, .start_unit = 24, .end_unit = 36, .utf8 = "" } }));
            try t.expectEqual(references, try session.paragraphCount(0));
            for (0..3) |_| try t.expect(try history.undo(session));
        }

        const saved = try save(session);
        defer a.free(saved);
        const reopened = try edit.Session.open(a, saved);
        defer reopened.close();
        try t.expectEqual(try session.paragraphCount(0), try reopened.paragraphCount(0));
        const drawings = try reopened.drawingSources(a, 0);
        defer a.free(drawings);
        try t.expectEqual(existing.len + @intFromBool(value.kind.drawing()), drawings.len);
        if (value.box) |wanted| {
            // The new drawing stands above every other one.
            var drawing = drawings[0];
            for (drawings) |candidate| if (candidate.z_order > drawing.z_order) {
                drawing = candidate;
            };
            try t.expectEqual([2]u32{ wanted.width, wanted.height }, .{ drawing.width, drawing.height });
            try t.expectEqual([2]i32{ wanted.x, wanted.y }, .{ drawing.offset_x, drawing.offset_y });
            try t.expectEqual(wanted.in_line, drawing.flags & 1 != 0);
        }
        try t.expect(try history.undo(session));
        const undone = try save(session);
        defer a.free(undone);
        try t.expectEqualSlices(u8, input, undone);
        // The section and column definitions stay before everything else.
        var early = insert;
        early.insert_control.anchor.unit = 0;
        try t.expectError(error.InvalidInlineCaret, history.apply(session, early));
    }
}

test "HWP5 new control records release partial output" {
    const value: values.Values = .{ .kind = .textbox, .box = box, .resources = .{ .paragraph = 1, .character = 2, .style = 3 } };
    try t.checkAllAllocationFailures(t.allocator, struct {
        fn run(a: std.mem.Allocator, wanted: values.Values) !void {
            var fragment = try records.create(a, saved_version, wanted, .{ .instance = 7, .z_order = 1 }, 0, 4096);
            fragment.deinit();
        }
    }.run, .{value});
    var missing = value;
    missing.resources = null;
    try t.expectError(error.MissingControlInsertStyle, records.create(t.allocator, saved_version, missing, .{ .instance = 7, .z_order = 1 }, 0, 4096));
    try t.expectError(error.LimitExceeded, records.create(t.allocator, saved_version, value, .{ .instance = 7, .z_order = 1 }, 0, 100));
    var wide = value;
    wide.resources.?.style = 256;
    try t.expectError(error.InvalidStyleReference, records.create(t.allocator, saved_version, wide, .{ .instance = 7, .z_order = 1 }, 0, 4096));
}
