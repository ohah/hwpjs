//! A flattened native $col remains an unknown_object anchor. Only a matching
//! zero-area rectangle, scale matrix and four core points describe a path.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const xml = @import("document_xml.zig");
const A = std.mem.Allocator;
const Str = []const u8;
const eq = std.mem.eql;
pub const Path = [2][2]u32;

fn attribute(a: A, tree: *const Tree, node: usize, name: Str) !Str {
    const raw = try tree.attributeValue(a, node, "", name) orelse return error.NotFlat;
    const s = raw.borrowedNormalizedUtf8() orelse return error.NotFlat;
    if (s.len > 64) return error.NotFlat;
    return s;
}

fn number(a: A, tree: *const Tree, node: usize, key: Str) !u32 {
    return @import("xml_values.zig").unsigned32(try attribute(a, tree, node, key)) catch error.NotFlat;
}

fn expect(a: A, tree: *const Tree, node: usize, keys: []const Str, values: []const Str) !void {
    for (keys, values) |key, wanted| if (!eq(u8, try attribute(a, tree, node, key), wanted)) return error.NotFlat;
}

fn children(tree: *const Tree, node: usize, comptime names: []const Str, core: bool) ![names.len]usize {
    var result: [names.len]usize = undefined;
    var next = tree.elements[node].first_child;
    for (names, &result) |local, *out| {
        const n = next orelse return error.NotFlat;
        const e = tree.elements[n];
        const ns = if (core or std.mem.startsWith(u8, local, "pt")) xml.core_uri else xml.paragraph_uri;
        if (!e.is(ns, local) or (e.first_child != null and !eq(u8, local, "renderingInfo"))) return error.NotFlat;
        out.* = n;
        next = e.next_sibling;
    }
    if (next != null) return error.NotFlat;
    return result;
}

fn inspect(a: A, tree: *const Tree, node: usize) !Path {
    try expect(a, tree, node, &.{ "nativectrlid", "href", "groupLevel" }, &.{ "610496364", "", "0" });
    const fields = try children(tree, node, &.{ "offset", "orgSz", "curSz", "flip", "rotationInfo", "renderingInfo", "lineShape", "shadow", "pt0", "pt1", "pt2", "pt3", "sz", "pos", "outMargin" }, false);
    try expect(a, tree, fields[0], &.{ "x", "y" }, &.{ "0", "0" });
    try expect(a, tree, fields[1], &.{ "width", "height" }, &.{ "100", "100" });
    try expect(a, tree, fields[3], &.{ "horizontal", "vertical" }, &.{ "0", "0" });
    try expect(a, tree, fields[4], &.{"angle"}, &.{"0"});
    try expect(a, tree, fields[6], &.{ "headStyle", "tailStyle" }, &.{ "NORMAL", "ARROW" });
    try expect(a, tree, fields[7], &.{"type"}, &.{"NONE"});
    try expect(a, tree, fields[12], &.{ "widthRelTo", "heightRelTo" }, &.{ "ABSOLUTE", "ABSOLUTE" });
    const m = try children(tree, fields[5], &.{ "transMatrix", "scaMatrix", "rotMatrix" }, true);
    for (m) |matrix| try expect(a, tree, matrix, &.{ "e2", "e3", "e4", "e6" }, &.{ "0", "0", "0", "0" });
    for ([_]usize{ m[0], m[2] }) |matrix| try expect(a, tree, matrix, &.{ "e1", "e5" }, &.{ "1", "1" });
    var end: [2]u32 = undefined;
    for ([_]Str{ "width", "height" }, [_]Str{ "e1", "e5" }, [_]Str{ "x", "y" }, 0..) |dim, key, axis, i| {
        const len = try number(a, tree, fields[12], dim);
        if (try number(a, tree, fields[2], dim) != len) return error.NotFlat;
        const scale = std.fmt.parseFloat(f64, try attribute(a, tree, m[1], key)) catch return error.NotFlat;
        if (!std.math.isFinite(scale) or @abs(scale - @as(f64, @floatFromInt(len)) / 100) > 0.00001) return error.NotFlat;
        const extent = @as(u64, len) * len / 100;
        if (extent > 0x7fffffff) return error.NotFlat;
        for (fields[8..12], 0..) |pt, j| {
            const far = if (i == 0) j == 1 or j == 2 else j >= 2;
            if (try number(a, tree, pt, axis) != if (far) extent else 0) return error.NotFlat;
        }
        end[i] = len;
    }
    if ((end[0] == 0) == (end[1] == 0)) return error.NotFlat;
    return .{ .{ 0, 0 }, end };
}
pub fn read(a: A, tree: *const Tree, node: usize) !?Path {
    if (@import("run_anchor.zig").kind(tree, node) != .unknown_object) return null;
    return inspect(a, tree, node) catch |err| switch (err) {
        error.NotFlat => null,
        else => return err,
    };
}

test "flattened connector remains a protected unknown object and requires matching core points" {
    const t = std.testing;
    const a = t.allocator;
    const prefix = "<p:p xmlns:c='http://www.hancom.co.kr/hwpml/2011/core'><p:run><p:t>abc</p:t><p:unknownObj nativectrlid='610496364' href='' groupLevel='0'><p:offset x='0' y='0'/><p:orgSz width='100' height='100'/><p:curSz width='500' height='0'/><p:flip horizontal='0' vertical='0'/><p:rotationInfo angle='0'/><p:renderingInfo><c:transMatrix e1='1' e2='0' e3='0' e4='0' e5='1' e6='0'/><c:scaMatrix e1='5' e2='0' e3='0' e4='0' e5='0' e6='0'/><c:rotMatrix e1='1' e2='0' e3='0' e4='0' e5='1' e6='0'/></p:renderingInfo><p:lineShape headStyle='NORMAL' tailStyle='ARROW'/><p:shadow type='NONE'/><c:pt0 x='0' y='0'/><c:pt1 x='2500' y='0'/>";
    const suffix = "<c:pt3 x='0' y='0'/><p:sz width='500' height='0' widthRelTo='ABSOLUTE' heightRelTo='ABSOLUTE'/><p:pos/><p:outMargin/></p:unknownObj></p:run></p:p>";
    const input = try @import("test_formula_fixture.zig").zipWithParagraphs(a, prefix ++ "<c:pt2 x='2500' y='0'/>" ++ suffix ++ prefix ++ "<c:pt2 x='2501' y='0'/>" ++ suffix ++ prefix ++ "<p:pt2 x='2500' y='0'/>" ++ suffix);
    defer a.free(input);
    var session = try @import("editor_session.zig").open(a, input, .{});
    defer session.deinit();
    const tree = &session.sections[0].tree;
    const source = @import("connector_geometry_source.zig");
    const nodes = try source.nodes(a, tree, 1);
    defer a.free(nodes);
    try t.expectEqual(@as(usize, 1), nodes.len);
    const node = nodes[0];
    try t.expect(@import("run_anchor.zig").kind(tree, node) == .unknown_object);
    try t.expectEqualDeep(Path{ .{ 0, 0 }, .{ 500, 0 } }, (try read(a, tree, node)).?);
    const owner = try @import("connector_owner_snapshot.zig").read(a, &session, 0, node);
    try t.expectEqual(@as(usize, 3), owner.anchor_unit);
    const geometry = try source.encode(a, tree, node);
    defer a.free(geometry);
    try t.expect(std.mem.indexOf(u8, geometry, "\"controls\":[]") != null);
    const rendering = try source.encodeRendering(a, tree, node);
    defer a.free(rendering);
    try t.expect(std.mem.indexOf(u8, rendering, "\"endpoints\":[[0,0],[500,0]]") != null);
    const output = try session.save();
    defer a.free(output);
    try t.expectEqualSlices(u8, input, output);
}
