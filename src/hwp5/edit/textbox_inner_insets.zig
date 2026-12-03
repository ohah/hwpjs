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

pub fn observe(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, selector: owner.Selector, ticket: Ticket, read_only: bool) !Binding {
    if (selector.kind != .textbox) return unsupported;
    if (selector.section >= decoded.len) return error.InvalidSection;
    const raw = decoded[selector.section];
    const placement = try owner.readForTextboxInnerInsets(a, raw, version, current, selector, ticket, read_only);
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
