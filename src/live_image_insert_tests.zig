//! Source-only focused candidates; actual execution requires a coordinated slot.
const std = @import("std");
const t = std.testing;
const a = t.allocator;
const png = @embedFile("hwp5/chart/test_fixtures/create-transport-bars-64.png");
const edit = @import("hwp5/edit/style_preservation.zig");
const H5History = @import("hwp5/edit/history_v2.zig").History;
const H5Request = @import("hwp5/edit/image_create_request.zig").Request;
fn digest(bytes: []const u8) [32]u8 {
    var hash: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &hash, .{});
    return hash;
}
const H5 = struct {
    input: []u8,
    session: *edit.Session,
    expected: []u8,
    fn open() !H5 {
        const input = try @import("new_document/hwp5.zig").create(a);
        errdefer a.free(input);
        const session = try edit.Session.open(a, input);
        errdefer session.close();
        session.enableHistoryDelta();
        const expected = try session.copyText(a, 0, 0);
        return .{ .input = input, .session = session, .expected = expected };
    }
    fn deinit(self: *H5) void {
        self.session.close();
        a.free(self.input);
        a.free(self.expected);
    }
    fn request(self: H5) !H5Request {
        return .{ .target = .{ .section = 0, .binding = try self.session.historyTicket(), .anchor = .{ .host = .{ .original_node = (try self.session.paragraph(0, 0)).source_node.? }, .unit = 16 } }, .expected_text_utf16le = self.expected, .box = .{ .width = 7200, .height = 3600 }, .image = png };
    }
};
fn checkH5(bytes: []const u8) !void {
    return checkH5PicturesAndCharts(bytes, 0);
}

fn checkH5PicturesAndCharts(bytes: []const u8, chart_count: usize) !void {
    var source = try @import("hwp5/text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    const sites = try @import("hwp5/edit/picture_sources.zig").read(a, raw, source.header.version(), .with_instance78);
    defer a.free(sites);
    try t.expectEqual(@as(usize, 1), sites.len);
    const fresh = try edit.Session.open(a, bytes);
    defer fresh.close();
    const binary = try fresh.binaryResource(a, sites[0].bin_data_id, 1048576);
    defer a.free(binary);
    try t.expectEqualSlices(u8, png, binary);
    const report = try fresh.hwp5ChartCandidatesWithLayout(a, .spec24);
    defer a.free(report);
    try t.expectEqual(chart_count, report.len);
}
test "live image H5 own blank PNG actual save reopen and undo redo byte identity with default guard" {
    var f = try H5.open();
    defer f.deinit();
    const history = try H5History.create(a, f.session, .{});
    defer history.deinit();
    try t.expect(try history.applyBatch(f.session, &.{.{ .insert_image = try f.request() }}));
    try t.expectError(error.LayoutReflowRequired, f.session.save(a, .{}));
    // Explicit test serialization only; product default remains strict.
    const saved = try f.session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try checkH5(saved.bytes);
    var source = try @import("hwp5/text_source.zig").Source.open(a, saved.bytes);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    const version = source.header.version();
    const proof = @import("hwp5/edit/strict_inline_picture.zig");
    var tree = try @import("hwp5/edit/source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const owners = try proof.collect(a, tree, version);
    defer a.free(owners);
    try t.expectEqual(@as(usize, 1), owners.len);
    try t.expectEqual(@as(usize, 0), owners[0].paragraph_node);
    try t.expectEqual(proof.Geometry{ .unit = 16, .width = 7200, .height = 3600 }, owners[0].geometry);

    // Changing the control width alone leaves a conflicting component and
    // rectangle. Such an object may never certify measured save geometry.
    const modified = try a.dupe(u8, raw);
    defer a.free(modified);
    const control = tree.nodes[owners[0].control_node].record.framing.payload;
    const offset = @intFromPtr(control.ptr) - @intFromPtr(raw.ptr);
    std.mem.writeInt(u32, modified[offset + 16 ..][0..4], 7199, .little);
    var inconsistent = try @import("hwp5/edit/source_tree.zig").parse(a, modified, version, .{});
    defer inconsistent.deinit(a);
    try t.expectError(error.UnsupportedStrictPicture, proof.collect(a, inconsistent, version));
    var snapshot = try f.session.prepareStrictLayout(a);
    defer snapshot.deinit();
    const row = snapshot.wire.paragraphs[0];
    try t.expectEqualSlices(proof.Geometry, &.{owners[0].geometry}, row.inline_pictures);
    var measured: @import("hwp5/edit/strict_plain_layout.zig").Line = .{
        .paragraph = 0,
        .segment = .{
            .start = 0,
            .y = 0,
            .height = 3600,
            .text_height = row.size,
            .baseline = row.size,
            .spacing = @divTrunc(@divTrunc(row.size, 4) * (row.spacing_percent - 100) + 50, 100) * 4,
            .x = 0,
            .width = snapshot.wire.width,
            .flags = (1 << 17) | (1 << 18) | 3,
        },
    };
    measured.segment.height -= 1;
    try t.expectError(error.InvalidStrictLayout, f.session.save(a, .{ .strict_layout = .{ .snapshot = &snapshot, .lines = &.{measured} } }));
    measured.segment.height += 1;
    const laid_out = try f.session.save(a, .{ .strict_layout = .{ .snapshot = &snapshot, .lines = &.{measured} } });
    defer a.free(laid_out.bytes);
    try t.expect(!laid_out.layout_requires_reflow);
    try checkH5(laid_out.bytes);
    const reopened = try edit.Session.open(a, laid_out.bytes);
    defer reopened.close();
    reopened.enableHistoryDelta();
    var reopened_snapshot = try reopened.prepareStrictLayout(a);
    defer reopened_snapshot.deinit();
    try t.expectEqualSlices(proof.Geometry, row.inline_pictures, reopened_snapshot.wire.paragraphs[0].inline_pictures);
    try t.expect(try history.undo(f.session));
    const undone = try f.session.save(a, .{});
    defer a.free(undone.bytes);
    try t.expectEqualSlices(u8, f.input, undone.bytes);
    try t.expect(try history.redo(f.session));
    const redone = try f.session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
    try checkH5(redone.bytes);
}
test "live image H5 rejected image preserves prior redo source and resources" {
    var f = try H5.open();
    defer f.deinit();
    const history = try H5History.create(a, f.session, .{});
    defer history.deinit();
    try t.expect(try history.applyBatch(f.session, &.{.{ .insert_image = try f.request() }}));
    const saved = try f.session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try t.expect(try history.undo(f.session));
    var bad = try f.request();
    bad.image = "not an image";
    try t.expectError(error.UnsupportedReplacementImageFormat, history.applyBatch(f.session, &.{.{ .insert_image = bad }}));
    const unchanged = try f.session.save(a, .{});
    defer a.free(unchanged.bytes);
    try t.expectEqualSlices(u8, f.input, unchanged.bytes);
    try t.expect(try history.redo(f.session));
    const redone = try f.session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
}
test "live image H5 stale witness and structural prefix refuse atomically" {
    var f = try H5.open();
    defer f.deinit();
    const history = try H5History.create(a, f.session, .{});
    defer history.deinit();
    var bad = try f.request();
    bad.expected_text_utf16le = &.{ 13, 0 };
    try t.expectError(error.SourceBindingMismatch, history.applyBatch(f.session, &.{.{ .insert_image = bad }}));
    bad = try f.request();
    bad.target.anchor.unit = 1;
    try t.expectError(error.SplitControlToken, history.applyBatch(f.session, &.{.{ .insert_image = bad }}));
    const unchanged = try f.session.save(a, .{});
    defer a.free(unchanged.bytes);
    try t.expectEqualSlices(u8, f.input, unchanged.bytes);
}
test "live image H5 chart and picture resource candidates retain separate type ids and payloads" {
    var f = try H5.open();
    defer f.deinit();
    var source = try @import("hwp5/text_source.zig").Source.open(a, f.input);
    defer source.deinit();
    const info = try source.decodeDocInfo(a, 1048576);
    defer a.free(info);
    const cf = @import("hwp5/chart/create_test_fixture.zig");
    const xml = try @import("hwpx/chart_create_xml.zig").create(a, cf.data);
    defer a.free(xml);
    const chart: @import("hwp5/chart/create_request.zig").Request = .{ .target = (try f.request()).target, .expected_text_utf16le = f.expected, .box = .{ .width = 12000, .height = 12000 }, .data = cf.data, .rendered = .{ .source_xml_sha256 = digest(xml), .pixel_width = 64, .pixel_height = 64, .bytes = png }, .profile = .spec24_registered_png_presentation_v1 };
    const charts = @import("hwp5/chart/create_single_asset.zig");
    const images = @import("hwp5/edit/image_create_asset.zig");
    var first = try charts.prepare(a, &source.file, .{}, info, source.header.version(), chart, 16 * 1024 * 1024);
    defer first.deinit(a);
    var second = try images.prepare(a, &source.file, first.values, first.values.docinfo.?, source.header.version(), try f.request(), 16 * 1024 * 1024);
    defer second.deinit(a);
    try t.expectEqual(@as(usize, 2), second.values.entries.len);
    try t.expectEqualSlices(u8, first.values.entries[0].bytes, second.values.entries[0].bytes);
    try t.expectEqualSlices(u8, png, second.values.entries[1].bytes);
    try t.expect(first.values.entries[0].physical != second.values.entries[1].physical);
    try t.expect(first.ordinal != second.ordinal);
    try t.expect(std.mem.endsWith(u8, second.values.entries[1].path, ".png"));
    var reverse = try images.prepare(a, &source.file, .{}, info, source.header.version(), try f.request(), 16 * 1024 * 1024);
    defer reverse.deinit(a);
    var last = try charts.prepare(a, &source.file, reverse.values, reverse.values.docinfo.?, source.header.version(), chart, 16 * 1024 * 1024);
    defer last.deinit(a);
    try t.expectEqualSlices(u8, png, last.values.entries[0].bytes);
    try t.expect(last.values.entries[0].physical != last.values.entries[1].physical);
}
const HXEditor = @import("hwpx/editor_session.zig");
const HXHistory = @import("hwpx/editor_history.zig").History;
const HXRequest = @import("hwpx/image_insert.zig").Request;
fn hxRequest(s: *HXEditor.Session, h: *HXHistory, image: []const u8) !HXRequest {
    const before = try s.save();
    defer a.free(before);
    const binding: @import("hwpx/inline_object_placement.zig").Binding = .{ .session = "s1", .revision = h.revision(), .serial = "1" };
    const observation = try @import("hwpx/inline_object_placement.zig").current(s, .{ .section = 0, .paragraph = 1 }, binding);
    // The caller owns expected_text until apply; Native-issued binding carries no text allocation.
    return .{ .expected_source_sha256 = digest(before), .target = .{ .section = 0, .paragraph = 1, .owner = observation.owner, .unit = @intCast(try std.unicode.calcUtf16LeLen(observation.text)), .expected_text = observation.text }, .width = 7200, .height = 3600, .image = image };
}
fn hxApply(h: *HXHistory, s: *HXEditor.Session, r: *const HXRequest) !bool {
    return h.apply(s, .{ .kind = .image_insert, .section = 0, .paragraph = 1, .start = r.target.unit, .deleted = 0, .inserted = "", .image_insert = r });
}
fn checkHx(bytes: []const u8) !void {
    var package = try @import("hwpx/package.zig").inspectDocument(a, bytes, .{});
    defer package.deinit(a);
    var tree = try package.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    var report = try @import("hwpx/picture_image_links.zig").inspectSections(a, package.manifest, &.{tree}, .{});
    defer report.deinit(a);
    try t.expectEqual(@as(usize, 1), report.sites.len);
    try t.expectEqual(@as(usize, 1), report.count(.embedded));
    const entry = package.archive.find("BinData/hwpjs-insertion-0.png") orelse return error.MissingInsertedImage;
    const raw = try package.archive.decode(entry, 8 * 1024 * 1024);
    defer a.free(raw);
    try t.expectEqualSlices(u8, png, raw);
}
test "live image HX empty native anchor PNG save reopen undo redo preserves source exact" {
    const input = try @import("new_document/hwpx.zig").create(a);
    defer a.free(input);
    var s = try HXEditor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try HXHistory.initV2(&s, .{});
    defer h.deinit();
    const before = try s.save();
    defer a.free(before);
    const r = try hxRequest(&s, &h, png);
    defer a.free(r.target.expected_text);
    try t.expect(try hxApply(&h, &s, &r));
    const saved = try s.save();
    defer a.free(saved);
    try checkHx(saved);
    var fresh = try HXEditor.open(a, saved, .{});
    defer fresh.deinit();
    try t.expect(try h.undo(&s));
    const undone = try s.save();
    defer a.free(undone);
    try t.expectEqualSlices(u8, before, undone);
    try t.expect(try h.redo(&s));
    const redone = try s.save();
    defer a.free(redone);
    try t.expectEqualSlices(u8, saved, redone);
    try checkHx(redone);
}
test "live image HX stale source refusal preserves prior redo and history revision" {
    const input = try @import("new_document/hwpx.zig").create(a);
    defer a.free(input);
    var s = try HXEditor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try HXHistory.initV2(&s, .{});
    defer h.deinit();
    const r = try hxRequest(&s, &h, png);
    defer a.free(r.target.expected_text);
    try t.expect(try hxApply(&h, &s, &r));
    const saved = try s.save();
    defer a.free(saved);
    try t.expect(try h.undo(&s));
    var bad = try hxRequest(&s, &h, png);
    defer a.free(bad.target.expected_text);
    bad.expected_source_sha256[0] ^= 1;
    const revision = h.revision();
    try t.expectError(error.SourceHashMismatch, hxApply(&h, &s, &bad));
    try t.expectEqual(revision, h.revision());
    try t.expect(try h.redo(&s));
    const redone = try s.save();
    defer a.free(redone);
    try t.expectEqualSlices(u8, saved, redone);
}
test "live image strict wire rejects unknown metadata floating units and empty image" {
    const parse = @import("wasm/live_image_insert_wire.zig").parse;
    try t.expectError(error.InvalidImageInsertRequest, parse(a, "{\"start\":1.0,\"width\":1,\"height\":1}"));
    try t.expectError(error.InvalidImageInsertRequest, parse(a, "{\"start\":1,\"width\":1,\"height\":1,\"allow_stale_layout\":true}"));
    try t.expectError(error.InvalidPictureInsertionSize, parse(a, "{\"start\":1,\"width\":0,\"height\":1}"));
}
test "live image PNG corruption refuses before Session resource publication" {
    var corrupt = try a.dupe(u8, png);
    defer a.free(corrupt);
    corrupt[29] ^= 1;
    try t.expectError(error.InvalidChecksum, @import("image/picture_input.zig").inspectImage(corrupt, 8 * 1024 * 1024));
}

test "live image H5 insert PNG into existing 5.1.0.1 and preserve source version across history" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/charstyle.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try H5History.create(a, session, .{});
    defer history.deinit();
    const baseline = try session.pictureSources(a, 0, .base73);
    defer a.free(baseline);
    try t.expectEqual(@as(usize, 0), baseline.len);
    const text = try session.copyText(a, 0, 0);
    defer a.free(text);
    const p = try session.paragraph(0, 0);
    const request: H5Request = .{
        .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = .{ .original_node = p.source_node.? }, .unit = @intCast(text.len / 2 - 1) } },
        .expected_text_utf16le = text,
        .box = .{ .width = 7200, .height = 3600 },
        .image = png,
    };
    try t.expect(try history.applyBatch(session, &.{.{ .insert_image = request }}));
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try checkH5(saved.bytes);
    var source = try @import("hwp5/text_source.zig").Source.open(a, saved.bytes);
    defer source.deinit();
    try t.expectEqual(@as(u32, 0x05010001), source.header.version().raw);
    try t.expect(try history.undo(session));
    const undone = try session.save(a, .{});
    defer a.free(undone.bytes);
    try t.expectEqualSlices(u8, input, undone.bytes);
    try t.expect(try history.redo(session));
    const redone = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
}

test "live image H5 insert beside existing pictures and preserve original image resources across history" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/shapepict-scaled.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try H5History.create(a, session, .{});
    defer history.deinit();
    const baseline = try session.pictureSources(a, 0, .base73);
    defer a.free(baseline);
    try t.expectEqual(@as(usize, 2), baseline.len);
    const text = try session.copyText(a, 0, 0);
    defer a.free(text);
    const p = try session.paragraph(0, 0);
    const request: H5Request = .{
        .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = .{ .original_node = p.source_node.? }, .unit = @intCast(text.len / 2 - 1) } },
        .expected_text_utf16le = text,
        .box = .{ .width = 7200, .height = 3600 },
        .image = png,
    };
    try t.expect(try history.applyBatch(session, &.{.{ .insert_image = request }}));
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    const reopened = try edit.Session.open(a, saved.bytes);
    defer reopened.close();
    const pictures = try reopened.pictureSources(a, 0, .base73);
    defer a.free(pictures);
    try t.expectEqual(@as(usize, 3), pictures.len);
    for (baseline, [_]usize{ 0, 2 }) |before, index| {
        const after = pictures[index];
        try t.expectEqual(before.crop, after.crop);
        try t.expectEqual(before.points, after.points);
        try t.expectEqual(before.bin_data_id, after.bin_data_id);
        const old = try session.binaryResource(a, before.bin_data_id, 1048576);
        defer a.free(old);
        const current = try reopened.binaryResource(a, after.bin_data_id, 1048576);
        defer a.free(current);
        try t.expectEqualSlices(u8, old, current);
    }
    const inserted = try reopened.binaryResource(a, pictures[1].bin_data_id, 1048576);
    defer a.free(inserted);
    try t.expectEqualSlices(u8, png, inserted);
    try t.expectEqual([4]i32{ 0, 0, 4800, 4800 }, pictures[1].crop);
    var source = try @import("hwp5/text_source.zig").Source.open(a, saved.bytes);
    defer source.deinit();
    try t.expectEqual(@as(u32, 0x05010001), source.header.version().raw);
    try t.expect(try history.undo(session));
    const undone = try session.save(a, .{});
    defer a.free(undone.bytes);
    try t.expectEqualSlices(u8, input, undone.bytes);
    try t.expect(try history.redo(session));
    const redone = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
}

fn insertBesideShape(path: []const u8, shape_tag: u10) !void {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, path, a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    return insertBesideShapeBytes(input, shape_tag);
}

fn insertBesideShapeBytes(input: []const u8, shape_tag: u10) !void {
    const session = try edit.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try H5History.create(a, session, .{});
    defer history.deinit();
    const text = try session.copyText(a, 0, 0);
    defer a.free(text);
    const p = try session.paragraph(0, 0);
    const request: H5Request = .{
        .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = .{ .original_node = p.source_node.? }, .unit = @intCast(text.len / 2 - 1) } },
        .expected_text_utf16le = text,
        .box = .{ .width = 7200, .height = 3600 },
        .image = png,
    };
    try t.expect(try history.applyBatch(session, &.{.{ .insert_image = request }}));
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    if (shape_tag != 76) try checkH5PicturesAndCharts(saved.bytes, if (shape_tag == 84) 1 else 0);
    if (shape_tag == 76) {
        const fresh = try edit.Session.open(a, saved.bytes);
        defer fresh.close();
        const pictures = try fresh.pictureSources(a, 0, .base73);
        defer a.free(pictures);
        try t.expectEqual(@as(usize, 2), pictures.len);
        const inserted = try fresh.binaryResource(a, pictures[1].bin_data_id, 1048576);
        defer a.free(inserted);
        try t.expectEqualSlices(u8, png, inserted);
    }
    const source = @import("hwp5/text_source.zig").Source;
    var before = try source.open(a, input);
    defer before.deinit();
    var after = try source.open(a, saved.bytes);
    defer after.deinit();
    const old = try before.decodeSection(a, 0);
    defer a.free(old);
    const new = try after.decodeSection(a, 0);
    defer a.free(new);
    const Iterator = @import("hwp5/record.zig").Iterator;
    var old_records = Iterator.init(old, .{});
    var new_records = Iterator.init(new, .{});
    var count: usize = 0;
    while (try old_records.next()) |old_record| {
        if (old_record.tag != shape_tag) continue;
        while (try new_records.next()) |new_record| {
            if (new_record.tag != shape_tag) continue;
            try t.expectEqualSlices(u8, old_record.raw, new_record.raw);
            break;
        } else return error.MissingPreservedShape;
        count += 1;
    }
    try t.expect(count > 0);
    if (shape_tag != 76) while (try new_records.next()) |new_record| try t.expect(new_record.tag != shape_tag);
    try t.expect(try history.undo(session));
    const undone = try session.save(a, .{});
    defer a.free(undone.bytes);
    try t.expectEqualSlices(u8, input, undone.bytes);
    try t.expect(try history.redo(session));
    const redone = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
}

test "live image H5 preserves a direct line when inserting a picture beside it" {
    try insertBesideShape("apps/docs/docs/public/editor/fixtures/shapeline.hwp", 78);
}

test "live image H5 preserves a direct rectangle when inserting a picture beside it" {
    try insertBesideShape("apps/docs/docs/public/editor/fixtures/shaperect.hwp", 79);
}

test "live image H5 preserves an embedded chart when inserting a picture beside it" {
    try insertBesideShape("apps/docs/docs/public/editor/fixtures/hwp5-chart-create-pie.hwp", 84);
}

test "live image H5 preserves a nested drawing group when inserting beside it" {
    try insertBesideShape("apps/docs/docs/public/editor/fixtures/shapecontainer-2.hwp", 76);
}

/// Every record except the host paragraph's own text, runs and line cache must
/// stay in order and byte for byte.
fn insertBesideControls(path: []const u8, paragraph: usize, front: bool) !void {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, path, a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const history = try H5History.create(a, session, .{});
    defer history.deinit();
    const text = try session.copyText(a, 0, paragraph);
    defer a.free(text);
    const p = try session.paragraph(0, paragraph);
    const before_pictures = try session.pictureSources(a, 0, .base73);
    defer a.free(before_pictures);
    const request: H5Request = .{
        .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = .{ .original_node = p.source_node.? }, .unit = if (front) 0 else @intCast(text.len / 2 - 1) } },
        .expected_text_utf16le = text,
        .box = .{ .width = 7200, .height = 3600 },
        .image = png,
    };
    try t.expect(try history.applyBatch(session, &.{.{ .insert_image = request }}));
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    const reopened = try edit.Session.open(a, saved.bytes);
    defer reopened.close();
    const pictures = try reopened.pictureSources(a, 0, .base73);
    defer a.free(pictures);
    try t.expectEqual(before_pictures.len + 1, pictures.len);
    var last: usize = 0;
    for (pictures, 0..) |picture, index| {
        if (picture.bin_data_id > pictures[last].bin_data_id) last = index;
    }
    const inserted = try reopened.binaryResource(a, pictures[last].bin_data_id, 1048576);
    defer a.free(inserted);
    try t.expectEqualSlices(u8, png, inserted);
    const source = @import("hwp5/text_source.zig").Source;
    var before = try source.open(a, input);
    defer before.deinit();
    var after = try source.open(a, saved.bytes);
    defer after.deinit();
    const old = try before.decodeSection(a, 0);
    defer a.free(old);
    const new = try after.decodeSection(a, 0);
    defer a.free(new);
    const Iterator = @import("hwp5/record.zig").Iterator;
    var old_records = Iterator.init(old, .{});
    var new_records = Iterator.init(new, .{});
    while (try old_records.next()) |old_record| {
        if (old_record.tag >= 66 and old_record.tag <= 69) continue;
        while (try new_records.next()) |new_record| {
            if (std.mem.eql(u8, old_record.raw, new_record.raw)) break;
        } else return error.MissingPreservedRecord;
    }
    try t.expect(try history.undo(session));
    const undone = try session.save(a, .{});
    defer a.free(undone.bytes);
    try t.expectEqualSlices(u8, input, undone.bytes);
    try t.expect(try history.redo(session));
    const redone = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
}

test "live image H5 keeps text boxes and captioned pictures when inserting beside them" {
    for ([_][]const u8{ "textbox", "hwp5-textbox-outer-margins", "anchored-picture", "hwp5-picture-outer-margins" }) |name| {
        const path = try std.fmt.allocPrint(a, "apps/docs/docs/public/editor/fixtures/{s}.hwp", .{name});
        defer a.free(path);
        insertBesideControls(path, 0, false) catch |err| {
            std.debug.print("{s}: {s}\n", .{ name, @errorName(err) });
            return err;
        };
    }
    const columns = "apps/docs/docs/public/editor/fixtures/multicolumns-layout.hwp";
    try insertBesideControls(columns, 9, true);
    try insertBesideControls(columns, 9, false);
}

test "live image H5 keeps links and fields when inserting beside them" {
    try insertBesideControls("apps/docs/docs/public/editor/fixtures/hyperlink.hwp", 0, false);
    try insertBesideControls("apps/docs/docs/public/editor/fixtures/issue144-fields-crossing-lineseg-boundary.hwp", 0, false);
}

const drawing_fixture = @import("hwp5/edit/image_insert_drawing_fixture.zig");

fn insertBesideDerivedShape(shape: drawing_fixture.Shape, tag: u10) !void {
    const original = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/shapeline.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(original);
    const input = try drawing_fixture.derive(a, original, shape);
    defer a.free(input);
    try insertBesideShapeBytes(input, tag);
}

test "live image H5 preserves a direct ellipse when inserting a picture beside it" {
    try insertBesideDerivedShape(.ellipse, 80);
}

test "live image H5 preserves a specified direct arc when inserting a picture beside it" {
    try insertBesideDerivedShape(.specified_arc, 81);
}

test "live image H5 preserves a 25-byte arc and refuses a truncated arc" {
    try insertBesideDerivedShape(.alternate_arc, 81);
    try t.expectError(error.UnsupportedPictureInsertionControl, insertBesideDerivedShape(.truncated_arc, 81));
}

test "live image H5 preserves a specified polygon when inserting a picture beside it" {
    try insertBesideDerivedShape(.polygon, @import("hwp5/body/shape_polygon.zig").tag);
}

test "live image H5 preserves a specified curve when inserting a picture beside it" {
    try insertBesideDerivedShape(.curve, @import("hwp5/body/shape_curve.zig").tag);
}

test "live image H5 refuses a curve with missing segments when inserting a picture beside it" {
    try t.expectError(error.UnsupportedPictureInsertionControl, insertBesideDerivedShape(.truncated_curve, @import("hwp5/body/shape_curve.zig").tag));
}

test "live image H5 preserves an observed polygon when inserting a picture beside it" {
    try insertBesideDerivedShape(.observed_polygon, @import("hwp5/body/shape_polygon.zig").tag);
}

test "live image H5 preserves an observed curve when inserting a picture beside it" {
    try insertBesideDerivedShape(.observed_curve, @import("hwp5/body/shape_curve.zig").tag);
}

test "live image H5 refuses an observed curve with a truncated tail" {
    try t.expectError(error.UnsupportedPictureInsertionControl, insertBesideDerivedShape(.truncated_observed_curve, @import("hwp5/body/shape_curve.zig").tag));
}

test "live image H5 admits version 5.1.1.0 through the shared writer profile" {
    const original = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/shapeline.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(original);
    var source = try @import("hwp5/text_source.zig").Source.open(a, original);
    defer source.deinit();
    const header = try a.dupe(u8, try source.file.readStream(a, "/FileHeader"));
    defer a.free(header);
    std.mem.writeInt(u32, header[32..36], 0x05010100, .little);
    const input = try @import("cfb/stream_replace.zig").rebuildExact(a, &source.file, "/FileHeader", header, .{ .max_output_bytes = 2 * 1024 * 1024 });
    defer a.free(input);
    try insertBesideShapeBytes(input, @import("hwp5/body/shape_line.zig").tag);
}

test "live image H5 inserts in an observed empty paragraph without a text record" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/strikethrough.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    session.enableHistoryDelta();
    const p = try session.paragraph(0, 3);
    const presence = try session.displayTextPresence(0, 3);
    try t.expect(presence.observed_empty);
    try t.expectEqual(@as(usize, 0), presence.token_count);
    const history = try H5History.create(a, session, .{});
    defer history.deinit();
    const request: H5Request = .{
        .target = .{ .section = 0, .binding = try session.historyTicket(), .anchor = .{ .host = .{ .original_node = p.source_node.? }, .unit = 0 } },
        .expected_text_utf16le = &.{},
        .box = .{ .width = 7200, .height = 3600 },
        .image = png,
    };
    try t.expect(try history.applyBatch(session, &.{.{ .insert_image = request }}));
    const saved = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(saved.bytes);
    try checkH5(saved.bytes);
    try t.expect(try history.undo(session));
    const undone = try session.save(a, .{});
    defer a.free(undone.bytes);
    try t.expectEqualSlices(u8, input, undone.bytes);
    try t.expect(try history.redo(session));
    const redone = try session.save(a, .{ .allow_stale_layout = true });
    defer a.free(redone.bytes);
    try t.expectEqualSlices(u8, saved.bytes, redone.bytes);
}

test {
    _ = @import("hwpx/image_insert_cell_tests.zig");
    _ = @import("hwpx/image_insert_created_cell_tests.zig");
    _ = @import("hwp5_image_created_cell_tests.zig");
}
