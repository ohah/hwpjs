//! Replace existing margin values without rewriting unrelated XML.
//! HwpUnitChar 분기가 있으면 두 분기를 함께 고친다. 새 한글은 그 분기를 읽는다.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const writer = @import("xml_source_writer.zig");
pub const Patch = @import("../model/document.zig").ParagraphMarginPatch;

pub fn write(a: std.mem.Allocator, tree: *const Tree, node: usize, patch: Patch, limit: usize) ![]u8 {
    const display = @import("paragraph_display_shape.zig");
    _ = try display.read(a, tree, node);
    const fragment = tree.sourceOf(node);
    const values = [_]?i32{ patch.indent, patch.left, patch.right, patch.before, patch.after };
    var changes: std.ArrayList(writer.Change) = .empty;
    defer changes.deinit(a);
    var replacements: std.ArrayList([]u8) = .empty;
    defer {
        for (replacements.items) |bytes| a.free(bytes);
        replacements.deinit(a);
    }
    const targets = if (patch.indent != null or patch.left != null or patch.right != null or patch.before != null or patch.after != null)
        try @import("paragraph_format_write_targets.zig").find(a, tree, node, "margin")
    else
        @import("paragraph_format_write_targets.zig").Targets{};
    for (values, 0..) |maybe, field| {
        const value = maybe orelse continue;
        if (targets.len == 0) return error.MissingParagraphMargin;
        for (targets.nodes[0..targets.len], 0..) |parent, position| {
            var selected: ?usize = null;
            var cursor = tree.elements[parent].first_child;
            while (cursor) |index| : (cursor = tree.elements[index].next_sibling) {
                if (tree.elements[index].is("http://www.hancom.co.kr/hwpml/2011/core", display.margin_names[field])) selected = index;
            }
            const index = selected orelse return error.MissingParagraphMargin;
            const wanted: measure.Explicit = if (position == 0) .{ .value = value, .unit = "HWPUNIT" } else measure.explicit(value);
            const source_unit = try tree.attributeValue(a, index, "", "unit");
            const unit = if (source_unit) |raw| try raw.toUtf8(a, 4096) else try a.dupe(u8, "HWPUNIT");
            defer a.free(unit);
            if (!std.mem.eql(u8, unit, "HWPUNIT") and !(position == 1 and std.mem.eql(u8, unit, "CHAR"))) return error.UnsupportedParagraphMarginUnit;
            if (!std.mem.eql(u8, unit, wanted.unit))
                try replace(a, &replacements, &changes, fragment, source_unit orelse return error.UnsupportedParagraphMarginUnit, "{s}", wanted.unit);
            const raw = (try tree.attributeValue(a, index, "", "value")) orelse return error.MissingParagraphMarginValue;
            try replace(a, &replacements, &changes, fragment, raw, "{d}", wanted.value);
        }
    }
    std.mem.sort(writer.Change, changes.items, {}, struct {
        fn less(_: void, left: writer.Change, right: writer.Change) bool {
            return left.start < right.start;
        }
    }.less);
    return writer.write(a, fragment, changes.items, limit);
}

const measure = @import("../model/paragraph_measure.zig");
const Value = @import("../xml/attribute_value.zig").Value;
fn replace(a: std.mem.Allocator, replacements: *std.ArrayList([]u8), changes: *std.ArrayList(writer.Change), fragment: []const u8, attribute: Value, comptime format: []const u8, value: anytype) !void {
    const quote = attribute.raw[0];
    const text = try std.fmt.allocPrint(a, "{c}" ++ format ++ "{c}", .{ quote, value, quote });
    replacements.append(a, text) catch |err| {
        a.free(text);
        return err;
    };
    const start = @intFromPtr(attribute.raw.ptr) - @intFromPtr(fragment.ptr);
    try changes.append(a, .{ .start = start, .end = start + attribute.raw.len, .text = "", .serialized_xml = text });
}

test "HWPX paragraph margin writes the doubled and the explicit branch together" {
    const a = std.testing.allocator;
    const head = "<h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head' xmlns:c='http://www.hancom.co.kr/hwpml/2011/core' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'>";
    const format = "<h:paraPr id='9'><p:switch><p:case p:required-namespace='http://www.hancom.co.kr/hwpml/2016/HwpUnitChar'><h:margin><c:intent value='{s}' unit='{s}'/><c:left value='0' unit='HWPUNIT'/></h:margin></p:case><p:default><h:margin><c:intent value='{s}' unit='HWPUNIT'/><c:left value='{s}' unit='HWPUNIT'/></h:margin></p:default></p:switch></h:paraPr>";
    const source = head ++ std.fmt.comptimePrint(format, .{ "-790", "CHAR", "-1579", "0" }) ++ "</h:head>";
    var tree = try @import("xml_part_tree.zig").parse(a, source, .header, null, 0, .{});
    defer tree.deinit(a);
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(allocator: std.mem.Allocator, input: *const Tree) !void {
            const output = try write(allocator, input, 1, .{ .indent = 2000 }, 4096);
            defer allocator.free(output);
            try std.testing.expectEqualStrings(std.fmt.comptimePrint(format, .{ "1000", "HWPUNIT", "2000", "0" }), output);
        }
    }.run, .{&tree});
    const relative = try write(a, &tree, 1, .{ .indent = -519 }, 4096);
    defer a.free(relative);
    try std.testing.expectEqualStrings(std.fmt.comptimePrint(format, .{ "-260", "CHAR", "-519", "0" }), relative);
    try std.testing.expectError(error.MissingParagraphMargin, write(a, &tree, 1, .{ .right = 10 }, 4096));
}

test "HWPX paragraph margin refuses hidden case override without changing original XML" {
    const a = std.testing.allocator;
    const source = "<h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head' xmlns:c='http://www.hancom.co.kr/hwpml/2011/core' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'><h:paraPr id='9'><h:margin><c:left value='720' unit='HWPUNIT'/></h:margin><p:switch><p:case p:required-namespace='urn:future'><h:margin><c:left value='360' unit='HWPUNIT'/></h:margin></p:case><p:default/></p:switch></h:paraPr></h:head>";
    var tree = try @import("xml_part_tree.zig").parse(a, source, .header, null, 0, .{});
    defer tree.deinit(a);
    try std.testing.expectError(error.UnsupportedParagraphFormatBranch, write(a, &tree, 1, .{ .left = 1000 }, 4096));
    const unchanged = try write(a, &tree, 1, .{}, 4096);
    defer a.free(unchanged);
    try std.testing.expectEqualStrings(tree.sourceOf(1), unchanged);
    try std.testing.expectEqualStrings(source, tree.source);
}

test "HWPX paragraph margin patch preserves opaque XML and survives allocation failures" {
    const a = std.testing.allocator;
    const source = "<h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head' xmlns:c='http://www.hancom.co.kr/hwpml/2011/core'><h:paraPr id='9'><h:margin opaque='keep'><c:prev unit='HWPUNIT' value='100'/><!--keep--><c:intent value='-2000' unit='HWPUNIT'/><c:left value='720' unit='HWPUNIT'/></h:margin></h:paraPr></h:head>";
    var tree = try @import("xml_part_tree.zig").parse(a, source, .header, null, 0, .{});
    defer tree.deinit(a);
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(allocator: std.mem.Allocator, input: *const Tree) !void {
            const output = try write(allocator, input, 1, .{ .indent = -720, .before = 0 }, 4096);
            defer allocator.free(output);
            try std.testing.expectEqualStrings("<h:paraPr id='9'><h:margin opaque='keep'><c:prev unit='HWPUNIT' value='0'/><!--keep--><c:intent value='-720' unit='HWPUNIT'/><c:left value='720' unit='HWPUNIT'/></h:margin></h:paraPr>", output);
        }
    }.run, .{&tree});
    try std.testing.expectError(error.MissingParagraphMargin, write(a, &tree, 1, .{ .right = 0 }, 4096));
    try std.testing.expectError(error.LimitExceeded, write(a, &tree, 1, .{}, 1));
    try std.testing.expectEqualStrings(source, tree.source);
}

test "HWPX paragraph margin patch applies schema default unit and refuses unknown units" {
    const a = std.testing.allocator;
    for ([_][]const u8{ "", " unit='future'" }) |unit| {
        const source = try std.fmt.allocPrint(a, "<h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head' xmlns:c='http://www.hancom.co.kr/hwpml/2011/core'><h:paraPr id='9'><h:margin><c:intent value='0'{s}/></h:margin></h:paraPr></h:head>", .{unit});
        defer a.free(source);
        var tree = try @import("xml_part_tree.zig").parse(a, source, .header, null, 0, .{});
        defer tree.deinit(a);
        if (unit.len == 0) {
            const changed = try write(a, &tree, 1, .{ .indent = -720 }, 4096);
            defer a.free(changed);
            try std.testing.expect(std.mem.indexOf(u8, changed, "value='-720'") != null);
            try std.testing.expect(std.mem.indexOf(u8, changed, " unit=") == null);
        } else try std.testing.expectError(error.UnsupportedParagraphMarginUnit, write(a, &tree, 1, .{ .indent = 0 }, 4096));
        const unchanged = try write(a, &tree, 1, .{}, 4096);
        defer a.free(unchanged);
        try std.testing.expectEqualStrings(tree.sourceOf(1), unchanged);
    }
}
