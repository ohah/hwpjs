//! The control of a new field that asks for its text, and its two marks. No saved file with one is
//! at hand: the values follow the published field table, the end mark that readers accept, and
//! what the same field holds in HWPX.
const std = @import("std");
const values = @import("../../model/control_insertion.zig");
const anchor = @import("../body/object_anchor_write.zig");
const append = @import("../record_writer.zig").append;

pub const id = @import("../body/control_rules.zig").id("%clk");
pub const reference_id = @import("../body/control_rules.zig").id("%xrf");
/// The kind that the end mark repeats.
const kind = 9;
const editable = 1;
const modified = 0x8000;

pub const Fragment = struct {
    allocator: std.mem.Allocator,
    records: []u8,
    count: u32,
    /// Where the field begins and ends in the text.
    pub fn marks(value: values.Values) [2][16]u8 {
        if (value.reference != null) return .{ anchor.extended(3, reference_id), anchor.extended(4, reference_id & 0x00ffffff) };
        return .{ anchor.extended(3, id), anchor.extended(4, (id & 0x00ffffff) | kind << 24) };
    }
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

/// A field that shows something else of the document. The text that it shows is not in its record.
pub fn createReference(a: std.mem.Allocator, reference: values.Reference, instance: u32, level: u10, limit: usize) !Fragment {
    const text = try reference.command(a);
    defer a.free(text);
    const command = try std.unicode.utf8ToUtf16LeAlloc(a, text);
    defer a.free(command);
    const properties: @import("../body/field_start.zig").Properties = .{ .attributes = 0, .other = 0, .command = "", .instance_id = instance, .extra = &.{ 0, 0, 0, 0 } };
    const body = try properties.withCommand(a, std.mem.sliceAsBytes(command), 0);
    defer a.free(body);
    const payload = try a.alloc(u8, 4 + body.len);
    defer a.free(payload);
    std.mem.writeInt(u32, payload[0..4], reference_id, .little);
    @memcpy(payload[4..], body);
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    try append(a, &out, 71, level, payload, limit);
    return .{ .allocator = a, .records = try out.toOwnedSlice(a), .count = 1 };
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
