//! 선 stroke의 원값입니다. 화살표·끝 모양·페이지 배치는 별도입니다.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
pub const Values = struct { color: ?u32 = null, width: ?u32 = null, style: ?u32 = null };
/// Through SLIM_THICK_SLIM: a wave or a raised edge is not a set of straight strokes.
pub const max_drawn_style: u32 = 11;

pub fn read(a: std.mem.Allocator, tree: *const Tree, line: usize) !Values {
    if (line >= tree.elements.len or !fields.childIs(tree, line, "line")) return error.InvalidLineGeometryNode;
    return readStyled(a, tree, line, .{});
}

pub fn readRectangle(a: std.mem.Allocator, tree: *const Tree, rectangle: usize) !Values {
    if (rectangle >= tree.elements.len or !fields.childIs(tree, rectangle, "rect")) return error.InvalidDrawingTextNode;
    return readStyled(a, tree, rectangle, .{ .closed = true });
}
pub fn readEllipse(a: std.mem.Allocator, tree: *const Tree, node: usize) !Values {
    if (node >= tree.elements.len or !fields.childIs(tree, node, "ellipse")) return error.InvalidEllipseGeometryNode;
    return readStyled(a, tree, node, .{});
}
pub fn readCurve(a: std.mem.Allocator, tree: *const Tree, node: usize) !Values {
    if (node >= tree.elements.len or !fields.childIs(tree, node, "curve")) return error.InvalidCurveGeometryNode;
    return readStyled(a, tree, node, .{});
}

pub fn readPolygon(a: std.mem.Allocator, tree: *const Tree, node: usize) !Values {
    if (node >= tree.elements.len or !fields.isPolygon(tree, node)) return error.InvalidPolygonGeometryNode;
    return readStyled(a, tree, node, .{ .shape_caps = true });
}

// Independent style intent survives an unsupported color; it is not an RGB fallback.
pub fn ellipseStyle(a: std.mem.Allocator, tree: *const Tree, node: usize) !?u32 {
    if (node >= tree.elements.len or !fields.childIs(tree, node, "ellipse")) return error.InvalidEllipseGeometryNode;
    var source = try @import("line_shape_values.zig").collect(a, tree, node, 4096);
    defer source.deinit();
    return @import("line_style_values.zig").typeIndex(source.attributes.style orelse return null);
}

/// A closed outline has no ends for the arrows and caps that its stroke may name.
const Shape = struct { shape_caps: bool = false, closed: bool = false };

fn readStyled(a: std.mem.Allocator, tree: *const Tree, line: usize, shape: Shape) !Values {
    var source = try @import("line_shape_values.zig").collect(a, tree, line, 4096);
    defer source.deinit();
    if (source.node == null) return .{};
    const attr = source.attributes;
    // Do not silently paint unsupported decorations as a plain butt stroke.
    if (attr.endCap) |cap| {
        if (!std.mem.eql(u8, cap, "FLAT") and !((shape.shape_caps or shape.closed) and
            (std.mem.eql(u8, cap, "ROUND") or std.mem.eql(u8, cap, "SQUARE"))))
            return error.UnsupportedLineStrokeDecoration;
    }
    inline for (.{ .{ "headStyle", "NORMAL", true }, .{ "tailStyle", "NORMAL", true }, .{ "outlineStyle", "NORMAL", false } }) |attribute| {
        if (!(attribute[2] and shape.closed)) if (@field(attr, attribute[0])) |value| {
            // Polygon edges can explicitly specify no arrow at either endpoint.
            const no_arrow = shape.shape_caps and attribute[2] and std.mem.eql(u8, value, "NONE");
            if (!no_arrow and !std.mem.eql(u8, value, attribute[1])) return error.UnsupportedLineStrokeDecoration;
        };
    }
    if (attr.alpha) |raw| {
        const alpha = try @import("xml_values.zig").unsigned32(raw);
        if (alpha != 0) return error.UnsupportedLineStrokeDecoration;
    }
    var result: Values = .{};
    if (attr.width) |value| result.width = try @import("xml_values.zig").unsigned32(value);
    // An outline that is not drawn needs no color. Files name `none` or an extended value there.
    const hidden = shape.closed and attr.style != null and std.mem.eql(u8, attr.style.?, "NONE");
    if (attr.color) |value| if (!hidden or @import("xml_values.zig").sixHexColor(value)) {
        if (!@import("xml_values.zig").sixHexColor(value)) return error.UnsupportedLineStrokeColor;
        result.color = try std.fmt.parseInt(u32, value[1..], 16);
    };
    if (attr.style) |value| {
        const style = @import("line_style_values.zig").typeIndex(value) orelse return error.UnsupportedLineStrokeStyle;
        if (style > max_drawn_style) return error.UnsupportedLineStrokeStyle;
        result.style = style;
    }
    return result;
}

test "HWPX line stroke refuses decorations rather than silently flattening them" {
    const a = std.testing.allocator;
    const prefix = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'><p:line><p:lineShape ";
    inline for (.{ "endCap='ROUND'", "endCap='SQUARE'", "headStyle='ARROW'", "tailStyle='ARROW'", "outlineStyle='UNKNOWN'", "alpha='1'" }) |attributes| {
        var tree = try @import("section_tree.zig").parse(a, prefix ++ attributes ++ "/></p:line></s:sec>", 0, 0, .{});
        defer tree.deinit(a);
        try std.testing.checkAllAllocationFailures(a, struct {
            fn run(allocator: std.mem.Allocator, source: *const Tree) !void {
                const result = read(allocator, source, 1) catch |err| {
                    if (err == error.OutOfMemory) return err;
                    try std.testing.expectEqual(error.UnsupportedLineStrokeDecoration, err);
                    return;
                };
                _ = result;
                return error.TestUnexpectedResult;
            }
        }.run, .{&tree});
    }
}

test "HWPX line stroke reads every straight line and refuses a wave" {
    const a = std.testing.allocator;
    const names = [_][]const u8{ "NONE", "SOLID", "DASH", "DOT", "DASH_DOT", "DASH_DOT_DOT", "LONG_DASH", "CIRCLE", "DOUBLE_SLIM", "SLIM_THICK", "THICK_SLIM", "SLIM_THICK_SLIM", "WAVE" };
    for (names, 0..) |name, index| for ([_][]const u8{ "line", "rect" }) |element| {
        const source = try std.fmt.allocPrint(a, "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'><p:{s}><p:lineShape style='{s}'/></p:{s}></s:sec>", .{ element, name, element });
        defer a.free(source);
        var tree = try @import("section_tree.zig").parse(a, source, 0, 0, .{});
        defer tree.deinit(a);
        const result = if (element[0] == 'l') read(a, &tree, 1) else readRectangle(a, &tree, 1);
        if (index > max_drawn_style)
            try std.testing.expectError(error.UnsupportedLineStrokeStyle, result)
        else
            try std.testing.expectEqual(@as(?u32, @intCast(index)), (try result).style);
    };
}

test "HWPX line stroke preserves zero absence namespace and allocation failures" {
    const a = std.testing.allocator;
    var tree = try @import("section_tree.zig").parse(a, "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph' xmlns:f='urn:foreign'><p:line><f:lineShape width='999'/><p:lineShape color='#00aAbB' width='0' style='NONE'/></p:line><p:line/></s:sec>", 0, 0, .{});
    defer tree.deinit(a);
    try std.testing.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator, source: *const Tree) !void {
            try std.testing.expectEqualDeep(Values{ .color = 0x00aabb, .width = 0, .style = 0 }, try read(allocator, source, 1));
            try std.testing.expectEqualDeep(Values{}, try read(allocator, source, 4));
        }
    }.run, .{&tree});
}

test "HWPX rectangle stroke has no ends and needs no color when it is not drawn" {
    const a = std.testing.allocator;
    const prefix = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'><p:rect><p:lineShape ";
    const cases = .{
        .{ "color='#787878' width='34' style='SOLID' headStyle='ARROW' tailStyle='ARROW' endCap='ROUND'", Values{ .color = 0x787878, .width = 34, .style = 1 } },
        .{ "color='none' width='0' style='NONE'", Values{ .width = 0, .style = 0 } },
        .{ "color='#10000000' width='300' style='NONE'", Values{ .width = 300, .style = 0 } },
        .{ "color='#123456' width='300' style='NONE'", Values{ .color = 0x123456, .width = 300, .style = 0 } },
    };
    inline for (cases) |case| {
        var tree = try @import("section_tree.zig").parse(a, prefix ++ case[0] ++ "/></p:rect></s:sec>", 0, 0, .{});
        defer tree.deinit(a);
        try std.testing.expectEqualDeep(case[1], try readRectangle(a, &tree, 1));
    }
    inline for (.{ .{ "color='none' style='SOLID'", error.UnsupportedLineStrokeColor }, .{ "outlineStyle='OUTER'", error.UnsupportedLineStrokeDecoration } }) |case| {
        var tree = try @import("section_tree.zig").parse(a, prefix ++ case[0] ++ "/></p:rect></s:sec>", 0, 0, .{});
        defer tree.deinit(a);
        try std.testing.expectError(case[1], readRectangle(a, &tree, 1));
    }
}

test "HWPX line stroke admits NONE polygon endpoints independently of outline decoration" {
    const a = std.testing.allocator;
    inline for (.{ "headStyle='NONE' tailStyle='NONE'", "headStyle='NONE' tailStyle='ARROW'", "headStyle='NONE' outlineStyle='NONE'", "tailStyle='NONE' alpha='1'" }, 0..) |attrs, i| {
        const prefix = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'><p:polygon><p:lineShape color='#808080' style='SOLID' width='100' endCap='FLAT' ";
        var tree = try @import("section_tree.zig").parse(a, prefix ++ attrs ++ "/></p:polygon></s:sec>", 0, 0, .{});
        defer tree.deinit(a);
        const stroke = readPolygon(a, &tree, 1);
        if (i == 0) {
            try std.testing.expectEqualDeep(Values{ .color = 0x808080, .width = 100, .style = 1 }, try stroke);
        } else try std.testing.expectError(error.UnsupportedLineStrokeDecoration, stroke);
    }
}
