//! Zone styles of a table (`cellzoneList`) after its grid lines move. A zone that
//! keeps no cell is removed. The border reference and unknown attributes stay.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const writer = @import("xml_source_writer.zig");
const lines = @import("../model/table_zone_lines.zig");
const names = [_][]const u8{ "startRowAddr", "startColAddr", "endRowAddr", "endColAddr" };
const unsupported = error.UnsupportedSourceTableStructure;

fn listOf(t: *const Tree, table: usize) !?usize {
    var missing: usize = 0;
    var duplicate: usize = 0;
    const list = fields.uniqueChild(t, table, "cellzoneList", &missing, &duplicate);
    if (duplicate != 0) return unsupported;
    return list;
}

pub fn appendChanges(a: std.mem.Allocator, t: *const Tree, table: usize, move: lines.Move, changes: *std.ArrayList(writer.Change), limit: usize) !void {
    const list = try listOf(t, table) orelse return;
    const begin = changes.items.len;
    var kept: usize = 0;
    var cursor = t.elements[list].first_child;
    while (cursor) |node| : (cursor = t.elements[node].next_sibling) {
        if (!fields.childIs(t, node, "cellzone")) return unsupported;
        var values: [4]u32 = undefined;
        for (names, &values) |name, *value| value.* = try fields.optionalUnsigned(a, t, node, name, 4096) orelse return unsupported;
        const zone: lines.Bounds = .{ .start_row = values[0], .start_column = values[1], .end_row = values[2], .end_column = values[3] };
        if (!move.fits(zone)) return unsupported;
        const element = t.elements[node];
        if (move.apply(zone)) |next| {
            kept += 1;
            const after = [_]u32{ next.start_row, next.start_column, next.end_row, next.end_column };
            if (std.mem.eql(u32, &values, &after)) continue;
            const tag = try @import("xml_unsigned_attributes_write.zig").write(a, t, node, &names, after, limit);
            try changes.append(a, .{ .start = element.start_tag.start, .end = element.start_tag.end, .text = "", .serialized_xml = tag });
        } else try changes.append(a, .{ .start = element.start_tag.start, .end = element.end, .text = "", .serialized_xml = "" });
    }
    if (kept != 0 or changes.items.len == begin) return;
    const element = t.elements[list];
    changes.shrinkRetainingCapacity(begin);
    try changes.append(a, .{ .start = element.start_tag.start, .end = element.end, .text = "", .serialized_xml = "" });
}

test "HWPX table zones follow their cells and disappear with their only row" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const head = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'><p:tbl>";
    const tail = "<p:tr/></p:tbl></s:sec>";
    const one = "<p:cellzone startRowAddr='1' startColAddr='0' endRowAddr='1' endColAddr='1' borderFillIDRef='6'/>";
    const two = "<p:cellzone startRowAddr=\"0\" startColAddr=\"0\" endRowAddr=\"2\" endColAddr=\"0\" borderFillIDRef=\"7\"/>";
    const Case = struct { zones: []const u8, command: @import("../model/table_grid_edit_plan.zig").Command, expected: []const u8 };
    for ([_]Case{
        .{ .zones = one ++ two, .command = .{ .insert_row = 0 }, .expected = "<p:cellzoneList><p:cellzone startRowAddr='2' startColAddr='0' endRowAddr='2' endColAddr='1' borderFillIDRef='6'/><p:cellzone startRowAddr=\"1\" startColAddr=\"0\" endRowAddr=\"3\" endColAddr=\"0\" borderFillIDRef=\"7\"/></p:cellzoneList>" },
        .{ .zones = one ++ two, .command = .{ .delete_row = 1 }, .expected = "<p:cellzoneList><p:cellzone startRowAddr=\"0\" startColAddr=\"0\" endRowAddr=\"1\" endColAddr=\"0\" borderFillIDRef=\"7\"/></p:cellzoneList>" },
        .{ .zones = one, .command = .{ .delete_row = 1 }, .expected = "" },
        .{ .zones = one, .command = .{ .insert_row = 2 }, .expected = "<p:cellzoneList>" ++ one ++ "</p:cellzoneList>" },
        .{ .zones = two, .command = .{ .insert_column = 1 }, .expected = "<p:cellzoneList>" ++ two ++ "</p:cellzoneList>" },
    }) |case| {
        const source = try std.fmt.allocPrint(a, "{s}<p:cellzoneList>{s}</p:cellzoneList>{s}", .{ head, case.zones, tail });
        const t = try @import("section_tree.zig").parse(a, source, 0, 0, .{});
        var changes: std.ArrayList(writer.Change) = .empty;
        try appendChanges(a, &t, 1, try lines.command(a, 3, 2, case.command), &changes, 4096);
        try std.testing.expectEqualStrings(try std.mem.concat(a, u8, &.{ head, case.expected, tail }), try writer.write(a, source, changes.items, 4096));
    }
    const outside = try std.fmt.allocPrint(a, "{s}<p:cellzoneList>{s}</p:cellzoneList>{s}", .{ head, two, tail });
    const t = try @import("section_tree.zig").parse(a, outside, 0, 0, .{});
    var changes: std.ArrayList(writer.Change) = .empty;
    try std.testing.expectError(unsupported, appendChanges(a, &t, 1, try lines.command(a, 2, 2, .{ .insert_row = 0 }), &changes, 4096));
}
