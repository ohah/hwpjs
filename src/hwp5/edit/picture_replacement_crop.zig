//! Match the existing HWP5 zero-dimension raster fallback when replacing its BinData.
const std = @import("std");
const Picture = @import("../body/shape_picture.zig").Picture;
const Tree = @import("../body/tree.zig").Tree;
const Version = @import("../version.zig").Version;
const raster_basis = @import("picture_raster_basis.zig");
const crop = @import("picture_crop.zig");
const Rect = @import("../../model/picture_crop_rectangle.zig").Rectangle;

fn extent(resource: []const u8, limit: usize) !@import("../../image/image_insertion.zig").Size {
    const raster = try @import("../../image/picture_input.zig").inspectRaster(resource, limit);
    return @import("image_insertion_profile.zig").sourceSize(raster.pixels);
}

pub fn remap(a: std.mem.Allocator, tree: Tree, picture_node: usize, version: Version, old: []const u8, compressed: bool, replacement: []const u8, limit: usize, output: []u8) !void {
    if (version.raw != raster_basis.zero_basis_version) return;
    const node = tree.nodes[picture_node];
    const component_node = node.parent orelse return;
    const layout = @import("../body/shape_validation.zig").componentLayout(tree, component_node) catch return;
    const owner = @import("../body/shape_component.zig").Component.parse(tree.nodes[component_node].record.framing.payload, layout) catch return;
    const picture = Picture.parse(node.record.framing.payload, .interleaved, .with_instance78) catch return;
    var reader: @import("../../binary/reader.zig").Reader = .{ .bytes = picture.extra };
    const tail = @import("../body/picture_tail.zig").Tail.read(&reader, .with_alpha9) catch return;
    const properties = tail.properties orelse return;
    if (reader.offset != picture.extra.len or !raster_basis.usesRaster(version, owner.attributes, properties.width, properties.height)) return;
    const after = extent(replacement, limit) catch return;
    const decoded = if (compressed) @import("../compressed_stream.zig").decode(a, old, limit) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return,
    } else null;
    defer if (decoded) |bytes| a.free(bytes);
    const before = extent(decoded orelse old, limit) catch return;
    if (std.meta.eql(before, after) or after.width > std.math.maxInt(i32) or after.height > std.math.maxInt(i32)) return;
    const rect: Rect = .{ .left = picture.crop[0], .top = picture.crop[1], .right = picture.crop[2], .bottom = picture.crop[3] };
    if (!rect.fits(before.width, before.height)) return;
    const mapped = try rect.remap(before.width, before.height, after.width, after.height);
    try crop.writeRectPayload(output, .{ .left = @intCast(mapped.left), .top = @intCast(mapped.top), .right = @intCast(mapped.right), .bottom = @intCast(mapped.bottom) });
}
