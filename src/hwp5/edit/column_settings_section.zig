//! New columns for the text that one column definition holds. The line caches of the section
//! go, because every line gets a new width.
const std = @import("std");
const model = @import("../../model/document.zig");
const Tree = @import("../body/tree.zig").Tree;
const Version = @import("../version.zig").Version;
const Columns = @import("../../model/control_insertion.zig").Columns;
const column_id = @import("../body/column_def.zig").control_id;

pub const Written = struct { raw: []u8, control: u32 };

/// The definition that holds at a paragraph is the last one before its end.
pub fn write(a: std.mem.Allocator, raw: []const u8, version: Version, tree: Tree, current: model.Section, paragraph: usize, value: Columns) !Written {
    const last = try current.paragraphs[paragraph].originalNode();
    var found: ?u32 = null;
    for (tree.nodes, 0..) |node, index| {
        if (node.record.value != .control_header or node.record.value.control_header.id != column_id) continue;
        const owner = node.parent orelse continue;
        // Cells and boxes have definitions of their own.
        if (tree.nodes[owner].parent != null or owner > last) continue;
        found = @intCast(index);
    }
    const control = found orelse return error.MissingColumnDefinition;
    // Columns of one width keep the gap, others a width and a gap for each, behind their flags.
    const widths = value.widths orelse &.{};
    const own = widths.len != 0;
    const payload = try a.alloc(u8, 14 + if (own) widths.len * 4 else 2);
    defer a.free(payload);
    @memset(payload, 0);
    std.mem.writeInt(u32, payload[0..4], column_id, .little);
    const equal_width: u16 = if (own) 0 else 0x1000;
    std.mem.writeInt(u16, payload[4..6], equal_width | @as(u16, value.count) << 2, .little);
    if (!own) std.mem.writeInt(u16, payload[6..8], @intCast(value.gap), .little);
    for (widths, 0..) |part, index| {
        std.mem.writeInt(u16, payload[8 + index * 4 ..][0..2], part.width, .little);
        std.mem.writeInt(u16, payload[10 + index * 4 ..][0..2], part.gap, .little);
    }
    if (value.line == .solid) {
        payload[payload.len - 6] = 1;
        payload[payload.len - 5] = 1; // 0.12 mm
    }
    return .{ .raw = try @import("page_settings_section.zig").rewrite(a, raw, version, control, payload), .control = control };
}
