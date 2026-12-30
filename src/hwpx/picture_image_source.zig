const std = @import("std");
const xml = @import("../xml/root.zig");
const doc = @import("document_xml.zig");
const trees = @import("xml_part_tree.zig");
const attrs = @import("xml_part_attributes.zig");
const gaps = @import("element_whitespace_gaps.zig");

const Observed = struct {
    state: []const u8 = "observed",
    image_node: usize,
    resource_id: ?[]const u8 = null,
    bright_raw: ?[]const u8 = null,
    contrast_raw: ?[]const u8 = null,
    effect_raw: ?[]const u8 = null,
    alpha_raw: ?[]const u8 = null,
    unknown_attributes: usize = 0,
    effects_state: enum { absent, empty, unsupported } = .absent,
    border_state: enum { absent, unsupported, hairline } = .absent,
    // Source byte order. The batch report applies the document color profile.
    hairline_rgb: ?u32 = null,
    quarter_turn: ?QuarterTurn = null,
};

// 그림 원본에 기록된 사분 회전의 기준을 별도로 전달합니다.
// 이 값은 현재 화면의 위치나 회전 행렬을 대신하지 않습니다.
const QuarterTurn = struct {
    angle: u32,
    rotate_image: bool,
    current: [2]u32,
    center: [2]u32,
};

fn quarterTurn(a: std.mem.Allocator, tree: *const trees.Tree, picture: usize) !?QuarterTurn {
    const fields = @import("table_xml_fields.zig");
    var missing: usize = 0;
    var duplicate: usize = 0;
    const rotation = fields.uniqueChild(tree, picture, "rotationInfo", &missing, &duplicate) orelse return null;
    if (duplicate != 0) return null;
    const angle = try fields.optionalUnsigned(a, tree, rotation, "angle", 4096) orelse return null;
    if (angle != 90 and angle != 270) return null;
    const flag = try tree.attributeValue(a, rotation, "", "rotateimage") orelse return null;
    const current = fields.uniqueChild(tree, picture, "curSz", &missing, &duplicate) orelse return null;
    if (duplicate != 0) return null;
    const size = try fields.optionalUnsignedPair(a, tree, current, .{ "width", "height" }, 4096);
    const center = try fields.optionalUnsignedPair(a, tree, rotation, .{ "centerX", "centerY" }, 4096);
    return .{
        .angle = angle,
        .rotate_image = try fields.boolean(a, flag, 4096),
        .current = .{ size[0] orelse return null, size[1] orelse return null },
        .center = .{ center[0] orelse return null, center[1] orelse return null },
    };
}

pub fn observe(a: std.mem.Allocator, tree: *const trees.Tree, picture: usize) !Observed {
    var image_node: ?usize = null;
    var effects_node: ?usize = null;
    var unsupported_effects = false;
    var line: ?usize = null;
    var unsupported_line = false;
    var child = tree.elements[picture].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling) {
        const element = tree.elements[node];
        if (element.name.local.equals("img", false)) {
            if (!element.is(doc.core_uri, "img")) return error.UnsupportedPictureImageNamespace;
            if (image_node != null) return error.AmbiguousPictureImage;
            image_node = node;
        }
        if (element.name.local.equals("effects", false)) {
            if (!element.is(doc.paragraph_uri, "effects") or effects_node != null) {
                unsupported_effects = true;
            } else {
                effects_node = node;
            }
        }
        if (element.name.local.equals("lineShape", false)) {
            if (line != null or !element.is(doc.paragraph_uri, "lineShape")) unsupported_line = true;
            line = node;
        }
    }
    const image = image_node orelse return error.MissingPictureImage;
    if (tree.elements[image].first_child != null or !gaps.empty(tree, image)) return error.UnsupportedPictureImageContent;

    var result: Observed = .{ .image_node = image };
    result.quarter_turn = quarterTurn(a, tree, picture) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => null,
    };
    var tag = try attrs.parseStartTag(a, tree, image);
    defer tag.deinit(a);
    for (tag.attributes) |attribute| {
        if (try xml.namespaces.isDeclaration(attribute.name)) continue;
        const name = try xml.qname.parse(attribute.name);
        if (name.prefix == null) {
            const fields = .{
                .{ "binaryItemIDRef", "resource_id", 4096 },
                .{ "bright", "bright_raw", 256 },
                .{ "contrast", "contrast_raw", 256 },
                .{ "effect", "effect_raw", 256 },
                .{ "alpha", "alpha_raw", 256 },
            };
            var known = false;
            inline for (fields) |field| {
                if (name.local.equals(field[0], false)) {
                    if (@field(result, field[1]) != null) return error.AmbiguousPictureImageAttribute;
                    @field(result, field[1]) = try attribute.value.toUtf8(a, field[2]);
                    known = true;
                }
            }
            if (known) continue;
        }
        result.unknown_attributes += 1;
    }
    if (unsupported_effects) {
        result.effects_state = .unsupported;
    } else if (effects_node) |node| {
        result.effects_state = if (try emptyEffects(a, tree, node)) .empty else .unsupported;
    }
    if (line) |node| {
        result.border_state = .unsupported;
        if (!unsupported_line and result.effects_state != .unsupported) {
            result.hairline_rgb = hairline(a, tree, node) catch |err| switch (err) {
                error.OutOfMemory => return err,
                else => null,
            };
            if (result.hairline_rgb != null) result.border_state = .hairline;
        }
    }
    return result;
}

// HWPX table 220. Only an explicit, undecorated, opaque, centered
// width-zero solid can be drawn without changing the bitmap placement.
fn hairline(a: std.mem.Allocator, tree: *const trees.Tree, node: usize) !?u32 {
    if (tree.elements[node].first_child != null or !gaps.empty(tree, node)) return null;
    const required = .{
        .{ "width", "0" },            .{ "style", "SOLID" },         .{ "alpha", "0" },
        .{ "endCap", "ROUND" },       .{ "outlineStyle", "NORMAL" }, .{ "headStyle", "NORMAL" },
        .{ "tailStyle", "NORMAL" },   .{ "headfill", "0" },          .{ "tailfill", "0" },
        .{ "headSz", "SMALL_SMALL" }, .{ "tailSz", "SMALL_SMALL" },
    };
    var tag = try attrs.parseStartTag(a, tree, node);
    defer tag.deinit(a);
    var matched: u16 = 0;
    var color: ?u32 = null;
    for (tag.attributes) |attribute| {
        if (try xml.namespaces.isDeclaration(attribute.name)) continue;
        const value = try attribute.value.toUtf8(a, 32);
        defer a.free(value);
        if (attribute.name.equals("color", false)) {
            color = @import("../model/rgb_color.zig").xml(value) orelse return null;
            continue;
        }
        var found = false;
        inline for (required, 0..) |pair, i| {
            if (attribute.name.equals(pair[0], false) and std.mem.eql(u8, value, pair[1])) {
                matched |= 1 << i;
                found = true;
            }
        }
        if (!found) return null;
    }
    return if (matched == (1 << required.len) - 1) color else null;
}

fn emptyEffects(a: std.mem.Allocator, tree: *const trees.Tree, node: usize) !bool {
    if (tree.elements[node].first_child != null or !gaps.empty(tree, node)) return false;
    var tag = try attrs.parseStartTag(a, tree, node);
    defer tag.deinit(a);
    for (tag.attributes) |attribute| {
        if (!try xml.namespaces.isDeclaration(attribute.name)) return false;
    }
    return true;
}

test "picture image source reads exact direct scalars and distinguishes paint controls" {
    var scratch = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer scratch.deinit();
    const a = scratch.allocator();
    const source =
        \\<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core"><hp:pic>
        \\  <hc:img binaryItemIDRef="image2" bright="&#55;0" contrast="-50" effect="GRAY_SCALE" alpha="0" hc:bright="99"/>
        \\  <hp:effects/>
        \\</hp:pic></hs:sec>
    ;
    var tree = try trees.parse(a, source, .section, 0, 0, .{});
    defer tree.deinit(a);
    const result = try observe(a, &tree, 1);
    try std.testing.expectEqual(@as(usize, 2), result.image_node);
    try std.testing.expectEqualStrings("image2", result.resource_id.?);
    try std.testing.expectEqualStrings("70", result.bright_raw.?);
    try std.testing.expectEqualStrings("-50", result.contrast_raw.?);
    try std.testing.expectEqualStrings("GRAY_SCALE", result.effect_raw.?);
    try std.testing.expectEqualStrings("0", result.alpha_raw.?);
    try std.testing.expectEqual(@as(usize, 1), result.unknown_attributes);
    try std.testing.expectEqual(.empty, result.effects_state);
    try std.testing.expectEqual(.absent, result.border_state);
}

test "picture image source refuses missing or non-leaf image and flags occupied controls" {
    var scratch = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer scratch.deinit();
    const a = scratch.allocator();
    const start = "<hs:sec xmlns:hs=\"http://www.hancom.co.kr/hwpml/2011/section\" xmlns:hp=\"http://www.hancom.co.kr/hwpml/2011/paragraph\" xmlns:hc=\"http://www.hancom.co.kr/hwpml/2011/core\"><hp:pic>";
    const end = "</hp:pic></hs:sec>";
    const missing = try trees.parse(a, start ++ "<hp:effects><hc:img/></hp:effects>" ++ end, .section, 0, 0, .{});
    try std.testing.expectError(error.MissingPictureImage, observe(a, &missing, 1));
    const nested = try trees.parse(a, start ++ "<hc:img><hp:t/></hc:img>" ++ end, .section, 0, 0, .{});
    try std.testing.expectError(error.UnsupportedPictureImageContent, observe(a, &nested, 1));
    const occupied = try trees.parse(a, start ++ "<hc:img/><hp:lineShape/><hp:effects kind=\"other\"/>" ++ end, .section, 0, 0, .{});
    const result = try observe(a, &occupied, 1);
    try std.testing.expectEqual(.unsupported, result.effects_state);
    try std.testing.expectEqual(.unsupported, result.border_state);
    try std.testing.expectEqual(@as(?[]const u8, null), result.effect_raw);
    const absent = try trees.parse(a, start ++ "<hc:img effect=\"\"/>" ++ end, .section, 0, 0, .{});
    const absent_result = try observe(a, &absent, 1);
    try std.testing.expectEqual(.absent, absent_result.effects_state);
    try std.testing.expectEqualStrings("", absent_result.effect_raw.?);
}

test "picture hairline requires one exact direct undecorated line and no unsupported effect" {
    var scratch = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer scratch.deinit();
    const a = scratch.allocator();
    const start = "<hs:sec xmlns:hs='http://www.hancom.co.kr/hwpml/2011/section' xmlns:hp='http://www.hancom.co.kr/hwpml/2011/paragraph' xmlns:hc='http://www.hancom.co.kr/hwpml/2011/core'><hp:pic><hc:img/>";
    const end = "</hp:pic></hs:sec>";
    const attrs_text = " style='SOLID' width='0' endCap='ROUND' headStyle='NORMAL' tailStyle='NORMAL' headSz='SMALL_SMALL' tailSz='SMALL_SMALL' headfill='0' tailfill='0' outlineStyle='NORMAL'";
    const mark = "<hp:lineShape" ++ attrs_text;
    const valid = mark ++ " color='#01a2F3' alpha='0'/>";
    const tree = try trees.parse(a, start ++ valid ++ "<hp:effects/>" ++ end, .section, 0, 0, .{});
    const observed = try observe(a, &tree, 1);
    try std.testing.expectEqual(.hairline, observed.border_state);
    try std.testing.expectEqual(@as(?u32, 0x01a2f3), observed.hairline_rgb);
    for ([_][]const u8{
        valid ++ valid,                                                  valid ++ "<hc:lineShape/>",                            valid ++ "<hp:effects><hp:shadow/></hp:effects>",
        "<hc:lineShape" ++ attrs_text ++ " color='#000000' alpha='0'/>", mark ++ " color='#000000' alpha='1'/>",                mark ++ " color='#abcdef'/>",
        mark ++ " color='#000000' alpha='0' hc:extra='1'/>",             mark ++ " color='#000000' alpha='0'>x</hp:lineShape>", mark ++ " color='#xyzxyz' alpha='0'/>",
        "<hp:lineShape color='#123456' style='SOLID' width='0'/>",
    }) |bad| {
        const other = try trees.parse(a, try std.mem.concat(a, u8, &.{ start, bad, end }), .section, 0, 0, .{});
        const unsupported = try observe(a, &other, 1);
        try std.testing.expectEqual(.unsupported, unsupported.border_state);
        try std.testing.expectEqual(@as(?u32, null), unsupported.hairline_rgb);
    }
}

test "picture quarter turn keeps the switch, dimensions and center on their own picture" {
    const a = std.testing.allocator;
    const source =
        \\<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core">
        \\<hp:pic><hp:curSz width="400" height="600"/><hp:rotationInfo angle="90" centerX="300" centerY="200" rotateimage="1"/><hc:img/></hp:pic>
        \\<hp:pic><hp:curSz width="500" height="700"/><hp:rotationInfo angle="270" centerX="350" centerY="250" rotateimage="0"/><hc:img/></hp:pic>
        \\<hp:pic><hp:curSz width="400" height="600"/><hp:rotationInfo angle="90" centerX="300" centerY="200"/><hc:img/></hp:pic>
        \\<hp:pic><hp:curSz width="400" height="600"/><hp:rotationInfo angle="90" centerX="300" centerY="200" rotateimage="1"/><hp:rotationInfo/><hc:img/></hp:pic>
        \\</hs:sec>
    ;
    var tree = try trees.parse(a, source, .section, 0, 0, .{});
    defer tree.deinit(a);
    const first = (try observe(a, &tree, 1)).quarter_turn.?;
    try std.testing.expectEqualDeep(QuarterTurn{ .angle = 90, .rotate_image = true, .current = .{ 400, 600 }, .center = .{ 300, 200 } }, first);
    const second = (try observe(a, &tree, 5)).quarter_turn.?;
    try std.testing.expectEqualDeep(QuarterTurn{ .angle = 270, .rotate_image = false, .current = .{ 500, 700 }, .center = .{ 350, 250 } }, second);
    try std.testing.expect((try observe(a, &tree, 9)).quarter_turn == null);
    try std.testing.expect((try observe(a, &tree, 13)).quarter_turn == null);
}
