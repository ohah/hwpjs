//! Fixed paint-field edits of supported standalone original drawings.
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
pub const WidthBinding = struct { target: Binding, width: u32, max_width: u32 };
pub const WidthRequest = struct { binding: WidthBinding, expected_width: u32, width: u32 };
pub const OutlineStyle = @import("../../model/drawing_outline_style.zig").Style;
pub const StyleBinding = struct { target: Binding, style: OutlineStyle };
pub const StyleRequest = struct { binding: StyleBinding, expected_style: OutlineStyle, style: OutlineStyle };
const Profile = enum { color, width, style };
const Width = struct { current: u32, maximum: u32 };
const Plan = struct { binding: Binding, offset: usize, width: ?Width, outline_style: ?OutlineStyle };

fn requireWidthBodyColumn(a: std.mem.Allocator, raw: []const u8, version: Version, current: model.Section, links: []const @import("../body/control_links.zig").Link, host: usize, anchor: u32) !void {
    const unsupported = error.UnsupportedDrawingOutlineWidthOwner;
    const flows = try @import("paragraph_flow_snapshot.zig").read(a, raw, version, current);
    defer a.free(flows);
    const columns = @import("column_sources_snapshot.zig");
    const declarations = try columns.read(a, raw, version);
    defer columns.free(a, declarations);
    if (declarations.len != 1) return unsupported;
    try columns.bindCurrent(a, declarations, flows);
    const column = declarations[0];
    if (column.flags != 0x1004 or column.count != 1 or column.spacing != 0 or column.extra_bytes != 0)
        return unsupported;
    const declared_at = column.current_paragraph orelse return unsupported;
    if (declared_at > host or !flows[declared_at].top_level or flows[declared_at].generated) return unsupported;
    const unit = for (links, 0..) |link, index| {
        if (link.control_node != column.source_node) continue;
        if (link.paragraph_node != column.paragraph_node or link.code != 2 or link.identity != .exact or
            link.id != rules.column_id or link.header_id != rules.column_id) return error.SourceBindingMismatch;
        break try @import("current_control_anchor.zig").position(links, index, current.paragraphs[declared_at]);
    } else return error.SourceBindingMismatch;
    if (declared_at == host and unit >= anchor) return unsupported;
    for (flows[declared_at + 1 .. host + 1]) |flow| {
        if (flow.top_level and (flow.multicolumn_break or flow.section_break)) return unsupported;
    }
}

fn lineWidth(a: std.mem.Allocator, raw: []const u8, version: Version, owner: usize, node: u32, common: @import("../body/object_common.zig").Properties, component: @import("../body/shape_component.zig").Component, current: i32) !Width {
    // Observed absolute dimensions, relative to the paper's top left, floating
    // in front of text with overlap enabled. The owner still supplies the page.
    if (common.flags != 0x046a4000 or common.width == 0 or common.height == 0 or
        common.width != component.current_width or common.height != component.current_height)
        return error.UnsupportedDrawingOutlineWidthOwner;
    for (common.margins) |margin| if (margin < 0) return error.UnsupportedDrawingOutlineWidthOwner;

    const page = try @import("page_settings_snapshot.zig").read(a, raw, version);
    if (page.flags != 0 or page.gutter != 0 or page.extra_bytes != 0 or page.width == 0 or page.height == 0)
        return error.UnsupportedDrawingOutlineWidthOwner;
    const endpoints = try @import("drawing_line_endpoints.zig").read(a, raw, version);
    defer a.free(endpoints);
    const line = for (endpoints) |row| {
        if (row.component_node == node and row.owner_node == owner and row.line_node == @as(usize, node) + 1) break row;
    } else return error.SourceBindingMismatch;
    if (std.meta.eql(line.points[0], line.points[1])) return error.UnsupportedDrawingOutlineWidthOwner;

    const epsilon = 1e-7; // Round-off at an integral HWPUNIT edge only.
    const frame_width: f64 = @floatFromInt(common.width);
    const frame_height: f64 = @floatFromInt(common.height);
    for (line.points) |point| {
        if (point[0] < -epsilon or point[0] > frame_width + epsilon or point[1] < -epsilon or point[1] > frame_height + epsilon)
            return error.UnsupportedDrawingOutlineWidthOwner;
    }

    // Match the centered half-width expansion in lineCollisionFootprint.
    const x: f64 = @floatFromInt(common.offset_x);
    const y: f64 = @floatFromInt(common.offset_y);
    const left = x + @min(line.points[0][0], line.points[1][0]) - @as(f64, @floatFromInt(common.margins[0]));
    const right = x + @max(line.points[0][0], line.points[1][0]) + @as(f64, @floatFromInt(common.margins[1]));
    const top = y + @min(line.points[0][1], line.points[1][1]) - @as(f64, @floatFromInt(common.margins[2]));
    const bottom = y + @max(line.points[0][1], line.points[1][1]) + @as(f64, @floatFromInt(common.margins[3]));
    const body_left: f64 = @floatFromInt(page.left);
    const body_top: f64 = @floatFromInt(@as(u64, page.top) + page.header);
    const body_right: f64 = @as(f64, @floatFromInt(page.width)) - @as(f64, @floatFromInt(page.right));
    const body_bottom: f64 = @as(f64, @floatFromInt(page.height)) - @as(f64, @floatFromInt(@as(u64, page.bottom) + page.footer));
    if (body_left >= body_right or body_top >= body_bottom) return error.UnsupportedDrawingOutlineWidthOwner;
    const clearance = @min(left - body_left, top - body_top, body_right - right, body_bottom - bottom);
    const maximum = @min(@floor(2 * clearance + epsilon), @as(f64, @floatFromInt(std.math.maxInt(i32))));
    if (maximum < @as(f64, @floatFromInt(current))) return error.DrawingOutlineWidthDoesNotFit;
    return .{ .current = @intCast(current), .maximum = @intFromFloat(maximum) };
}

fn plan(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, section: u32, component_node: u32, ticket: Ticket, read_only: bool, kind: Kind, profile: Profile) !Plan {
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
    const parent = selected.parent orelse return unsupported;
    const grouped = tree.nodes[parent].record.framing.tag == 76;
    if (grouped and (kind != .fill or profile != .color)) return unsupported;
    const control_node = if (grouped) tree.nodes[parent].parent orelse return unsupported else parent;
    const root = tree.nodes[control_node];
    if (root.record.value != .control_header or root.record.value.control_header.id != rules.drawing_id)
        return unsupported;
    const common = try @import("../body/object_common.zig").parseControl(root.record.value.control_header);
    if (common.sizeProtected() or common.flags & 0x40000000 != 0) return kind.readOnly();
    if (common.hasCaption()) return unsupported;
    const shape = try @import("drawing_delete_session.zig").shape(tree, control_node);
    if (grouped) {
        if (shape.kind != .group or shape.component != parent or common.flags != 0x046a4508)
            return unsupported;
        _ = try @import("../body/shape_validation.zig").inspect(tree);
        const child = @as(usize, component_node) + 1;
        if (selected.subtree_end != child + 1 or tree.nodes[child].parent != component_node or
            tree.nodes[child].record.framing.tag != 79) return unsupported;
        const rectangle = try @import("../body/shape_rectangle.zig").Rectangle.parse(tree.nodes[child].record.framing.payload, .observed_points);
        if (rectangle.round_rate != 0) return unsupported;
    }
    const bare_rectangle = grouped or (shape.kind == .rectangle and shape.body == null);
    if (profile != .color and shape.kind != .line) return unsupported;
    if ((!grouped and shape.component != component_node) or switch (kind) {
        .outline => shape.kind != .line and !bare_rectangle,
        .fill => !bare_rectangle,
    }) return unsupported;
    const host_node = root.parent orelse return unsupported;
    if (tree.nodes[host_node].parent != null or tree.nodes[host_node].record.value != .header)
        return unsupported;

    const record = selected.record.framing;
    const component = try @import("../body/shape_component.zig").Component.parse(record.payload, if (grouped) .single_id else .double_id);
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
    } else if (grouped) {
        if (component.id != rules.id("$rec") or component.group_count != 1 or component.local_version != 1 or
            component.rotation_angle != 0 or component.horizontalFlip() or component.verticalFlip())
            return unsupported;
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
            if (paint.fill.flags != 1 or tail.alpha.pattern != 0 or
                (grouped and (line_type != 0 or metadata.shadow_alpha != 0))) return unsupported;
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
    if (profile == .width) try requireWidthBodyColumn(a, raw, version, current, links.items, host_index, unit);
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
        .width = if (profile == .width) try lineWidth(a, raw, version, control_node, component_node, common, component, line.width) else null,
        .outline_style = if (profile == .style) decodeOutlineStyle(line_type) else null,
    };
}

pub fn observe(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, section: u32, component_node: u32, ticket: Ticket, read_only: bool, kind: Kind) !Binding {
    return (try plan(a, decoded, version, current, section, component_node, ticket, read_only, kind, .color)).binding;
}

pub fn write(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, request: Request, ticket: Ticket, read_only: bool, kind: Kind) !?[]u8 {
    if (request.binding.kind != kind or !std.meta.eql(request.binding.ticket, ticket)) return kind.stale();
    const section = request.binding.section;
    const actual = try plan(a, decoded, version, current, section, request.binding.component_node, ticket, read_only, kind, .color);
    if (!std.meta.eql(actual.binding, request.binding) or actual.binding.color_rgb != request.expected_color_rgb)
        return kind.stale();
    try rgb.validate(request.color_rgb);
    if (request.expected_color_rgb == request.color_rgb) return null;
    const output = try a.dupe(u8, decoded[section]);
    std.mem.writeInt(u32, output[actual.offset..][0..4], rgb.hwp5(request.color_rgb), .little);
    return output;
}

fn widthPlan(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, section: u32, component_node: u32, ticket: Ticket, read_only: bool) !Plan {
    return plan(a, decoded, version, current, section, component_node, ticket, read_only, .outline, .width) catch |err| switch (err) {
        error.UnsupportedDrawingOutlineColorOwner => error.UnsupportedDrawingOutlineWidthOwner,
        error.DrawingOutlineColorReadOnly => error.DrawingOutlineWidthReadOnly,
        else => err,
    };
}

fn widthBinding(prepared: Plan) WidthBinding {
    const width = prepared.width.?;
    return .{ .target = prepared.binding, .width = width.current, .max_width = width.maximum };
}

pub fn observeWidth(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, section: u32, component_node: u32, ticket: Ticket, read_only: bool) !WidthBinding {
    return widthBinding(try widthPlan(a, decoded, version, current, section, component_node, ticket, read_only));
}

pub fn writeWidth(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, request: WidthRequest, ticket: Ticket, read_only: bool) !?[]u8 {
    const target = request.binding.target;
    if (!std.meta.eql(target.ticket, ticket)) return error.StaleDrawingOutlineWidthLease;
    const actual = try widthPlan(a, decoded, version, current, target.section, target.component_node, ticket, read_only);
    const binding = widthBinding(actual);
    if (!std.meta.eql(binding, request.binding) or binding.width != request.expected_width)
        return error.StaleDrawingOutlineWidthLease;
    if (request.width == 0) return error.InvalidDrawingOutlineWidthRequest;
    if (request.width > binding.max_width) return error.DrawingOutlineWidthDoesNotFit;
    if (request.width == binding.width) return null;
    const output = try a.dupe(u8, decoded[target.section]);
    std.mem.writeInt(i32, output[actual.offset + 4 ..][0..4], @intCast(request.width), .little);
    return output;
}

fn decodeOutlineStyle(line_type: u6) ?OutlineStyle {
    return switch (line_type) {
        1 => .solid,
        2 => .dash,
        3 => .dot,
        4 => .@"dash-dot",
        5 => .@"dash-dot-dot",
        else => null,
    };
}

fn encodeOutlineStyle(style: OutlineStyle) u8 {
    return switch (style) {
        .solid => 1,
        .dash => 2,
        .dot => 3,
        .@"dash-dot" => 4,
        .@"dash-dot-dot" => 5,
    };
}

fn stylePlan(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, section: u32, component_node: u32, ticket: Ticket, read_only: bool) !Plan {
    return plan(a, decoded, version, current, section, component_node, ticket, read_only, .outline, .style) catch |err| switch (err) {
        error.UnsupportedDrawingOutlineColorOwner => error.UnsupportedDrawingOutlineStyleOwner,
        error.DrawingOutlineColorReadOnly => error.DrawingOutlineStyleReadOnly,
        else => err,
    };
}

fn styleBinding(prepared: Plan) !StyleBinding {
    return .{
        .target = prepared.binding,
        .style = prepared.outline_style orelse return error.UnsupportedDrawingOutlineStyleOwner,
    };
}

pub fn observeStyle(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, section: u32, component_node: u32, ticket: Ticket, read_only: bool) !StyleBinding {
    return styleBinding(try stylePlan(a, decoded, version, current, section, component_node, ticket, read_only));
}

pub fn writeStyle(a: std.mem.Allocator, decoded: []const []u8, version: Version, current: model.Section, request: StyleRequest, ticket: Ticket, read_only: bool) !?[]u8 {
    const target = request.binding.target;
    if (!std.meta.eql(target.ticket, ticket)) return error.StaleDrawingOutlineStyleLease;
    const actual = try stylePlan(a, decoded, version, current, target.section, target.component_node, ticket, read_only);
    const binding = try styleBinding(actual);
    if (!std.meta.eql(binding, request.binding) or binding.style != request.expected_style)
        return error.StaleDrawingOutlineStyleLease;
    if (request.style == binding.style) return null;
    const output = try a.dupe(u8, decoded[target.section]);
    // The low six bits of the little-endian border attributes hold the line type.
    const attrs = &output[actual.offset + 8];
    attrs.* = (attrs.* & 0xc0) | encodeOutlineStyle(request.style);
    return output;
}
