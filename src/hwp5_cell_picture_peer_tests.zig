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
    try t.expectError(error.UnsupportedSourceTableGrid, inspect(raw, version, doc.sections[0].paragraphs[1], 2));
    var tree = try parse(a, raw, version, .{});
    defer tree.deinit(a);
    const copy = try a.dupe(u8, raw);
    defer a.free(copy);
    // Change only inline status, an affine coefficient, the crop or the identity.
    for ([_]usize{ 15, 16, 17, 17 }, [_]usize{ 4, 108, 44, 74 }) |node, field| {
        const start = @intFromPtr(tree.nodes[node].record.framing.payload.ptr) - @intFromPtr(raw.ptr);
        copy[start + field] ^= 1;
        try t.expectError(error.UnsupportedPictureInsertionHost, inspect(copy, version, p, 2));
        copy[start + field] = raw[start + field];
    }
}
