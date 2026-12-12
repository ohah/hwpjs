//! Fixed Table 90 margins of one directly owned floating text body.
const std = @import("std");
const model = @import("../../model/document.zig");
const Ticket = @import("../../model/history_mutation_epoch.zig").Ticket;
const Version = @import("../version.zig").Version;
const owner = @import("object_outer_margins.zig");
const drawings = @import("drawing_delete_session.zig");
const unsupported = error.UnsupportedTextboxInnerInsetsOwner;

pub const Margins = struct { left: u32, right: u32, top: u32, bottom: u32 };
pub const Binding = struct {
    target: owner.Target,
    list_node: usize,
    width: u32,
    height: u32,
    margins: Margins,
};
pub const Request = struct { binding: Binding, expected: Margins, margins: Margins };

fn requireFits(margins: Margins, width: u32, height: u32) !void {
    inline for (.{ margins.left, margins.right, margins.top, margins.bottom }) |value|
        if (value > std.math.maxInt(i16)) return error.InvalidTextboxInnerInsets;
    if (@as(u64, margins.left) + margins.right >= width or @as(u64, margins.top) + margins.bottom >= height)
        return error.InvalidTextboxInnerInsets;
}

fn grouped(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, selector: owner.Selector, ticket: Ticket, read_only: bool) !?Binding {
    const raw = decoded[selector.section];
    const proofs = try @import("drawing_list_print_sources.zig").readLive(a, raw, version, current.paragraphs);
    defer a.free(proofs);
    const match = for (proofs) |proof| {
        if (proof.owner_node == selector.node) break proof;
    } else return null;
    if (read_only) return error.TextboxInnerInsetsReadOnly;

    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const group = try @import("../body/object_common.zig").parseControl(tree.nodes[match.control_node].record.value.control_header);
    // The observed front-of-text floating group. Other group placement profiles
    // require their own verified child text frame.
    if (group.flags != 0x046a4508 or group.hasCaption() or group.sizeProtected()) return unsupported;
    for ([_]u32{ match.owner_node, match.parent_container_node, match.root_node }, 0..) |index, depth| {
        const shape = try @import("../body/shape_component.zig").Component.parse(
            tree.nodes[index].record.framing.payload,
            if (depth == 2) .double_id else .single_id,
        );
        if (shape.rotation_angle != 0 or shape.horizontalFlip() or shape.verticalFlip()) return unsupported;
    }
    const anchors = try @import("drawing_anchor_positions.zig").read(a, raw, version, current.paragraphs);
    defer a.free(anchors);
    const anchor = for (anchors) |site| {
        if (site.control_node == match.control_node and site.component_node == match.root_node) break site;
    } else return error.SourceBindingMismatch;
    const paragraph_node = tree.nodes[match.control_node].parent orelse return error.SourceBindingMismatch;
    var protection = try @import("text_source_protection.zig").read(a, decoded, version, selector.section, current);
    defer protection.deinit(a);
    if (anchor.paragraph >= protection.protected_paragraphs.len or
        match.paragraph >= protection.protected_paragraphs.len) return error.SourceBindingMismatch;
    if (protection.protected_paragraphs[anchor.paragraph] or protection.protected_paragraphs[match.paragraph])
        return error.TextboxInnerInsetsReadOnly;
    const spans = try @import("local_field_spans.zig").collectReadableBound(a, raw, version, current);
    defer a.free(spans);
    const anchor_end = try std.math.add(u32, anchor.current_unit, 8);
    for (spans) |span| {
        const before_end = span.begin.paragraph < anchor.paragraph or
            (span.begin.paragraph == anchor.paragraph and span.begin.unit < anchor_end);
        const after_start = span.end.paragraph > anchor.paragraph or
            (span.end.paragraph == anchor.paragraph and span.end.unit > anchor.current_unit);
        if ((before_end and after_start) or
            (span.begin.paragraph <= match.paragraph and span.end.paragraph >= match.paragraph))
            return error.TextboxInnerInsetsReadOnly;
    }

    const frames = try @import("drawing_rectangle_corners.zig").read(a, raw, version);
    defer a.free(frames);
    const corners = for (frames) |frame| {
        if (frame.component_node == selector.node) break frame;
    } else return unsupported;
    const p = corners.points;
    if (corners.round_rate != 0 or !std.meta.eql(p[1], [2]f64{ p[2][0], p[0][1] }) or
        !std.meta.eql(p[3], [2]f64{ p[0][0], p[2][1] })) return unsupported;
    const width = try integralSpan(p[2][0] - p[0][0]);
    const height = try integralSpan(p[2][1] - p[0][1]);
    const list = try tree.nodes[match.list_node].record.value.list_header.view(.observed8);
    const props = try @import("../body/drawing_text_properties.zig").Properties.parse(list.extra);
    if (props.last_width != width) return unsupported;
    const values: Margins = .{
        .left = @intCast(props.margins[0]),
        .right = @intCast(props.margins[1]),
        .top = @intCast(props.margins[2]),
        .bottom = @intCast(props.margins[3]),
    };
    try requireFits(values, width, height);
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(raw, &digest, .{});
    return .{
        .target = .{
            .selector = selector,
            .control_node = match.control_node,
            .component_node = match.owner_node,
            .paragraph_node = @intCast(paragraph_node),
            .paragraph = @intCast(anchor.paragraph),
            .anchor_unit = anchor.current_unit,
            .instance_id = group.instance_id,
            .source_sha256 = digest,
            .ticket = ticket,
        },
        .list_node = match.list_node,
        .width = width,
        .height = height,
        .margins = values,
    };
}

fn integralSpan(span: f64) !u32 {
    const rounded = @round(span);
    if (!std.math.isFinite(span) or rounded < 1 or rounded > std.math.maxInt(u32) or
        @abs(rounded - span) > 1e-8) return unsupported;
    return @intFromFloat(rounded);
}

pub fn observe(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, selector: owner.Selector, ticket: Ticket, read_only: bool) !Binding {
    if (selector.kind != .textbox) return unsupported;
    if (selector.section >= decoded.len) return error.InvalidSection;
    const raw = decoded[selector.section];
    const placement = owner.readForTextboxInnerInsets(a, raw, version, current, selector, ticket, read_only) catch |err| switch (err) {
        error.InvalidOuterMarginTarget => return (try grouped(a, decoded, version, current, selector, ticket, read_only)) orelse err,
        else => return err,
    };
    if (!placement.editable) return if (read_only or std.mem.eql(u8, placement.reason orelse "", "OuterMarginsReadOnly"))
        error.TextboxInnerInsetsReadOnly
    else
        unsupported;
    var protection = try @import("text_source_protection.zig").read(a, decoded, version, selector.section, current);
    defer protection.deinit(a);
    if (placement.target.paragraph >= protection.protected_paragraphs.len) return error.SourceBindingMismatch;
    if (protection.protected_paragraphs[placement.target.paragraph]) return error.TextboxInnerInsetsReadOnly;

    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const shape = try drawings.shape(tree, placement.target.control_node);
    const body = shape.body orelse return unsupported;
    if (shape.kind != .rectangle or shape.component != selector.node) return unsupported;
    if (placement.wrap_ordinal != 0) {
        const control = placement.target.control_node;
        const drawing_id = @import("../body/control_rules.zig").drawing_id;
        var links = try @import("../body/control_links.zig").Links.build(a, tree);
        defer links.deinit(a);
        for (links.items) |link| {
            if (link.control_node == control and link.paragraph_node == placement.target.paragraph_node and
                link.code == 11 and link.identity == .exact and link.id == drawing_id and link.header_id == drawing_id) break;
        } else return error.SourceBindingMismatch;
        if (placement.wrap_ordinal == 3) {
            if (shape.caption_list == null or shape.caption_body_count != 1) return unsupported;
            const number = shape.caption_number orelse return unsupported;
            try drawings.validateCaptionNumberLink(tree, current, links.items, control, number);
        }
    }
    const body_range = (try drawings.ownedBodyRange(current, tree, shape, placement.target.paragraph)) orelse return unsupported;
    if (body_range.end > protection.protected_paragraphs.len) return error.SourceBindingMismatch;
    for (protection.protected_paragraphs[body_range.first..body_range.end]) |protected|
        if (protected) return error.TextboxInnerInsetsReadOnly;
    const list = shape.component + 1;
    if (list + 1 != body) return error.SourceBindingMismatch;
    const header = try tree.nodes[list].record.value.list_header.view(.observed8);
    if (!std.mem.eql(u8, header.extra, tree.nodes[list].record.framing.payload[8..])) return error.SourceBindingMismatch;
    if (header.attributes & ~@as(u32, 0x60) != 0 or header.attributes == 0x60) return unsupported;
    const props = try @import("../body/drawing_text_properties.zig").Properties.parse(header.extra);
    const common = try @import("../body/object_common.zig").parseControl(tree.nodes[placement.target.control_node].record.value.control_header);
    const component = try @import("../body/shape_component.zig").Component.parse(tree.nodes[shape.component].record.framing.payload, .double_id);
    const transform = try @import("../body/rendering_affine.zig").compose(component.rendering);
    if (!std.meta.eql(transform, [6]f64{ 1, 0, 0, 0, 1, 0 }) or
        component.original_width != common.width or component.current_width != common.width or
        component.original_height != common.height or component.current_height != common.height or
        props.last_width != common.width)
        return unsupported;
    const values: Margins = .{
        .left = std.math.cast(u32, props.margins[0]) orelse return unsupported,
        .right = std.math.cast(u32, props.margins[1]) orelse return unsupported,
        .top = std.math.cast(u32, props.margins[2]) orelse return unsupported,
        .bottom = std.math.cast(u32, props.margins[3]) orelse return unsupported,
    };
    try requireFits(values, common.width, common.height);
    return .{ .target = placement.target, .list_node = list, .width = common.width, .height = common.height, .margins = values };
}

pub fn write(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, request: Request, ticket: Ticket, read_only: bool) !?[]u8 {
    const selector = request.binding.target.selector;
    const actual = try observe(a, decoded, version, current, selector, ticket, read_only);
    if (!std.meta.eql(actual, request.binding) or !std.meta.eql(actual.margins, request.expected))
        return error.StaleTextboxInnerInsets;
    try requireFits(request.margins, actual.width, actual.height);
    if (std.meta.eql(actual.margins, request.margins)) return null;

    const raw = decoded[selector.section];
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const record = tree.nodes[actual.list_node].record.framing;
    const offset = record.offset + record.raw.len - record.payload.len + 8;
    const output = try a.dupe(u8, raw);
    inline for (.{ request.margins.left, request.margins.right, request.margins.top, request.margins.bottom }, 0..) |value, index|
        std.mem.writeInt(i16, output[offset + 2 * index ..][0..2], @intCast(value), .little);
    return output;
}
