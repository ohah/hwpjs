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
        _ = try groupMember(tree, control, node);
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

const GroupMember = struct {
    component_node: usize,
    root: usize,
    ordinal: usize,
    count: usize,
    descriptor_offset: usize,
};

fn groupMember(tree: @import("../body/tree.zig").Tree, control: usize, leaf: usize) !GroupMember {
    const unsupported = error.UnsupportedPictureDeletionOwner;
    _ = try @import("../body/shape_validation.zig").inspect(tree);
    const member = tree.nodes[leaf].parent orelse return unsupported;
    const root = tree.nodes[member].parent orelse return unsupported;
    if (tree.nodes[root].parent != control or tree.nodes[control].subtree_end != tree.nodes[root].subtree_end or
        member + 1 != leaf or tree.nodes[member].subtree_end != leaf + 1 or
        tree.nodes[leaf].subtree_end != leaf + 1 or tree.nodes[leaf].record.framing.tag != picture.tag)
        return unsupported;
    const group_record = tree.nodes[root].record.framing;
    const group = try component.Component.parse(group_record.payload, .double_id);
    if (group.id != rules.id("$con") or group.second_id != group.id or group.group_count != 0) return unsupported;
    const shape = try component.Component.parse(tree.nodes[member].record.framing.payload, .single_id);
    if (shape.id != rules.id("$pic") or shape.group_count != 1) return unsupported;
    const children = try @import("../body/group_info.zig").Info.parse(group.extra, .with_instance);
    if (children.ids.count() < 2 or children.extra.len != 0 or children.instance_id == 0) return unsupported;
    var index = root + 1;
    var ordinal: usize = 0;
    while (index < tree.nodes[root].subtree_end) : (index = tree.nodes[index].subtree_end) {
        if (index == member) return .{
            .component_node = member,
            .root = root,
            .ordinal = ordinal,
            .count = children.ids.count(),
            .descriptor_offset = group_record.payload.len - group.extra.len,
        };
        if (tree.nodes[index].record.framing.tag == component.tag) ordinal += 1;
    }
    return unsupported;
}

pub fn removeGrouped(a: std.mem.Allocator, raw: []const u8, version: Version, control: usize, leaf: usize, limit: usize) !@import("inline_create_section.zig").Result {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    if (control >= tree.nodes.len or leaf >= tree.nodes.len) return error.SourceBindingMismatch;
    const owner = try groupMember(tree, control, leaf);
    const record = tree.nodes[owner.root].record.framing;
    const payload = try a.alloc(u8, record.payload.len - 4);
    defer a.free(payload);
    const id_offset = owner.descriptor_offset + 2 + owner.ordinal * 4;
    @memcpy(payload[0..id_offset], record.payload[0..id_offset]);
    @memcpy(payload[id_offset..], record.payload[id_offset + 4 ..]);
    std.mem.writeInt(u16, payload[owner.descriptor_offset..][0..2], @intCast(owner.count - 1), .little);
    var out: std.ArrayList(u8) = .empty;
    defer out.deinit(a);
    const nodes = try a.alloc(?u32, tree.nodes.len);
    errdefer a.free(nodes);
    var next: u32 = 0;
    for (tree.nodes, 0..) |node, index| {
        if (index == owner.component_node or index == leaf) {
            nodes[index] = null;
            continue;
        }
        nodes[index] = next;
        next += 1;
        if (index == owner.root) {
            try @import("../record_writer.zig").append(a, &out, record.tag, record.level, payload, limit);
        } else {
            if (node.record.framing.raw.len > limit -| out.items.len) return error.LimitExceeded;
            try out.appendSlice(a, node.record.framing.raw);
        }
    }
    var verified = try @import("source_tree.zig").parse(a, out.items, version, .{});
    defer verified.deinit(a);
    _ = try @import("../body/shape_validation.zig").inspect(verified);
    return .{ .raw = try out.toOwnedSlice(a), .map = .{ .nodes = nodes }, .control_node = nodes[control].? };
}
