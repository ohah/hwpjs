//! Table 69 and Table 107. A retained inline picture keeps
//! its existing record bytes and BinData ordinal. No second authoring path.
const std = @import("std");
const Tree = @import("../body/tree.zig").Tree;
const Version = @import("../version.zig").Version;
const unsupported = error.UnsupportedPictureInsertionHost;

const Frame = struct { width: u32, height: u32, ordinal: u16, instance: u32 };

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
    const value = try @import("../body/shape_picture.zig").Picture.parse(raw, .interleaved, .base73);
    const ordinal = value.image.bin_data_id;
    if (ordinal == 0 or (new_ordinal != null and ordinal >= new_ordinal.?) or value.crop[2] <= 0 or value.crop[3] <= 0) return unsupported;
    const unit = @import("image_insertion_profile.zig").units_per_pixel;
    // Reconstruct the existing inline writer profile, including the absolute
    // frame, identity matrices, uncropped raster and version-specific tail.
    const expected = try @import("image_insertion_records.zig").create(
        version,
        .{ .width = common.width, .height = common.height },
        .{ .width = @as(u32, @intCast(value.crop[2])) / unit, .height = @as(u32, @intCast(value.crop[3])) / unit },
        ordinal,
        common.instance_id,
    );
    if (!std.mem.eql(u8, ctrl.record.framing.payload, &expected.control) or
        !std.mem.eql(u8, tree.nodes[control + 1].record.framing.payload, &expected.component) or
        !std.mem.eql(u8, raw, expected.picture[0..expected.picture_len])) return unsupported;
    return .{
        .frame = .{ .width = common.width, .height = common.height, .ordinal = ordinal, .instance = common.instance_id },
        .payloads = expected,
    };
}
