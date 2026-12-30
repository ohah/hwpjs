//! Resolve display distances only. Raw paragraph resources and edits keep their stored values.
const std = @import("std");
const xml = @import("document_xml.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const targets = @import("paragraph_format_write_targets.zig");
const fields = @import("table_xml_fields.zig");
const Shape = @import("paragraph_display_owned.zig").Shape;
const names = @import("paragraph_display_shape.zig").margin_names;
const Distances = [5]i32;
pub const Version = enum { raw, xml12, xml14, xml15 };

pub fn version(a: std.mem.Allocator, document: *const @import("package.zig").Document) !Version {
    var producer = @import("source_version_metadata.zig").readDocument(a, document, .{ .max_xml_bytes = 1024 * 1024, .max_attribute_bytes = 4096 }) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return .raw,
    };
    defer producer.deinit(a);
    const source = producer.sourceVersion orelse return .raw;
    const code = source.xml_version orelse return .raw;
    if (std.mem.eql(u8, code, "1.2")) return .xml12;
    if (std.mem.eql(u8, code, "1.4")) return .xml14;
    if (std.mem.eql(u8, code, "1.5")) return .xml15;
    return .raw;
}

fn matches(a: std.mem.Allocator, t: *const Tree, node: usize, attr: []const u8, want: []const u8) !bool {
    const raw = (try t.attributeValue(a, node, "", attr)) orelse return false;
    if (raw.borrowedNormalizedUtf8()) |bytes| return std.mem.eql(u8, bytes, want);
    const bytes = try raw.toUtf8(a, 4096);
    defer a.free(bytes);
    return std.mem.eql(u8, bytes, want);
}

fn read(a: std.mem.Allocator, t: *const Tree, node: usize, namespace: []const u8) !?Distances {
    var values: Distances = undefined;
    var found: [5]bool = @splat(false);
    var child = t.elements[node].first_child;
    while (child) |item| : (child = t.elements[item].next_sibling) {
        for (names, 0..) |name, index| {
            if (!t.elements[item].is(namespace, name)) continue;
            if (found[index] or !try matches(a, t, item, "unit", "HWPUNIT")) return null;
            const raw = (try t.attributeValue(a, item, "", "value")) orelse return null;
            values[index] = std.math.cast(i32, try fields.margin(a, raw, 4096)) orelse return null;
            found[index] = true;
            break;
        } else return null;
    }
    if (std.mem.indexOfScalar(bool, &found, false) != null) return null;
    return values;
}

fn distances(a: std.mem.Allocator, t: *const Tree, p: usize, v: Version) !?Distances {
    if (v == .raw) return null;
    const margins = try targets.find(a, t, p, "margin");
    const lines = try targets.find(a, t, p, "lineSpacing");
    // Some XML 1.2 headers store all five distances directly in the head
    // namespace. Those values are already in the binary paragraph's units.
    const direct_head = v == .xml12 and margins.len == 1;
    const direct = v == .xml14 or direct_head;
    if (margins.len != (if (direct) @as(usize, 1) else 2) or margins.len != lines.len) return null;
    if (direct) {
        var child = t.elements[p].first_child;
        while (child) |item| : (child = t.elements[item].next_sibling) {
            if (t.elements[item].is(xml.paragraph_uri, "switch")) return null;
        }
    }
    var spacing: ?u32 = null;
    for (0..lines.len) |i| {
        const line = lines.nodes[i];
        const margin = margins.nodes[i];
        const parent = t.elements[line].parent orelse return null;
        if (t.elements[margin].parent != parent or !try matches(a, t, line, "type", "PERCENT")) return null;
        if (!direct and (t.elements[parent].first_child != margin or t.elements[margin].next_sibling != line or t.elements[line].next_sibling != null)) return null;
        const raw = (try t.attributeValue(a, line, "", "value")) orelse return null;
        const amount = try fields.unsigned(a, raw, 4096);
        if (spacing != null and spacing.? != amount) return null;
        spacing = amount;
    }
    if (direct_head) return read(a, t, margins.nodes[0], xml.head_uri);
    const fallback = (try read(a, t, margins.nodes[0], xml.core_uri)) orelse return null;
    const modern = if (direct) fallback else (try read(a, t, margins.nodes[1], xml.core_uri)) orelse return null;
    var result: Distances = undefined;
    for (modern, fallback, 0..) |value, stored, i| {
        const doubled = std.math.mul(i32, value, 2) catch return null;
        if (v == .xml12 and doubled != stored) return null;
        result[i] = if (v == .xml12) value else doubled;
    }
    return result;
}

pub fn apply(a: std.mem.Allocator, t: *const Tree, p: usize, v: Version, shape: *Shape) !void {
    const values = (distances(a, t, p, v) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return,
    }) orelse return;
    if (v == .xml12 and shape.margins[0] == null) {
        for (shape.margins) |m| if (m != null) return;
        var projected: Shape = .{ .id = shape.id };
        errdefer projected.deinit(a);
        for (&projected.margins, values) |*margin, value| {
            margin.* = .{ .value = value, .unit = try a.dupe(u8, "HWPUNIT") };
        }
        shape.margins = projected.margins;
        return;
    }
    for (shape.margins) |m| if (m == null) return;
    for (&shape.margins, values) |*margin, value| margin.*.?.value = value;
}

fn sample(comptime intent: []const u8, comptime unit: []const u8, comptime spacing: []const u8) []const u8 {
    return "<h:margin><c:intent value='" ++ intent ++ "' unit='" ++ unit ++ "'/>" ++
        "<c:left value='0' unit='HWPUNIT'/><c:prev value='0' unit='HWPUNIT'/>" ++
        "<c:right value='0' unit='HWPUNIT'/><c:next value='0' unit='HWPUNIT'/></h:margin>" ++
        "<h:lineSpacing type='PERCENT' value='" ++ spacing ++ "'/>";
}

fn pair(comptime uri: []const u8, comptime modern: []const u8, comptime fallback: []const u8) []const u8 {
    return "<hp:switch><hp:case hp:required-namespace='" ++ uri ++ "'>" ++ modern ++
        "</hp:case><hp:default>" ++ fallback ++ "</hp:default></hp:switch>";
}

fn check(comptime body: []const u8, v: Version, expected: ?i32) !void {
    const a = std.testing.allocator;
    const bytes = "<h:head xmlns:h='" ++ xml.head_uri ++ "' xmlns:c='" ++ xml.core_uri ++
        "' xmlns:hp='" ++ xml.paragraph_uri ++ "'><h:paraPr id='0'>" ++ body ++ "</h:paraPr></h:head>";
    var tree = try @import("xml_part_tree.zig").parse(a, bytes, .header, null, 0, .{});
    defer tree.deinit(a);
    var shape = try @import("paragraph_display_owned.zig").clone(a, try @import("paragraph_display_shape.zig").read(a, &tree, 1));
    defer shape.deinit(a);
    const before = shape.margins[0].?.value;
    try apply(a, &tree, 1, v, &shape);
    try std.testing.expectEqual(if (expected) |n| @as(?i64, n) else before, shape.margins[0].?.value);
    try std.testing.expectEqual(before, (try @import("paragraph_display_shape.zig").read(a, &tree, 1)).margins[0].?.value);
}

test "HWPX layout distances use XML version and signed paired or direct distances" {
    const modern = comptime sample("-1200", "HWPUNIT", "160");
    const both = comptime pair(targets.unit_char_uri, modern, sample("-2400", "HWPUNIT", "160"));
    const stale = comptime pair(targets.unit_char_uri, modern, sample("-900", "HWPUNIT", "160"));
    try check(both, .xml12, -1200);
    try check(both, .xml14, null);
    try check(both, .raw, null);
    try check(modern, .xml14, -2400);
    try check(modern, .xml12, null);
    try check(modern, .xml15, null);
    try check(stale, .xml12, null);
    try check(stale, .xml15, -2400);
}

test "HWPX layout distances leave ambiguous, relative and overflowing margins alone" {
    const modern = comptime sample("-1200", "HWPUNIT", "160");
    const other = comptime sample("-2400", "HWPUNIT", "170");
    try check(pair("urn:unrelated", modern, other), .xml15, null);
    try check(pair(targets.unit_char_uri, modern, other), .xml15, null);
    try check(pair(targets.unit_char_uri, sample("-100", "CHAR", "170"), other), .xml15, null);
    try check(sample("1073741824", "HWPUNIT", "160"), .xml14, null);
    try check(sample("-1073741825", "HWPUNIT", "160"), .xml14, null);
    try check(sample("10", "CHAR", "160"), .xml14, null);
}

test "HWPX layout distances accept only complete direct XML 1.2 head measures for display" {
    const a = std.testing.allocator;
    const first = "<h:intent unit='HWPUNIT' value='-7682'/>";
    const others = "<h:left unit='HWPUNIT' value='240'/><h:right unit='HWPUNIT' value='0'/>" ++
        "<h:prev unit='HWPUNIT' value='80'/><h:next unit='HWPUNIT' value='160'/>";
    const valid = first ++ others;
    for ([_][]const u8{
        valid,                                                                                   others,                                                    first ++ valid,
        "<h:intent unit='CHAR' value='-7682'/>" ++ others,                                       "<h:intent unit='HWPUNIT' value='2147483648'/>" ++ others, valid ++ "<c:other/>",
        "<h:intent unit='HWPUNIT' value='-7682'/><c:left unit='HWPUNIT' value='10'/>" ++ others,
    }, 0..) |parts, index| {
        const bytes = try std.fmt.allocPrint(a, "<h:head xmlns:h='" ++ xml.head_uri ++ "' xmlns:c='" ++ xml.core_uri ++
            "'><h:paraPr id='0'><h:margin>{s}</h:margin><h:lineSpacing type='PERCENT' value='180'/></h:paraPr></h:head>", .{parts});
        defer a.free(bytes);
        var tree = try @import("xml_part_tree.zig").parse(a, bytes, .header, null, 0, .{});
        defer tree.deinit(a);
        const display = @import("paragraph_display_shape.zig");
        for ([_]Version{ .raw, .xml12, .xml14, .xml15 }) |v| {
            var shape = try @import("paragraph_display_owned.zig").clone(a, try display.read(a, &tree, 1));
            defer shape.deinit(a);
            try apply(a, &tree, 1, v, &shape);
            if (v == .xml12 and index == 0) {
                for (shape.margins, [_]i64{ -7682, 240, 0, 80, 160 }) |m, expected| {
                    try std.testing.expectEqual(expected, m.?.value.?);
                    try std.testing.expectEqualStrings("HWPUNIT", m.?.unit.?);
                }
            } else try std.testing.expect(shape.margins[0] == null);
        }
        try std.testing.expect((try display.read(a, &tree, 1)).margins[0] == null);
    }
}
