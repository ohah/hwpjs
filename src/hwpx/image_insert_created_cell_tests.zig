//! A typed cell has no physical paragraph until the transaction is prepared.
const std = @import("std");
const t = std.testing;
const a = t.allocator;
const editor = @import("editor_session.zig");
const History = @import("editor_history.zig").History;
const placement = @import("inline_object_placement.zig");
const image = @import("image_insert.zig");
const transfer = @import("inline_object_table_transfer.zig");
const png = @embedFile("../hwp5/chart/test_fixtures/create-transport-bars-64.png");

fn apply(s: *editor.Session, h: *History, r: *const image.Request) !bool {
    return h.apply(s, .{ .kind = .image_insert, .section = r.target.section, .paragraph = r.target.paragraph, .start = r.target.unit, .deleted = 0, .inserted = "", .image_insert = r });
}

fn same(s: *editor.Session, expected: []const u8) !void {
    const bytes = try s.save();
    defer a.free(bytes);
    try t.expectEqualSlices(u8, expected, bytes);
}

fn exercise(grid: bool, section: usize, text: []const u8, unit: u32, expected: []const u8) !void {
    const input = try @import("inline_object_placement_fixture.zig").create(a);
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    const ids = try @import("created_table_source_ids.zig").plan(&s, 4);
    defer a.free(ids.paragraph_ids);
    var table = try @import("../model/created_table.zig").create(a, ids.identity, ids.instance_id, try @import("../model/table_creation_plan.zig").create(2, 2, 20000, 4000, 4), ids.paragraph_ids, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 1 }, 4);
    defer table.deinit(a);
    table.default_grid = grid;
    for (0..2) |column| _ = try table.replaceText(a, 0, @intCast(column), text, 1000);
    _ = try @import("created_table_session.zig").stage(&s, section, s.sections[section].first_paragraph, 0, &table);
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    const before = try s.save();
    defer a.free(before);
    if (grid) try checkGridProof(&s, before);
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(before, &digest, .{});
    var identity_buf: [20]u8 = undefined;
    const identity = try std.fmt.bufPrint(&identity_buf, "{d}", .{ids.identity});
    var serial: [20]u8 = undefined;
    const binding: placement.Binding = .{ .session = "s1", .revision = h.revision(), .serial = try std.fmt.bufPrint(&serial, "{d}", .{s.mutation_serial}) };
    const wire = try std.json.Stringify.valueAlloc(a, .{ .target = .{
        .section = section,
        .unit = unit,
        .expected_text = text,
        .owner = .{ .kind = "createdCell", .binding = binding, .identity = identity, .row = 0, .column = 1 },
    }, .width = 1200, .height = 900 }, .{});
    defer a.free(wire);
    const parse = @import("image_insert_request.zig").parse;
    var parsed = try parse(a, wire, png, digest);
    defer parsed.deinit();
    const mixed = try std.mem.replaceOwned(u8, a, wire, "\"unit\":", "\"paragraph\":0,\"unit\":");
    defer a.free(mixed);
    try t.expectError(error.InvalidInlineObjectOwner, parse(a, mixed, png, digest));
    const r = parsed.request;
    var bad = r;
    bad.width = 10001;
    try t.expectError(error.InvalidPictureInsertionSize, apply(&s, &h, &bad));
    bad = r;
    bad.target.expected_text = "wrong";
    bad.target.unit = 0;
    try t.expectError(error.SourceBindingMismatch, apply(&s, &h, &bad));
    bad = r;
    bad.target.owner.?.binding.serial = "9999";
    try t.expectError(error.StaleInlineObjectOwner, apply(&s, &h, &bad));
    try t.expectEqual(binding.revision, h.revision());
    try same(&s, before);
    try t.expect(try apply(&s, &h, &r));
    try t.expectEqual(@as(usize, 0), s.sections[section].created_tables.entries.items.len);
    const after = try s.save();
    defer a.free(after);
    var fresh = try editor.open(a, after, .{});
    defer fresh.deinit();
    const cells = try @import("table_display_bindings.zig").read(a, &fresh, section);
    defer a.free(cells);
    try t.expectEqual(@as(usize, 4), cells.len);
    for (cells) |cell| {
        const value = try fresh.anchorText(section, cell.paragraph);
        defer a.free(value);
        try t.expectEqualStrings(if (cell.owner.cell.row != 0) "" else if (cell.owner.cell.column == 1) expected else text, value);
    }
    if (section != 0) {
        const links = @import("picture_image_links.zig");
        var document = try @import("package.zig").inspectDocument(a, after, .{});
        defer document.deinit(a);
        const tree = &fresh.sections[section].tree;
        try t.expectError(error.InvalidPartKind, links.inspectSection(a, document.manifest, tree, 0, .{}));
        try t.expectError(error.InvalidPartKind, links.inspectSections(a, document.manifest, &.{tree.*}, .{}));
        var report = try links.inspectSection(a, document.manifest, tree, section, .{});
        defer report.deinit(a);
        try t.expect(report.sites.len == 1 and report.sites[0].section_ordinal == section);
    }
    const pictures = try @import("picture_display_sites.zig").read(a, &fresh, section);
    defer a.free(pictures);
    try t.expect(pictures.len == 1 and pictures[0].anchor_unit == unit);
    const raw = try @import("picture_source_bytes.zig").read(a, &fresh, section, pictures[0].picture_node, 1024 * 1024);
    defer a.free(raw);
    try t.expectEqualSlices(u8, png, raw);
    try same(&fresh, after);
    try t.expect(try h.undo(&s));
    try t.expectEqual(@as(usize, 1), s.sections[section].created_tables.entries.items.len);
    try same(&s, before);
    try t.expect(try h.redo(&s));
    try same(&s, after);
}

test "live image HX created cell uses logical identity, single history edge and verified package" {
    try exercise(false, 0, "앞😀\n뒤", 3, "앞😀\u{fffc}\n뒤");
    try exercise(false, 1, "", 0, "\u{fffc}");
}

test "live image HX created cell resolves the default grid resource before matching the saved owner" {
    try exercise(true, 0, "첫😀 & ABCD", 10, "첫😀 & ABCD\u{fffc}");
}

fn checkGridProof(s: *editor.Session, before: []const u8) !void {
    var placements: @import("created_table_placement_receipts.zig").Receipts = .{};
    defer placements.deinit(a);
    const raw = try s.saveWithTablePlacements(&placements);
    defer a.free(raw);
    try t.expectEqualSlices(u8, before, raw);
    var saved = try editor.open(a, raw, .{});
    defer saved.deinit();
    var proof = try transfer.verify(s, &saved, &placements);
    defer proof.deinit();
    try t.expectEqual(@as(usize, 1), proof.owners.count());
    // Retain the table and receipt, but change a grid color in the header.
    var archive = try @import("../zip/archive.zig").open(a, raw, .{});
    defer archive.deinit();
    for (archive.entries, 0..) |entry, index| {
        if (!std.mem.eql(u8, entry.name, "Contents/header.xml")) continue;
        const bytes = try archive.decode(entry, s.options.max_xml_bytes);
        defer a.free(bytes);
        const grid = std.mem.lastIndexOf(u8, bytes, "<hh:borderFill ") orelse return error.MissingGrid;
        const last = std.mem.indexOfPos(u8, bytes, grid, "#000000") orelse return error.MissingGridColor;
        bytes[last + 1] = '2';
        const changed = try @import("../zip/replace_writer.zig").write(a, raw, &.{.{ .entry_index = index, .bytes = bytes }}, .{});
        defer a.free(changed);
        var other = try editor.open(a, changed, .{});
        defer other.deinit();
        try t.expectError(error.SourceBindingMismatch, transfer.verify(s, &other, &placements));
        try same(s, before);
        return;
    }
    return error.MissingHeader;
}
