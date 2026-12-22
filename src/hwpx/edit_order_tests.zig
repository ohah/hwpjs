//! An edit must not depend on what was edited before it. After every earlier edit
//! it gives the same document as on the saved and reopened file, and undo brings
//! the earlier document back.
const std = @import("std");
const t = std.testing;
const a = t.allocator;
const editor = @import("editor_session.zig");
const histories = @import("editor_history.zig");
const confirmed = @import("field_edit_confirmed.zig");
const place = @import("object_place_text.zig");
const uri = @import("document_xml.zig").paragraph_uri;

const Open = struct {
    session: *editor.Session,
    history: histories.History,

    fn init(bytes: []const u8) !Open {
        const session = try a.create(editor.Session);
        errdefer a.destroy(session);
        session.* = try editor.open(a, bytes, .{});
        errdefer session.deinit();
        session.history_delta_managed = true;
        return .{ .session = session, .history = try histories.History.initV2(session, .{}) };
    }
    fn deinit(self: *Open) void {
        self.history.deinit();
        self.session.deinit();
        a.destroy(self.session);
    }
    fn apply(self: *Open, command: histories.Command) !void {
        try t.expect(try self.history.apply(self.session, command));
    }
    fn expectSaved(self: *Open, expected: []const u8) !void {
        const actual = try self.session.save();
        defer a.free(actual);
        try t.expectEqualSlices(u8, expected, actual);
    }
};

const url = "https://example.com/start";
const next_url = "https://example.com/next?q=1&r=2";
const update: @import("named_field_parameters.zig").Update = .{
    .expected = .{ .direction = "안내", .memo = "메모" },
    .direction = "새 안내",
    .memo = "",
};
const Edit = enum { field, link, cell_field, cell_link, rename, parameters, retarget, row, table_delete, replace_all };
const Pending = enum { text, split, page_break, cell_size, cell_background, new_table };

/// The paragraph that carries the test text, by its current document number.
fn host(session: *const editor.Session) !usize {
    return holding(session, "메뉴의");
}
fn holding(session: *const editor.Session, wanted: []const u8) !usize {
    const section = &session.sections[0];
    for (section.first_paragraph..section.last_paragraph + 1) |number| {
        const text = place.read(session, 0, number) catch continue;
        defer a.free(text);
        if (std.mem.indexOf(u8, text, wanted) != null) return number;
    }
    return error.MissingParagraph;
}

fn marker(session: *const editor.Session, kind: []const u8) !usize {
    const tree = &session.sections[0].tree;
    for (tree.elements, 0..) |node, index| {
        if (!node.is(uri, "fieldBegin")) continue;
        const raw = (try tree.attributeValue(a, index, "", "type")) orelse continue;
        const text = try raw.toUtf8(a, 64);
        defer a.free(text);
        if (std.mem.eql(u8, text, kind)) return index;
    }
    return error.MissingField;
}

fn linkTarget(session: *const editor.Session) !@import("hyperlink_edit.zig").Target {
    var lease = try @import("source_field_analysis.zig").leaseForExterior(session);
    defer lease.deinit(a);
    const begin = try marker(session, "HYPERLINK");
    for (lease.source.report.markers) |item| {
        if (item.element_index != begin) continue;
        return .{
            .begin_element = begin,
            .end_element = lease.source.report.markers[item.matched_marker_index.?].element_index,
            .begin_id = item.begin.?.id.?,
            .expected_url = url,
        };
    }
    return error.MissingField;
}

const State = @import("../model/formatting_binding.zig").State;

/// The original table stays last in the document.
fn table(session: *const editor.Session) !usize {
    var last: ?usize = null;
    for (session.sections[0].tree.elements, 0..) |node, index| if (node.is(uri, "tbl")) {
        last = index;
    };
    return last orelse error.MissingTable;
}

fn replaceAll(o: *Open, query: []const u8, replacement: []const u8) !bool {
    var state: State = .{};
    try state.open();
    const name = try state.session(a);
    defer a.free(name);
    const service: @import("document_replace_all.zig").Service = .{ .session = o.session, .history = &o.history, .lifetime = &state };
    return service.apply(a, .{ .binding = .{ .session = name, .revision = o.history.revision() }, .query = query, .replacement = replacement });
}

fn run(o: *Open, edit: Edit, written: *const editor.Session) !void {
    switch (edit) {
        .row => try o.apply(.{ .kind = .source_table_grid, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .source_grid_node = try table(o.session), .source_grid_expected_rows = 5, .source_grid_expected_columns = 5, .source_grid_action = .{ .insert_row = 1 } }),
        .table_delete => {
            const binding = try @import("original_table_delete.zig").observe(a, o.session, o.history.revision(), 0, try table(o.session));
            try o.apply(.{ .kind = .original_table_delete, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .original_table_delete = &binding });
        },
        .replace_all => try t.expect(try replaceAll(o, "예제", "보기")),
        // Inside the named field, after it, and in paragraphs without fields.
        else => try o.apply(try request(edit, o.session, written)),
    }
}

/// Named fields are addressed in the live tree and links in the written one.
fn request(edit: Edit, live: *const editor.Session, written: *const editor.Session) !histories.Command {
    const cell = edit == .cell_field or edit == .cell_link;
    const label = if (cell) "글자" else "편집";
    const paragraph = if (cell) try holding(live, label) else try host(live);
    var command: histories.Command = .{ .kind = .named_field_create, .paragraph = paragraph, .start = 0, .deleted = 0, .inserted = "" };
    switch (edit) {
        .field, .link, .cell_field, .cell_link => {
            const text = try place.read(live, 0, paragraph);
            defer a.free(text);
            const first = std.mem.indexOf(u8, text, label).?;
            command.start = @intCast(try std.unicode.calcUtf16LeLen(text[0..first]));
            command.deleted = 2;
            command.expected_field_creation_text = label;
            command.inserted = "두번째";
            if (edit == .link or edit == .cell_link) {
                command.kind = .hyperlink_insert;
                command.inserted = next_url;
            }
        },
        .rename => {
            command.kind = .named_field_rename;
            command.begin_element = try marker(live, "CLICK_HERE");
            command.expected_field_name = "칸";
            command.inserted = "바꾼 칸";
        },
        .parameters => {
            command.kind = .named_field_parameters;
            command.begin_element = try marker(live, "CLICK_HERE");
            command.expected_field_name = "칸";
            command.field_parameters = &update;
        },
        .retarget => {
            command.kind = .hyperlink_retarget;
            command.hyperlink_target = try linkTarget(written);
            command.inserted = next_url;
        },
        .row, .table_delete, .replace_all => unreachable,
    }
    return command;
}

fn change(o: *Open, pending: Pending) !void {
    const paragraph = try host(o.session);
    const tree = &o.session.sections[0].tree;
    const list = for (tree.elements, 0..) |node, index| {
        if (node.is(uri, "subList")) break index;
    } else return error.MissingCell;
    switch (pending) {
        .text => try o.apply(.{ .kind = .plain, .paragraph = paragraph + 2, .start = 0, .deleted = 0, .inserted = "앞 😀" }),
        .split => try o.apply(.{ .kind = .split, .paragraph = paragraph, .start = 0, .deleted = 0, .inserted = "" }),
        .cell_size => try o.apply(.{ .kind = .cell_size, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .list_node = list, .cell_size = .{ .width = 7200, .height = 2400 } }),
        .cell_background => try o.apply(.{ .kind = .cell_background, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .table_node = try table(o.session), .list_node = list, .cell_background_color = 0xffee88 }),
        .page_break => try o.apply(.{ .kind = .split, .paragraph = paragraph + 2, .start = 2, .deleted = 0, .inserted = "", .break_before = .page }),
        .new_table => try o.apply(.{ .kind = .source_table_insert, .paragraph = paragraph + 2, .start = 0, .deleted = 0, .inserted = "", .source_table_insert = &.{ .version = 1, .section = 0, .paragraph = @intCast(paragraph + 2), .unit = 0, .rows = 2, .columns = 2, .width = 20000, .row_height = 1700, .resources = .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 1 }, .default_grid = true } }),
    }
}

/// The table goes to a paragraph of its own at the end, so that edits before it move it.
fn tableLast(input: []const u8) ![]u8 {
    var document = try @import("package.zig").inspectDocument(a, input, .{});
    defer document.deinit(a);
    var tree = try document.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const xml = tree.source;
    const from = std.mem.indexOf(u8, xml, "<hp:tbl ").?;
    const to = std.mem.indexOf(u8, xml, "</hp:tbl>").? + "</hp:tbl>".len;
    const close = std.mem.lastIndexOf(u8, xml, "</hs:sec>").?;
    const empty = std.mem.indexOf(u8, xml[from..to], "<hp:t></hp:t>").? + from + "<hp:t>".len;
    const section = try std.mem.concat(a, u8, &.{
        xml[0..from],                                                                                                                    xml[to..close],
        "<hp:p id=\"900\" paraPrIDRef=\"0\" styleIDRef=\"0\" pageBreak=\"0\" columnBreak=\"0\" merged=\"0\"><hp:run charPrIDRef=\"0\">", xml[from..empty],
        "셀 글자",
        xml[empty..to],                                                                                                                  "<hp:t/></hp:run></hp:p>",
        xml[close..],
    });
    defer a.free(section);
    var entry: ?usize = null;
    for (document.archive.entries, 0..) |item, index| if (std.mem.eql(u8, item.name, "Contents/section0.xml")) {
        entry = index;
    };
    return @import("../zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = entry.?, .bytes = section }}, .{});
}

fn prepared() ![]u8 {
    const original = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/hwpx-table-insert-default-border.hwpx", a, .limited(2_000_000));
    defer a.free(original);
    const input = try tableLast(original);
    defer a.free(input);
    var o = try Open.init(input);
    defer o.deinit();
    const paragraph = try host(o.session);
    try o.apply(.{ .kind = .hyperlink_insert, .paragraph = paragraph, .start = 0, .deleted = 2, .expected_field_creation_text = "도구", .inserted = url });
    try o.apply(.{ .kind = .named_field_create, .paragraph = paragraph, .start = 3, .deleted = 2, .expected_field_creation_text = "메뉴", .inserted = "칸", .field_creation_parameters = .{ .direction = "안내", .memo = "메모" } });
    return o.session.save();
}

test "HX edits after other edits equal the edits of the reopened document" {
    const input = try prepared();
    defer a.free(input);
    for (std.enums.values(Pending)) |pending| for (std.enums.values(Edit)) |edit| {
        errdefer std.debug.print("{t} after {t}\n", .{ edit, pending });
        var live = try Open.init(input);
        defer live.deinit();
        try change(&live, pending);
        const before = try live.session.save();
        defer a.free(before);
        var reference = try Open.init(before);
        defer reference.deinit();
        try t.expect(!confirmed.pending(reference.session, 0));

        try run(&live, edit, reference.session);
        try run(&reference, edit, reference.session);
        const after = try live.session.save();
        defer a.free(after);
        try reference.expectSaved(after);
        try t.expect(!std.mem.eql(u8, before, after));

        try t.expect(try live.history.undo(live.session));
        try live.expectSaved(before);
        try t.expect(try live.history.redo(live.session));
        try live.expectSaved(after);
    };
}

/// Properties of the cell that holds the link, not of its text.
fn cellProperties(o: *Open) !void {
    const paragraph = try holding(o.session, "글자");
    var alignment = try o.history.cellVerticalAlignment(o.session, a, 0, paragraph);
    defer alignment.deinit(a);
    const aligned: @import("cell_vertical_alignment_history.zig").Request = .{ .section = 0, .paragraph = paragraph, .revision = o.history.revision(), .before = alignment, .value = .bottom };
    try o.apply(.{ .kind = .cell_vertical_alignment, .paragraph = paragraph, .start = 0, .deleted = 0, .inserted = "", .cell_vertical_alignment = &aligned });
    var insets = try o.history.originalCellInsets(o.session, a, 0, paragraph);
    defer insets.deinit(a);
    const inset: @import("original_cell_insets_history.zig").Request = .{ .section = 0, .paragraph = paragraph, .revision = o.history.revision(), .before = insets, .value = .{ .custom = .{ 720, null, null, null } } };
    try o.apply(.{ .kind = .original_cell_insets, .paragraph = paragraph, .start = 0, .deleted = 0, .inserted = "", .original_cell_insets = &inset });
}

test "HX a link in a cell leaves the cell properties editable" {
    const input = try prepared();
    defer a.free(input);
    var live = try Open.init(input);
    defer live.deinit();
    try run(&live, .cell_link, live.session);
    const before = try live.session.save();
    defer a.free(before);
    var reference = try Open.init(before);
    defer reference.deinit();
    try cellProperties(&live);
    try cellProperties(&reference);
    const after = try live.session.save();
    defer a.free(after);
    try reference.expectSaved(after);
    for (0..2) |_| try t.expect(try live.history.undo(live.session));
    try live.expectSaved(before);
}

/// The field that was made in the cell.
fn cellField(o: *Open) !@import("field_label_targets.zig").Target {
    const labels = try o.session.fieldLabels(0, try holding(o.session, "글자"));
    defer a.free(labels);
    try t.expectEqual(1, labels.len);
    return labels[0];
}

fn editCellField(o: *Open) !void {
    const paragraph = try holding(o.session, "글자");
    const described: @import("named_field_parameters.zig").Update = .{ .expected = .{ .direction = "", .memo = "" }, .direction = "셀 안내", .memo = "셀 메모" };
    try o.apply(.{ .kind = .named_field_rename, .paragraph = paragraph, .start = 0, .deleted = 0, .begin_element = (try cellField(o)).begin_element, .expected_field_name = "두번째", .inserted = "셀 칸" });
    try o.apply(.{ .kind = .named_field_parameters, .paragraph = paragraph, .start = 0, .deleted = 0, .inserted = "", .begin_element = (try cellField(o)).begin_element, .expected_field_name = "셀 칸", .field_parameters = &described });
    const field = try cellField(o);
    try o.apply(.{ .kind = .field, .paragraph = paragraph, .begin_element = field.begin_element, .start = field.start, .deleted = field.end - field.start, .inserted = "새 값" });
}

test "HX a named field in a cell can be renamed, described and filled" {
    const input = try prepared();
    defer a.free(input);
    for (std.enums.values(Pending)) |pending| {
        errdefer std.debug.print("after {t}\n", .{pending});
        var live = try Open.init(input);
        defer live.deinit();
        try change(&live, pending);
        try run(&live, .cell_field, live.session);
        const before = try live.session.save();
        defer a.free(before);
        var reference = try Open.init(before);
        defer reference.deinit();
        try editCellField(&live);
        try editCellField(&reference);
        const after = try live.session.save();
        defer a.free(after);
        try reference.expectSaved(after);
        // The list that commands start from shows the same name and value.
        const listed = try @import("named_fields.zig").encode(live.session);
        defer a.free(listed);
        const parsed = try std.json.parseFromSlice(std.json.Value, a, listed, .{});
        defer parsed.deinit();
        const row = for (parsed.value.object.get("rows").?.array.items) |row| {
            if (row.object.get("name").? == .string and std.mem.eql(u8, row.object.get("name").?.string, "셀 칸")) break row.object;
        } else return error.MissingField;
        try t.expectEqualStrings("새 값", row.get("text").?.string);
        try t.expect(row.get("location").? == .object);
        for (0..3) |_| try t.expect(try live.history.undo(live.session));
        try live.expectSaved(before);
    }
}

test "HX field text keeps the place of an object after edits of another paragraph" {
    const input = try prepared();
    defer a.free(input);
    const with_line = drawn: {
        var document = try @import("package.zig").inspectDocument(a, input, .{});
        defer document.deinit(a);
        var tree = try document.readSectionTree(a, 0, .{});
        defer tree.deinit(a);
        const link_end = std.mem.indexOf(u8, tree.source, "<hp:fieldEnd").?;
        const at = std.mem.indexOfPos(u8, tree.source, link_end, "</hp:ctrl>").? + "</hp:ctrl>".len;
        const section = try std.mem.concat(a, u8, &.{ tree.source[0..at], "<hp:line id=\"901\"/>", tree.source[at..] });
        defer a.free(section);
        for (document.archive.entries, 0..) |item, index| if (std.mem.eql(u8, item.name, "Contents/section0.xml"))
            break :drawn try @import("../zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = index, .bytes = section }}, .{});
        return error.MissingSection;
    };
    defer a.free(with_line);
    const read = @import("field_label_display_text.zig").read;
    for ([_]Pending{ .text, .page_break, .cell_size }) |pending| {
        errdefer std.debug.print("after {t}\n", .{pending});
        var live = try Open.init(with_line);
        defer live.deinit();
        const paragraph = try host(live.session);
        const text = try read(live.session, 0, paragraph);
        defer a.free(text);
        try t.expect(std.mem.indexOf(u8, text, "도구\u{fffc}") != null);
        const labels = try live.session.fieldLabels(0, paragraph);
        defer a.free(labels);

        try change(&live, pending);
        const same = try read(live.session, 0, paragraph);
        defer a.free(same);
        try t.expectEqualStrings(text, same);
        const kept = try live.session.fieldLabels(0, paragraph);
        defer a.free(kept);
        try t.expectEqualSlices(@TypeOf(labels[0]), labels, kept);

        const before = try live.session.save();
        defer a.free(before);
        var reference = try Open.init(before);
        defer reference.deinit();
        const last = kept[kept.len - 1];
        const typed: histories.Command = .{ .kind = .field, .paragraph = paragraph, .begin_element = last.begin_element, .start = last.end, .deleted = 0, .inserted = "판" };
        try live.apply(typed);
        try reference.apply(typed);
        const after = try live.session.save();
        defer a.free(after);
        try reference.expectSaved(after);
        try t.expect(try live.history.undo(live.session));
        try live.expectSaved(before);
    }
}

test "HX confirmed field edits refuse a changed name and keep the document" {
    const input = try prepared();
    defer a.free(input);
    var live = try Open.init(input);
    defer live.deinit();
    try change(&live, .split);
    const before = try live.session.save();
    defer a.free(before);
    const revision = live.history.revision();
    var command = try request(.rename, live.session, live.session);
    command.expected_field_name = "다른 칸";
    try t.expectError(error.StaleNamedFieldTarget, live.history.apply(live.session, command));
    command = try request(.field, live.session, live.session);
    command.expected_field_creation_text = "편짐";
    try t.expectError(error.NamedFieldValueMismatch, live.history.apply(live.session, command));
    try t.expectEqual(revision, live.history.revision());
    try live.expectSaved(before);
}
