const std = @import("std");
const a = std.testing.allocator;
const side = @import("table_caption_side.zig");
const Session = @import("style_preservation.zig").Session;
const History = @import("editor_history.zig").History;
const Source = @import("../text_source.zig").Source;
const public = "apps/docs/docs/public/editor/fixtures/";

fn load(path: []const u8) ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(2 * 1024 * 1024));
}

fn sameFile(s: *Session, bytes: []const u8, consent: bool) !void {
    const current = try s.save(a, .{ .allow_stale_layout = consent });
    defer a.free(current.bytes);
    try std.testing.expectEqualSlices(u8, bytes, current.bytes);
}

fn expectOneByte(before: []const u8, after: []const u8, list: u32, payload_len: usize, expected: side.Side) !void {
    var old = try Source.open(a, before);
    defer old.deinit();
    var changed = try Source.open(a, after);
    defer changed.deinit();
    const expected_section = try old.decodeSection(a, 0);
    defer a.free(expected_section);
    const changed_section = try changed.decodeSection(a, 0);
    defer a.free(changed_section);
    var it = @import("../record.zig").Iterator.init(expected_section, .{});
    for (0..list) |_| _ = (try it.next()).?;
    const record = (try it.next()).?;
    try std.testing.expectEqual(@as(u10, 72), record.tag);
    try std.testing.expectEqual(payload_len, record.payload.len);
    const offset = record.offset + record.raw.len - record.payload.len + 8;
    try std.testing.expectEqual(@as(u8, @backingInt(expected)), (expected_section[offset] ^ 1) & 3);
    expected_section[offset] ^= 1;
    try std.testing.expectEqualSlices(u8, expected_section, changed_section);
    var prior_count: usize = 0;
    var after_count: usize = 0;
    for (old.file.entries, 0..) |entry, index| {
        if (entry.kind != 2) continue;
        prior_count += 1;
        const path = try old.file.rootRelativePath(index);
        if (std.mem.eql(u8, path, "/BodyText/Section0")) continue;
        try std.testing.expectEqualSlices(u8, entry.content, try changed.file.readStream(a, path));
    }
    for (changed.file.entries) |entry| after_count += @intFromBool(entry.kind == 2);
    try std.testing.expectEqual(prior_count, after_count);
}

fn observe(s: *const Session, table: u32, axis: side.Axis) !side.Binding {
    return switch (axis) {
        .vertical => s.tableCaptionSide(0, table),
        .lateral => s.tableCaptionLateral(0, table),
    };
}

fn roundTrip(input: []const u8, table: u32, list: u32, number: usize, payload_len: usize, expected: side.Side, replacement: side.Side) !void {
    const s = try Session.open(a, input);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();

    try sameFile(s, input, false);
    const before = try observe(s, table, expected.axis());
    try std.testing.expectEqual(list, before.caption_node);
    try std.testing.expectEqual(number, before.number_node);
    try std.testing.expectEqual(expected, before.side);
    const request: side.Request = .{ .binding = before, .expected = expected, .side = replacement };
    try std.testing.expectError(error.HistoryProtocol2Required, s.apply(.{ .edit_table_caption_side = request }));
    try std.testing.expect(try h.apply(s, .{ .edit_table_caption_side = request }));
    try std.testing.expectEqual(@as(usize, 1), h.stats().undoCount);
    try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
    const after = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(after.bytes);
    try std.testing.expect(after.layout_requires_reflow);
    try expectOneByte(input, after.bytes, list, payload_len, replacement);
    try std.testing.expectEqual(replacement, (try observe(s, table, expected.axis())).side);

    const fresh = try Session.open(a, after.bytes);
    defer fresh.close();
    fresh.enableHistoryDelta();
    try std.testing.expectEqual(replacement, (try observe(fresh, table, expected.axis())).side);
    try sameFile(fresh, after.bytes, false);
    try std.testing.expect(try h.undo(s));
    try sameFile(s, input, false);
    try std.testing.expectError(error.StaleTableCaptionSideLease, h.apply(s, .{ .edit_table_caption_side = request }));
    const restored = try observe(s, table, expected.axis());
    try std.testing.expect(!try h.apply(s, .{ .edit_table_caption_side = .{
        .binding = restored,
        .expected = expected,
        .side = expected,
    } }));
    try std.testing.expectEqual(@as(usize, 1), h.stats().redoCount);
    try sameFile(s, input, false);
    try std.testing.expect(try h.redo(s));
    try sameFile(s, after.bytes, true);
}

test "HWP5 original table caption side public 5.0.1.7 Top and Bottom exact source and history" {
    const file = try load(public ++ "table-caption.hwp");
    defer a.free(file);
    try roundTrip(file, 19, 13, 18, 22, .top, .bottom);
    try roundTrip(file, 35, 29, 34, 22, .bottom, .top);
}

test "HWP5 original table caption side public 5.1.0.1 Top and Bottom preserve observed zero tail" {
    const file = try load(public ++ "table2.hwp");
    defer a.free(file);
    try roundTrip(file, 19, 13, 18, 30, .bottom, .top);
    try roundTrip(file, 31, 25, 30, 30, .top, .bottom);
}

test "HWP5 original table caption side wrong owner lateral caption and forged claim are exact refusals" {
    const file = try load(public ++ "table-caption.hwp");
    defer a.free(file);
    const s = try Session.open(a, file);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    for ([_]u32{ 12, 13, 51, 67, 119 }) |node|
        try std.testing.expectError(error.UnsupportedTableCaptionSideOwner, s.tableCaptionSide(0, node));
    const bound = try s.tableCaptionSide(0, 19);
    var change: side.Request = .{ .binding = bound, .expected = .bottom, .side = .top };
    try std.testing.expectError(error.StaleTableCaptionSideLease, h.apply(s, .{ .edit_table_caption_side = change }));
    change.expected = .top;
    change.side = .bottom;
    change.binding.caption_node = 29;
    try std.testing.expectError(error.StaleTableCaptionSideLease, h.apply(s, .{ .edit_table_caption_side = change }));
    try std.testing.expectEqual(@as(usize, 0), h.stats().undoCount);
    try sameFile(s, file, false);
}

test "HWP5 original table caption side lateral four numbered public originals preserve the frame and peers" {
    const file = try load(public ++ "table-caption.hwp");
    defer a.free(file);
    try roundTrip(file, 51, 45, 50, 22, .left, .right);
    try roundTrip(file, 67, 61, 66, 22, .right, .left);
    try roundTrip(file, 83, 77, 82, 22, .left, .right);
    try roundTrip(file, 99, 93, 98, 22, .right, .left);
}

test "HWP5 original table caption side lateral and vertical claims cannot cross axes" {
    const file = try load(public ++ "table-caption.hwp");
    defer a.free(file);
    const s = try Session.open(a, file);
    defer s.close();
    s.enableHistoryDelta();
    var h = try History.initV2(a, s, .{});
    defer h.deinit();
    try std.testing.expectError(error.UnsupportedTableCaptionSideOwner, s.tableCaptionLateral(0, 19));
    try std.testing.expectError(error.UnsupportedTableCaptionSideOwner, s.tableCaptionSide(0, 51));
    const bound = try s.tableCaptionLateral(0, 51);
    try std.testing.expectError(error.UnsupportedTableCaptionSideOwner, h.apply(s, .{ .edit_table_caption_side = .{
        .binding = bound,
        .expected = .left,
        .side = .bottom,
    } }));
    const vertical = try s.tableCaptionSide(0, 19);
    try std.testing.expectError(error.UnsupportedTableCaptionSideOwner, h.apply(s, .{ .edit_table_caption_side = .{
        .binding = vertical,
        .expected = .top,
        .side = .right,
    } }));
    try std.testing.expectEqual(@as(usize, 0), h.stats().undoCount);
    try sameFile(s, file, false);
}

const RelationCase = enum { fitted, asymmetric, unfit, protected };

fn relationFixture(input: []const u8, placement: side.Side, profile: RelationCase) ![]u8 {
    var source = try Source.open(a, input);
    defer source.deinit();
    const decoded = try source.decodeSection(a, 0);
    defer a.free(decoded);
    var revised: std.ArrayList(u8) = .empty;
    defer revised.deinit(a);
    var records = @import("../record.zig").Iterator.init(decoded, .{});
    var node: usize = 0;
    const word = std.mem.writeInt;
    const append = @import("../record_writer.zig").append;
    const max = 2 * 1024 * 1024;
    while (try records.next()) |record| : (node += 1) {
        if (node != 44 and node != 45 and node != 52 and node != 53) {
            try revised.appendSlice(a, record.raw);
            continue;
        }
        const payload = try a.dupe(u8, record.payload);
        defer a.free(payload);
        switch (node) {
            44 => {
                try std.testing.expectEqual(@as(u10, 71), record.tag);
                if (profile == .protected) word(u32, payload[4..8], 0x283a2210, .little);
                word(u32, payload[16..20], 16000, .little);
                for ([_]usize{ 28, 30, 32, 34 }) |offset| {
                    const value: i16 = if (offset == 30 and profile == .asymmetric) 2100 else 2000;
                    word(i16, payload[offset..][0..2], value, .little);
                }
            },
            45 => {
                try std.testing.expectEqual(@as(u10, 72), record.tag);
                const width: u32 = if (profile == .unfit) 28000 else 7000;
                word(u32, payload[8..12], @backingInt(placement), .little);
                word(u32, payload[12..16], width, .little);
                word(i16, payload[16..18], 750, .little);
                word(u32, payload[18..22], width, .little);
            },
            52 => {
                try std.testing.expectEqual(@as(u10, 72), record.tag);
                word(u32, payload[16..20], 16000, .little);
                word(u32, payload[34..38], 16000, .little);
            },
            53 => {
                try std.testing.expectEqual(@as(u10, 66), record.tag);
                const prior = std.mem.readInt(u32, payload[0..4], .little);
                word(u32, payload[0..4], (prior & 0x80000000) | 2, .little);
            },
            else => unreachable,
        }
        try append(a, &revised, record.tag, record.level, payload, max);
        if (node == 53) try append(a, &revised, 67, record.level + 1, &.{ 0x40, 0xc1, 13, 0 }, max);
    }
    const compressed = if (source.header.has(.compressed))
        try @import("../../compression/raw_deflate.zig").encodeStored(a, revised.items, max)
    else
        null;
    defer if (compressed) |bytes| a.free(bytes);
    const nodes = try source.file.toNodes(a);
    defer a.free(nodes);
    const section = try source.file.nodeIndex((try source.file.findExact("/BodyText/Section0")).?);
    nodes[section].content = compressed orelse revised.items;
    return @import("../../cfb/writer.zig").write(a, nodes, .{});
}

test "HWP5 original table caption side lateral relation proves width and nonempty plain cell in both directions" {
    const file = try load(public ++ "table-caption.hwp");
    defer a.free(file);
    for ([_]side.Side{ .left, .right }) |before| {
        const input = try relationFixture(file, before, .fitted);
        defer a.free(input);
        try roundTrip(input, 51, 45, 50, 22, before, if (before == .left) .right else .left);
    }
}

test "HWP5 original table caption side lateral relation rejects asymmetry lock and current column overflow" {
    const file = try load(public ++ "table-caption.hwp");
    defer a.free(file);
    const cases = .{
        .{ RelationCase.asymmetric, error.UnsupportedTableCaptionSideOwner },
        .{ RelationCase.unfit, error.TableCaptionLateralDoesNotFit },
        .{ RelationCase.protected, error.TableCaptionSideReadOnly },
    };
    inline for (cases) |entry| {
        const input = try relationFixture(file, .left, entry[0]);
        defer a.free(input);
        const s = try Session.open(a, input);
        defer s.close();
        s.enableHistoryDelta();
        try std.testing.expectError(entry[1], s.tableCaptionLateral(0, 51));
        try sameFile(s, input, false);
    }
}
