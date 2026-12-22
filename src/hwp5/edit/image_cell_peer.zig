//! Table 69 and Table 107. A retained inline picture keeps
//! its existing record bytes and BinData ordinal. No second authoring path.
const std = @import("std");
const Tree = @import("../body/tree.zig").Tree;
const Version = @import("../version.zig").Version;
const unsupported = error.UnsupportedPictureInsertionHost;

const Size = @import("../../image/image_insertion.zig").Size;
const profile = @import("image_insertion_profile.zig");
pub const Source = struct {
    ordinal: u16,
    crop: [4]i32,
    dimensions: ?Size,

    pub fn fits(self: Source, size: Size) bool {
        const r: @import("../../model/picture_crop_rectangle.zig").Rectangle = .{
            .left = self.crop[0],
            .top = self.crop[1],
            .right = self.crop[2],
            .bottom = self.crop[3],
        };
        return r.fits(size.width, size.height);
    }
};

/// The last visible source pixel need not be the last pixel in the bitmap.
pub fn source(raw: []const u8, version: Version) !Source {
    const value = try @import("../body/shape_picture.zig").Picture.parse(raw, .interleaved, .with_instance78);
    var reader: @import("../../binary/reader.zig").Reader = .{ .bytes = value.extra };
    const tail = try @import("../body/picture_tail.zig").Tail.read(&reader, switch (try profile.layout(version)) {
        .effects_only => null,
        .dimensions8 => .dimensions8,
        .with_alpha9 => .with_alpha9,
    });
    if (reader.offset != value.extra.len or tail.effects.flags != 0 or value.image.bin_data_id == 0) return unsupported;
    const result: Source = .{
        .ordinal = value.image.bin_data_id,
        .crop = value.crop,
        .dimensions = if (tail.properties) |properties| .{
            .width = properties.width,
            .height = properties.height,
        } else null,
    };
    if (result.dimensions) |d| {
        if (d.width % profile.units_per_pixel != 0 or d.height % profile.units_per_pixel != 0) return unsupported;
    }
    if (!result.fits(result.dimensions orelse .{ .width = std.math.maxInt(i32), .height = std.math.maxInt(i32) })) return unsupported;
    return result;
}

const Frame = struct { width: u32, height: u32, original: Size, ordinal: u16, instance: u32 };

pub fn checkedFrame(tree: Tree, version: Version, control: usize, width: u32, height: u32, new_ordinal: ?u16) !Frame {
    return (try check(tree, version, control, width, height, new_ordinal)).frame;
}

const Checked = struct { frame: Frame, payloads: @import("image_insertion_records.zig").Payloads };

pub fn check(tree: Tree, version: Version, control: usize, width: u32, height: u32, new_ordinal: ?u16) !Checked {
    const ctrl = tree.nodes[control];
    // The retained-picture paragraph check has already proved CTRL → $pic → 85.
    if (ctrl.subtree_end != control + 3 or ctrl.record.framing.level != 3 or
        tree.nodes[control + 1].record.framing.level != 4 or tree.nodes[control + 2].record.framing.level != 5) return unsupported;
    const common = try @import("../body/object_common.zig").parseControl(ctrl.record.value.control_header);
    if (common.width > width or common.height > height) return unsupported;
    const raw = tree.nodes[control + 2].record.framing.payload;
    const parsed = try source(raw, version);
    const ordinal = parsed.ordinal;
    if (new_ordinal != null and ordinal >= new_ordinal.?) return unsupported;
    const records = @import("image_insertion_records.zig");
    const shape = try @import("../body/shape_component.zig").Component.parse(tree.nodes[control + 1].record.framing.payload, .double_id);
    const original: Size = .{ .width = shape.original_width, .height = shape.original_height };
    if (original.width > width or original.height > height or shape.rendering.pairs.count() != 1) return unsupported;
    var expected = try records.withCrop(version, original, parsed.dimensions, parsed.crop, ordinal, common.instance_id);
    const scale = shape.rendering.pairs.get(0).?.scale.bits;
    try records.resized(&expected, original, .{ .width = common.width, .height = common.height }, .{ scale[0], scale[4] });
    if (!std.mem.eql(u8, ctrl.record.framing.payload, &expected.control) or
        !std.mem.eql(u8, tree.nodes[control + 1].record.framing.payload, &expected.component) or
        !std.mem.eql(u8, raw, expected.picture[0..expected.picture_len])) return unsupported;
    return .{
        .frame = .{ .original = original, .width = common.width, .height = common.height, .ordinal = ordinal, .instance = common.instance_id },
        .payloads = expected,
    };
}
