//! The control of a new field that asks for its text, and its two marks. No saved file with one is
//! at hand: the values follow the published field table, the end mark that readers accept, and
//! what the same field holds in HWPX.
const std = @import("std");
const values = @import("../../model/control_insertion.zig");
const anchor = @import("../body/object_anchor_write.zig");
const append = @import("../record_writer.zig").append;

pub const id = @import("../body/control_rules.zig").id("%clk");
/// The kind that the end mark repeats.
const kind = 9;
const editable = 1;
const modified = 0x8000;

pub const Fragment = struct {
    allocator: std.mem.Allocator,
    records: []u8,
    count: u32,
    pub const begin = anchor.extended(3, id);
    pub const end = anchor.extended(4, (id & 0x00ffffff) | kind << 24);
    pub fn deinit(self: *Fragment) void {
        self.allocator.free(self.records);
        self.* = undefined;
    }
};

/// The name of a control: a parameter set with one text in it.
pub fn nameData(a: std.mem.Allocator, text: []const u8) ![]u8 {
    const name = try std.unicode.utf8ToUtf16LeAlloc(a, text);
    defer a.free(name);
    const data = try a.alloc(u8, 12 + name.len * 2);
    for ([_]u16{ 0x021b, 1, 0, 0x4000, 1, @intCast(name.len) }, 0..) |word, index| std.mem.writeInt(u16, data[index * 2 ..][0..2], word, .little);
    @memcpy(data[12..], std.mem.sliceAsBytes(name));
    return data;
}

/// `level` is where the controls of the paragraph stand.
pub fn create(a: std.mem.Allocator, field: values.ClickField, instance: u32, level: u10, limit: usize) !Fragment {
    const text = try @import("../../hwpx/named_field_create.zig").commandValue(a, .{ .direction = field.guide, .memo = field.help });
    defer a.free(text);
    const command = try std.unicode.utf8ToUtf16LeAlloc(a, text);
    defer a.free(command);
    const attributes: u32 = editable | if (field.length == 0) @as(u32, 0) else modified;
    const properties: @import("../body/field_start.zig").Properties = .{ .attributes = attributes, .other = kind, .command = "", .instance_id = instance, .extra = &.{ 0, 0, 0, 0 } };
    const body = try properties.withCommand(a, std.mem.sliceAsBytes(command), attributes);
    defer a.free(body);
    const payload = try a.alloc(u8, 4 + body.len);
    defer a.free(payload);
    std.mem.writeInt(u32, payload[0..4], id, .little);
    @memcpy(payload[4..], body);
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    try append(a, &out, 71, level, payload, limit);
    if (field.name.len != 0) {
        const data = try nameData(a, field.name);
        defer a.free(data);
        try append(a, &out, 87, level + 1, data, limit);
    }
    return .{ .allocator = a, .records = try out.toOwnedSlice(a), .count = if (field.name.len == 0) 1 else 2 };
}
