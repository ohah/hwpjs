//! Public, project-authored table and raster fixtures. No browser or SDK mocks.
const std = @import("std");
const t = std.testing;
const a = t.allocator;
const Session = @import("hwp5/edit/style_preservation.zig").Session;
const History = @import("hwp5/edit/history_v2.zig").History;
const Request = @import("hwp5/edit/image_create_request.zig").Request;
const Source = @import("hwp5/text_source.zig").Source;
const parse = @import("hwp5/edit/source_tree.zig").parse;
const png = @embedFile("testing/fixtures/image-source-crop/own-quadrants.png");
const jpeg = @embedFile("testing/fixtures/image-source-crop/own-quadrants.jpg");
const original = "\xab\xcc\x20\x00\x89\xd5\r\x00"; // 첫 행 + PARA_BREAK
const inserted = "\xab\xcc\x20\x00\x89\xd5\x0b\x00\x20osg\x00\x00\x00\x00\x00\x00\x00\x00\x0b\x00\r\x00";

fn fixture() ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp", a, .limited(2 * 1024 * 1024));
}

fn insert(session: *Session, history: *History, paragraph: u32) !void {
    const p = try session.paragraph(0, paragraph);
    const first = paragraph == 1;
    const req: Request = .{
        .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = .{ .original_node = p.source_node.? }, .unit = if (first) 3 else 0 } },
        .expected_text_utf16le = if (first) original else "\r\x00",
        .image = if (first) png else jpeg,
        .box = .{ .width = 1200, .height = 900 },
    };
    try t.expect(try history.applyBatch(session, &.{.{ .insert_image = req }}));
}

fn verify(session: *Session) !void {
    const sites = try session.pictureSources(a, 0, .base73);
    defer a.free(sites);
    try t.expectEqual(2, sites.len);
    try t.expect(sites[0].bin_data_id != sites[1].bin_data_id);
    for (sites, [_]u32{ 15, 22 }, [_][]const u8{ png, jpeg }, 0..) |site, ctrl, expected, i| {
        try t.expectEqual(ctrl, site.owner_node);
        const bytes = try session.binaryResource(a, site.bin_data_id, 1048576);
        defer a.free(bytes);
        try t.expectEqualSlices(u8, expected, bytes);
        const text = try session.copyText(a, 0, @intCast(i + 1));
        defer a.free(text);
        try t.expectEqualSlices(u8, if (i == 0) inserted else inserted[6..], text);
    }
}

test "live image H5 neighboring cells retain both original pictures in either insertion order" {
    const input = try fixture();
    defer a.free(input);
    for ([_]u32{ 1, 2 }) |first| {
        const s = try Session.open(a, input);
        defer s.close();
        s.enableHistoryDelta();
        const h = try History.create(a, s, .{});
        defer h.deinit();
        try insert(s, h, first);
        const one = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(one.bytes);
        try insert(s, h, 3 - first);
        try verify(s);
        try t.expectError(error.LayoutReflowRequired, s.save(a, .{}));
        const two = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(two.bytes);
        const fresh = try Session.open(a, two.bytes);
        defer fresh.close();
        try verify(fresh);
        try t.expect(try h.undo(s));
        const undo = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(undo.bytes);
        try t.expectEqualSlices(u8, one.bytes, undo.bytes);
        try t.expect(try h.undo(s));
        const restored = try s.save(a, .{});
        defer a.free(restored.bytes);
        try t.expectEqualSlices(u8, input, restored.bytes);
        try t.expect(try h.redo(s));
        try t.expect(try h.redo(s));
        const redo = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(redo.bytes);
        try t.expectEqualSlices(u8, two.bytes, redo.bytes);
        const reopened = try Session.open(a, one.bytes);
        defer reopened.close();
        reopened.enableHistoryDelta();
        const other = try History.create(a, reopened, .{});
        defer other.deinit();
        try insert(reopened, other, 3 - first);
        try verify(reopened);
    }
}

fn inspect(raw: []const u8, version: @import("hwp5/version.zig").Version, second: @import("model/document.zig").Paragraph, next: u16) !void {
    var tree = try parse(a, raw, version, .{});
    defer tree.deinit(a);
    const req: Request = .{
        .target = .{ .section = 0, .anchor = .{ .host = .{ .original_node = try second.originalNode() }, .unit = 0 } },
        .expected_text_utf16le = "\r\x00",
        .image = jpeg,
        .box = .{ .width = 1200, .height = 900 },
    };
    try @import("hwp5/edit/image_cell_host.zig").inspect(a, tree, raw, version, second, req, next, 1024 * 1024);
}

test "live image H5 retained cell picture requires a previous resource and exact inline profile" {
    const input = try fixture();
    defer a.free(input);
    const session = try Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try History.create(a, session, .{});
    defer history.deinit();
    try insert(session, history, 1);
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    var source = try Source.open(a, saved.bytes);
    defer source.deinit();
    const version = source.header.version();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var doc = try @import("hwp5/model_projection.zig").fromDecodedSections(a, version, &.{raw});
    defer doc.deinit(a);
    const p = doc.sections[0].paragraphs[2];
    try inspect(raw, version, p, 2);
    try t.expectError(error.UnsupportedPictureInsertionHost, inspect(raw, version, p, 1));
    try t.expectError(error.SourceBindingMismatch, inspect(raw, version, doc.sections[0].paragraphs[1], 2));
    var tree = try parse(a, raw, version, .{});
    defer tree.deinit(a);
    const copy = try a.dupe(u8, raw);
    defer a.free(copy);
    // A one-unit inset is a valid crop. A negative left edge is not.
    const at = @intFromPtr(tree.nodes[17].record.framing.payload.ptr) - @intFromPtr(raw.ptr);
    copy[at + 44] = 1;
    try inspect(copy, version, p, 2);
    copy[at + 44] = raw[at + 44];
    for ([_]usize{ 15, 16, 17, 17 }, [_]usize{ 4, 108, 47, 74 }) |node, field| {
        const start = @intFromPtr(tree.nodes[node].record.framing.payload.ptr) - @intFromPtr(raw.ptr);
        copy[start + field] ^= if (field == 47) @as(u8, 128) else 1;
        try t.expectError(error.UnsupportedPictureInsertionHost, inspect(copy, version, p, 2));
        copy[start + field] = raw[start + field];
    }
}

fn insertBeforeOrAfter(s: *Session, h: *History, unit: u32, width: u32) !void {
    const p = try s.paragraph(0, 1);
    const req: Request = .{
        .target = .{ .section = 0, .binding = try s.historyTicket(), .anchor = .{ .host = .{ .original_node = p.source_node.? }, .unit = unit } },
        .expected_text_utf16le = inserted,
        .image = jpeg,
        .box = .{ .width = width, .height = 2400 },
    };
    try t.expect(try h.applyBatch(s, &.{.{ .insert_image = req }}));
}

test "live image H5 two pictures in one cell preserve order and consume the available width" {
    const input = try fixture();
    defer a.free(input);
    for ([_]u32{ 0, 3, 11 }) |unit| {
        const s = try Session.open(a, input);
        defer s.close();
        s.enableHistoryDelta();
        const h = try History.create(a, s, .{});
        defer h.deinit();
        try insert(s, h, 1);
        const one = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(one.bytes);
        try t.expectError(error.InvalidPictureInsertionSize, insertBeforeOrAfter(s, h, unit, 10801));
        const unchanged = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(unchanged.bytes);
        try t.expectEqualSlices(u8, one.bytes, unchanged.bytes);
        try insertBeforeOrAfter(s, h, unit, if (unit == 0) 10800 else 4800);
        const two = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(two.bytes);
        const fresh = try Session.open(a, two.bytes);
        defer fresh.close();
        for ([_]*Session{ s, fresh }) |editor| {
            const sites = try editor.pictureSources(a, 0, .base73);
            defer a.free(sites);
            try t.expectEqual(2, sites.len);
            for (sites, 0..) |site, i| {
                try t.expectEqual(15 + 3 * i, site.owner_node);
                const bytes = try editor.binaryResource(a, site.bin_data_id, 1048576);
                defer a.free(bytes);
                try t.expectEqualSlices(u8, if ((i == 0) == (unit == 11)) png else jpeg, bytes);
            }
            const text = try editor.copyText(a, 0, 1);
            defer a.free(text);
            const at = 2 * unit;
            try t.expectEqualSlices(u8, inserted[0..at], text[0..at]);
            try t.expectEqualSlices(u8, inserted[6..22], text[at..][0..16]);
            try t.expectEqualSlices(u8, inserted[at..], text[at + 16 ..]);
        }
        try t.expect(try h.undo(s));
        const undo = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(undo.bytes);
        try t.expectEqualSlices(u8, one.bytes, undo.bytes);
        try t.expect(try h.redo(s));
        const redo = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(redo.bytes);
        try t.expectEqualSlices(u8, two.bytes, redo.bytes);
    }
}

test "live image H5 cell explicit line break separates picture widths and stacks heights" {
    const input = try fixture();
    defer a.free(input);
    // This uncompressed fixture stores the first cell header and text together.
    // Bind to their actual payloads instead of a CFB sector or a string match.
    {
        var src = try Source.open(a, input);
        defer src.deinit();
        const raw = try src.decodeSection(a, 0);
        defer a.free(raw);
        var tree = try parse(a, raw, src.header.version(), .{});
        defer tree.deinit(a);
        const header = tree.nodes[12].record.framing.payload;
        const text = tree.nodes[13].record.framing.payload;
        try t.expectEqualSlices(u8, original, text);
        const extent = @intFromPtr(text.ptr) - @intFromPtr(header.ptr);
        const span = header.ptr[0 .. extent + text.len];
        try t.expectEqual(@as(usize, 1), std.mem.count(u8, input, span));
        const at = std.mem.indexOf(u8, input, span).?;
        input[at + extent + 2] = 10;
        // A mismatched control mask is not a source for picture insertion.
        raw[@intFromPtr(text.ptr) - @intFromPtr(raw.ptr) + 2] = 10;
        try t.expectError(error.UnsupportedSourceTableGrid, @import("hwp5/edit/source_table_plain_grid.zig").insertionRuns(tree, 12, 15));
        std.mem.writeInt(u32, input[at + 4 ..][0..4], 1 << 10, .little);
    }
    const s = try Session.open(a, input);
    defer s.close();
    s.enableHistoryDelta();
    const h = try History.create(a, s, .{});
    defer h.deinit();
    const text = original[0..2] ++ "\n\x00" ++ original[4..];
    const marker = inserted[6..22];
    var req: Request = .{
        .target = .{ .section = 0, .binding = try s.historyTicket(), .anchor = .{ .host = .{ .original_node = 12 }, .unit = 2 } },
        .expected_text_utf16le = text,
        .image = png,
        .box = .{ .width = 7200, .height = 1600 },
    };
    try t.expect(try h.applyBatch(s, &.{.{ .insert_image = req }}));
    const one = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(one.bytes);
    req.expected_text_utf16le = text[0..4] ++ marker ++ text[4..];
    req.target.binding = try s.historyTicket();
    req.image = jpeg;
    try t.expectError(error.InvalidPictureInsertionSize, h.applyBatch(s, &.{.{ .insert_image = req }}));
    req.target.anchor.unit = 1;
    req.box.height = 1601;
    try t.expectError(error.InvalidPictureInsertionSize, h.applyBatch(s, &.{.{ .insert_image = req }}));
    req.box.height = 1600;
    try t.expect(try h.applyBatch(s, &.{.{ .insert_image = req }}));
    const saved = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    const fresh = try Session.open(a, saved.bytes);
    defer fresh.close();
    const actual = try fresh.copyText(a, 0, 1);
    defer a.free(actual);
    try t.expectEqualSlices(u8, text[0..2] ++ marker ++ text[2..4] ++ marker ++ text[4..], actual);
    try t.expect(try h.undo(s));
    const undone = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(undone.bytes);
    try t.expectEqualSlices(u8, one.bytes, undone.bytes);
    try t.expect(try h.redo(s));
    const redone = try s.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
}

test "live image H5 selecting either adjacent picture removes only its marker and direct subtree" {
    const input = try fixture();
    defer a.free(input);
    for ([_]u32{ 0, 3, 11 }) |unit| {
        const s = try Session.open(a, input);
        defer s.close();
        s.enableHistoryDelta();
        const h = try History.create(a, s, .{});
        defer h.deinit();
        try insert(s, h, 1);
        try insertBeforeOrAfter(s, h, unit, 4800);
        const before = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(before.bytes);
        const images = try s.pictureSources(a, 0, .base73);
        defer a.free(images);
        try t.expectEqual(2, images.len);
        for (images, 0..) |site, i| {
            const target = try s.hwp5PictureDeletionTarget(a, 0, site.picture_node);
            const removing_png = (i == 0) == (unit == 11);
            try t.expectEqual(if (removing_png) @as(u32, if (unit == 11) 3 else 11) else unit, target.current_unit);
            try t.expect(try h.applyBatch(s, &.{.{ .delete_picture = target }}));
            const result = try s.save(a, .{ .allow_stale_layout = true });
            defer a.free(result.bytes);
            const reopened = try Session.open(a, result.bytes);
            defer reopened.close();
            for ([_]*Session{ s, reopened }) |editor| {
                const left = try editor.pictureSources(a, 0, .base73);
                defer a.free(left);
                try t.expectEqual(1, left.len);
                try t.expectEqual(images[1 - i].bin_data_id, left[0].bin_data_id);
                const retained = try editor.binaryResource(a, left[0].bin_data_id, 1048576);
                defer a.free(retained);
                try t.expectEqualSlices(u8, if (removing_png) jpeg else png, retained);
                const text = try editor.copyText(a, 0, 1);
                defer a.free(text);
                const at: usize = if (removing_png and unit == 0) 0 else 6;
                try t.expectEqual(original.len + 16, text.len);
                try t.expectEqualSlices(u8, original[0..at], text[0..at]);
                try t.expectEqualSlices(u8, inserted[6..22], text[at..][0..16]);
                try t.expectEqualSlices(u8, original[at..], text[at + 16 ..]);
            }
            try t.expect(try h.undo(s));
            const undo = try s.save(a, .{ .allow_stale_layout = true });
            defer a.free(undo.bytes);
            try t.expectEqualSlices(u8, before.bytes, undo.bytes);
        }
    }
}

test "live image H5 crop inside a cell keeps the selected picture editable and its peer unchanged" {
    const input = try fixture();
    defer a.free(input);
    const crop = @import("hwp5/edit/picture_crop.zig");
    const wanted: crop.Rect = .{ .left = 37, .top = 51, .right = 2337, .bottom = 2113 };
    for (0..2) |i| {
        const s = try Session.open(a, input);
        defer s.close();
        s.enableHistoryDelta();
        const h = try History.create(a, s, .{});
        defer h.deinit();
        try insert(s, h, 1);
        try insertBeforeOrAfter(s, h, 11, 4800);
        const before = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(before.bytes);
        const sites = try s.pictureSources(a, 0, .base73);
        defer a.free(sites);
        const sel: crop.Selector = .{ .section = 0, .picture_node = @intCast(sites[i].picture_node) };
        const initial = try s.pictureCrop(sel);
        var invalid = wanted;
        invalid.right = @intCast(initial.extent.width + 1);
        try t.expectError(error.InvalidPictureCropRectangle, h.applyBatch(s, &.{.{ .set_picture_crop = .{ .before = initial, .rect = invalid } }}));
        const fresh = try s.pictureCrop(sel);
        try t.expect(try h.applyBatch(s, &.{.{ .set_picture_crop = .{ .before = fresh, .rect = wanted } }}));
        try t.expectEqualDeep(wanted, (try s.pictureCrop(sel)).rect);
        try t.expectError(error.StaleMutationEpoch, h.applyBatch(s, &.{.{ .set_picture_crop = .{ .before = fresh, .rect = initial.rect } }}));
        const changed = try s.save(a, .{ .allow_stale_layout = true });
        defer a.free(changed.bytes);
        try @import("hwp5/edit/picture_crop_fixture.zig").assertRawAt(a, before.bytes, changed.bytes, i, 2, wanted);
        try t.expect(try h.undo(s));
        try t.expectEqualDeep(initial.rect, (try s.pictureCrop(sel)).rect);
        try t.expect(try h.redo(s));
        try t.expectEqualDeep(wanted, (try s.pictureCrop(sel)).rect);
        const reopened = try Session.open(a, changed.bytes);
        defer reopened.close();
        reopened.enableHistoryDelta();
        const more = try History.create(a, reopened, .{});
        defer more.deinit();
        try t.expectEqualDeep(wanted, (try reopened.pictureCrop(sel)).rect);
        const target = try reopened.hwp5PictureDeletionTarget(a, 0, sel.picture_node);
        try t.expect(try more.applyBatch(reopened, &.{.{ .delete_picture = target }}));
        const left = try reopened.pictureSources(a, 0, .base73);
        defer a.free(left);
        try t.expectEqual(@as(usize, 1), left.len);
        try t.expectEqual(sites[1 - i].bin_data_id, left[0].bin_data_id);
    }
}
