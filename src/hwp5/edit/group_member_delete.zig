//! Source-only removal of an elementary direct member while retaining its group and anchor.
const std = @import("std");
const Version = @import("../version.zig").Version;
const rules = @import("../body/control_rules.zig");
const component = @import("../body/shape_component.zig");

pub const Kind = enum {
    picture,
    rectangle,
    textbox,

    fn leafTag(kind: Kind) u10 {
        return switch (kind) {
            .picture => @import("../body/shape_picture.zig").tag,
            .rectangle, .textbox => @import("../body/shape_rectangle.zig").tag,
        };
    }

    fn componentId(kind: Kind) u32 {
        return switch (kind) {
            .picture => rules.id("$pic"),
            .rectangle, .textbox => rules.id("$rec"),
        };
    }

    fn unsupported(kind: Kind) error{ UnsupportedPictureDeletionOwner, UnsupportedDrawingDeletionOwner } {
        return switch (kind) {
            .picture => error.UnsupportedPictureDeletionOwner,
            .rectangle, .textbox => error.UnsupportedDrawingDeletionOwner,
        };
    }
};

const GroupMember = struct {
    component_node: usize,
    root: usize,
    ordinal: usize,
    count: usize,
    descriptor_offset: usize,
};

pub fn groupMember(tree: @import("../body/tree.zig").Tree, control: usize, leaf: usize, kind: Kind) !GroupMember {
    const unsupported = kind.unsupported();
    _ = try @import("../body/shape_validation.zig").inspect(tree);
    const member = tree.nodes[leaf].parent orelse return unsupported;
    const container = tree.nodes[member].parent orelse return unsupported;
    const root = if (kind == .textbox) tree.nodes[container].parent orelse return unsupported else container;
    if (tree.nodes[root].parent != control or tree.nodes[control].subtree_end != tree.nodes[root].subtree_end or
        (kind != .textbox and member + 1 != leaf) or tree.nodes[member].subtree_end != leaf + 1 or
        tree.nodes[leaf].subtree_end != leaf + 1 or tree.nodes[leaf].record.framing.tag != kind.leafTag())
        return unsupported;
    const group_record = tree.nodes[root].record.framing;
    const group = try component.Component.parse(group_record.payload, .double_id);
    if (group.id != rules.id("$con") or group.second_id != group.id or group.group_count != 0) return unsupported;
    const shape = try component.Component.parse(tree.nodes[member].record.framing.payload, .single_id);
    if (shape.id != kind.componentId() or shape.group_count != @as(u16, if (kind == .textbox) 2 else 1)) return unsupported;
    const declaration_record = tree.nodes[container].record.framing;
    const declaration = if (container == root) group else try component.Component.parse(declaration_record.payload, .single_id);
    if (declaration.id != rules.id("$con")) return unsupported;
    if (kind == .textbox) _ = try @import("drawing_delete_session.zig").plainBody(tree, member, leaf);
    const children = try @import("../body/group_info.zig").Info.parse(declaration.extra, .with_instance);
    if (children.ids.count() < 2 or children.extra.len != 0 or children.instance_id == 0) return unsupported;
    var index = container + 1;
    var ordinal: usize = 0;
    while (index < tree.nodes[container].subtree_end) : (index = tree.nodes[index].subtree_end) {
        if (index == member) return .{
            .component_node = member,
            .root = container,
            .ordinal = ordinal,
            .count = children.ids.count(),
            .descriptor_offset = declaration_record.payload.len - declaration.extra.len,
        };
        if (tree.nodes[index].record.framing.tag == component.tag) ordinal += 1;
    }
    return unsupported;
}

pub fn removeGrouped(a: std.mem.Allocator, raw: []const u8, version: Version, control: usize, leaf: usize, kind: Kind, limit: usize) !@import("inline_create_section.zig").Result {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    if (control >= tree.nodes.len or leaf >= tree.nodes.len) return error.SourceBindingMismatch;
    const owner = try groupMember(tree, control, leaf, kind);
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
        if (index >= owner.component_node and index <= leaf) {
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
