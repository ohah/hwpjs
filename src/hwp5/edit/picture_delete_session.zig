//! Exact current ownership of a standalone original picture.
const std = @import("std");
const model = @import("../../model/document.zig");
const Version = @import("../version.zig").Version;
const Ticket = @import("../../model/history_mutation_epoch.zig").Ticket;
const rules = @import("../body/control_rules.zig");
const picture = @import("../body/shape_picture.zig");
const component = @import("../body/shape_component.zig");

pub const Observation = struct {
    binding: Ticket,
    section: usize,
    picture_node: usize,
    control_node: usize,
    paragraph_node: usize,
    paragraph: usize,
    source_unit: usize,
    current_unit: u32,
    instance_id: u32,
    resource_ordinal: u16,
    grouped: bool = false,
};

pub fn observe(a: std.mem.Allocator, decoded: []const []u8, version: Version, part: model.Section, section: usize, node: usize, binding: Ticket) !Observation {
    const raw = decoded[section];
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    if (node >= tree.nodes.len or tree.nodes[node].record.framing.tag != picture.tag)
        return error.UnsupportedPictureDeletionOwner;
    const component_node = tree.nodes[node].parent orelse return error.UnsupportedPictureDeletionOwner;
    const parent = tree.nodes[component_node].parent orelse return error.UnsupportedPictureDeletionOwner;
    const grouped = tree.nodes[parent].record.framing.tag == component.tag;
    const control = if (grouped) (tree.nodes[parent].parent orelse return error.UnsupportedPictureDeletionOwner) else parent;
    const paragraph_node = tree.nodes[control].parent orelse return error.UnsupportedPictureDeletionOwner;
    const control_value = tree.nodes[control].record.value;
    if (control_value != .control_header or control_value.control_header.id != rules.drawing_id or
        (!grouped and (tree.nodes[control].subtree_end - control != 3 or component_node != control + 1 or node != control + 2)) or
        tree.nodes[paragraph_node].parent != null or tree.nodes[paragraph_node].record.value != .header)
        return error.UnsupportedPictureDeletionOwner;
    const selected = try @import("../body/owned_record.zig").componentChild(tree, component_node, rules.id("$pic"), picture.tag);
    if (selected != node) return error.UnsupportedPictureDeletionOwner;
    const shape = try component.Component.parse(tree.nodes[component_node].record.framing.payload, if (grouped) .single_id else .double_id);
    const object = try @import("../body/object_common.zig").parseControl(control_value.control_header);
    if (shape.group_count != @as(u16, if (grouped) 1 else 0) or object.hasCaption() or object.instance_id == 0)
        return error.UnsupportedPictureDeletionOwner;
    if (object.sizeProtected() or (grouped and object.flags & 0x40000000 != 0)) return error.UnsupportedPictureProtectedHost;
    if (grouped) {
        if (version.raw != 0x05010001 or object.flags != 0x046a4508) return error.UnsupportedPictureDeletionOwner;
        _ = try @import("group_member_delete.zig").groupMember(tree, control, node, .picture);
    }

    const drawings = try @import("drawing_sources.zig").read(a, raw, version);
    defer a.free(drawings);
    for (drawings) |row| {
        if (row.instance_id == object.instance_id and row.control_node != control)
            return error.UnsupportedPictureDeletionAmbiguousOwner;
    }
    const anchors = try @import("drawing_anchor_positions.zig").read(a, raw, version, part.paragraphs);
    defer a.free(anchors);
    const anchor = for (anchors) |row| {
        if (row.control_node == control and row.component_node == (if (grouped) parent else component_node)) break row;
    } else return error.SourceBindingMismatch;
    if (anchor.paragraph >= part.paragraphs.len or part.paragraphs[anchor.paragraph].parent_node != null or
        try part.paragraphs[anchor.paragraph].originalNode() != paragraph_node)
        return error.UnsupportedPictureDeletionOwner;
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    for (links.items) |link| {
        if (link.control_node == control and link.paragraph_node == paragraph_node and
            link.start_unit == anchor.source_unit and link.code == 11 and link.identity == .exact and link.id == rules.drawing_id)
            break;
    } else return error.SourceBindingMismatch;

    var protection = try @import("text_source_protection.zig").read(a, decoded, version, section, part);
    defer protection.deinit(a);
    if (anchor.paragraph >= protection.protected_paragraphs.len or protection.protected_paragraphs[anchor.paragraph])
        return error.UnsupportedPictureProtectedHost;
    const fields = try @import("local_field_spans.zig").collectReadableBound(a, raw, version, part);
    defer a.free(fields);
    const end = try std.math.add(u32, anchor.current_unit, 8);
    for (fields) |field| {
        if (anchor.paragraph < field.begin.paragraph or anchor.paragraph > field.end.paragraph) continue;
        if ((anchor.paragraph != field.begin.paragraph or end >= field.begin.unit) and
            (anchor.paragraph != field.end.paragraph or anchor.current_unit <= field.end.unit))
            return error.UnsupportedPictureFieldHost;
    }
    for (part.picture_current_sizes orelse &.{}) |pending| {
        if (pending.source_picture_node == node) return error.UnsupportedPictureDeletionPendingSize;
    }
    const parsed = try picture.Picture.parse(tree.nodes[node].record.framing.payload, .interleaved, .base73);
    if (parsed.image.bin_data_id == 0) return error.UnsupportedPictureDeletionOwner;
    return .{
        .binding = binding,
        .section = section,
        .picture_node = node,
        .control_node = control,
        .paragraph_node = paragraph_node,
        .paragraph = anchor.paragraph,
        .source_unit = anchor.source_unit,
        .current_unit = anchor.current_unit,
        .instance_id = object.instance_id,
        .resource_ordinal = parsed.image.bin_data_id,
        .grouped = grouped,
    };
}
