//! Adds a tab definition with one stop to DocInfo.
const std = @import("std");
const mappings = @import("../docinfo/id_mappings.zig");
const Version = @import("../version.zig").Version;
const tag = 22;

pub const Written = struct { bytes: []u8, id: u32 };
pub fn write(a: std.mem.Allocator, info: []const u8, version: Version, value: @import("../../model/tab_stop.zig").Values, limit: usize) !Written {
    var it = @import("../record.zig").Iterator.init(info, .{});
    var mapping: ?usize = null;
    var declared: i32 = 0;
    var insertion: usize = 0;
    var count: u32 = 0;
    while (try it.next()) |record| {
        const end = record.offset + record.raw.len;
        if (record.tag == 17) {
            declared = (try mappings.IdMappings.parse(record.payload, version)).get(.tab_def) orelse return error.MissingIdMappings;
            mapping = end - record.payload.len + @backingInt(mappings.Field.tab_def) * 4;
        }
        // Resources stand in the order of their tags.
        if (record.tag >= 17 and record.tag <= tag) insertion = end;
        count += @intFromBool(record.tag == tag);
    }
    if (declared != count) return error.ResourceCountMismatch;
    var payload: [16]u8 = @splat(0);
    std.mem.writeInt(u32, payload[4..8], 1, .little);
    // Stops count twice as many units as the text.
    std.mem.writeInt(u32, payload[8..12], value.position * 2, .little);
    payload[12] = @backingInt(value.@"align");
    payload[13] = @backingInt(value.leader);
    return .{ .bytes = try @import("docinfo_resource_append.zig").write(a, info, insertion, mapping orelse return error.MissingIdMappings, declared, tag, &payload, limit), .id = count };
}
