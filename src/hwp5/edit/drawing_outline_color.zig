//! Fixed COLORREF edits of supported standalone original drawings.
const std = @import("std");
const model = @import("../../model/document.zig");
const rgb = @import("../../model/rgb_color.zig");
const Ticket = @import("../../model/history_mutation_epoch.zig").Ticket;
const Version = @import("../version.zig").Version;
const rules = @import("../body/control_rules.zig");
pub const Kind = enum {
    outline,
    fill,

    fn unsupported(kind: Kind) anyerror {
        return if (kind == .outline) error.UnsupportedDrawingOutlineColorOwner else error.UnsupportedDrawingFillColorOwner;
    }

    fn readOnly(kind: Kind) anyerror {
        return if (kind == .outline) error.DrawingOutlineColorReadOnly else error.DrawingFillColorReadOnly;
    }

    pub fn stale(kind: Kind) anyerror {
        return if (kind == .outline) error.StaleDrawingOutlineColorLease else error.StaleDrawingFillColorLease;
    }
};

pub const Binding = struct {
    kind: Kind,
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

fn plan(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, section: u32, component_node: u32, ticket: Ticket, read_only: bool, kind: Kind) !Plan {
    const unsupported = kind.unsupported();
    if (read_only) return kind.readOnly();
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
    if (common.sizeProtected() or common.flags & 0x40000000 != 0) return kind.readOnly();
    if (common.hasCaption()) return unsupported;
    const shape = try @import("drawing_delete_session.zig").shape(tree, control_node);
    const bare_rectangle = shape.kind == .rectangle and shape.body == null;
    if (shape.component != component_node or switch (kind) {
        .outline => shape.kind != .line and !bare_rectangle,
        .fill => !bare_rectangle,
    }) return unsupported;
    const host_node = root.parent orelse return unsupported;
    if (tree.nodes[host_node].parent != null or tree.nodes[host_node].record.value != .header)
        return unsupported;

    const record = selected.record.framing;
    const component = try @import("../body/shape_component.zig").Component.parse(record.payload, .double_id);
    if (kind == .outline) {
        if (component.attributes != 0 or component.rotation_angle != 0) return unsupported;
        const leaf = tree.nodes[@as(usize, component_node) + 1].record.framing.payload;
        if (shape.kind == .line) {
            const endpoint = try @import("../body/shape_line.zig").Line.parse(leaf);
            if (endpoint.attributes != 0) return unsupported;
        } else {
            const rectangle = try @import("../body/shape_rectangle.zig").Rectangle.parse(leaf, .observed_points);
            if (component.second_id != component.id or rectangle.round_rate != 0) return unsupported;
        }
    } else if (component.second_id != component.id) return unsupported;

    const paint = try @import("../body/drawing_style.zig").Style.parseWithTail(component.extra, .observed13, .alpha_shadow_metadata);
    const line = paint.border;
    const attrs = line.attributes;
    const line_type = attrs.lineType();
    if (line.outline != 0 or line_type > 5 or attrs.startArrow() != 0 or attrs.endArrow() != 0 or
        (line_type == 0 and attrs.lineEnd() > 1) or
        (line_type != 0 and (line.width <= 0 or attrs.lineEnd() != 1 or line.color > 0xffffff)))
        return unsupported;
    if (paint.fill.data != .known or paint.fill.data.known.additional.len != 0 or paint.tail != .known)
        return unsupported;
    const tail = paint.tail.known;
    const metadata = tail.metadata orelse return unsupported;
    if (tail.extra.len != 0 or tail.shadow.kind != 0 or metadata.reserved != 0) return unsupported;

    const color: u32, const style_offset: usize = switch (kind) {
        .outline => blk: {
            if (line_type == 0 or metadata.shadow_alpha != 0) return unsupported;
            if (paint.fill.flags != 0) {
                // The companion opaque pattern is painted independently of the stroke.
                if (!bare_rectangle or paint.fill.flags != 1 or tail.alpha.pattern != 0)
                    return unsupported;
                const pattern = paint.fill.data.known.pattern orelse return unsupported;
                if (pattern.kind < -1 or pattern.kind > 5 or pattern.background > 0xffffff or pattern.foreground > 0xffffff)
                    return unsupported;
            }
            break :blk .{ line.color, 0 };
        },
        .fill => blk: {
            if (paint.fill.flags != 1 or tail.alpha.pattern != 0) return unsupported;
            const pattern = paint.fill.data.known.pattern orelse return unsupported;
            if (pattern.kind != -1 or pattern.background > 0xffffff or pattern.foreground > 0xffffff)
                return unsupported;
            // observed13 border, then the four-byte fill flag word.
            break :blk .{ pattern.background, 13 + 4 };
        },
    };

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
    if (protection.protected_paragraphs[host_index]) return kind.readOnly();
    const spans = try @import("local_field_spans.zig").collectReadableBound(a, raw, version, current);
    defer a.free(spans);
    const anchor_end = try std.math.add(u32, unit, 8);
    for (spans) |span| {
        const before_end = span.begin.paragraph < host_index or (span.begin.paragraph == host_index and span.begin.unit <= anchor_end);
        const after_start = span.end.paragraph > host_index or (span.end.paragraph == host_index and span.end.unit >= unit);
        if (before_end and after_start) return kind.readOnly();
    }
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(raw, &digest, .{});
    return .{
        .binding = .{
            .kind = kind,
            .ticket = ticket,
            .section = section,
            .component_node = component_node,
            .control_node = control_node,
            .host_node = host_node,
            .anchor_unit = unit,
            .source_sha256 = digest,
            .color_rgb = rgb.hwp5(color),
        },
        .offset = record.offset + record.raw.len - component.extra.len + style_offset,
    };
}

pub fn observe(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, section: u32, component_node: u32, ticket: Ticket, read_only: bool, kind: Kind) !Binding {
    return (try plan(a, decoded, version, current, section, component_node, ticket, read_only, kind)).binding;
}

pub fn write(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, request: Request, ticket: Ticket, read_only: bool, kind: Kind) !?[]u8 {
    if (request.binding.kind != kind or !std.meta.eql(request.binding.ticket, ticket)) return kind.stale();
    const section = request.binding.section;
    const actual = try plan(a, decoded, version, current, section, request.binding.component_node, ticket, read_only, kind);
    if (!std.meta.eql(actual.binding, request.binding) or actual.binding.color_rgb != request.expected_color_rgb)
        return kind.stale();
    try rgb.validate(request.color_rgb);
    if (request.expected_color_rgb == request.color_rgb) return null;
    const output = try a.dupe(u8, decoded[section]);
    std.mem.writeInt(u32, output[actual.offset..][0..4], rgb.hwp5(request.color_rgb), .little);
    return output;
}
