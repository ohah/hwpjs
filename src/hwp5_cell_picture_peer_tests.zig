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

test "live image H5 resized cell picture survives save, peer insertion and reversible removal" {
    const input = try fixture();
    defer a.free(input);
    const session = try Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try History.create(a, session, .{});
    defer history.deinit();
    try insert(session, history, 1);
    for ([_][2]u32{ .{ 901, 673 }, .{ 711, 512 } }) |box| {
        try t.expect(try history.applyBatch(session, &.{.{ .resize_picture = .{
            .section = 0,
            .picture_node = 17,
            .width = box[0],
            .height = box[1],
        } }}));
    }
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    const reopened = try Session.open(a, saved.bytes);
    defer reopened.close();
    reopened.enableHistoryDelta();
    const more = try History.create(a, reopened, .{});
    defer more.deinit();
    try insert(reopened, more, 2);
    try verify(reopened);
    const before = try reopened.save(a, .{ .allow_stale_layout = true });
    defer a.free(before.bytes);
    const target = try reopened.hwp5PictureDeletionTarget(a, 0, 17);
    try t.expect(try more.applyBatch(reopened, &.{.{ .delete_picture = target }}));
    const after = try reopened.save(a, .{ .allow_stale_layout = true });
    defer a.free(after.bytes);
    const left = try reopened.pictureSources(a, 0, .base73);
    defer a.free(left);
    try t.expectEqual(1, left.len);
    const resource = try reopened.binaryResource(a, left[0].bin_data_id, 1048576);
    defer a.free(resource);
    try t.expectEqualSlices(u8, jpeg, resource);
    try t.expect(try more.undo(reopened));
    const restored = try reopened.save(a, .{ .allow_stale_layout = true });
    defer a.free(restored.bytes);
    try t.expectEqualSlices(u8, before.bytes, restored.bytes);
    try t.expect(try more.redo(reopened));
    const removed = try reopened.save(a, .{ .allow_stale_layout = true });
    defer a.free(removed.bytes);
    try t.expectEqualSlices(u8, after.bytes, removed.bytes);
}

test "live image H5 resized cell picture refuses every record that a local-axis resize cannot write" {
    const input = try fixture();
    defer a.free(input);
    const session = try Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try History.create(a, session, .{});
    defer history.deinit();
    try insert(session, history, 1);
    // Many successive edits must not drift away from the size ratio.
    for (0..150) |i| {
        const step: u32 = @intCast(i);
        try t.expect(try history.applyBatch(session, &.{.{ .resize_picture = .{
            .section = 0,
            .picture_node = 17,
            .width = 700 + step * 37 % 1901,
            .height = 500 + step * 53 % 1409,
        } }}));
    }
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
    var tree = try parse(a, raw, version, .{});
    defer tree.deinit(a);
    const copy = try a.dupe(u8, raw);
    defer a.free(copy);
    const Change = struct { node: usize, at: usize, bytes: []const u8 };
    const nan = std.mem.toBytes(std.mem.nativeToLittle(u64, 0x7ff8000000000001));
    const two = std.mem.toBytes(std.mem.nativeToLittle(u64, @bitCast(@as(f64, 2))));
    const minus = std.mem.toBytes(std.mem.nativeToLittle(u64, @bitCast(@as(f64, -1))));
    const wide = std.mem.toBytes(std.mem.nativeToLittle(u32, 60000));
    for ([_]Change{
        .{ .node = 15, .at = 16, .bytes = &.{0xff} }, // common width only
        .{ .node = 15, .at = 20, .bytes = &.{0xff} }, // common height only
        .{ .node = 16, .at = 28, .bytes = &.{0xff} }, // current width only
        .{ .node = 16, .at = 32, .bytes = &.{0xff} }, // current height only
        .{ .node = 16, .at = 20, .bytes = &wide }, // original wider than the cell
        .{ .node = 16, .at = 24, .bytes = &wide }, // original taller than the cell
        .{ .node = 16, .at = 20, .bytes = &.{ 0, 0, 0, 0 } }, // no original extent
        .{ .node = 16, .at = 42, .bytes = &.{0xff} }, // rotation center
        .{ .node = 16, .at = 68, .bytes = &two }, // translation
        .{ .node = 16, .at = 100, .bytes = &two }, // scale differs from the ratio
        .{ .node = 16, .at = 132, .bytes = &nan },
        .{ .node = 16, .at = 100, .bytes = &minus }, // flipped axis
        .{ .node = 16, .at = 108, .bytes = &two }, // shear
        .{ .node = 16, .at = 148, .bytes = &minus }, // rotation
        .{ .node = 17, .at = 20, .bytes = &.{0xff} }, // picture rectangle
    }) |change| {
        const start = @intFromPtr(tree.nodes[change.node].record.framing.payload.ptr) - @intFromPtr(raw.ptr) + change.at;
        try t.expect(!std.mem.eql(u8, change.bytes, raw[start..][0..change.bytes.len]));
        @memcpy(copy[start..][0..change.bytes.len], change.bytes);
        if (inspect(copy, version, p, 2)) |_| return error.TestUnexpectedResult else |_| {}
        @memcpy(copy[start..][0..change.bytes.len], raw[start..][0..change.bytes.len]);
    }
    try inspect(copy, version, p, 2);
    // A frame resized past its physical cell cannot authorize a neighbor.
    try t.expect(try history.applyBatch(session, &.{.{ .resize_picture = .{ .section = 0, .picture_node = 17, .width = 60000, .height = 900 } }}));
    const outside = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(outside.bytes);
    try t.expectError(error.UnsupportedPictureInsertionHost, insert(session, history, 2));
    const kept = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(kept.bytes);
    try t.expectEqualSlices(u8, outside.bytes, kept.bytes);
}

test "live image H5 resized cell picture continues in one session exactly as after save and reopen" {
    const input = try fixture();
    defer a.free(input);
    var results: [2][]u8 = undefined;
    var removals: [2][]u8 = undefined;
    for (0..2) |i| {
        const session = try Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        try insert(session, history, 1);
        const placed = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(placed.bytes);
        const box: @import("hwp5/edit/style_preservation.zig").Command = .{ .resize_picture = .{ .section = 0, .picture_node = 17, .width = 901, .height = 673 } };
        try t.expect(try history.applyBatch(session, &.{box}));
        // Repeating the same size is not another edit.
        try t.expect(!try history.applyBatch(session, &.{box}));
        const smaller = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(smaller.bytes);
        try t.expect(try history.undo(session));
        const back = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(back.bytes);
        try t.expectEqualSlices(u8, placed.bytes, back.bytes);
        try t.expect(try history.redo(session));
        const editor = if (i == 0) session else try Session.open(a, smaller.bytes);
        defer if (i != 0) editor.close();
        if (i != 0) editor.enableHistoryDelta();
        const log = if (i == 0) history else try History.create(a, editor, .{});
        defer if (i != 0) log.deinit();
        try insert(editor, log, 2);
        try verify(editor);
        const both = try editor.save(a, .{ .allow_stale_layout = true });
        results[i] = both.bytes;
        const target = try editor.hwp5PictureDeletionTarget(a, 0, 17);
        try t.expect(try log.applyBatch(editor, &.{.{ .delete_picture = target }}));
        const removed = try editor.save(a, .{ .allow_stale_layout = true });
        removals[i] = removed.bytes;
        try t.expect(try log.undo(editor));
        try t.expect(try log.undo(editor));
        const before = try editor.save(a, .{ .allow_stale_layout = true });
        defer a.free(before.bytes);
        try t.expectEqualSlices(u8, smaller.bytes, before.bytes);
        if (i != 0) continue;
        try t.expect(try log.undo(editor));
        try t.expect(try log.undo(editor));
        const restored = try editor.save(a, .{});
        defer a.free(restored.bytes);
        try t.expectEqualSlices(u8, input, restored.bytes);
    }
    defer for (results) |bytes| a.free(bytes);
    defer for (removals) |bytes| a.free(bytes);
    for ([_][2][]u8{ results, removals }) |pair| {
        var sections: [2][]u8 = undefined;
        for (pair, &sections) |bytes, *raw| {
            var source = try Source.open(a, bytes);
            defer source.deinit();
            raw.* = try source.decodeSection(a, 0);
        }
        defer for (sections) |raw| a.free(raw);
        try t.expectEqualSlices(u8, sections[1], sections[0]);
    }
}

test "live image H5 resized cell picture write leaves no allocation behind and keeps other owners" {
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
    const resize = @import("hwp5/edit/cell_picture_resize.zig");
    const section = doc.sections[0];
    // Growing buffers in place would make the allocation count vary per run.
    var backing: @import("testing/no_resize_allocator.zig").NoResize = .{ .backing = a };
    try t.checkAllAllocationFailures(backing.allocator(), struct {
        fn run(allocator: std.mem.Allocator, bytes: []const u8, v: @TypeOf(version), part: @TypeOf(section)) !void {
            const changed = (try resize.write(allocator, bytes, v, part, .{ .section = 0, .picture_node = 17, .width = 901, .height = 673 }, bytes.len)).?;
            defer allocator.free(changed.bytes);
            try t.expectEqual(bytes.len, changed.bytes.len);
            const same = (try resize.write(allocator, changed.bytes, v, part, .{ .section = 0, .picture_node = 17, .width = 901, .height = 673 }, bytes.len)).?;
            try t.expect(same == .unchanged);
        }
    }.run, .{ raw, version, section });
    try t.expectError(error.InvalidPictureOwner, resize.write(a, raw, version, section, .{ .section = 0, .picture_node = 16, .width = 901, .height = 673 }, raw.len));
    try t.expectError(error.InvalidPictureOwner, resize.write(a, raw, version, section, .{ .section = 0, .picture_node = 99999, .width = 901, .height = 673 }, raw.len));
    // A body picture stays with the save-time intent.
    const file = try std.Io.Dir.cwd().readFileAlloc(t.io, "legacy/rust/crates/hwp-core/tests/fixtures/sample-5017.hwp", a, .limited(8_000_000));
    defer a.free(file);
    var body = try Source.open(a, file);
    defer body.deinit();
    const text = try body.decodeSection(a, 0);
    defer a.free(text);
    var other = try @import("hwp5/model_projection.zig").fromDecodedSections(a, body.header.version(), &.{text});
    defer other.deinit(a);
    const pictures = try @import("hwp5/edit/picture_sources.zig").read(a, text, body.header.version(), .base73);
    defer a.free(pictures);
    for (pictures) |picture| try t.expect(try resize.write(a, text, body.header.version(), other.sections[0], .{ .section = 0, .picture_node = @intCast(picture.picture_node), .width = 9000, .height = 6000 }, text.len) == null);
}
