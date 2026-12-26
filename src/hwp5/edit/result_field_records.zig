//! The control of a new calculation and its two marks. The values follow calculations that Hancom
//! Office saved.
const std = @import("std");
const values = @import("../../model/control_insertion.zig");
const anchor = @import("../body/object_anchor_write.zig");
const append = @import("../record_writer.zig").append;

pub const formula_id = @import("../body/control_rules.zig").id("%fmu");
/// The kind that the end mark repeats.
const kind = 8;

pub const begin = anchor.extended(3, formula_id);
pub const end = anchor.extended(4, (formula_id & 0x00ffffff) | kind << 24);

/// `level` is where the controls of the paragraph stand. The caller owns the record.
pub fn create(a: std.mem.Allocator, field: values.ResultField, instance: u32, level: u10, limit: usize) ![]u8 {
    // No saved file shows how HWP writes the format of a date.
    if (field.field != .formula) return error.UnsupportedDateField;
    const line = try field.command(a);
    defer a.free(line);
    const command = try std.unicode.utf8ToUtf16LeAlloc(a, line);
    defer a.free(command);
    const properties: @import("../body/field_start.zig").Properties = .{ .attributes = 0, .other = kind, .command = "", .instance_id = instance, .extra = &.{ 0, 0, 0, 0 } };
    const body = try properties.withCommand(a, std.mem.sliceAsBytes(command), 0);
    defer a.free(body);
    const payload = try a.alloc(u8, 4 + body.len);
    defer a.free(payload);
    std.mem.writeInt(u32, payload[0..4], formula_id, .little);
    @memcpy(payload[4..], body);
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    try append(a, &out, 71, level, payload, limit);
    return out.toOwnedSlice(a);
}

test "a new HWP5 calculation has the bytes of a saved one" {
    const a = std.testing.allocator;
    const record = try create(a, .{ .field = .formula, .expression = "=SUM(B?:E?)", .text = "67.5" }, 0x50e2196f, 3, 4096);
    defer a.free(record);
    const saved = "756d6625000000000816003d00530055004d00280042003f003a0045003f0029003f003f00250067002c003b003b00360037002e0035006f19e25000000000";
    var expected: [saved.len / 2]u8 = undefined;
    try std.testing.expectEqualSlices(u8, try std.fmt.hexToBytes(&expected, saved), record[4..]);
    var marks: [32]u8 = undefined;
    try std.testing.expectEqualSlices(u8, try std.fmt.hexToBytes(&marks, "0300756d662500000000000000000300" ++ "0400756d660800000000000000000400"), &(begin ++ end));
}
