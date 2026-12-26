//! Adds a tab definition to DocInfo.
const std = @import("std");
const mappings = @import("../docinfo/id_mappings.zig");
const Version = @import("../version.zig").Version;
const model = @import("../../model/tab_stop.zig");
const tag = 22;

pub const Written = struct { bytes: []u8, id: u32 };
pub fn write(a: std.mem.Allocator, info: []const u8, version: Version, value: model.Values, limit: usize) !Written {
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
    var one: [1]model.Stop = undefined;
    const stops = value.list(&one);
    var buffer: [8 + model.max_stops * 8]u8 = @splat(0);
    if (stops.len > model.max_stops) return error.InvalidControlInsertRequest;
    const payload = buffer[0 .. 8 + stops.len * 8];
    payload[0] = @as(u8, @intFromBool(value.auto_left)) | @as(u8, @intFromBool(value.auto_right)) << 1;
    std.mem.writeInt(u32, payload[4..8], @intCast(stops.len), .little);
    for (stops, 0..) |stop, index| {
        const at = payload[8 + index * 8 ..][0..8];
        // Stops count twice as many units as the text.
        std.mem.writeInt(u32, at[0..4], stop.position * 2, .little);
        at[4] = @backingInt(stop.@"align");
        at[5] = @backingInt(stop.leader);
    }
    return .{ .bytes = try @import("docinfo_resource_append.zig").write(a, info, insertion, mapping orelse return error.MissingIdMappings, declared, tag, payload, limit), .id = count };
}
