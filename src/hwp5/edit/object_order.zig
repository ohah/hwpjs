//! Values of the z-order in the common record of drawings and tables. One edit can raise the objects
//! above the moved one as well.
const std = @import("std");
const model = @import("../../model/object_order.zig");
const common = @import("../body/object_common.zig");
const rules = @import("../body/control_rules.zig");
/// The control ID, flags, offsets and size come before the value.
const value_offset = 24;

pub fn write(a: std.mem.Allocator, raw: []const u8, version: @import("../version.zig").Version, request: model.Request) !?[]u8 {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    var items: std.ArrayList(model.Item) = .empty;
    defer items.deinit(a);
    for (tree.nodes, 0..) |node, index| {
        if (node.record.value != .control_header) continue;
        const header = node.record.value.control_header;
        if (header.id != rules.drawing_id and header.id != rules.table_id) continue;
        const properties = try common.parseControl(header);
        if (properties.flags & 1 == 0) try items.append(a, .{ .node = index, .order = properties.z_order });
    }
    var own = request;
    own.node = try control(tree, request.node);
    if (request.past) |node| own.past = try control(tree, node);
    const changes = try model.plan(a, items.items, own);
    defer a.free(changes);
    if (changes.len == 0) return null;
    const output = try a.dupe(u8, raw);
    errdefer a.free(output);
    for (changes) |change| {
        const record = tree.nodes[change.node].record.framing;
        const start = record.offset + record.raw.len - record.payload.len + value_offset;
        std.mem.writeInt(i32, output[start..][0..4], change.order, .little);
    }
    return output;
}
/// The display names a drawing by its component, a table by its own node.
fn control(tree: @import("../body/tree.zig").Tree, node: usize) !usize {
    var next: ?usize = if (node < tree.nodes.len) node else null;
    while (next) |index| : (next = tree.nodes[index].parent)
        if (tree.nodes[index].record.value == .control_header) return index;
    return error.InvalidObjectOrderTarget;
}

test "HWP5 object order rewrites only the values of floating drawings" {
    const a = std.testing.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/shaperect.hwp", a, .limited(8_000_000));
    defer a.free(input);
    var source = try @import("../text_source.zig").Source.open(a, input);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    const sources = @import("drawing_sources.zig");
    const version = source.header.version();
    const before = try sources.read(a, raw, version);
    defer a.free(before);
    try std.testing.expect(before.len > 1);
    var first = before[0];
    var top = before[0].z_order;
    for (before) |row| {
        if (row.z_order < first.z_order) first = row;
        top = @max(top, row.z_order);
    }
    const bytes = (try write(a, raw, version, .{ .section = 0, .node = first.component_node, .place = .front, .revision = 0 })) orelse return error.TestExpectedChange;
    defer a.free(bytes);
    const after = try sources.read(a, bytes, version);
    defer a.free(after);
    for (before, after) |old, new| {
        var expected = old;
        if (old.control_node == first.control_node) expected.z_order = top + 1;
        try std.testing.expectEqualDeep(expected, new);
    }
}
