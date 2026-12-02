//! Minimal lexical edits to a previously proven dense authored literal cache.
const std = @import("std");
const Tree = @import("chart_tree.zig").Tree;
const Writer = @import("chart_create_writer.zig").Writer;
const source_writer = @import("xml_source_writer.zig");
const uri = @import("chart_namespace.zig").uri;
const unsupported = error.UnsupportedChartLiteralPointStructure;

pub const Change = union(enum) { add: []const u8, remove: u32 };

pub fn updated(a: std.mem.Allocator, values: []const []const u8, change: Change) ![]const []const u8 {
    switch (change) {
        .add => |addition| {
            const result = try a.alloc([]const u8, values.len + 1);
            @memcpy(result[0..values.len], values);
            result[values.len] = addition;
            return result;
        },
        .remove => |index| {
            const result = try a.alloc([]const u8, values.len - 1);
            @memcpy(result[0..index], values[0..index]);
            @memcpy(result[index..], values[index + 1 ..]);
            return result;
        },
    }
}

pub fn directChild(tree: *const Tree, parent: usize, name: []const u8) !usize {
    var child = tree.elements[parent].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling)
        if (tree.elements[node].is(uri, name)) return node;
    return unsupported;
}

fn attribute(a: std.mem.Allocator, tree: *const Tree, node: usize, prefix: []const u8, value: usize) !source_writer.Change {
    const element = tree.elements[node];
    const opening = tree.source[element.start_tag.start..element.start_tag.end];
    if (!std.mem.startsWith(u8, opening, prefix)) return unsupported;
    const end = std.mem.indexOfScalarPos(u8, opening, prefix.len, '"') orelse return unsupported;
    return .{
        .start = element.start_tag.start + prefix.len,
        .end = element.start_tag.start + end,
        .text = try std.fmt.allocPrint(a, "{d}", .{value}),
    };
}

pub fn edit(a: std.mem.Allocator, tree: *const Tree, node: usize, count: usize, text: bool, change: Change, edits: *std.ArrayList(source_writer.Change)) !void {
    const cache = try directChild(tree, node, if (text) "strLit" else "numLit");
    const pt_count = try directChild(tree, cache, "ptCount");
    try edits.append(a, try attribute(a, tree, pt_count, "<c:ptCount val=\"", if (change == .add) count + 1 else count - 1));
    switch (change) {
        .add => |addition| {
            var point: Writer = .{ .a = a };
            try point.add("<c:pt idx=\"");
            try point.number(count);
            try point.add("\"><c:v>");
            if (text) try point.escaped(addition) else try point.add(addition);
            try point.add("</c:v></c:pt>");
            const boundary = (tree.elements[cache].end_tag orelse return unsupported).start;
            try edits.append(a, .{ .start = boundary, .end = boundary, .text = "", .serialized_xml = point.out.items });
        },
        .remove => |index| {
            var point = tree.elements[pt_count].next_sibling;
            var ordinal: usize = 0;
            while (point) |child| : (point = tree.elements[child].next_sibling) {
                const element = tree.elements[child];
                if (!element.is(uri, "pt")) return unsupported;
                if (ordinal == index) {
                    try edits.append(a, .{ .start = element.start_tag.start, .end = element.end, .text = "", .serialized_xml = "" });
                } else if (ordinal > index) {
                    try edits.append(a, try attribute(a, tree, child, "<c:pt idx=\"", ordinal - 1));
                }
                ordinal += 1;
            }
            if (ordinal != count) return unsupported;
        },
    }
}
