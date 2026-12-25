//! Adds a numbering definition to DocInfo. The field values are those of saved definitions.
const std = @import("std");
const model = @import("../../model/numbering_definition.zig");
const mappings = @import("../docinfo/id_mappings.zig");
const Version = @import("../version.zig").Version;

// Left, as wide as the number, with a hanging text.
const shape = 0b1100;
const format_shift = 5;
const text_offset = 50;
const same_letters = 0xffffffff;

pub const Written = struct { bytes: []u8, id: u16 };

pub fn write(a: std.mem.Allocator, info: []const u8, version: Version, value: model.Values, limit: usize) !Written {
    var it = @import("../record.zig").Iterator.init(info, .{});
    var count: u16 = 0;
    var declared: ?i32 = null;
    var mapping: usize = 0;
    var insertion: usize = 0;
    while (try it.next()) |record| {
        if (record.tag == 17) {
            declared = (try mappings.IdMappings.parse(record.payload, version)).get(.numbering) orelse return error.MissingIdMappings;
            mapping = record.offset + record.raw.len - record.payload.len + @backingInt(mappings.Field.numbering) * 4;
        }
        // Resources stand in the order of their tags, and numberings have 23.
        if (record.tag >= 17 and record.tag <= 23) insertion = record.offset + record.raw.len;
        count += @intFromBool(record.tag == 23);
    }
    if (declared == null or declared.? != count) return error.ResourceCountMismatch;
    var payload: std.ArrayList(u8) = .empty;
    defer payload.deinit(a);
    for (value.levels) |level| {
        const text = try std.unicode.utf8ToUtf16LeAlloc(a, level.text);
        defer a.free(text);
        var head: [14]u8 = @splat(0);
        std.mem.writeInt(u32, head[0..4], shape | @as(u32, @backingInt(level.format)) << format_shift, .little);
        std.mem.writeInt(u16, head[6..8], text_offset, .little);
        std.mem.writeInt(u32, head[8..12], same_letters, .little);
        std.mem.writeInt(u16, head[12..14], @intCast(text.len), .little);
        try payload.appendSlice(a, &head);
        try payload.appendSlice(a, std.mem.sliceAsBytes(text));
    }
    try payload.appendSlice(a, &.{ 1, 0 });
    // 5.0.2.5 added a first number for each level.
    if (version.raw >= 0x05000205) for (0..model.levels) |_| try payload.appendSlice(a, &.{ 1, 0, 0, 0 });
    return .{ .bytes = try @import("docinfo_resource_append.zig").write(a, info, insertion, mapping, declared.?, 23, payload.items, limit), .id = count + 1 };
}
