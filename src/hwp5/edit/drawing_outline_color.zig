//! Fixed COLORREF edit of a drawn, standalone original line.
const std = @import("std");
const model = @import("../../model/document.zig");
const rgb = @import("../../model/rgb_color.zig");
const Ticket = @import("../../model/history_mutation_epoch.zig").Ticket;
const Version = @import("../version.zig").Version;
const rules = @import("../body/control_rules.zig");
const unsupported = error.UnsupportedDrawingOutlineColorOwner;

pub const Binding = struct {
    ticket: Ticket,
    section: u32,
    component_node: u32,
    control_node: usize,
    host_node: usize,
    anchor_unit: u32,
    source_sha256: [32]u8,
    color_rgb: u32,
};
pub const Request = struct { binding: Binding, expected_color_rgb: u32, color_rgb: u32 };
const Plan = struct { binding: Binding, offset: usize };

fn plan(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, section: u32, component_node: u32, ticket: Ticket, read_only: bool) !Plan {
    if (read_only) return error.DrawingOutlineColorReadOnly;
    if (section >= decoded.len) return error.InvalidSection;
    if (version.raw != 0x05010001) return unsupported;
    const raw = decoded[section];
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    if (component_node >= tree.nodes.len) return unsupported;
    const selected = tree.nodes[component_node];
    if (selected.record.framing.tag != 76) return unsupported;
    const control_node = selected.parent orelse return unsupported;
    const root = tree.nodes[control_node];
    if (root.record.value != .control_header or root.record.value.control_header.id != rules.drawing_id)
        return unsupported;
    const common = try @import("../body/object_common.zig").parseControl(root.record.value.control_header);
    if (common.sizeProtected() or common.flags & 0x40000000 != 0) return error.DrawingOutlineColorReadOnly;
    if (common.hasCaption()) return unsupported;
    const shape = try @import("drawing_delete_session.zig").shape(tree, control_node);
    if (shape.kind != .line or shape.component != component_node) return unsupported;
    const host_node = root.parent orelse return unsupported;
    if (tree.nodes[host_node].parent != null or tree.nodes[host_node].record.value != .header)
        return unsupported;

    const record = selected.record.framing;
    const component = try @import("../body/shape_component.zig").Component.parse(record.payload, .double_id);
    const endpoint = try @import("../body/shape_line.zig").Line.parse(tree.nodes[@as(usize, component_node) + 1].record.framing.payload);
    if (component.attributes != 0 or component.rotation_angle != 0 or endpoint.attributes != 0) return unsupported;
    const paint = try @import("../body/drawing_style.zig").Style.parseWithTail(component.extra, .observed13, .alpha_shadow_metadata);
    const line = paint.border;
    const attrs = line.attributes;
    if (line.width <= 0 or line.outline != 0 or attrs.lineType() == 0 or attrs.lineType() > 5 or
        attrs.lineEnd() != 1 or attrs.startArrow() != 0 or attrs.endArrow() != 0 or line.color > 0xffffff)
        return unsupported;
    if (paint.fill.flags != 0 or paint.fill.data != .known or paint.fill.data.known.additional.len != 0 or
        paint.tail != .known) return unsupported;
    const metadata = paint.tail.known.metadata orelse return unsupported;
    if (paint.tail.known.extra.len != 0 or paint.tail.known.shadow.kind != 0 or
        metadata.reserved != 0 or metadata.shadow_alpha != 0) return unsupported;

    var owners = try @import("current_paragraph_sources.zig").build(a, current.paragraphs);
    defer owners.deinit(a);
    const host_index = owners.get(@intCast(host_node)) orelse return error.SourceBindingMismatch;
    const host = current.paragraphs[host_index];
    if (host.parent_node != null) return error.SourceBindingMismatch;
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    var anchor: ?u32 = null;
    for (links.items, 0..) |link, index| {
        if (link.control_node != control_node) continue;
        if (anchor != null or link.paragraph_node != host_node or link.code != 11 or link.identity != .exact or
            link.id != rules.drawing_id or link.header_id != rules.drawing_id) return error.SourceBindingMismatch;
        anchor = try @import("current_control_anchor.zig").position(links.items, index, host);
    }
    const unit = anchor orelse return error.SourceBindingMismatch;

    var protection = try @import("text_source_protection.zig").read(a, decoded, version, section, current);
    defer protection.deinit(a);
    if (host_index >= protection.protected_paragraphs.len) return error.SourceBindingMismatch;
    if (protection.protected_paragraphs[host_index]) return error.DrawingOutlineColorReadOnly;
    const spans = try @import("local_field_spans.zig").collectReadableBound(a, raw, version, current);
    defer a.free(spans);
    const anchor_end = try std.math.add(u32, unit, 8);
    for (spans) |span| {
        const before_end = span.begin.paragraph < host_index or (span.begin.paragraph == host_index and span.begin.unit <= anchor_end);
        const after_start = span.end.paragraph > host_index or (span.end.paragraph == host_index and span.end.unit >= unit);
        if (before_end and after_start) return error.DrawingOutlineColorReadOnly;
    }
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(raw, &digest, .{});
    return .{
        .binding = .{
            .ticket = ticket,
            .section = section,
            .component_node = component_node,
            .control_node = control_node,
            .host_node = host_node,
            .anchor_unit = unit,
            .source_sha256 = digest,
            .color_rgb = rgb.hwp5(line.color),
        },
        .offset = record.offset + record.raw.len - component.extra.len,
    };
}

pub fn observe(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, section: u32, component_node: u32, ticket: Ticket, read_only: bool) !Binding {
    return (try plan(a, decoded, version, current, section, component_node, ticket, read_only)).binding;
}

pub fn write(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, request: Request, ticket: Ticket, read_only: bool) !?[]u8 {
    if (!std.meta.eql(request.binding.ticket, ticket)) return error.StaleDrawingOutlineColorLease;
    const section = request.binding.section;
    const actual = try plan(a, decoded, version, current, section, request.binding.component_node, ticket, read_only);
    if (!std.meta.eql(actual.binding, request.binding) or actual.binding.color_rgb != request.expected_color_rgb)
        return error.StaleDrawingOutlineColorLease;
    try rgb.validate(request.color_rgb);
    if (request.expected_color_rgb == request.color_rgb) return null;
    const output = try a.dupe(u8, decoded[section]);
    std.mem.writeInt(u32, output[actual.offset..][0..4], rgb.hwp5(request.color_rgb), .little);
    return output;
}
