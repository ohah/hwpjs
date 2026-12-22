//! An edit must not depend on what was edited before it. After every earlier edit
//! it gives the same document as on the saved and reopened file, and undo brings
//! the earlier document back.
const std = @import("std");
const t = std.testing;
const a = t.allocator;
const Session = @import("style_preservation.zig").Session;
const Command = @import("style_preservation.zig").Command;
const History = @import("editor_history.zig").History;
const page = @import("page_settings_types.zig");

const url = "https://example.com/start";
const next_url = "https://example.com/next?q=1&r=2";
const Edit = enum { link, cell_link, retarget, page_settings, table_delete, replace_link, replace_text };
const Pending = enum { text, page_break, page_break_before, cell_text, cell_background };

const Open = struct {
    session: *Session,
    history: History,

    fn init(bytes: []const u8) !Open {
        const session = try Session.open(a, bytes);
        errdefer session.close();
        session.enableHistoryDelta();
        return .{ .session = session, .history = try History.initV2(a, session, .{}) };
    }
    fn deinit(self: *Open) void {
        self.history.deinit();
        self.session.close();
    }
    fn apply(self: *Open, command: Command) !void {
        try t.expect(try self.history.apply(self.session, command));
    }
    fn save(self: *Open) ![]u8 {
        return (try self.session.save(a, .{ .allow_stale_layout = true })).bytes;
    }
    fn expectSaved(self: *Open, expected: []const u8) !void {
        const actual = try self.save();
        defer a.free(actual);
        try t.expectEqualSlices(u8, expected, actual);
    }
};

/// Paragraph and unit of the first occurrence, by current numbers.
fn find(session: *const Session, comptime text: []const u8) !struct { usize, u32 } {
    const wanted = std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral(text));
    for (0..try session.paragraphCount(0)) |index| {
        const raw = try session.copyText(a, 0, index);
        defer a.free(raw);
        var at: usize = 0;
        while (at + wanted.len <= raw.len) : (at += 2) if (std.mem.eql(u8, raw[at..][0..wanted.len], wanted)) return .{ index, @intCast(at / 2) };
    }
    return error.MissingText;
}

fn link(session: *const Session, comptime text: []const u8, address: []const u8) !Command {
    const paragraph, const unit = try find(session, text);
    const reference = try session.currentSourceParagraphReference(0, paragraph);
    return .{ .insert_web_hyperlink = .{
        .section = 0,
        .ticket = try session.historyTicket(),
        .start = .{ .host = reference.source.host, .unit = unit },
        .end_unit = unit + @as(u32, comptime std.unicode.utf8ToUtf16LeStringLiteral(text).len),
        .label = text,
        .address = address,
    } };
}

fn replaceAll(o: *Open, query: []const u8, replacement: []const u8) !bool {
    var state: @import("../../model/formatting_binding.zig").State = .{};
    try state.open();
    const name = try state.session(a);
    defer a.free(name);
    const service: @import("document_replace_all.zig").Service = .{ .session = o.session, .history = &o.history, .lifetime = &state };
    return service.apply(a, .{ .binding = .{ .session = name, .revision = o.history.revision() }, .query = query, .replacement = replacement });
}

/// All current texts in document order.
fn texts(session: *Session) ![]u8 {
    var state: @import("../../model/formatting_binding.zig").State = .{};
    try state.open();
    var snapshot = try session.documentTextSnapshot(a, state, null);
    defer snapshot.deinit();
    var output: std.ArrayList(u8) = .empty;
    errdefer output.deinit(a);
    for (snapshot.rows.items) |row| {
        try output.appendSlice(a, row.text);
        try output.append(a, '\n');
    }
    return output.toOwnedSlice(a);
}

fn run(o: *Open, edit: Edit) !void {
    switch (edit) {
        .link => try o.apply(try link(o.session, "편집", next_url)),
        .cell_link => try o.apply(try link(o.session, "글자", next_url)),
        .retarget => {
            const paragraph, _ = try find(o.session, "도구");
            const reference = try o.session.currentSourceParagraphReference(0, paragraph);
            const found = (try o.session.webHyperlinkAtSelection(a, reference, try displayed(o.session, paragraph), try displayed(o.session, paragraph) + 1)) orelse return error.MissingLink;
            defer a.free(found.address);
            try t.expectEqualStrings(url, found.address);
            const again = try o.session.webHyperlinkAddress(a, .{ .section = 0, .control_node = found.control_node });
            defer a.free(again);
            try t.expectEqualStrings(url, again);
            try o.apply(.{ .retarget_web_hyperlink = .{ .selector = .{ .section = 0, .control_node = found.control_node }, .ticket = try o.session.historyTicket(), .before = url, .address = next_url } });
        },
        .page_settings => {
            const targets = [_]page.Target{.{ .section = 0, .expected = try o.session.pageSettings(a, 0) }};
            const request: page.Request = .{
                .binding = .{ .session = "native-only-test", .revision = 0, .serial = "0" },
                .scope = .section,
                .targets = &targets,
                .values = .{ .orientation = .widely, .width = 60000, .height = 80000, .gutter_type = .left_only, .margin = .{ .header = 1800, .footer = 1800, .gutter = 0, .left = 7200, .right = 7200, .top = 5600, .bottom = 4200 } },
            };
            try o.apply(.{ .edit_page_settings = &request });
        },
        .table_delete => {
            const bindings = try o.session.tableBindings(a, 0);
            defer a.free(bindings);
            try o.apply(.{ .delete_table = try o.session.observeTableDeletion(a, 0, bindings[0].table_node) });
        },
        .replace_link => try t.expect(try replaceAll(o, "도구", "새 도구 😀")),
        .replace_text => try t.expect(try replaceAll(o, "의", "")),
    }
}

/// The link starts its paragraph, or follows the text that was typed before it.
fn displayed(session: *const Session, paragraph: usize) !u32 {
    const raw = try session.copyText(a, 0, paragraph);
    defer a.free(raw);
    var projection = try @import("document_text_projection.zig").read(a, raw);
    defer projection.deinit(a);
    const at = std.mem.indexOf(u8, projection.text, "도구") orelse return error.MissingText;
    return @intCast(try std.unicode.calcUtf16LeLen(projection.text[0..at]));
}

fn change(o: *Open, pending: Pending) !void {
    const paragraph, const unit = try find(o.session, "도구");
    switch (pending) {
        .text => try o.apply(.{ .splice_text = .{ .section = 0, .paragraph = paragraph + 1, .start_unit = 0, .end_unit = 0, .utf8 = "앞 😀" } }),
        .page_break => try o.apply(.{ .split_paragraph = .{ .section = 0, .paragraph = paragraph, .at_unit = unit - 8, .break_before = .page } }),
        // The link keeps its paragraph, but the section now has one without a record.
        .page_break_before => {
            const above, const middle = try find(o.session, "문단");
            try o.apply(.{ .split_paragraph = .{ .section = 0, .paragraph = above, .at_unit = middle, .break_before = .page } });
        },
        .cell_text => {
            const cell, const at = try find(o.session, "글자");
            try o.apply(.{ .splice_text = .{ .section = 0, .paragraph = cell, .start_unit = at, .end_unit = at, .utf8 = "새 " } });
        },
        .cell_background => {
            const cells = try o.session.cellLayoutSources(a, 0);
            defer a.free(cells);
            try o.apply(.{ .set_cell_background = .{ .section = 0, .table_node = @intCast(cells[0].table_record_node), .list_node = @intCast(cells[0].list_node), .color = 0xffee88 } });
        },
    }
}

fn prepared() ![]u8 {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/hwp5-table-insert-default-border.hwp", a, .limited(2_000_000));
    defer a.free(input);
    var o = try Open.init(input);
    defer o.deinit();
    const flow = try o.session.paragraphFlow(a, 0);
    defer a.free(flow);
    const cell = for (flow) |row| {
        if (row.host == .table_cell) break row.paragraph;
    } else return error.MissingCell;
    try o.apply(.{ .splice_text = .{ .section = 0, .paragraph = cell, .start_unit = 0, .end_unit = 0, .utf8 = "셀 글자" } });
    // Text of its own before the table, so that edits there move the table.
    const paragraph, const unit = try find(o.session, "H5");
    const above = "머리 문단";
    const text = "도구 메뉴의 편집 도움말";
    try o.apply(.{ .splice_text = .{ .section = 0, .paragraph = paragraph, .start_unit = unit, .end_unit = unit, .utf8 = above ++ text } });
    const middle = unit + @as(u32, comptime std.unicode.utf8ToUtf16LeStringLiteral(above).len);
    try o.apply(.{ .split_paragraph = .{ .section = 0, .paragraph = paragraph, .at_unit = middle + @as(u32, comptime std.unicode.utf8ToUtf16LeStringLiteral(text).len) } });
    try o.apply(.{ .split_paragraph = .{ .section = 0, .paragraph = paragraph, .at_unit = middle } });
    try o.apply(try link(o.session, "도구", url));
    return o.save();
}

test "H5 edits after other edits equal the edits of the reopened document" {
    const input = try prepared();
    defer a.free(input);
    for (std.enums.values(Pending)) |pending| for (std.enums.values(Edit)) |edit| {
        errdefer std.debug.print("{t} after {t}\n", .{ edit, pending });
        var live = try Open.init(input);
        defer live.deinit();
        try change(&live, pending);
        const before = try live.save();
        defer a.free(before);
        var reference = try Open.init(before);
        defer reference.deinit();

        try run(&live, edit);
        try run(&reference, edit);
        const after = try live.save();
        defer a.free(after);
        try reference.expectSaved(after);
        try t.expect(!std.mem.eql(u8, before, after));

        try t.expect(try live.history.undo(live.session));
        try live.expectSaved(before);
        try t.expect(try live.history.redo(live.session));
        try live.expectSaved(after);
    };
}

test "H5 replacing everywhere reaches paragraphs with fields and formulas" {
    // A formula in the section, and fields that close in another paragraph.
    for ([_][3][]const u8{ .{ "chart", "차트", "그림표 😀" }, .{ "chart", "조건", "" }, .{ "issue144-fields-crossing-lineseg-boundary", "gmail", "메일" } }) |case| {
        errdefer std.debug.print("{s}: {s}\n", .{ case[0], case[1] });
        const path = try std.mem.concat(a, u8, &.{ "apps/docs/docs/public/editor/fixtures/", case[0], ".hwp" });
        defer a.free(path);
        const input = try std.Io.Dir.cwd().readFileAlloc(t.io, path, a, .limited(8_000_000));
        defer a.free(input);
        var live = try Open.init(input);
        defer live.deinit();
        const before = try live.save();
        defer a.free(before);
        const old = try texts(live.session);
        defer a.free(old);
        const wanted = try std.mem.replaceOwned(u8, a, old, case[1], case[2]);
        defer a.free(wanted);
        try t.expect(!std.mem.eql(u8, old, wanted));
        try t.expect(try replaceAll(&live, case[1], case[2]));
        const found = try texts(live.session);
        defer a.free(found);
        try t.expectEqualStrings(wanted, found);
        const after = try live.save();
        defer a.free(after);
        var reopened = try Open.init(after);
        defer reopened.deinit();
        const kept = try texts(reopened.session);
        defer a.free(kept);
        try t.expectEqualStrings(wanted, kept);
        try t.expect(try live.history.undo(live.session));
        try live.expectSaved(before);
        try t.expect(try live.history.redo(live.session));
        try live.expectSaved(after);
    }
}

const Object = enum { image, equation, table };

fn insertObject(o: *Open, object: Object, paragraph: usize, unit: u32) !void {
    const reference = try o.session.currentSourceParagraphReference(0, paragraph);
    const target: @import("equation_create_request.zig").Target = .{ .section = 0, .binding = try o.session.historyTicket(), .anchor = .{ .host = reference.source.host, .unit = unit } };
    const text = try o.session.copyText(a, 0, paragraph);
    defer a.free(text);
    switch (object) {
        .image => try o.apply(.{ .insert_image = .{ .target = target, .expected_text_utf16le = text, .image = @embedFile("../../testing/fixtures/image-source-crop/own-quadrants.png"), .box = .{ .width = 1200, .height = 900 } } }),
        .equation => try o.apply(.{ .insert_equation = .{
            .target = target,
            .script = "x over y",
            .font_size = 1000,
            .box = .{ .width = 6000, .height = 2000 },
            .color_rgb = 0,
            .baseline = 85,
            .line_mode = false,
            .profile = .observed_eq60_hyhwpEQ_zero_word,
        } }),
        .table => {
            var ids = try o.session.planTableIdsWithAllocator(a, 4);
            defer ids.deinit(a);
            const plan = try @import("../../model/table_creation_plan.zig").create(2, 2, 20000, 5400, 4);
            var table = try @import("../../model/created_table.zig").create(a, ids.identity, ids.instance_id, plan, ids.paragraph_ids, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 0 }, 4);
            defer table.deinit(a);
            var placed: @import("created_table_stage.zig").Placed = .{};
            try o.apply(.{ .stage_table = .{ .section = 0, .paragraph = paragraph, .unit = unit, .table = &table, .options = @import("../../new_document/hwp5_profile_test_options.zig").creationOptions(), .placed = &placed } });
        },
    }
}

test "H5 an object at the edge of a link goes next to the link" {
    const input = try prepared();
    defer a.free(input);
    for (std.enums.values(Object)) |object| for ([_]bool{ false, true }) |after| {
        errdefer std.debug.print("{t} (after: {})\n", .{ object, after });
        var live = try Open.init(input);
        defer live.deinit();
        var reference = try Open.init(input);
        defer reference.deinit();
        const paragraph, const first = try find(live.session, "도구");
        const edge = if (after) first + 2 else first;
        const outside = if (after) edge + 8 else edge - 8;
        try insertObject(&live, object, paragraph, edge);
        try insertObject(&reference, object, paragraph, outside);
        const expected = try reference.save();
        defer a.free(expected);
        try live.expectSaved(expected);
        try t.expect(try live.history.undo(live.session));
        try live.expectSaved(input);
    };
}

/// Properties of the cell that holds the link, not of its text.
fn cellProperties(o: *Open) !void {
    const paragraph, _ = try find(o.session, "글자");
    const rows = try o.session.tableBindings(a, 0);
    defer a.free(rows);
    const row = for (rows) |row| {
        if (row.paragraph == paragraph) break row;
    } else return error.MissingCell;
    try o.apply(.{ .set_cell_vertical_alignment = .{ .before = try o.session.cellVerticalAlignment(a, .{ .section = 0, .table_node = row.table_node, .list_node = row.list_node, .paragraph = row.paragraph }), .value = .bottom } });
    try o.apply(.{ .set_cell_insets = .{ .before = try o.session.cellInsets(a, .{ .section = 0, .table_node = row.table_node, .list_node = row.list_node, .paragraph = row.paragraph }), .patch = .{ .custom = .{ 720, null, null, null } } } });
}

test "H5 a link in a cell leaves the cell properties editable" {
    const input = try prepared();
    defer a.free(input);
    var live = try Open.init(input);
    defer live.deinit();
    try run(&live, .cell_link);
    const before = try live.save();
    defer a.free(before);
    var reference = try Open.init(before);
    defer reference.deinit();
    try cellProperties(&live);
    try cellProperties(&reference);
    const after = try live.save();
    defer a.free(after);
    try reference.expectSaved(after);
    for (0..2) |_| try t.expect(try live.history.undo(live.session));
    try live.expectSaved(before);
}
