//! Changes the pages that show a header or a footer. The text in it stays.
const std = @import("std");
const model = @import("../../model/document.zig");
const Tree = @import("../body/tree.zig").Tree;
const rules = @import("../body/control_rules.zig");
const values = @import("../../model/control_insertion.zig");
const append = @import("../record_writer.zig").append;

pub const Written = struct { raw: []u8, control: u32 };

pub fn write(a: std.mem.Allocator, tree: Tree, current: model.Section, value: values.PageAreaPages, limit: usize) !Written {
    if (value.paragraph >= current.paragraphs.len) return error.InvalidParagraph;
    var node: ?usize = try current.paragraphs[value.paragraph].originalNode();
    const area = while (node) |index| : (node = tree.nodes[index].parent) {
        if (tree.nodes[index].record.value != .control_header) continue;
        const id = tree.nodes[index].record.value.control_header.id;
        if (id == rules.id("head") or id == rules.id("foot")) break index;
    } else return error.MissingPageArea;
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    for (tree.nodes, 0..) |item, index| {
        const record = item.record.framing;
        if (index != area) {
            try out.appendSlice(a, record.raw);
            continue;
        }
        if (record.payload.len < 8) return error.MissingPageArea;
        const payload = try a.dupe(u8, record.payload);
        defer a.free(payload);
        payload[4] = (payload[4] & ~@as(u8, 3)) | @backingInt(value.pages);
        try append(a, &out, record.tag, record.level, payload, limit);
    }
    return .{ .raw = try out.toOwnedSlice(a), .control = @intCast(area) };
}
