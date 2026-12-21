//! Cell edits retain their neighbors. A frame that looks like the writer's
//! spec24 OLE or inline picture still needs a distinct, current BinData stream.
const std = @import("std");
const candidate = @import("../chart/candidate_snapshot.zig");
const unsupported = error.UnsupportedCellChartResource;

/// Use the *previous* resource set. A newly appended stream must never make
/// a dangling reference in another cell appear valid. The section writer
/// independently proves the exact owner chain, marker and component bytes.
pub fn require(a: std.mem.Allocator, session: anytype, state: anytype, section: usize, paragraph: usize) !void {
    return check(a, session, state, section, paragraph, false);
}

const raster = @import("../../image/picture_input.zig");
const picture = @import("../body/shape_picture.zig");
const Index = @import("binary_resource_index.zig").Index;

fn pictureId(a: std.mem.Allocator, index: *const Index, ordinal: u16, expected: raster.PixelSize, total: *usize) !u16 {
    const id = index.physicalId(ordinal) catch return error.UnsupportedCellPictureResource;
    const item = index.records[ordinal - 1];
    if (id == 0 or item.attributes != 0x21 or item.data != .embedding or item.extra.len != 0)
        return error.UnsupportedCellPictureResource;
    const limit = @min(raster.max_image_bytes, candidate.max_total_resource_bytes -| total.*);
    const bytes = try index.read(a, ordinal, limit);
    defer a.free(bytes);
    total.* += bytes.len;
    const actual = try raster.inspectRaster(bytes, limit);
    const ext = item.data.embedding.extension_utf16;
    if (!std.meta.eql(expected, actual.pixels) or actual.media.extension.len * 2 != ext.len)
        return error.UnsupportedCellPictureResource;
    for (actual.media.extension, 0..) |v, i|
        if (std.mem.readInt(u16, ext[i * 2 ..][0..2], .little) != v) return error.UnsupportedCellPictureResource;
    return id;
}

pub fn check(a: std.mem.Allocator, session: anytype, state: anytype, section: usize, paragraph: usize, inserting_picture: bool) !void {
    if (section >= state.decoded.len or section >= state.document.sections.len) return error.InvalidSection;
    const part = state.document.sections[section];
    if (paragraph >= part.paragraphs.len) return error.InvalidParagraph;
    const parent = part.paragraphs[paragraph].parent_node orelse return;
    var tree = try @import("source_tree.zig").parse(a, state.decoded[section], state.source.header.version(), .{});
    defer tree.deinit(a);
    if (parent >= tree.nodes.len) return error.SourceBindingMismatch;
    const ctrl = tree.nodes[parent];
    if (ctrl.record.value != .control_header or ctrl.record.value.control_header.id != @import("../body/control_rules.zig").table_id) return error.SourceBindingMismatch;
    const members = tree.nodes[parent + 1 .. ctrl.subtree_end];
    // Preserve the pre-existing picture-only policy, including several
    // inline images in the same paragraph.
    if (inserting_picture) {
        for (members) |member| {
            if (member.record.framing.tag == @import("../body/ole.zig").tag or member.record.framing.tag == 88) break;
        } else return;
    }
    var ordinals: std.AutoHashMapUnmanaged(u16, ?raster.PixelSize) = .empty;
    defer ordinals.deinit(a);
    for (members) |member| {
        const f = member.record.framing;
        if (f.tag != @import("../body/ole.zig").tag and f.tag != picture.tag) continue;
        if (ordinals.count() == candidate.max_sites) return error.LimitExceeded;
        if (f.tag == picture.tag) {
            const v = try picture.Picture.parse(f.payload, .interleaved, .base73);
            const unit = @import("image_insertion_profile.zig").units_per_pixel;
            if (v.image.bin_data_id == 0 or v.crop[0] != 0 or v.crop[1] != 0 or v.crop[2] <= 0 or v.crop[3] <= 0 or
                @rem(v.crop[2], unit) != 0 or @rem(v.crop[3], unit) != 0) return error.UnsupportedCellPictureResource;
            const entry = try ordinals.getOrPut(a, v.image.bin_data_id);
            if (entry.found_existing) return error.UnsupportedCellPictureResource;
            entry.value_ptr.* = .{ .width = @as(u32, @intCast(v.crop[2])) / unit, .height = @as(u32, @intCast(v.crop[3])) / unit };
        } else {
            const ole = try @import("../body/ole.zig").Properties.read(f.payload, .{ .explicit = .spec24 });
            const entry = try ordinals.getOrPut(a, ole.bin_data_id);
            if (ole.bin_data_id == 0 or entry.found_existing) return unsupported;
            entry.value_ptr.* = null;
        }
    }
    if (ordinals.count() == 0) return;
    var source = try @import("../chart/created_resource_read.zig").prepare(a, session, !state.chart_resources.empty());
    defer source.deinit(a);
    var index = try @import("binary_resource_index.zig").Index.init(a, source.get(&state.source));
    defer index.deinit(a);
    var ids: std.AutoHashMapUnmanaged(u16, void) = .empty;
    defer ids.deinit(a);
    var total: usize = 0;
    var iter = ordinals.iterator();
    while (iter.next()) |entry| {
        const ordinal = entry.key_ptr.*;
        const id = if (entry.value_ptr.*) |pixels|
            try pictureId(a, &index, ordinal, pixels, &total)
        else blk: {
            const item = try candidate.inspect(a, &index, ordinal, &total);
            if (item.state != .modern_chart or item.resource_sha256 == null or item.presentation_streams != 1) return unsupported;
            break :blk item.physical_id orelse return unsupported;
        };
        if ((try ids.getOrPut(a, id)).found_existing) return unsupported;
    }
}
