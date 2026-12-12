const std = @import("std");
const a = std.testing.allocator;
const edit = @import("hwp5/edit/style_preservation.zig");
const History = @import("hwp5/edit/history_v2.zig").History;

fn open(name: []const u8) !*edit.Session {
    const path = try std.fmt.allocPrint(a, "apps/docs/docs/public/editor/fixtures/{s}.hwp", .{name});
    defer a.free(path);
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(8 * 1024 * 1024));
    defer a.free(bytes);
    const session = try edit.Session.open(a, bytes);
    session.enableHistoryDelta();
    return session;
}

fn save(s: *edit.Session) ![]u8 {
    return (try s.save(a, .{ .allow_stale_layout = true })).bytes;
}

test "H5 drawing deletion preserves same-host rectangle and textbox peers" {
    const Cohort = struct { name: []const u8, component: usize, unit: u32, body: bool, caption: bool = false };
    for ([_]Cohort{
        .{ .name = "shaperect", .component = 13, .unit = 16, .body = false },
        .{ .name = "shaperect", .component = 16, .unit = 24, .body = true },
        .{ .name = "hwp5-textbox-outer-margins", .component = 12, .unit = 351, .body = true },
        .{ .name = "textbox", .component = 19, .unit = 16, .body = true, .caption = true },
    }) |cohort| {
        const s = try open(cohort.name);
        defer s.close();
        const history = try History.create(a, s, .{});
        defer history.deinit();
        const request = try s.hwp5DrawingDeletionTarget(a, 0, cohort.component);
        try std.testing.expectEqual(cohort.unit, request.current_unit);
        try std.testing.expectEqual(cohort.body, request.owner.body != null);
        if (cohort.caption) {
            try std.testing.expectEqual(@as(?usize, 13), request.owner.caption_list);
            try std.testing.expectEqual(@as(usize, 1), request.owner.caption_body_count);
            try std.testing.expectEqual(@as(?usize, 18), request.owner.caption_number);
            try std.testing.expectEqual(@as(?usize, 21), request.owner.body);
        }
        try std.testing.expectError(error.HistoryProtocol2Required, s.apply(.{ .delete_drawing = request }));
        const before = try save(s);
        defer a.free(before);
        const text = try s.copyText(a, 0, request.paragraph);
        defer a.free(text);
        const count = try s.paragraphCount(0);
        const peers = try s.drawingAnchors(a, 0);
        defer a.free(peers);
        try std.testing.expect(try history.applyBatch(s, &.{.{ .delete_drawing = request }}));
        try std.testing.expectError(error.StaleMutationEpoch, history.applyBatch(s, &.{.{ .delete_drawing = request }}));
        try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
        const after = try save(s);
        defer a.free(after);
        try @import("hwp5/chart/delete_verify.zig").verify(a, before, after, 0);
        const reopened = try edit.Session.open(a, after);
        defer reopened.close();
        const kept = try reopened.drawingAnchors(a, 0);
        defer a.free(kept);
        try std.testing.expectEqual(peers.len - 1, kept.len);
        var i: usize = 0;
        for (peers) |peer| {
            if (peer.control_node == request.control) continue;
            try std.testing.expectEqual(peer.current_unit - @as(u32, if (peer.paragraph == request.paragraph and peer.current_unit > cohort.unit) 8 else 0), kept[i].current_unit);
            i += 1;
        }
        try std.testing.expectEqual(count - @intFromBool(cohort.body) - @intFromBool(cohort.caption), try reopened.paragraphCount(0));
        if (cohort.caption) {
            const numbers = try reopened.automaticNumberSources(a, 0);
            defer a.free(numbers);
            try std.testing.expectEqual(@as(usize, 0), numbers.len);
        }
        const text_after = try reopened.copyText(a, 0, request.paragraph);
        defer a.free(text_after);
        const offset = @as(usize, cohort.unit) * 2;
        try std.testing.expectEqualSlices(u8, text[0..offset], text_after[0..offset]);
        try std.testing.expectEqualSlices(u8, text[offset + 16 ..], text_after[offset..]);
        try std.testing.expect(try history.undo(s));
        const undone = try save(s);
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, before, undone);
        try std.testing.expect(try history.redo(s));
        const redone = try save(s);
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, after, redone);
    }
}

test "H5 drawing deletion refuses a multicolumn captioned textbox and noncomponent selectors" {
    const multicolumn = try open("multicolumns-in-common-controls");
    defer multicolumn.close();
    try std.testing.expectError(error.UnsupportedDrawingDeletionOwner, multicolumn.hwp5DrawingDeletionTarget(a, 0, 37));
    const rectangle = try open("shaperect");
    defer rectangle.close();
    try std.testing.expectError(error.UnsupportedDrawingDeletionOwner, rectangle.hwp5DrawingDeletionTarget(a, 0, 14));
}

fn deriveDrawing(source_bytes: []const u8, comptime kind: *const [4]u8, tag: u10, payload: []const u8) ![]u8 {
    const Source = @import("hwp5/text_source.zig").Source;
    var source = try Source.open(a, source_bytes);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var tree = try @import("hwp5/edit/source_tree.zig").parse(a, raw, source.header.version(), .{});
    defer tree.deinit(a);
    const component = tree.nodes[16].record.framing;
    const leaf = tree.nodes[17].record.framing;
    try std.testing.expectEqual(@as(u10, 76), component.tag);
    try std.testing.expectEqual(@as(u10, 78), leaf.tag);
    const new_component = try a.dupe(u8, component.payload);
    defer a.free(new_component);
    const id = @import("hwp5/body/control_rules.zig").id(kind);
    std.mem.writeInt(u32, new_component[0..4], id, .little);
    std.mem.writeInt(u32, new_component[4..8], id, .little);
    var records: std.ArrayList(u8) = .empty;
    defer records.deinit(a);
    try records.appendSlice(a, raw[0..component.offset]);
    const write = @import("hwp5/record_writer.zig").append;
    try write(a, &records, component.tag, component.level, new_component, 1048576);
    try write(a, &records, tag, leaf.level, payload, 1048576);
    try records.appendSlice(a, raw[leaf.offset + leaf.raw.len ..]);
    const encoded = if (source.header.has(.compressed))
        try @import("compression/raw_deflate.zig").encodeStored(a, records.items, 1048576)
    else
        try a.dupe(u8, records.items);
    defer a.free(encoded);
    return @import("cfb/stream_replace.zig").rebuildExact(a, &source.file, "/BodyText/Section0", encoded, .{});
}

fn ordinaryLineInput() ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/shapeline.hwp", a, .limited(8 * 1024 * 1024));
}

// The source is public shapeline. Only its second visual leaf and doubled
// component ID are replaced to author an independently specified test ellipse.
fn ellipsePayload(flags: u32) [60]u8 {
    var payload: [60]u8 = @splat(0);
    std.mem.writeInt(u32, payload[0..4], flags, .little);
    const coordinates = [_]i32{ 3000, 2000, 5000, 2000, 3000, 3000 };
    for (coordinates, 0..) |value, i|
        std.mem.writeInt(i32, payload[4 + 4 * i ..][0..4], value, .little);
    return payload;
}

test "H5 drawing deletion preserves original ordinary line peers and an authored full ellipse" {
    const line_bytes = try ordinaryLineInput();
    defer a.free(line_bytes);
    const ellipse = ellipsePayload(0);
    const ellipse_bytes = try deriveDrawing(line_bytes, "$ell", 80, &ellipse);
    defer a.free(ellipse_bytes);
    const sections = [_][]const u8{ line_bytes, ellipse_bytes };
    for (sections, [_]usize{ 13, 16 }, [_]u32{ 16, 24 }) |bytes, selector, unit| {
        const s = try edit.Session.open(a, bytes);
        defer s.close();
        s.enableHistoryDelta();
        const history = try History.create(a, s, .{});
        defer history.deinit();
        const before = try save(s);
        defer a.free(before);
        const request = try s.hwp5DrawingDeletionTarget(a, 0, selector);
        try std.testing.expectEqual(unit, request.current_unit);
        try std.testing.expectEqual(selector == 16, request.owner.kind == .ellipse);
        try std.testing.expectEqual(@as(?usize, null), request.owner.body);
        try std.testing.expect(try history.applyBatch(s, &.{.{ .delete_drawing = request }}));
        try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
        try std.testing.expectError(error.StaleMutationEpoch, history.applyBatch(s, &.{.{ .delete_drawing = request }}));
        const after = try save(s);
        defer a.free(after);
        try @import("hwp5/chart/delete_verify.zig").verify(a, before, after, 0);
        const reopened = try edit.Session.open(a, after);
        defer reopened.close();
        const peers = try reopened.drawingAnchors(a, 0);
        defer a.free(peers);
        try std.testing.expectEqual(@as(usize, 1), peers.len);
        try std.testing.expectEqual(@as(u32, 16), peers[0].current_unit);
        try std.testing.expectEqual(try s.paragraphCount(0), try reopened.paragraphCount(0));
        try std.testing.expect(try history.undo(s));
        const restored = try save(s);
        defer a.free(restored);
        try std.testing.expectEqualSlices(u8, before, restored);
        try std.testing.expect(try history.redo(s));
        const replayed = try save(s);
        defer a.free(replayed);
        try std.testing.expectEqualSlices(u8, after, replayed);
    }
}

test "H5 drawing deletion refuses arc and unresolved connector backlink" {
    const line_bytes = try ordinaryLineInput();
    defer a.free(line_bytes);
    const arc = ellipsePayload(2);
    const arc_bytes = try deriveDrawing(line_bytes, "$ell", 80, &arc);
    defer a.free(arc_bytes);
    const s = try edit.Session.open(a, arc_bytes);
    defer s.close();
    s.enableHistoryDelta();
    try std.testing.expectError(error.UnsupportedDrawingDeletionOwner, s.hwp5DrawingDeletionTarget(a, 0, 16));

    const plain = try edit.Session.open(a, line_bytes);
    defer plain.close();
    plain.enableHistoryDelta();
    const target = try plain.hwp5DrawingDeletionTarget(a, 0, 13);
    var connector: [40]u8 = @splat(0);
    std.mem.writeInt(u32, connector[20..24], target.owner.instance, .little);
    const connector_bytes = try deriveDrawing(line_bytes, "$col", 78, &connector);
    defer a.free(connector_bytes);
    const linked = try edit.Session.open(a, connector_bytes);
    defer linked.close();
    linked.enableHistoryDelta();
    try std.testing.expectError(error.UnsupportedDrawingDeletionOwner, linked.hwp5DrawingDeletionTarget(a, 0, 16));
    try std.testing.expectError(error.UnsupportedDrawingDeletionConnectorDependency, linked.hwp5DrawingDeletionTarget(a, 0, 13));
}

test "H5 drawing deletion ellipse query publishes affine-local axes only for the full direct source" {
    const raw = try ordinaryLineInput();
    defer a.free(raw);
    const full = ellipsePayload(0);
    const bytes = try deriveDrawing(raw, "$ell", 80, &full);
    defer a.free(bytes);
    const session = try edit.Session.open(a, bytes);
    defer session.close();
    const rows = try session.drawingEllipsePoints(a, 0);
    defer a.free(rows);
    try std.testing.expectEqual(@as(usize, 1), rows.len);
    try std.testing.expectEqual(@as(usize, 15), rows[0].owner_node);
    try std.testing.expectEqual(@as(usize, 16), rows[0].component_node);
    try std.testing.expectEqual(@as(usize, 17), rows[0].ellipse_node);
    try std.testing.expectEqualDeep([3][2]i32{ .{ 3000, 2000 }, .{ 5000, 2000 }, .{ 3000, 3000 } }, rows[0].raw_points);
    // Existing component wire has identity translation/rotation and X/Y
    // scales 37/6 and 43/47 respectively, with no page offset in this query.
    const exact = [3][2]f64{ .{ 18500, 2000.0 * 43.0 / 47.0 }, .{ 5000.0 * 37.0 / 6.0, 2000.0 * 43.0 / 47.0 }, .{ 18500, 3000.0 * 43.0 / 47.0 } };
    for (rows[0].points, exact) |got, want| {
        for (got, want) |g, w| try std.testing.expectApproxEqAbs(w, g, 0.000001);
    }

    var degenerate = full;
    @memcpy(degenerate[20..28], full[4..12]);
    for ([_][60]u8{ ellipsePayload(2), degenerate }) |unsupported| {
        const unsupported_bytes = try deriveDrawing(raw, "$ell", 80, &unsupported);
        defer a.free(unsupported_bytes);
        const other = try edit.Session.open(a, unsupported_bytes);
        defer other.close();
        const excluded = try other.drawingEllipsePoints(a, 0);
        defer a.free(excluded);
        try std.testing.expectEqual(@as(usize, 0), excluded.len);
    }
}

test "H5 drawing deletion removes the exact public nested group and keeps BinData" {
    const s = try open("shapecontainer-2");
    defer s.close();
    const history = try History.create(a, s, .{});
    defer history.deinit();
    const before = try save(s);
    defer a.free(before);
    const before_text = try s.copyText(a, 0, 0);
    defer a.free(before_text);
    const count = try s.paragraphCount(0);
    const request = try s.hwp5DrawingDeletionTarget(a, 0, 13);
    try std.testing.expectEqual(@as(usize, 12), request.control);
    try std.testing.expectEqual(@as(u32, 16), request.current_unit);
    try std.testing.expectEqual(@as(usize, 2), request.owner.group_body_count);
    for ([_]usize{ 16, 18 }) |child| {
        try std.testing.expectError(error.UnsupportedDrawingDeletionOwner, s.hwp5DrawingDeletionTarget(a, 0, child));
    }
    try std.testing.expectError(error.HistoryProtocol2Required, s.apply(.{ .delete_drawing = request }));
    try std.testing.expect(try history.applyBatch(s, &.{.{ .delete_drawing = request }}));
    try std.testing.expectError(error.StaleMutationEpoch, history.applyBatch(s, &.{.{ .delete_drawing = request }}));
    try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
    const after = try save(s);
    defer a.free(after);
    try @import("hwp5/chart/delete_verify.zig").verify(a, before, after, 0);
    const fresh = try edit.Session.open(a, after);
    defer fresh.close();
    try std.testing.expectEqual(count - 2, try fresh.paragraphCount(0));
    const peers = try fresh.drawingAnchors(a, 0);
    defer a.free(peers);
    try std.testing.expectEqual(@as(usize, 0), peers.len);
    const after_text = try fresh.copyText(a, 0, 0);
    defer a.free(after_text);
    try std.testing.expectEqualSlices(u8, before_text[0..32], after_text[0..32]);
    try std.testing.expectEqualSlices(u8, before_text[48..], after_text[32..]);
    try std.testing.expect(try history.undo(s));
    const restored = try save(s);
    defer a.free(restored);
    try std.testing.expectEqualSlices(u8, before, restored);
    try std.testing.expect(try history.redo(s));
    const replayed = try save(s);
    defer a.free(replayed);
    try std.testing.expectEqualSlices(u8, after, replayed);
}

test "H5 drawing deletion accepts proved polygon, line, ellipse and curve children" {
    const original = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/shapecontainer-2.hwp", a, .limited(8 * 1024 * 1024));
    defer a.free(original);
    const Source = @import("hwp5/text_source.zig").Source;
    var source = try Source.open(a, original);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var tree = try @import("hwp5/edit/source_tree.zig").parse(a, raw, source.header.version(), .{});
    defer tree.deinit(a);
    const root = tree.nodes[13].record.framing;
    const child = tree.nodes[14].record.framing;
    const leaf = tree.nodes[15].record.framing;
    const components = @import("hwp5/body/shape_component.zig");
    const component = try components.Component.parse(root.payload, .double_id);
    const declaration_offset = root.payload.len - component.extra.len;
    const root_payload = try a.dupe(u8, root.payload);
    defer a.free(root_payload);
    const child_payload = try a.dupe(u8, child.payload);
    defer a.free(child_payload);
    try std.testing.expectEqualStrings("cer$", root_payload[declaration_offset + 2 ..][0..4]);
    try std.testing.expectEqualStrings("cer$", child_payload[0..4]);
    try std.testing.expectEqual(@as(u10, 79), leaf.tag);
    const cases = [_]struct { words: []const i32, supported: bool, tag: u10 = 82, byte_count: ?usize = null }{
        .{ .words = &.{ 4, 0, 0, 7200, 0, 0, 5400, 0, 0 }, .supported = true },
        .{ .words = &.{ 3, 0, 0, 7200, 0, 0, 5400 }, .supported = true },
        .{ .words = &.{ 2, 0, 0, 7200, 0 }, .supported = true },
        .{ .words = &.{ 2, 0, 0, 0, 0 }, .supported = false },
        .{ .words = &.{ 1, 0, 0 }, .supported = false },
        .{ .words = &.{ 2, 0, 0, 7200 }, .supported = false },
        .{ .words = &.{ 0, 0, 7200, 5400, 0 }, .supported = true, .tag = 78 },
        .{ .words = &.{ 0, 0, 7200, 5400, 1 }, .supported = true, .tag = 78 },
        .{ .words = &.{ 0, 0, 7200, 5400, 2 }, .supported = false, .tag = 78 },
        .{ .words = &.{ 0, 0, 7200, 5400, 0x10000 }, .supported = false, .tag = 78 },
        .{ .words = &.{ 0, 35000, 3000, 70000, 3000, 35000, 6000, 0, 0, 0, 0, 0, 0, 0, 0 }, .supported = true, .tag = 80 },
        .{ .words = &.{ 2, 35000, 3000, 70000, 3000, 35000, 6000, 0, 0, 0, 0, 0, 0, 0, 0 }, .supported = false, .tag = 80 },
        .{ .words = &.{ 3, 0, 0, 7200, 2700, 0, 5400, 0 }, .supported = true, .tag = 83, .byte_count = 30 },
        .{ .words = &.{ 3, 0, 0, 7200, 2700, 0, 5400, 0x0100, 0 }, .supported = true, .tag = 83, .byte_count = 34 },
        .{ .words = &.{ 3, 0, 0, 7200, 2700, 0, 5400, 0x0101 }, .supported = true, .tag = 83, .byte_count = 30 },
        .{ .words = &.{ 3, 0, 0, 7200, 2700, 0, 5400, 0xff00 }, .supported = false, .tag = 83, .byte_count = 30 },
        .{ .words = &.{ 3, 0, 0, 7200, 2700, 0, 5400, 0 }, .supported = false, .tag = 83, .byte_count = 29 },
        .{ .words = &.{ 3, 0, 0, 7200, 2700, 0, 5400, 0 }, .supported = false, .tag = 83 },
    };
    for (cases) |case| {
        const id = switch (case.tag) {
            78 => "nil$",
            80 => "lle$",
            83 => "ruc$",
            else => "lop$",
        };
        @memcpy(root_payload[declaration_offset + 2 ..][0..4], id);
        @memcpy(child_payload[0..4], id);
        var payload: [60]u8 = undefined;
        const words = case.words;
        for (words, 0..) |value, i| std.mem.writeInt(i32, payload[4 * i ..][0..4], value, .little);
        var records: std.ArrayList(u8) = .empty;
        defer records.deinit(a);
        try records.appendSlice(a, raw[0..root.offset]);
        const write = @import("hwp5/record_writer.zig").append;
        try write(a, &records, root.tag, root.level, root_payload, 1048576);
        try write(a, &records, child.tag, child.level, child_payload, 1048576);
        try write(a, &records, case.tag, leaf.level, payload[0 .. case.byte_count orelse 4 * words.len], 1048576);
        try records.appendSlice(a, raw[leaf.offset + leaf.raw.len ..]);
        const encoded = try @import("compression/raw_deflate.zig").encodeStored(a, records.items, 1048576);
        defer a.free(encoded);
        const input = try @import("cfb/stream_replace.zig").rebuildExact(a, &source.file, "/BodyText/Section0", encoded, .{});
        defer a.free(input);
        const session = try edit.Session.open(a, input);
        defer session.close();
        session.enableHistoryDelta();
        try std.testing.expectError(error.UnsupportedDrawingDeletionOwner, session.hwp5DrawingDeletionTarget(a, 0, 14));
        if (case.tag == 80) {
            const rows = try @import("hwp5/edit/drawing_ellipse_points.zig").read(a, records.items, source.header.version());
            defer a.free(rows);
            try std.testing.expectEqual(@as(usize, @intFromBool(case.supported)), rows.len);
            if (case.supported) {
                try std.testing.expectEqual(@as(usize, 13), rows[0].owner_node);
                try std.testing.expectEqual(@as(usize, 14), rows[0].component_node);
                try std.testing.expectEqual(@as(usize, 15), rows[0].ellipse_node);
                try std.testing.expectEqualDeep([3][2]i32{ .{ 35000, 3000 }, .{ 70000, 3000 }, .{ 35000, 6000 } }, rows[0].raw_points);
            }
        }
        if (case.supported) {
            const history = try History.create(a, session, .{});
            defer history.deinit();
            const target = try session.hwp5DrawingDeletionTarget(a, 0, 13);
            try std.testing.expectEqual(@as(usize, 2), target.owner.group_body_count);
            try std.testing.expect(try history.applyBatch(session, &.{.{ .delete_drawing = target }}));
            const after = try save(session);
            defer a.free(after);
            try @import("hwp5/chart/delete_verify.zig").verify(a, input, after, 0);
        } else {
            try std.testing.expectError(error.UnsupportedDrawingDeletionOwner, session.hwp5DrawingDeletionTarget(a, 0, 13));
        }
    }
}

test "H5 drawing deletion includes a plain or numbered root caption and preserves nested body mapping" {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/shapecontainer-2.hwp", a, .limited(8 * 1024 * 1024));
    defer a.free(input);
    var source = try @import("hwp5/text_source.zig").Source.open(a, input);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    const version = source.header.version();
    var tree = try @import("hwp5/edit/source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const root = tree.nodes[12].record.framing;
    const component = tree.nodes[13].record.framing;
    try std.testing.expectEqual(@as(u10, 71), root.tag);
    const payload = try a.dupe(u8, root.payload);
    defer a.free(payload);
    const flags = std.mem.readInt(u32, payload[4..8], .little);
    std.mem.writeInt(u32, payload[4..8], flags | (1 << 29), .little);
    const list = [_]u8{ 1, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0x38, 0x21, 0, 0, 0x52, 3, 0x74, 0x4f, 0, 0 };
    const number_token = [_]u8{ 18, 0, 'o', 'n', 't', 'a', 0, 0, 0, 0, 0, 0, 0, 0, 18, 0 };
    const number_record = [_]u8{ 'o', 'n', 't', 'a', 3, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0 };
    for (0..7) |scenario| {
        const numbered = scenario != 0;
        const paired = scenario >= 2;
        const reset = scenario >= 4;
        var section: std.ArrayList(u8) = .empty;
        defer section.deinit(a);
        try section.appendSlice(a, raw[0..root.offset]);
        const append = @import("hwp5/record_writer.zig").append;
        try append(a, &section, root.tag, root.level, payload, 1048576);
        try append(a, &section, 72, root.level + 1, &list, 1048576);
        for (tree.nodes[21..25]) |node| {
            const record = node.record.framing;
            if (numbered and record.tag == 66) {
                const paragraph = try a.dupe(u8, record.payload);
                defer a.free(paragraph);
                std.mem.writeInt(u32, paragraph[0..4], std.mem.readInt(u32, paragraph[0..4], .little) + 8, .little);
                std.mem.writeInt(u32, paragraph[4..8], 1 << 18, .little);
                try append(a, &section, 66, 2, paragraph, 1048576);
            } else if (numbered and record.tag == 67) {
                const text = try std.mem.concat(a, u8, &.{ &number_token, record.payload });
                defer a.free(text);
                try append(a, &section, 67, 3, text, 1048576);
            } else try append(a, &section, record.tag, record.level - 3, record.payload, 1048576);
        }
        if (numbered) try append(a, &section, 71, 3, &number_record, 1048576);
        try section.appendSlice(a, raw[component.offset..]);
        if (paired) {
            const header = try a.dupe(u8, tree.nodes[0].record.framing.payload);
            defer a.free(header);
            const Header = @import("hwp5/body/paragraph_header.zig").Header;
            Header.writeTextCounts(header, 9, 1, 0);
            std.mem.writeInt(u32, header[4..8], 1 << 11, .little);
            header[11] = 4;
            std.mem.writeInt(u32, header[18..22], 0x23456780, .little);
            const group = try a.dupe(u8, section.items[root.offset..]);
            defer a.free(group);
            if (reset) {
                const reset_text = [_]u8{ 'x', 0, 21, 0, 'o', 'n', 'w', 'n', 0, 0, 0, 0, 0, 0, 0, 0, 21, 0, 13, 0 };
                const reset_control = [_]u8{ 'o', 'n', 'w', 'n', 3, 0, 0, 0, 7, 0 };
                const reset_paragraph = try a.dupe(u8, header);
                defer a.free(reset_paragraph);
                Header.writeTextCounts(reset_paragraph, if (scenario == 6) 10 else 9, 1, 0);
                std.mem.writeInt(u32, reset_paragraph[4..8], 1 << 21, .little);
                reset_paragraph[11] = 0;
                std.mem.writeInt(u32, reset_paragraph[18..22], 0x23456782, .little);
                try append(a, &section, 66, 0, reset_paragraph, 1048576);
                try append(a, &section, 67, 1, reset_text[if (scenario == 6) 0 else 2..], 1048576);
                try append(a, &section, 68, 1, tree.nodes[2].record.framing.payload, 1048576);
                try append(a, &section, 71, 1, &reset_control, 1048576);
            }
            var it = @import("hwp5/record.zig").Iterator.init(group, .{});
            try append(a, &section, 66, 0, header, 1048576);
            const host_text = tree.nodes[1].record.framing.payload;
            try append(a, &section, 67, 1, host_text[32..], 1048576);
            try append(a, &section, 68, 1, tree.nodes[2].record.framing.payload, 1048576);
            while (try it.next()) |record| {
                const replacement = try a.dupe(u8, record.payload);
                defer a.free(replacement);
                if (record.offset == 0)
                    std.mem.writeInt(u32, replacement[36..40], 0x23456781, .little);
                if (record.tag == 71 and record.level == 3)
                    std.mem.writeInt(u16, replacement[8..10], switch (scenario) {
                        2 => 2,
                        3 => 3,
                        5 => 8,
                        else => 7,
                    }, .little);
                try append(a, &section, record.tag, record.level, replacement, 1048576);
            }
        }
        const encoded = try @import("compression/raw_deflate.zig").encodeStored(a, section.items, 1048576);
        defer a.free(encoded);
        const authored = try @import("cfb/stream_replace.zig").rebuildExact(a, &source.file, "/BodyText/Section0", encoded, .{});
        defer a.free(authored);
        const session = try edit.Session.open(a, authored);
        defer session.close();
        session.enableHistoryDelta();
        const history = try History.create(a, session, .{});
        defer history.deinit();
        const count = try session.paragraphCount(0);
        if (paired and scenario != 4) try std.testing.expectError(error.UnsupportedDrawingDeletionNumberDependency, session.hwp5DrawingDeletionTarget(a, 0, 19));
        if (scenario >= 5) {
            try std.testing.expectError(error.UnsupportedDrawingDeletionNumberDependency, session.hwp5DrawingDeletionTarget(a, 0, 53));
            continue;
        }
        if (scenario == 3) {
            try std.testing.expectError(error.UnsupportedDrawingDeletionNumberDependency, session.hwp5DrawingDeletionTarget(a, 0, 49));
            continue;
        }
        if (reset) {
            const last = try session.hwp5DrawingDeletionTarget(a, 0, 53);
            try std.testing.expectEqual(@as(?usize, 52), last.owner.caption_number);
            const before = try save(session);
            defer a.free(before);
            const restart = try session.pageControlSources(a, 0);
            defer a.free(restart);
            try std.testing.expectEqual(@as(usize, 1), restart.len);
            try std.testing.expect(try history.applyBatch(session, &.{.{ .delete_drawing = last }}));
            const retained_restart = try session.pageControlSources(a, 0);
            defer a.free(retained_restart);
            try std.testing.expectEqualDeep(restart, retained_restart);
            const retained_number = try session.automaticNumberSources(a, 0);
            defer a.free(retained_number);
            try std.testing.expectEqual(@as(usize, 1), retained_number.len);
            try std.testing.expectEqual(@as(usize, 18), retained_number[0].control_node);
            try std.testing.expectEqual(@as(u16, 1), retained_number[0].number);
            try std.testing.expect(try history.undo(session));
            const restored = try save(session);
            defer a.free(restored);
            try std.testing.expectEqualSlices(u8, before, restored);
        }
        const second = paired and !reset;
        const target = try session.hwp5DrawingDeletionTarget(a, 0, if (second) 49 else if (numbered) 19 else 18);
        try std.testing.expectEqual(if (second) @as(?usize, 48) else if (numbered) @as(?usize, 18) else null, target.owner.caption_number);
        try std.testing.expectEqual(@as(?usize, if (second) 43 else 13), target.owner.caption_list);
        try std.testing.expectEqual(@as(usize, 1), target.owner.caption_body_count);
        try std.testing.expectEqual(@as(usize, 2), target.owner.group_body_count);
        try std.testing.expect(try history.applyBatch(session, &.{.{ .delete_drawing = target }}));
        try std.testing.expectEqual(count - 3, try session.paragraphCount(0));
        if (paired) {
            const remaining = try session.automaticNumberSources(a, 0);
            defer a.free(remaining);
            try std.testing.expectEqual(@as(usize, 1), remaining.len);
            try std.testing.expectEqual(@as(u16, if (reset) 7 else 1), remaining[0].number);
            try std.testing.expectEqual(@as(usize, if (reset) 24 else 18), remaining[0].control_node);
        }
        try std.testing.expect(try history.undo(session));
        try std.testing.expectEqual(count, try session.paragraphCount(0));
    }
}

test "H5 drawing deletion of a direct rectangle leaves the group anchor and bodies" {
    const s = try open("shapecontainer-2");
    defer s.close();
    const history = try History.create(a, s, .{});
    defer history.deinit();
    const before = try save(s);
    defer a.free(before);
    const paragraphs = try s.paragraphCount(0);
    const target = try s.hwp5DrawingDeletionTarget(a, 0, 14);
    try std.testing.expectEqual(@as(?usize, 15), target.grouped_leaf);
    try std.testing.expect(try history.applyBatch(s, &.{.{ .delete_drawing = target }}));
    const after = try save(s);
    defer a.free(after);
    try @import("hwp5/chart/delete_verify.zig").verify(a, before, after, 0);
    var original = try @import("hwp5/text_source.zig").Source.open(a, before);
    defer original.deinit();
    const raw = try original.decodeSection(a, 0);
    defer a.free(raw);
    var edited = try @import("hwp5/text_source.zig").Source.open(a, after);
    defer edited.deinit();
    const actual = try edited.decodeSection(a, 0);
    defer a.free(actual);
    const expected = try std.mem.concat(a, u8, &.{ raw[0..417], &.{ 0x4c, 0x08, 0x20, 0x0d }, raw[421..617], &.{ 2, 0 }, raw[623..635], raw[1020..] });
    defer a.free(expected);
    try std.testing.expectEqualSlices(u8, expected, actual);
    const fresh = try edit.Session.open(a, after);
    defer fresh.close();
    fresh.enableHistoryDelta();
    try std.testing.expectEqual(paragraphs, try fresh.paragraphCount(0));
    const root = try fresh.hwp5DrawingDeletionTarget(a, 0, 13);
    try std.testing.expectEqual(target.current_unit, root.current_unit);
    try std.testing.expectEqual(@as(usize, 2), root.owner.group_body_count);
    try std.testing.expect(try history.undo(s));
    const restored = try save(s);
    defer a.free(restored);
    try std.testing.expectEqualSlices(u8, before, restored);
}

test "H5 drawing deletion of a nested textbox preserves the group and its sibling" {
    const s = try open("shapecontainer-2");
    defer s.close();
    const history = try History.create(a, s, .{});
    defer history.deinit();
    const before = try save(s);
    defer a.free(before);
    const paragraphs = try s.paragraphCount(0);
    const target = try s.hwp5DrawingDeletionTarget(a, 0, 19);
    try std.testing.expectEqual(@as(?usize, 21), target.owner.body);
    try std.testing.expect(try history.applyBatch(s, &.{.{ .delete_drawing = target }}));
    const after = try save(s);
    defer a.free(after);
    try @import("hwp5/chart/delete_verify.zig").verify(a, before, after, 0);
    var original = try @import("hwp5/text_source.zig").Source.open(a, before);
    defer original.deinit();
    const raw = try original.decodeSection(a, 0);
    defer a.free(raw);
    var edited = try @import("hwp5/text_source.zig").Source.open(a, after);
    defer edited.deinit();
    const actual = try edited.decodeSection(a, 0);
    defer a.free(actual);
    var header: [4]u8 = raw[1407..1411].*;
    const framing = std.mem.readInt(u32, &header, .little);
    std.mem.writeInt(u32, &header, framing - (4 << 20), .little);
    const expected = try std.mem.concat(a, u8, &.{ raw[0..1407], &header, raw[1411..1699], &.{ 1, 0 }, raw[1705..1713], raw[2306..] });
    defer a.free(expected);
    try std.testing.expectEqualSlices(u8, expected, actual);
    const fresh = try edit.Session.open(a, after);
    defer fresh.close();
    fresh.enableHistoryDelta();
    try std.testing.expectEqual(paragraphs - 1, try fresh.paragraphCount(0));
    const root = try fresh.hwp5DrawingDeletionTarget(a, 0, 13);
    try std.testing.expectEqual(target.current_unit, root.current_unit);
    try std.testing.expectEqual(@as(usize, 1), root.owner.group_body_count);
    try std.testing.expectError(error.UnsupportedDrawingDeletionOwner, fresh.hwp5DrawingDeletionTarget(a, 0, 19));
    try std.testing.expect(try history.undo(s));
    const restored = try save(s);
    defer a.free(restored);
    try std.testing.expectEqualSlices(u8, before, restored);
}
