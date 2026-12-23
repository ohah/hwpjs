//! 헤더 요소 하나와 그 조상의 여는 태그만 담은 작은 문서.
//!
//! 요소 안쪽만 고치는 작성기는 값을 하나 바꿀 때마다 결과를 다시 해석한다. 헤더 전체로 하면
//! 문서의 글꼴·문단 모양 수만큼 느려지므로, 이름공간과 부모 관계만 남긴 문서에서 고친다.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;

pub const Local = struct {
    bytes: []u8,
    tree: Tree,
    node: usize,
    pub fn deinit(self: *Local, a: std.mem.Allocator) void {
        self.tree.deinit(a);
        a.free(self.bytes);
        self.* = undefined;
    }
    /// 요소를 고친 결과로 바꾼다. fragment는 이 함수가 해제한다.
    pub fn replace(self: *Local, a: std.mem.Allocator, fragment: []u8) !void {
        defer a.free(fragment);
        const next = try withFragment(a, &self.tree, self.node, fragment);
        self.deinit(a);
        self.* = next;
    }
    /// 작은 문서 전체를 고친 결과로 바꾼다. bytes는 이 함수가 가져간다.
    pub fn adopt(self: *Local, a: std.mem.Allocator, bytes: []u8) !void {
        errdefer a.free(bytes);
        var next = try @import("xml_part_tree.zig").parse(a, bytes, self.tree.part_kind, null, self.tree.item_index, .{});
        errdefer next.deinit(a);
        if (next.elements.len <= self.node) return error.InvalidSourceSpan;
        const node = self.node;
        self.deinit(a);
        self.* = .{ .bytes = bytes, .tree = next, .node = node };
    }
};

pub fn isolate(a: std.mem.Allocator, tree: *const Tree, node: usize) !Local {
    if (node >= tree.elements.len) return error.InvalidElementIndex;
    return withFragment(a, tree, node, tree.sourceOf(node));
}

/// 요소를 fragment로 바꾸어 담는다. fragment는 같은 자리에 들어갈 요소 하나여야 한다.
pub fn withFragment(a: std.mem.Allocator, tree: *const Tree, node: usize, fragment: []const u8) !Local {
    if (node >= tree.elements.len) return error.InvalidElementIndex;
    var ancestors: std.ArrayList(usize) = .empty;
    defer ancestors.deinit(a);
    var cursor = tree.elements[node].parent;
    while (cursor) |index| : (cursor = tree.elements[index].parent) try ancestors.append(a, index);
    var output: std.ArrayList(u8) = .empty;
    errdefer output.deinit(a);
    var remaining = ancestors.items.len;
    while (remaining != 0) {
        remaining -= 1;
        const tag = tree.elements[ancestors.items[remaining]].start_tag;
        try output.appendSlice(a, tree.source[tag.start..tag.end]);
    }
    try output.appendSlice(a, fragment);
    for (ancestors.items) |index| {
        const tag = tree.elements[index].end_tag orelse return error.InvalidSourceSpan;
        try output.appendSlice(a, tree.source[tag.start..tag.end]);
    }
    const bytes = try output.toOwnedSlice(a);
    errdefer a.free(bytes);
    var local = try @import("xml_part_tree.zig").parse(a, bytes, tree.part_kind, null, tree.item_index, .{});
    errdefer local.deinit(a);
    if (local.elements.len <= ancestors.items.len) return error.InvalidSourceSpan;
    return .{ .bytes = bytes, .tree = local, .node = ancestors.items.len };
}

test "header fragment keeps namespaces and parents of one element" {
    const a = std.testing.allocator;
    const source = "<?xml version='1.0'?><h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head' x='1'><h:refList><h:other/><h:list itemCnt='2'><h:item id='1'/><h:item id='2'><h:part xmlns:c='urn:c' c:v='3'/></h:item></h:list></h:refList></h:head>";
    var tree = try @import("xml_part_tree.zig").parse(a, source, .header, null, 0, .{});
    defer tree.deinit(a);
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(allocator: std.mem.Allocator, input: *const Tree) !void {
            var local = try isolate(allocator, input, 5);
            defer local.deinit(allocator);
            try std.testing.expectEqualStrings("<h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head' x='1'><h:refList><h:list itemCnt='2'><h:item id='2'><h:part xmlns:c='urn:c' c:v='3'/></h:item></h:list></h:refList></h:head>", local.bytes);
            try std.testing.expectEqual(@as(usize, 3), local.node);
            try std.testing.expectEqualStrings(input.sourceOf(5), local.tree.sourceOf(local.node));
            var changed = try withFragment(allocator, input, 5, "<h:item id='9'/>");
            defer changed.deinit(allocator);
            try std.testing.expectEqualStrings("<h:item id='9'/>", changed.tree.sourceOf(changed.node));
        }
    }.run, .{&tree});
    try std.testing.expectError(error.InvalidElementIndex, isolate(a, &tree, 99));
}
