//! Native tests: authored, not executed until Main assigns a Native slot.
const std = @import("std");
const t = @import("../model/object_geometry.zig");
const editor = @import("editor_session.zig");
const owners = @import("object_geometry_owner.zig");
const History = @import("editor_history.zig").History;
const a = std.testing.allocator;
fn input() ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/chart-data-edit.hwpx", a, .limited(8_000_000));
}
fn chart(s: *const editor.Session, revision: u64) !t.Observation {
    const nodes = try @import("chart_current_snapshot.zig").nodes(a, s, 0);
    defer a.free(nodes);
    if (nodes.len != 1) return error.ExpectedSingleAuthoredChart;
    return owners.observe(a, s, .{ .kind = .chart, .section = 0, .node = @intCast(nodes[0]) }, revision, .{ .session = "native-test", .serial = "0" });
}
fn request(value: t.Observation, patch: t.Patch) t.Request {
    return .{ .selector = value.selector, .owner = value.owner, .expected = value.frame, .historyRevision = value.historyRevision, .binding = value.binding, .patch = patch };
}
test "object geometry HX chart geometry commits both Native branches once with undo redo saved reopen" {
    const bytes = try input();
    defer a.free(bytes);
    var s = try editor.open(a, bytes, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var before = try chart(&s, h.revision());
    defer before.deinit(a);
    const saved_before = try s.save();
    defer a.free(saved_before);
    const r = request(before, .{ .width = 20000, .height = 12000, .horizontalOffset = -500, .verticalOffset = 300, .treatAsCharacter = false });
    try std.testing.expect(try h.apply(&s, .{ .kind = .object_geometry, .object_geometry = &r, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }));
    try std.testing.expectEqual(@as(u32, 1), h.revision());
    var after = try chart(&s, h.revision());
    defer after.deinit(a);
    try std.testing.expectEqualDeep(try t.after(before.frame, r.patch), after.frame);
    const saved_after = try s.save();
    defer a.free(saved_after);
    var reopened = try editor.open(a, saved_after, .{});
    defer reopened.deinit();
    var restored = try chart(&reopened, 0);
    defer restored.deinit(a);
    try std.testing.expectEqualDeep(after.frame, restored.frame);
    try std.testing.expect(try h.undo(&s));
    const undo = try s.save();
    defer a.free(undo);
    try std.testing.expectEqualSlices(u8, saved_before, undo);
    try std.testing.expect(try h.redo(&s));
    const redo = try s.save();
    defer a.free(redo);
    try std.testing.expectEqualSlices(u8, saved_after, redo);
}
test "object geometry HX geometry stale owner source digest and readonly source never publish partial changes" {
    const bytes = try input();
    defer a.free(bytes);
    var s = try editor.open(a, bytes, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var before = try chart(&s, h.revision());
    defer before.deinit(a);
    var r = request(before, .{ .width = 20000 });
    r.owner.sourceSha256[0] ^= 1;
    const saved = try s.save();
    defer a.free(saved);
    try std.testing.expectError(error.StaleObjectGeometryOwner, h.apply(&s, .{ .kind = .object_geometry, .object_geometry = &r, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }));
    const unchanged = try s.save();
    defer a.free(unchanged);
    try std.testing.expectEqualSlices(u8, saved, unchanged);
    try std.testing.expectEqual(@as(u32, 0), h.revision());
}
fn textbox(s: *const editor.Session, revision: u64) !t.Observation {
    const tree = &s.sections[0].tree;
    for (tree.elements, 0..) |element, node| {
        if (!element.is(@import("document_xml.zig").paragraph_uri, "rect")) continue;
        return owners.observe(a, s, .{ .kind = .drawing, .section = 0, .node = @intCast(node) }, revision, .{ .session = "native-test", .serial = "0" });
    }
    return error.MissingTextbox;
}
test "object geometry HX textbox Native geometry updates true local axes and survives history and reopen" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/textbox.hwpx", a, .limited(8_000_000));
    defer a.free(bytes);
    var s = try editor.open(a, bytes, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var before = try textbox(&s, h.revision());
    defer before.deinit(a);
    const saved_before = try s.save();
    defer a.free(saved_before);
    const r = request(before, .{ .width = 20000, .height = 12000, .horizontalOffset = -500, .treatAsCharacter = false });
    try std.testing.expect(try h.apply(&s, .{ .kind = .object_geometry, .object_geometry = &r, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }));
    var after = try textbox(&s, h.revision());
    defer after.deinit(a);
    try std.testing.expectEqualDeep(try t.after(before.frame, r.patch), after.frame);
    const source = try @import("rectangle_rendering_source.zig").read(a, &s.sections[0].tree, after.selector.node);
    const points = source.rendering_corners orelse return error.MissingObjectGeometryPoint;
    try std.testing.expectApproxEqAbs(@as(f64, 20000), std.math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]), 0.01);
    try std.testing.expectApproxEqAbs(@as(f64, 12000), std.math.hypot(points[3][0] - points[0][0], points[3][1] - points[0][1]), 0.01);
    const saved_after = try s.save();
    defer a.free(saved_after);
    var reopened = try editor.open(a, saved_after, .{});
    defer reopened.deinit();
    var restored = try textbox(&reopened, 0);
    defer restored.deinit(a);
    try std.testing.expectEqualDeep(after.frame, restored.frame);
    try std.testing.expect(try h.undo(&s));
    const undo = try s.save();
    defer a.free(undo);
    try std.testing.expectEqualSlices(u8, saved_before, undo);
    try std.testing.expect(try h.redo(&s));
    const redo = try s.save();
    defer a.free(redo);
    try std.testing.expectEqualSlices(u8, saved_after, redo);
}
test "object geometry HX geometry source writer allocation failures never mutate either branch" {
    const bytes = try input();
    defer a.free(bytes);
    var s = try editor.open(a, bytes, .{});
    defer s.deinit();
    var before = try chart(&s, 0);
    defer before.deinit(a);
    const tree = &s.sections[0].tree;
    const hash_before = before.owner.sourceSha256;
    try std.testing.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator, source: *const @import("xml_part_tree.zig").Tree, value: t.Observation) !void {
            const after = try @import("object_geometry_write.zig").writeTree(allocator, source, value.selector, value.frame, try t.after(value.frame, .{ .width = 20000, .height = 12000, .horizontalOffset = -300 }), 8_000_000);
            defer allocator.free(after);
        }
    }.run, .{ tree, before });
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(tree.source, &digest, .{});
    try std.testing.expectEqualDeep(hash_before, digest);
}

fn replaceSection(bytes: []const u8, entry_index: usize, xml: []const u8) ![]u8 {
    return @import("../zip/replace_writer.zig").write(a, bytes, &.{.{ .entry_index = entry_index, .bytes = xml }}, .{});
}

fn scalarInput() ![]u8 {
    const override = std.testing.environ.getAlloc(a, "HWPJS_SCALAR_CHART_FIXTURE") catch |err| switch (err) {
        error.EnvironmentVariableMissing => null,
        else => return err,
    };
    if (override) |path| {
        defer a.free(path);
        return std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(8_000_000));
    }
    const bytes = try input();
    defer a.free(bytes);
    var s = try editor.open(a, bytes, .{});
    defer s.deinit();
    var target = try chart(&s, 0);
    defer target.deinit(a);
    const tree = &s.sections[0].tree;
    const pair = try @import("chart_pair_target.zig").objects(tree, target.selector.node);
    const element = tree.elements[pair.chart];
    const component = tree.elements[element.first_child orelse return error.ExpectedFullChartHost];
    var missing: usize = 0;
    var duplicate: usize = 0;
    const size = @import("table_xml_fields.zig").uniqueChild(tree, pair.chart, "sz", &missing, &duplicate) orelse
        return error.ExpectedFullChartHost;
    const sz = tree.elements[size].start_tag.start;
    if (duplicate != 0 or sz <= component.start_tag.start) return error.ExpectedFullChartHost;
    const xml = try std.mem.concat(a, u8, &.{ tree.source[0..component.start_tag.start], tree.source[sz..] });
    defer a.free(xml);
    return replaceSection(bytes, s.sections[0].entry_index, xml);
}

test "object geometry HX scalar chart edits both branches and preserves non-section ZIP records" {
    const bytes = try scalarInput();
    defer a.free(bytes);
    var s = try editor.open(a, bytes, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var before = try chart(&s, h.revision());
    defer before.deinit(a);
    try std.testing.expect(before.editable.size);
    const saved_before = try s.save();
    defer a.free(saved_before);
    const r = request(before, .{ .width = 18887, .height = 12345, .horizontalOffset = -500, .verticalOffset = 300, .treatAsCharacter = false });
    try std.testing.expect(try h.apply(&s, .{ .kind = .object_geometry, .object_geometry = &r, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }));
    try std.testing.expectEqual(@as(u32, 1), h.revision());
    const saved_after = try s.save();
    defer a.free(saved_after);
    if (try @import("../testing/evidence_output.zig").Sink.fromEnviron(a, std.testing.io, std.testing.environ, "HWPJS_SCALAR_CHART_OUTPUT")) |value| {
        var sink = value;
        defer sink.deinit();
        try sink.writeFile("resized-right-combo.hwpx", saved_after);
    }
    var reopened = try editor.open(a, saved_after, .{});
    defer reopened.deinit();
    var observed = try chart(&reopened, 0);
    defer observed.deinit(a);
    try std.testing.expect(observed.editable.size);
    try std.testing.expectEqualDeep(try t.after(before.frame, r.patch), observed.frame);
    const tree = &reopened.sections[0].tree;
    const pair = try @import("chart_pair_target.zig").objects(tree, observed.selector.node);
    var children: usize = 0;
    var child = tree.elements[pair.chart].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling) children += 1;
    try std.testing.expectEqual(@as(usize, 3), children);
    const zip = @import("../zip/archive.zig");
    var original = try zip.open(a, saved_before, .{});
    defer original.deinit();
    var updated = try zip.open(a, saved_after, .{});
    defer updated.deinit();
    try std.testing.expectEqual(original.entries.len, updated.entries.len);
    for (original.entries, updated.entries, 0..) |left, right, index| {
        try std.testing.expectEqualStrings(left.name, right.name);
        if (index != reopened.sections[0].entry_index) {
            try std.testing.expectEqual(left.method, right.method);
            try std.testing.expectEqualSlices(u8, left.compressed, right.compressed);
        }
    }
    try std.testing.expect(try h.undo(&s));
    const undo = try s.save();
    defer a.free(undo);
    try std.testing.expectEqualSlices(u8, saved_before, undo);
    try std.testing.expect(try h.redo(&s));
    const redo = try s.save();
    defer a.free(redo);
    try std.testing.expectEqualSlices(u8, saved_after, redo);
}

test "object geometry HX scalar chart refuses partial transform, fallback skew and both locks" {
    const bytes = try scalarInput();
    defer a.free(bytes);
    var s = try editor.open(a, bytes, .{});
    defer s.deinit();
    var target = try chart(&s, 0);
    defer target.deinit(a);
    const tree = &s.sections[0].tree;
    const pair = try @import("chart_pair_target.zig").objects(tree, target.selector.node);
    const nodes = [_]usize{ pair.chart, pair.ole, pair.chart, pair.ole };
    for (nodes, 0..) |node, index| {
        const first = tree.elements[node].start_tag.start;
        const end = tree.elements[node].end;
        const raw = tree.source[first..end];
        const mutated = switch (index) {
            0 => blk: {
                const at = tree.elements[node].start_tag.end - first;
                break :blk try std.mem.concat(a, u8, &.{ raw[0..at], "<hp:flip horizontal=\"0\" vertical=\"0\"/>", raw[at..] });
            },
            1 => try std.mem.replaceOwned(u8, a, raw, "e2=\"0\"", "e2=\"1\""),
            else => try std.mem.replaceOwned(u8, a, raw, "lock=\"0\"", "lock=\"1\""),
        };
        defer a.free(mutated);
        try std.testing.expect(!std.mem.eql(u8, raw, mutated));
        const xml = try std.mem.concat(a, u8, &.{ tree.source[0..first], mutated, tree.source[end..] });
        defer a.free(xml);
        const fixture = try replaceSection(bytes, s.sections[0].entry_index, xml);
        defer a.free(fixture);
        var protected = try editor.open(a, fixture, .{});
        defer protected.deinit();
        var observed = try chart(&protected, 0);
        defer observed.deinit(a);
        try std.testing.expect(!observed.editable.size and !observed.editable.position);
        try std.testing.expectEqualStrings(
            if (index < 2) "UnsupportedObjectGeometryTransform" else "ObjectGeometryReadOnly",
            observed.reason orelse return error.ExpectedChartProtection,
        );
    }
}

test "object geometry HX bare rectangle reuses scoped resize and move through managed history" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/shaperect.hwpx", a, .limited(8_000_000));
    defer a.free(bytes);
    var s = try editor.open(a, bytes, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    const selector: t.Selector = .{ .kind = .drawing, .section = 0, .node = 31 };
    const binding: t.Binding = .{ .session = "native-test", .serial = "0" };
    var before = try owners.observe(a, &s, selector, h.revision(), binding);
    defer before.deinit(a);
    try std.testing.expect(before.editable.size and before.editable.position and before.editable.inlinePlacement == false);
    const inline_change = request(before, .{ .treatAsCharacter = true });
    try std.testing.expectError(error.ObjectGeometryReadOnly, owners.validate(a, &s, inline_change));
    const r = request(before, .{ .width = 12000, .height = 8400, .horizontalOffset = 12054, .verticalOffset = 11968 });
    try std.testing.expect(try h.apply(&s, .{ .kind = .object_geometry, .object_geometry = &r, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }));
    try std.testing.expectEqual(@as(u32, 1), h.revision());
    const edited = try s.save();
    defer a.free(edited);
    var reopened = try editor.open(a, edited, .{});
    defer reopened.deinit();
    var after = try owners.observe(a, &reopened, selector, 0, binding);
    defer after.deinit(a);
    try std.testing.expectEqualDeep(try t.after(before.frame, r.patch), after.frame);
    try std.testing.expect(after.editable.size and after.editable.position and after.editable.inlinePlacement == false);
    try std.testing.expect(try h.undo(&s));
    const undo = try s.save();
    defer a.free(undo);
    try std.testing.expectEqualSlices(u8, bytes, undo);
    try std.testing.expect(try h.redo(&s));
    const redo = try s.save();
    defer a.free(redo);
    try std.testing.expectEqualSlices(u8, edited, redo);
}

fn strokeFixture(rect: []const u8, polygon: bool) ![]u8 {
    var session = try editor.open(a, rect, .{});
    defer session.deinit();
    const tree = &session.sections[0].tree;
    const node = tree.elements[31];
    const raw = tree.sourceOf(31);
    const name = try std.mem.replaceOwned(u8, a, raw, "hp:rect", if (polygon) "hp:polygon" else "hp:ellipse");
    defer a.free(name);
    const attributes = if (polygon)
        try std.mem.replaceOwned(u8, a, name, "IN_FRONT_OF_TEXT", "BEHIND_TEXT")
    else
        try std.mem.replaceOwned(u8, a, name, "<hp:ellipse ", "<hp:ellipse hasArcPr='0' arcType='NORMAL' intervalDirty='0' ");
    defer a.free(attributes);
    const start = std.mem.indexOf(u8, attributes, "<hc:pt0") orelse return error.ExpectedFixtureShape;
    const end = std.mem.indexOf(u8, attributes, "<hp:sz") orelse return error.ExpectedFixtureShape;
    const points = if (polygon)
        "<hc:pt x='0' y='0'/><hc:pt x='11865' y='0'/><hc:pt x='5932' y='8214'/><hc:pt x='0' y='0'/>"
    else
        "<hc:center x='5932' y='4107'/><hc:ax1 x='5932' y='0'/><hc:ax2 x='11865' y='4107'/>";
    const xml = try std.mem.concat(a, u8, &.{
        tree.source[0..node.start_tag.start], attributes[0..start],
        points,                               attributes[end..],
        tree.source[node.end..],
    });
    defer a.free(xml);
    return replaceSection(rect, session.sections[0].entry_index, xml);
}

test "object geometry HX stroke geometry changes sparse size and offsets with exact history" {
    const line = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/shapeline.hwpx", a, .limited(8_000_000));
    defer a.free(line);
    const rect = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/shaperect.hwpx", a, .limited(8_000_000));
    defer a.free(rect);
    const ellipse = try strokeFixture(rect, false);
    defer a.free(ellipse);
    const polygon = try strokeFixture(rect, true);
    defer a.free(polygon);
    for ([_][]const u8{ line, line, ellipse, polygon }, [_]u32{ 31, 48, 31, 31 }) |bytes, node| {
        var session = try editor.open(a, bytes, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try History.initV2(&session, .{});
        defer history.deinit();
        const selector: t.Selector = .{ .kind = .drawing, .section = 0, .node = node };
        var before = try owners.observe(a, &session, selector, history.revision(), .{ .session = "native-test", .serial = "0" });
        defer before.deinit(a);
        try std.testing.expect(before.editable.size and before.editable.position and before.editable.inlinePlacement == false);
        const r = request(before, .{ .width = before.frame.width + 123, .horizontalOffset = before.frame.horizontalOffset - 321 });
        try std.testing.expect(try history.apply(&session, .{ .kind = .object_geometry, .object_geometry = &r, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }));
        try std.testing.expectEqual(@as(u32, 1), history.revision());
        const edited = try session.save();
        defer a.free(edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        var expected = r;
        expected.patch = .{};
        expected.expected = try t.after(before.frame, r.patch);
        const rebound = try @import("object_geometry_write.zig").rebindSaved(a, &reopened, expected);
        var original = try editor.open(a, bytes, .{});
        defer original.deinit();
        const stroke = @import("object_stroke_geometry.zig");
        const source = &original.sections[0].tree;
        const family = stroke.kind(source, node).?;
        const old_projection = try stroke.projection(a, source, node, family, before.frame);
        const new_projection = try stroke.projection(a, &reopened.sections[0].tree, rebound.node, family, expected.expected);
        if (family == .polygon) {
            const geometry = @import("polygon_geometry_values.zig");
            const before_points = try geometry.read(a, source, node, 4);
            defer a.free(before_points);
            const after_points = try geometry.read(a, &reopened.sections[0].tree, rebound.node, 4);
            defer a.free(after_points);
            try std.testing.expectEqualDeep(before_points, after_points);
        }
        try std.testing.expectEqual(old_projection.scale[4], new_projection.scale[4]);
        try std.testing.expectEqual(old_projection.translation[5], new_projection.translation[5]);
        try std.testing.expect(try history.undo(&session));
        const undo = try session.save();
        defer a.free(undo);
        try std.testing.expectEqualSlices(u8, bytes, undo);
        try std.testing.expect(try history.redo(&session));
        const redo = try session.save();
        defer a.free(redo);
        try std.testing.expectEqualSlices(u8, edited, redo);
    }
}
test "object geometry HX picture moves after a pending resize and keeps its size" {
    for ([_]bool{ false, true }) |resized| {
        const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/anchored-picture.hwpx", a, .limited(8_000_000));
        defer a.free(bytes);
        var s = try editor.open(a, bytes, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        const Picture = struct {
            fn node(session: *const editor.Session) !u32 {
                for (session.sections[0].tree.elements, 0..) |element, index| if (element.is(@import("document_xml.zig").paragraph_uri, "pic")) return @intCast(index);
                return error.MissingPicture;
            }
            fn observe(session: *const editor.Session, revision: u64) !t.Observation {
                return owners.observe(a, session, .{ .kind = .picture, .section = 0, .node = try node(session) }, revision, .{ .session = "native-test", .serial = "0" });
            }
        };
        if (resized) try std.testing.expect(try h.apply(&s, .{ .kind = .picture_resize, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .picture_node = try Picture.node(&s), .picture_size = .{ 10000, 6000 } }));
        var before = try Picture.observe(&s, h.revision());
        defer before.deinit(a);
        if (resized) try std.testing.expectEqualDeep([2]u32{ 10000, 6000 }, [2]u32{ before.frame.width, before.frame.height });
        try std.testing.expectEqualDeep(t.Editable{ .size = false, .position = true, .inlinePlacement = false }, before.editable);
        const saved_before = try s.save();
        defer a.free(saved_before);
        const sized = request(before, .{ .width = 20000 });
        try std.testing.expectError(error.ObjectGeometryReadOnly, h.apply(&s, .{ .kind = .object_geometry, .object_geometry = &sized, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }));
        const moved = request(before, .{ .horizontalOffset = before.frame.horizontalOffset + 1500, .verticalOffset = -700 });
        try std.testing.expect(try h.apply(&s, .{ .kind = .object_geometry, .object_geometry = &moved, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }));
        var after = try Picture.observe(&s, h.revision());
        defer after.deinit(a);
        try std.testing.expectEqualDeep(try t.after(before.frame, moved.patch), after.frame);
        const saved_after = try s.save();
        defer a.free(saved_after);
        var reopened = try editor.open(a, saved_after, .{});
        defer reopened.deinit();
        var restored = try Picture.observe(&reopened, 0);
        defer restored.deinit(a);
        try std.testing.expectEqualDeep(after.frame, restored.frame);
        try std.testing.expect(try h.undo(&s));
        const undone = try s.save();
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, saved_before, undone);
        try std.testing.expect(try h.redo(&s));
        const redone = try s.save();
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, saved_after, redone);
    }
}
