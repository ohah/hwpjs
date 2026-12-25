//! Memos and links that go while the text they were about stays.
const std = @import("std");
const edit = @import("style_preservation.zig");
const History = @import("editor_history.zig").History;
const model = @import("../../model/field_removal.zig");
const t = std.testing;

fn save(session: *edit.Session) ![]u8 {
    return (try session.save(t.allocator, .{ .allow_stale_layout = true })).bytes;
}
fn remove(history: *History, session: *edit.Session, kind: model.Kind, paragraph: usize, unit: u32) !model.Place {
    const reference = try session.currentSourceParagraphReference(0, paragraph);
    var place: ?model.Place = null;
    try t.expect(try history.apply(session, .{ .remove_field = .{ .section = 0, .anchor = .{ .host = reference.source.host, .unit = unit }, .kind = kind, .place = &place } }));
    return place.?;
}

test "HWP5 removing a memo gives back the document without it" {
    const a = t.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "legacy/rust/crates/hwp-core/tests/fixtures/charshape.hwp", a, .limited(4_000_000));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    const paragraphs = try session.paragraphCount(0);
    // One memo in the first paragraph, and one in the fifth, whose list entry comes later.
    var placed: [2]?usize = .{ null, null };
    for ([_][2]u32{ .{ 0, 16 }, .{ 4, 0 } }, &placed) |at, *own| {
        const host = try session.currentSourceParagraphReference(0, at[0]);
        try t.expect(try history.apply(session, .{ .insert_control = .{ .section = 0, .anchor = .{ .host = host.source.host, .unit = at[1] }, .value = .{ .kind = .memo, .memo = .{ .length = 1, .author = if (at[0] == 0) "김 검토" else "", .created = 1 + at[0] } }, .placed = own } }));
    }
    const both = try save(session);
    defer a.free(both);
    {
        const flows = try session.paragraphFlow(a, 0);
        defer a.free(flows);
        // The marks take eight units each. The lists keep the order in which the memos were made.
        for ([_]usize{ 0, 4 }, [_]u32{ 24, 8 }, placed, 0..) |host, unit, own, order| {
            const flow = flows[own.?];
            try t.expectEqual(host, flow.memo_anchor.?);
            try t.expectEqual(order, flow.memo_order.?);
            try t.expectEqualStrings(if (order == 0) "김 검토" else "", flow.memo_writer.?.name());
            try t.expectEqual(@as(?u64, 1 + host), flow.memo_writer.?.created);
            try t.expectEqual(@TypeOf(flow.memo_text.?){ .start = .{ .paragraph = host, .unit = unit }, .end = .{ .paragraph = host, .unit = unit + 1 } }, flow.memo_text.?);
        }
    }
    try t.expect(try history.apply(session, .{ .splice_text = .{ .section = 0, .paragraph = placed[0].?, .start_unit = 0, .end_unit = 0, .utf8 = "메모" } }));
    try t.expectEqual(model.Place{ .section = 0, .paragraph = 0, .unit = 16 }, try remove(&history, session, .memo, placed[0].?, 0));
    try t.expectEqual(paragraphs + 1, try session.paragraphCount(0));
    // The other memo keeps its text and its number.
    try t.expectEqual(model.Place{ .section = 0, .paragraph = 4, .unit = 0 }, try remove(&history, session, .memo, paragraphs, 0));
    try t.expectEqual(paragraphs, try session.paragraphCount(0));
    const saved = try save(session);
    defer a.free(saved);
    const reopened = try edit.Session.open(a, saved);
    defer reopened.close();
    const original = try edit.Session.open(a, input);
    defer original.close();
    for (0..paragraphs) |index| {
        const now = try reopened.copyText(a, 0, index);
        defer a.free(now);
        const before = try original.copyText(a, 0, index);
        defer a.free(before);
        try t.expectEqualStrings(before, now);
    }
    for (0..3) |_| try t.expect(try history.undo(session));
    const undone = try save(session);
    defer a.free(undone);
    try t.expectEqualSlices(u8, both, undone);
    const body = try session.currentSourceParagraphReference(0, 0);
    var place: ?model.Place = null;
    try t.expectError(error.FieldNotFound, history.apply(session, .{ .remove_field = .{ .section = 0, .anchor = .{ .host = body.source.host, .unit = 0 }, .kind = .memo, .place = &place } }));
}

test "HWP5 removing a link happens once" {
    const a = t.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "legacy/rust/crates/hwp-core/tests/fixtures/hyperlink.hwp", a, .limited(4_000_000));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    // The section and column definitions and the mark of the link come before its text.
    try t.expectEqual(model.Place{ .section = 0, .paragraph = 0, .unit = 16 }, try remove(&history, session, .hyperlink, 0, 26));
    const saved = try save(session);
    defer a.free(saved);
    (try edit.Session.open(a, saved)).close();
    try t.expectError(error.FieldNotFound, remove(&history, session, .hyperlink, 0, 18));
    try t.expect(try history.undo(session));
    const undone = try save(session);
    defer a.free(undone);
    try t.expectEqualSlices(u8, input, undone);
}

test "HWP5 a memo goes with the text it is about and stays with the rest" {
    const a = t.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "legacy/rust/crates/hwp-core/tests/fixtures/charshape.hwp", a, .limited(4_000_000));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    const paragraphs = try session.paragraphCount(0);
    for ([_]usize{ 4, 2 }) |paragraph| {
        const host = try session.currentSourceParagraphReference(0, paragraph);
        var own: ?usize = null;
        try t.expect(try history.apply(session, .{ .insert_control = .{ .section = 0, .anchor = .{ .host = host.source.host, .unit = 0 }, .value = .{ .kind = .memo, .memo = .{ .length = 1, .created = 1 } }, .placed = &own } }));
        try t.expect(try history.apply(session, .{ .splice_text = .{ .section = 0, .paragraph = own.?, .start_unit = 0, .end_unit = 0, .utf8 = if (paragraph == 4) "넷" else "둘" } }));
    }
    const both = try save(session);
    defer a.free(both);
    // From the first memo to the end of the body: the last paragraph goes with the list below it.
    for ([_]struct { first: usize, last: usize, memos: usize }{
        .{ .first = 2, .last = 2, .memos = 1 },
        .{ .first = 4, .last = 4, .memos = 1 },
        .{ .first = 1, .last = paragraphs - 1, .memos = 0 },
        .{ .first = paragraphs - 2, .last = paragraphs - 1, .memos = 2 },
    }) |case| {
        errdefer std.debug.print("paragraphs {d} to {d}\n", .{ case.first, case.last });
        var ranges: std.ArrayList(@import("object_range_delete.zig").Range) = .empty;
        defer ranges.deinit(a);
        for (case.first..case.last + 1) |paragraph| try ranges.append(a, .{ .section = 0, .paragraph = paragraph, .start = 0, .end = @intCast(try session.editableTextLength(a, 0, paragraph)) });
        const at = try session.objectRangeCaret(a, ranges.items);
        try t.expect(try history.applyBatch(session, &.{.{ .replace_object_ranges = .{ .ranges = ranges.items, .utf8 = "", .at = at } }}));
        try t.expectEqual(paragraphs - (case.last - case.first) + case.memos, try session.paragraphCount(0));
        const saved = try save(session);
        defer a.free(saved);
        const reopened = try edit.Session.open(a, saved);
        defer reopened.close();
        const flows = try reopened.paragraphFlow(a, 0);
        defer a.free(flows);
        var memos: usize = 0;
        for (flows) |flow| if (flow.memo_index != null) {
            memos += 1;
            try t.expect(flow.memo_anchor != null);
        };
        try t.expectEqual(case.memos, memos);
        try t.expect(try history.undo(session));
        const restored = try save(session);
        defer a.free(restored);
        try t.expectEqualSlices(u8, both, restored);
    }
}

test "HWP5 removing a header gives back the document without it" {
    const a = t.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "legacy/rust/crates/hwp-core/tests/fixtures/charshape.hwp", a, .limited(4_000_000));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    const paragraphs = try session.paragraphCount(0);
    var texts = std.heap.ArenaAllocator.init(a);
    defer texts.deinit();
    const before = try texts.allocator().alloc([]const u8, paragraphs);
    for (before, 0..) |*text, index| text.* = try session.copyText(texts.allocator(), 0, index);
    // Both hang at the same place, and the footer comes first there.
    for ([_]@import("../../model/control_insertion.zig").Kind{ .header, .footer }) |kind| {
        const host = try session.currentSourceParagraphReference(0, 0);
        var own: ?usize = null;
        try t.expect(try history.apply(session, .{ .insert_control = .{ .section = 0, .anchor = .{ .host = host.source.host, .unit = 16 }, .value = .{ .kind = kind, .area = .{ .width = 42520, .height = 4252, .pages = .even } }, .placed = &own } }));
        try t.expectEqual(@as(?usize, 1), own);
        try t.expect(try history.apply(session, .{ .splice_text = .{ .section = 0, .paragraph = 1, .start_unit = 0, .end_unit = 0, .utf8 = if (kind == .header) "머리말" else "꼬리말" } }));
    }
    const both = try save(session);
    defer a.free(both);
    try t.expectError(error.FieldNotFound, remove(&history, session, .page_area, 0, 0));
    try t.expectEqual(model.Place{ .section = 0, .paragraph = 0, .unit = 24 }, try remove(&history, session, .page_area, 2, 0));
    {
        const flows = try session.paragraphFlow(a, 0);
        defer a.free(flows);
        try t.expectEqual(.footer, flows[1].host);
        try t.expectEqual(.body, flows[2].host);
    }
    try t.expect(try history.undo(session));
    const undone = try save(session);
    defer a.free(undone);
    try t.expectEqualSlices(u8, both, undone);
    for ([_]u32{ 16, 16 }) |unit| try t.expectEqual(model.Place{ .section = 0, .paragraph = 0, .unit = unit }, try remove(&history, session, .page_area, 1, 0));
    const saved = try save(session);
    defer a.free(saved);
    const reopened = try edit.Session.open(a, saved);
    defer reopened.close();
    try t.expectEqual(paragraphs, try reopened.paragraphCount(0));
    for (before, 0..) |text, index| try t.expectEqualStrings(text, try reopened.copyText(texts.allocator(), 0, index));
}

test "HWP5 new records of the last paragraph come before the memos below it" {
    const a = t.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "legacy/rust/crates/hwp-core/tests/fixtures/charshape.hwp", a, .limited(4_000_000));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    const last = try session.paragraphCount(0) - 1;
    const Values = @import("../../model/control_insertion.zig").Values;
    // The second memo stands behind the marks of the first one, and the rest at the end.
    for ([_]Values{
        .{ .kind = .memo, .memo = .{ .length = 1, .created = 1 } },
        .{ .kind = .memo, .memo = .{ .length = 1, .created = 1 } },
        .{ .kind = .rectangle, .box = .{ .width = 900, .height = 900 } },
        .{ .kind = .header, .area = .{ .width = 42520, .height = 4252 } },
    }, [_]?u32{ 0, 17, null, null }, 0..) |value, at, step| {
        errdefer std.debug.print("step {d}\n", .{step});
        const host = try session.currentSourceParagraphReference(0, last);
        const unit = at orelse @as(u32, @intCast(try session.editableTextLength(a, 0, last)));
        var own: ?usize = null;
        try t.expect(try history.apply(session, .{ .insert_control = .{ .section = 0, .anchor = .{ .host = host.source.host, .unit = unit }, .value = value, .placed = &own } }));
        const saved = try save(session);
        defer a.free(saved);
        var source = try @import("../text_source.zig").Source.open(a, saved);
        defer source.deinit();
        const raw = try source.decodeSection(a, 0);
        defer a.free(raw);
        var tree = try @import("source_tree.zig").parse(a, raw, source.header.version(), .{});
        defer tree.deinit(a);
        var listed = false;
        for (tree.nodes) |node| {
            if (node.record.value == .memo_list) listed = true;
            if (node.record.value == .control_header) try t.expect(!listed);
        }
        try t.expect(listed);
    }
}
