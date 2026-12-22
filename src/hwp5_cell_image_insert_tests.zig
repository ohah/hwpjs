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

fn capture(session: *Session, image: []const u8) !Request {
    const p = try session.paragraph(0, 1);
    try t.expect(p.source_node == 12 and p.parent_node == 9);
    const text = try session.copyText(a, 0, 1);
    defer a.free(text);
    try t.expectEqualSlices(u8, original, text);
    return .{
        .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = .{ .original_node = p.source_node.? }, .unit = 3 } },
        .expected_text_utf16le = original,
        .image = image,
        .box = .{ .width = 2400, .height = 1200 },
    };
}

fn checkSection(before: []const u8, after: []const u8) !void {
    var left = try Source.open(a, before);
    defer left.deinit();
    var right = try Source.open(a, after);
    defer right.deinit();
    const old_bytes = try left.decodeSection(a, 0);
    defer a.free(old_bytes);
    const new_bytes = try right.decodeSection(a, 0);
    defer a.free(new_bytes);
    var old = try parse(a, old_bytes, left.header.version(), .{});
    defer old.deinit(a);
    var current = try parse(a, new_bytes, right.header.version(), .{});
    defer current.deinit(a);
    const nodes = current.nodes;
    try t.expectEqual(old.nodes.len + 3, nodes.len);
    for (old.nodes, 0..) |prior, i| {
        if (i == 12 or i == 13) continue;
        try t.expectEqualSlices(u8, prior.record.framing.raw, nodes[if (i < 15) i else i + 3].record.framing.raw);
    }
    try t.expect(nodes[11].parent == 9 and nodes[12].parent == 9 and nodes[12].subtree_end == 18);
    const header = nodes[12].record.value.header;
    try t.expect(header.countHighBit() and header.characterUnits() == 12 and header.control_mask == 1 << 11);
    try t.expect(header.line_segment_count == 0 and header.char_shape_count == 1);
    try t.expectEqualSlices(u8, inserted, nodes[13].record.framing.payload);
    try t.expect(nodes[15].parent == 12 and nodes[16].parent == 15 and nodes[17].parent == 16);
    for ([_]u16{ 71, 76, 85 }, 0..) |tag, i| {
        const record = nodes[15 + i].record.framing;
        try t.expect(record.tag == tag and record.level == i + 3);
    }
    const common = try @import("hwp5/body/object_common.zig").parseControl(nodes[15].record.value.control_header);
    try t.expect(common.flags & 1 == 1 and common.width == 2400 and common.height == 1200);
}

fn checkPicture(session: *Session, image: []const u8) !void {
    const text = try session.copyText(a, 0, 1);
    defer a.free(text);
    try t.expectEqualSlices(u8, inserted, text);
    const sites = try session.pictureSources(a, 0, .base73);
    defer a.free(sites);
    try t.expectEqual(@as(usize, 1), sites.len);
    try t.expect(sites[0].owner_node == 15 and sites[0].component_node == 16 and sites[0].picture_node == 17);
    const bytes = try session.binaryResource(a, sites[0].bin_data_id, 1048576);
    defer a.free(bytes);
    try t.expectEqualSlices(u8, image, bytes);
}

test "live image H5 source cell PNG and JPEG bind to the cell, save, reopen, undo and redo" {
    const input = try fixture();
    defer a.free(input);
    for ([_][]const u8{ png, jpeg }) |image| {
        const session = try Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        const request = try capture(session, image);
        try t.expect(try history.applyBatch(session, &.{.{ .insert_image = request }}));
        try checkPicture(session, image);
        try t.expectError(error.LayoutReflowRequired, session.save(a, .{}));
        const saved = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved.bytes);
        try checkSection(input, saved.bytes);
        const fresh = try Session.open(a, saved.bytes);
        defer fresh.close();
        try checkPicture(fresh, image);
        try t.expect(try history.undo(session));
        try t.expectError(error.StaleMutationEpoch, history.applyBatch(session, &.{.{ .insert_image = request }}));
        var bad = try capture(session, image);
        bad.box.width = 12001;
        try t.expectError(error.InvalidPictureInsertionSize, history.applyBatch(session, &.{.{ .insert_image = bad }}));
        const undone = try session.save(a, .{});
        defer a.free(undone.bytes);
        try t.expectEqualSlices(u8, input, undone.bytes);
        try t.expect(try history.redo(session));
        const redone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(redone.bytes);
        try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
    }
}

test "live image H5 source cell refuses wrong text, stale node, excessive height and other media before publication" {
    const input = try fixture();
    defer a.free(input);
    const session = try Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try History.create(a, session, .{});
    defer history.deinit();
    var bad = try capture(session, png);
    bad.expected_text_utf16le = "\r\x00";
    try t.expectError(error.SourceBindingMismatch, history.applyBatch(session, &.{.{ .insert_image = bad }}));
    bad = try capture(session, png);
    bad.target.anchor.host = .{ .original_node = 11 }; // LIST, never a writable paragraph.
    try t.expectError(error.MissingParagraphSource, history.applyBatch(session, &.{.{ .insert_image = bad }}));
    bad = try capture(session, png);
    bad.box.height = 3201;
    try t.expectError(error.InvalidPictureInsertionSize, history.applyBatch(session, &.{.{ .insert_image = bad }}));
    bad = try capture(session, "GIF89a");
    try t.expectError(error.UnsupportedReplacementImageFormat, history.applyBatch(session, &.{.{ .insert_image = bad }}));
    try t.expect(!try history.undo(session));
    const unchanged = try session.save(a, .{});
    defer a.free(unchanged.bytes);
    try t.expectEqualSlices(u8, input, unchanged.bytes);
}

const Version = @import("hwp5/version.zig").Version;
const Paragraph = @import("model/document.zig").Paragraph;
fn inspect(raw: []const u8, version: Version, paragraph: Paragraph, request: Request) !void {
    var tree = try parse(a, raw, version, .{});
    defer tree.deinit(a);
    try @import("hwp5/edit/image_cell_host.zig").inspect(a, tree, raw, version, paragraph, request, 2, 1024 * 1024);
}

test "live image H5 source cell rejects protected or stale owners and validates merged extents" {
    const input = try fixture();
    defer a.free(input);
    const session = try Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try History.create(a, session, .{});
    defer history.deinit();
    const request = try capture(session, png);
    var source = try Source.open(a, input);
    defer source.deinit();
    const version = source.header.version();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var doc = try @import("hwp5/model_projection.zig").fromDecodedSections(a, version, &.{raw});
    defer doc.deinit(a);
    const p = doc.sections[0].paragraphs[1];
    try inspect(raw, version, p, request);
    var shifted = p;
    shifted.parent_node = 11;
    try t.expectError(error.SourceBindingMismatch, inspect(raw, version, shifted, request));

    var tree = try parse(a, raw, version, .{});
    defer tree.deinit(a);
    const modified = try a.dupe(u8, raw);
    defer a.free(modified);
    const Mutation = struct { node: usize, byte: usize, value: u8, reason: anyerror };
    for ([_]Mutation{
        .{ .node = 11, .byte = 6, .value = 2, .reason = error.UnsupportedSourceTableGrid }, // bit 17 (target)
        .{ .node = 15, .byte = 6, .value = 2, .reason = error.UnsupportedSourceTableGrid }, // protected peer
        .{ .node = 10, .byte = 11, .value = 255, .reason = error.UnsupportedPictureInsertionHost }, // negative table margin
        .{ .node = 0, .byte = 16, .value = 1, .reason = error.UnsupportedSourceLineCache },
        .{ .node = 12, .byte = 16, .value = 1, .reason = error.UnsupportedSourceTableGrid },
        .{ .node = 1, .byte = 38, .value = 1, .reason = error.SourceBindingMismatch }, // same TABLE id, changed marker
        .{ .node = 10, .byte = 3, .value = 2, .reason = error.UnsupportedPictureInsertionHost }, // unknown table flag
    }) |mutation| {
        const offset = @intFromPtr(tree.nodes[mutation.node].record.framing.payload.ptr) - @intFromPtr(raw.ptr) + mutation.byte;
        modified[offset] = mutation.value;
        try t.expectError(mutation.reason, inspect(modified, version, p, request));
        modified[offset] = raw[offset];
    }
    // Merge the first two cells without leaving a hole, overlap or incorrect row count.
    const table = @intFromPtr(tree.nodes[10].record.framing.payload.ptr) - @intFromPtr(raw.ptr);
    const list = @intFromPtr(tree.nodes[11].record.framing.payload.ptr) - @intFromPtr(raw.ptr);
    const first = @intFromPtr(tree.nodes[15].record.framing.raw.ptr) - @intFromPtr(raw.ptr);
    const end = @intFromPtr(tree.nodes[19].record.framing.raw.ptr) - @intFromPtr(raw.ptr);
    // A dormant cell margin cannot shrink an inherited cell. Once enabled
    // it replaces all four table defaults, even in a merged cell.
    var full = request;
    full.box = .{ .width = 12000, .height = 3200 };
    modified[list + 24] = 1;
    try inspect(modified, version, p, full);
    modified[list + 6] = 1;
    try t.expectError(error.InvalidPictureInsertionSize, inspect(modified, version, p, full));
    modified[list + 6] = 0;
    std.mem.writeInt(i16, modified[table + 10 ..][0..2], 300, .little);
    std.mem.writeInt(i16, modified[table + 12 ..][0..2], 150, .little);
    std.mem.writeInt(i16, modified[table + 14 ..][0..2], 225, .little);
    std.mem.writeInt(i16, modified[table + 16 ..][0..2], 75, .little);
    full.box = .{ .width = 11550, .height = 2900 };
    try inspect(modified, version, p, full);
    full.box.height += 1;
    try t.expectError(error.InvalidPictureInsertionSize, inspect(modified, version, p, full));
    full.box.height -= 1;
    full.box.width += 1;
    try t.expectError(error.InvalidPictureInsertionSize, inspect(modified, version, p, full));
    const peer = @intFromPtr(tree.nodes[15].record.framing.payload.ptr) - @intFromPtr(raw.ptr);
    modified[peer + 6] = 1;
    std.mem.writeInt(i16, modified[peer + 24 ..][0..2], 12000, .little);
    try t.expectError(error.UnsupportedPictureInsertionHost, inspect(modified, version, p, request));
    @memcpy(modified, raw);
    std.mem.writeInt(u16, modified[table + 18 ..][0..2], 2, .little);
    std.mem.writeInt(u16, modified[list + 12 ..][0..2], 2, .little);
    std.mem.writeInt(u32, modified[list + 16 ..][0..4], 24000, .little);
    @memcpy(modified[first..][0 .. raw.len - end], raw[end..]);
    const merged = modified[0 .. raw.len - (end - first)];
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const grid = try @import("hwp5/edit/source_table_plain_grid.zig").inspect(arena.allocator(), merged, version, .{ .table_node = 10, .expected_rows = 2, .expected_columns = 3, .layout = .observed8 }, .{});
    try t.expect(grid.cells.len == 5 and grid.cells[0].value.column_span == 2);
    try inspect(merged, version, p, request);
    var exact = request;
    exact.box.width = 24000;
    try inspect(merged, version, p, exact);
    exact.box.width += 1;
    try t.expectError(error.InvalidPictureInsertionSize, inspect(merged, version, p, exact));
    std.mem.writeInt(u32, modified[list + 16 ..][0..4], 23999, .little);
    try t.expectError(error.UnsupportedSourceTableSplitGeometry, inspect(merged, version, p, request));
}

test "live image H5 original cell override then insert in one history, preserve list bytes and redo" {
    const input = try fixture();
    defer a.free(input);
    const session = try Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try History.create(a, session, .{});
    defer history.deinit();
    const before = try session.cellInsets(a, .{ .section = 0, .paragraph = 1, .table_node = 10, .list_node = 11 });
    try t.expect(try history.applyBatch(session, &.{.{ .set_cell_insets = .{ .before = before, .patch = .{ .custom = .{ 525, 225, 300, 150 } } } }}));
    const padded = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(padded.bytes);
    const request = try capture(session, png);
    var large = request;
    large.box.width = 11251;
    try t.expectError(error.InvalidPictureInsertionSize, history.applyBatch(session, &.{.{ .insert_image = large }}));
    large = request;
    large.box.height = 2751;
    try t.expectError(error.InvalidPictureInsertionSize, history.applyBatch(session, &.{.{ .insert_image = large }}));
    try t.expect(try history.applyBatch(session, &.{.{ .insert_image = request }}));
    try t.expectError(error.LayoutReflowRequired, session.save(a, .{}));
    const edited = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(edited.bytes);
    try checkSection(padded.bytes, edited.bytes);
    const reopened = try Session.open(a, edited.bytes);
    defer reopened.close();
    try checkPicture(reopened, png);
    try t.expect(try history.undo(session));
    try t.expect(try history.undo(session));
    const restored = try session.save(a, .{});
    defer a.free(restored.bytes);
    try t.expectEqualSlices(u8, input, restored.bytes);
    try t.expect(try history.redo(session));
    try t.expect(try history.redo(session));
    const redone = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try t.expectEqualSlices(u8, edited.bytes, redone.bytes);
}

test "live image H5 source list keeps first and final markers after a cell paragraph split" {
    const input = try fixture();
    defer a.free(input);
    const edit = try Session.open(a, input);
    defer edit.close();
    edit.enableHistoryDelta();
    const h = try History.create(a, edit, .{});
    defer h.deinit();
    try t.expect(try h.applyBatch(edit, &.{.{ .split_paragraph = .{ .section = 0, .paragraph = 1, .at_unit = 1 } }}));
    const split = try edit.save(a, .{ .allow_stale_layout = true });
    defer a.free(split.bytes);

    for ([_]usize{ 1, 2, 3 }, [_]usize{ 12, 15, 19 }, [_][]const u8{ original[0..2] ++ "\r\x00", original[2..], "\r\x00" }) |pi, node, text| {
        const session = try Session.open(a, split.bytes);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        const before = try session.copyText(a, 0, @intCast(pi));
        defer a.free(before);
        try t.expectEqualSlices(u8, text, before);
        const request: Request = .{
            .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = .{ .original_node = @intCast(node) }, .unit = @intCast(text.len / 2 - 1) } },
            .expected_text_utf16le = text,
            .image = png,
            .box = .{ .width = 1200, .height = 900 },
        };
        if (pi == 1) {
            var source = try Source.open(a, split.bytes);
            defer source.deinit();
            const version = source.header.version();
            const raw = try source.decodeSection(a, 0);
            defer a.free(raw);
            var tree = try parse(a, raw, version, .{});
            defer tree.deinit(a);
            var doc = try @import("hwp5/model_projection.zig").fromDecodedSections(a, version, &.{raw});
            defer doc.deinit(a);
            const p = doc.sections[0].paragraphs[pi];
            try inspect(raw, version, p, request);
            const modified = try a.dupe(u8, raw);
            defer a.free(modified);
            for ([_]usize{ 12, 15, 19 }) |header| {
                const offset = @intFromPtr(tree.nodes[header].record.framing.payload.ptr) - @intFromPtr(raw.ptr) + 3;
                modified[offset] ^= 0x80;
                try t.expectError(error.UnsupportedPictureInsertionHost, inspect(modified, version, p, request));
                modified[offset] = raw[offset];
            }
        }
        try t.expect(try history.applyBatch(session, &.{.{ .insert_image = request }}));
        const saved = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved.bytes);
        const reopened = try Session.open(a, saved.bytes);
        defer reopened.close();
        const sites = try reopened.pictureSources(a, 0, .base73);
        defer a.free(sites);
        try t.expectEqual(@as(usize, 1), sites.len);
        try t.expectEqual(node + 3, sites[0].owner_node);
        try t.expect(try history.undo(session));
        const undone = try session.save(a, .{});
        defer a.free(undone.bytes);
        try t.expectEqualSlices(u8, split.bytes, undone.bytes);
        try t.expect(try history.redo(session));
        const redone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(redone.bytes);
        try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
    }
}

test "live image H5 cell shares width within each paragraph and charges the tallest frame per paragraph" {
    const input = try fixture();
    defer a.free(input);
    const edit = try Session.open(a, input);
    defer edit.close();
    edit.enableHistoryDelta();
    const h = try History.create(a, edit, .{});
    defer h.deinit();
    try t.expect(try h.applyBatch(edit, &.{.{ .split_paragraph = .{ .section = 0, .paragraph = 1, .at_unit = 1 } }}));
    const split = try edit.save(a, .{ .allow_stale_layout = true });
    defer a.free(split.bytes);

    for ([_]usize{ 1, 2 }) |first| {
        const session = try Session.open(a, split.bytes);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        // Width 12000, height 3200. The last picture shares the first
        // paragraph's line. Its height replaces 900 instead of adding to it.
        for ([_]usize{ first, 3 - first, first }, [_]u32{ 7000, 8000, 5000 }, [_]u32{ 900, 1500, 1700 }, 0..) |pi, width, height, i| {
            const p = try session.paragraph(0, pi);
            const text = try session.copyText(a, 0, @intCast(pi));
            defer a.free(text);
            var request: Request = .{
                .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = .{ .original_node = p.source_node.? }, .unit = @intCast(text.len / 2 - 1) } },
                .expected_text_utf16le = text,
                .image = if (i == 1) jpeg else png,
                .box = .{ .width = width, .height = height },
            };
            if (i != 0) {
                request.box.height = if (i == 1) 2301 else 1701;
                try t.expectError(error.InvalidPictureInsertionSize, history.applyBatch(session, &.{.{ .insert_image = request }}));
                request.box.height = height;
            }
            if (i == 2) {
                request.box.width += 1;
                try t.expectError(error.InvalidPictureInsertionSize, history.applyBatch(session, &.{.{ .insert_image = request }}));
                request.box.width = width;
            }
            try t.expect(try history.applyBatch(session, &.{.{ .insert_image = request }}));
        }
        const saved = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved.bytes);
        const reopened = try Session.open(a, saved.bytes);
        defer reopened.close();
        const sites = try reopened.pictureSources(a, 0, .base73);
        defer a.free(sites);
        try t.expectEqual(@as(usize, 3), sites.len);
        for (0..3) |_| try t.expect(try history.undo(session));
        const undone = try session.save(a, .{});
        defer a.free(undone.bytes);
        try t.expectEqualSlices(u8, split.bytes, undone.bytes);
        for (0..3) |_| try t.expect(try history.redo(session));
        const redone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(redone.bytes);
        try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
    }
}

test "live image H5 insert on either side of an unsaved plain cell split" {
    const input = try fixture();
    defer a.free(input);
    for ([_]u32{ 1, 0, 3 }) |unit| {
        for ([_]usize{ 1, 2 }) |pi| {
            const session = try Session.open(a, input);
            defer session.close();
            session.enableHistoryDelta();
            const history = try History.create(a, session, .{});
            defer history.deinit();
            try t.expect(try history.applyBatch(session, &.{.{ .split_paragraph = .{ .section = 0, .paragraph = 1, .at_unit = unit } }}));
            const split = try session.save(a, .{ .allow_stale_layout = true });
            defer a.free(split.bytes);
            const text = try session.copyText(a, 0, @intCast(pi));
            defer a.free(text);
            const host = (try session.currentSourceParagraphReference(0, pi)).source.host;
            try t.expect(if (pi == 1) host == .original_node else host == .generated_instance);
            var req: Request = .{
                .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = host, .unit = if (pi == 1) unit else 3 - unit } },
                .expected_text_utf16le = text,
                .image = png,
                .box = .{ .width = 12001, .height = 900 },
            };
            try t.expectError(error.InvalidPictureInsertionSize, history.applyBatch(session, &.{.{ .insert_image = req }}));
            req.box.width = 1200;
            try t.expect(try history.applyBatch(session, &.{.{ .insert_image = req }}));
            const saved = try session.save(a, .{ .allow_stale_layout = true });
            defer a.free(saved.bytes);
            const reopened = try Session.open(a, saved.bytes);
            defer reopened.close();
            const sites = try reopened.pictureSources(a, 0, .base73);
            defer a.free(sites);
            try t.expectEqual(@as(usize, 1), sites.len);
            try t.expectEqual((try reopened.paragraph(0, pi)).source_node.? + 3, sites[0].owner_node);
            for ([_][]const u8{ split.bytes, input }) |bytes| {
                try t.expect(try history.undo(session));
                const undone = try session.save(a, .{ .allow_stale_layout = true });
                defer a.free(undone.bytes);
                try t.expectEqualSlices(u8, bytes, undone.bytes);
            }
            for ([_][]const u8{ split.bytes, saved.bytes }) |bytes| {
                try t.expect(try history.redo(session));
                const redone = try session.save(a, .{ .allow_stale_layout = true });
                defer a.free(redone.bytes);
                try t.expectEqualSlices(u8, bytes, redone.bytes);
            }
        }
    }
}

test "live image H5 pending split outside its cell writes the same file as after reopening" {
    const input = try fixture();
    defer a.free(input);
    for ([_]bool{ true, false }) |again| {
        const session = try Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        try t.expect(try history.applyBatch(session, &.{.{ .split_paragraph = .{ .section = 0, .paragraph = 1, .at_unit = 1 } }}));
        if (again) {
            try t.expect(try history.applyBatch(session, &.{.{ .split_paragraph = .{ .section = 0, .paragraph = 4, .at_unit = 1 } }}));
        } else {
            try t.expect(try history.applyBatch(session, &.{.{ .splice_text = .{ .section = 0, .paragraph = 4, .start_unit = 0, .end_unit = 0, .utf8 = "편집" } }}));
        }
        const before = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(before.bytes);
        const reopened = try Session.open(a, before.bytes);
        defer reopened.close();
        reopened.enableHistoryDelta();
        const other = try History.create(a, reopened, .{});
        defer other.deinit();
        var results: [2][]u8 = undefined;
        for ([_]*Session{ session, reopened }, [_]*History{ history, other }, &results) |s, h, *result| {
            const req: Request = .{
                .target = .{ .section = 0, .binding = try s.historyTicket(), .anchor = .{ .host = (try s.currentSourceParagraphReference(0, 1)).source.host, .unit = 1 } },
                .expected_text_utf16le = original[0..2] ++ "\r\x00",
                .image = png,
                .box = .{ .width = 1200, .height = 900 },
            };
            try t.expect(try h.applyBatch(s, &.{.{ .insert_image = req }}));
            result.* = (try s.save(a, .{ .allow_stale_layout = true })).bytes;
        }
        defer for (results) |result| a.free(result);
        try t.expectEqualSlices(u8, results[1], results[0]);
        try t.expect(try history.undo(session));
        const after = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(after.bytes);
        try t.expectEqualSlices(u8, before.bytes, after.bytes);
    }
}

test "live image H5 split and type binds both members and rejects another paragraph text" {
    const input = try fixture();
    defer a.free(input);
    for ([_]u32{ 1, 2 }) |pi| {
        const session = try Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        try t.expect(try history.applyBatch(session, &.{.{ .split_paragraph = .{ .section = 0, .paragraph = 1, .at_unit = 1 } }}));
        try t.expect(try history.applyBatch(session, &.{.{ .splice_text = .{ .section = 0, .paragraph = pi, .start_unit = 1, .end_unit = 1, .utf8 = "한😀&" } }}));
        try t.expect(try history.applyBatch(session, &.{.{ .splice_text = .{ .section = 0, .paragraph = 3 - pi, .start_unit = 0, .end_unit = 0, .utf8 = "추가<&" } }}));
        const before = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(before.bytes);
        const text = try session.copyText(a, 0, pi);
        defer a.free(text);
        const peer = 3 - pi;
        const other = try session.copyText(a, 0, peer);
        defer a.free(other);
        var req: Request = .{
            .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = (try session.currentSourceParagraphReference(0, peer)).source.host, .unit = 0 } },
            .expected_text_utf16le = text,
            .image = png,
            .box = .{ .width = 1200, .height = 900 },
        };
        try t.expectError(error.SourceBindingMismatch, history.applyBatch(session, &.{.{ .insert_image = req }}));
        req.target.anchor = .{ .host = (try session.currentSourceParagraphReference(0, pi)).source.host, .unit = 5 };
        try t.expect(try history.applyBatch(session, &.{.{ .insert_image = req }}));
        const unchanged = try session.copyText(a, 0, peer);
        defer a.free(unchanged);
        try t.expectEqualSlices(u8, other, unchanged);
        try t.expect(try history.undo(session));
        const undone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(undone.bytes);
        try t.expectEqualSlices(u8, before.bytes, undone.bytes);
    }
}

test "live image H5 repeated splits bind every paragraph including a blank continuation" {
    const input = try fixture();
    defer a.free(input);
    for ([_]u32{ 1, 2, 3, 4 }) |pi| {
        const session = try Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        // Split the generated middle paragraph after creating its successor.
        for ([_]u32{ 1, 2, 2 }, [_]u32{ 1, 1, 0 }) |paragraph, at| {
            try t.expect(try history.applyBatch(session, &.{.{ .split_paragraph = .{ .section = 0, .paragraph = paragraph, .at_unit = at } }}));
        }
        const before = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(before.bytes);
        const raw = try session.copyText(a, 0, pi);
        defer a.free(raw);
        const expected = [_][]const u8{ original[0..2] ++ "\r\x00", "\r\x00", " \x00\r\x00", original[4..] };
        try t.expectEqualSlices(u8, expected[pi - 1], raw);
        const req: Request = .{
            .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = (try session.currentSourceParagraphReference(0, pi)).source.host, .unit = if (pi == 2) 0 else 1 } },
            .expected_text_utf16le = raw,
            .image = png,
            .box = .{ .width = 1200, .height = 900 },
        };
        try t.expect(try history.applyBatch(session, &.{.{ .insert_image = req }}));
        const saved = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(saved.bytes);
        const fresh = try Session.open(a, saved.bytes);
        defer fresh.close();
        for (expected, 1..) |text, i| {
            const got = try fresh.copyText(a, 0, @intCast(i));
            defer a.free(got);
            if (i == pi) {
                try t.expectEqual(text.len + 16, got.len);
                try t.expectEqualSlices(u8, text[0 .. text.len - 2], got[0 .. text.len - 2]);
                try t.expectEqualSlices(u8, inserted[6..], got[text.len - 2 ..]);
            } else try t.expectEqualSlices(u8, text, got);
        }
        try t.expect(try history.undo(session));
        const undone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(undone.bytes);
        try t.expectEqualSlices(u8, before.bytes, undone.bytes);
        try t.expect(try history.redo(session));
        const redone = try session.save(a, .{ .allow_stale_layout = true });
        defer a.free(redone.bytes);
        try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
    }
}
