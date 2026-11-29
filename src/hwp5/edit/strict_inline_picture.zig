//! Source proof for the exact inline-picture profile emitted by the HWP5 writer.
const std = @import("std");
const Version = @import("../version.zig").Version;
const Tree = @import("../body/tree.zig").Tree;
const Links = @import("../body/control_links.zig").Links;
const rules = @import("../body/control_rules.zig");
const picture_record = @import("../body/shape_picture.zig");
const writer = @import("image_insertion_records.zig");
const units_per_pixel = @import("image_insertion_profile.zig").units_per_pixel;

pub const Geometry = struct { unit: usize, width: u32, height: u32 };
pub const Owner = struct {
    paragraph_node: usize,
    control_node: usize,
    geometry: Geometry,
};

/// Links resolve serialized text anchors to their physical control owners.
/// The caller owns the returned array, ordered by paragraph and source unit.
pub fn collect(a: std.mem.Allocator, tree: Tree, version: Version) ![]Owner {
    var links = try Links.build(a, tree);
    defer links.deinit(a);
    var owners: std.ArrayList(Owner) = .empty;
    errdefer owners.deinit(a);
    for (links.items) |link| {
        if (link.header_id != rules.drawing_id) continue;
        if (link.identity != .exact or link.id != rules.drawing_id or link.code != 11 or
            tree.nodes[link.paragraph_node].parent != null)
            return error.UnsupportedStrictPicture;
        const control_index = link.control_node;
        const control = tree.nodes[control_index];
        if (control.subtree_end != control_index + 3) return error.UnsupportedStrictPicture;
        const component = tree.nodes[control_index + 1];
        const leaf = tree.nodes[control_index + 2];
        if (component.parent != control_index or leaf.parent != control_index + 1 or
            component.record.framing.tag != @import("../body/shape_component.zig").tag or
            leaf.record.framing.tag != picture_record.tag)
            return error.UnsupportedStrictPicture;
        const object = try @import("../body/object_common.zig").parseControl(control.record.value.control_header);
        const picture = try picture_record.Picture.parse(leaf.record.framing.payload, .interleaved, .with_instance78);
        const right = std.math.cast(u32, picture.crop[2]) orelse return error.UnsupportedStrictPicture;
        const bottom = std.math.cast(u32, picture.crop[3]) orelse return error.UnsupportedStrictPicture;
        if (right % units_per_pixel != 0 or bottom % units_per_pixel != 0) return error.UnsupportedStrictPicture;
        const canonical = writer.create(
            version,
            .{ .width = object.width, .height = object.height },
            .{ .width = right / units_per_pixel, .height = bottom / units_per_pixel },
            picture.image.bin_data_id,
            object.instance_id,
        ) catch return error.UnsupportedStrictPicture;
        const raw_text = tree.nodes[link.text_node].record.value.text.raw;
        const start = link.start_unit * 2;
        if (!std.mem.eql(u8, raw_text[start..][0..16], &canonical.text_control) or
            !std.mem.eql(u8, control.record.framing.payload, &canonical.control) or
            !std.mem.eql(u8, component.record.framing.payload, &canonical.component) or
            !std.mem.eql(u8, leaf.record.framing.payload, canonical.picture[0..canonical.picture_len]))
            return error.UnsupportedStrictPicture;
        try owners.append(a, .{
            .paragraph_node = link.paragraph_node,
            .control_node = control_index,
            .geometry = .{ .unit = link.start_unit, .width = object.width, .height = object.height },
        });
    }
    return owners.toOwnedSlice(a);
}
