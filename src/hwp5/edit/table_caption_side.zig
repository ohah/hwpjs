//! Fixed-length edit of one directly owned original numbered table caption.
const std = @import("std");
const model = @import("../../model/document.zig");
const Ticket = @import("../../model/history_mutation_epoch.zig").Ticket;
const Version = @import("../version.zig").Version;
const Tree = @import("../body/tree.zig").Tree;
const Link = @import("../body/control_links.zig").Link;
const rules = @import("../body/control_rules.zig");
const unsupported = error.UnsupportedTableCaptionSideOwner;

pub const Axis = enum { vertical, lateral };
pub const Side = enum(u2) {
    left = 0,
    right = 1,
    top = 2,
    bottom = 3,

    pub fn axis(self: Side) Axis {
        return switch (self) {
            .left, .right => .lateral,
            .top, .bottom => .vertical,
        };
    }
};
pub const Binding = struct {
    ticket: Ticket,
    section: u32,
    table_node: u32,
    control_node: usize,
    caption_node: u32,
    caption_paragraph_node: usize,
    number_node: usize,
    host_paragraph_node: usize,
    anchor_unit: u32,
    source_sha256: [32]u8,
    side: Side,
};
pub const Request = struct { binding: Binding, expected: Side, side: Side };
const Plan = struct { binding: Binding, flags_offset: usize };

fn captionNumber(tree: Tree, paragraph: usize) !usize {
    const parent = tree.nodes[paragraph];
    const header = parent.record.value.header;
    if (header.control_mask != 1 << 18 or header.range_tag_count != 0 or (header.merge_tracking orelse 0) != 0)
        return unsupported;
    const number_id = rules.id("atno");
    var number: ?usize = null;
    for (tree.nodes[paragraph + 1 .. parent.subtree_end], paragraph + 1..) |child, node| {
        if (child.parent != paragraph or child.subtree_end != node + 1) return unsupported;
        switch (child.record.value) {
            .text, .char_runs, .line_segments => {},
            .control_header => |value| {
                if (number != null or value.id != number_id) return unsupported;
                const parsed = try @import("../body/number_control.zig").Auto.parse(value.properties);
                if (parsed.header.attributes != 4 or parsed.header.number == 0 or parsed.symbol != 0 or
                    parsed.prefix != 0 or parsed.suffix != 0 or parsed.extra.len != 0) return unsupported;
                number = node;
            },
            else => return unsupported,
        }
    }
    return number orelse unsupported;
}

fn linkedUnit(links: []const Link, owner: usize, paragraph_node: usize, id: u32, code: u16, paragraph: model.Paragraph) !u32 {
    var current: ?u32 = null;
    for (links, 0..) |link, index| {
        if (link.control_node != owner) continue;
        if (current != null or link.paragraph_node != paragraph_node or link.code != code or
            link.id != id or link.header_id != id or link.identity != .exact)
            return error.SourceBindingMismatch;
        current = try @import("current_control_anchor.zig").position(links, index, paragraph);
    }
    return current orelse error.SourceBindingMismatch;
}

fn proveLateralEnvelope(a: std.mem.Allocator, raw: []const u8, version: Version, current: model.Section, flows: []const @import("paragraph_flow_snapshot.zig").Flow, links: []const Link, host: usize, anchor: u32, common: @import("../body/object_common.zig").Properties, caption: @import("../body/caption.zig").Caption) !void {
    const page = try @import("page_settings_snapshot.zig").read(a, raw, version);
    if (page.flags != 0 or page.gutter != 0 or page.extra_bytes != 0) return unsupported;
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
    const unit = try linkedUnit(links, column.source_node, column.paragraph_node, rules.column_id, 2, current.paragraphs[declared_at]);
    if (declared_at == host and unit >= anchor) return unsupported;
    for (flows[declared_at + 1 .. host + 1]) |flow| {
        if (flow.top_level and (flow.multicolumn_break or flow.section_break)) return unsupported;
    }

    // Both sides reserve the same total width with symmetric outer margins.
    // Measured vertical content and the whole-table pagination policy are unaffected.
    const inset: u64 = @intCast(common.margins[0]);
    const overhang = @as(u64, caption.width) + @as(u64, @intCast(caption.gap));
    const required = @as(u64, common.width) + @max(inset, overhang) + inset;
    if (required + page.left + page.right > page.width) return error.TableCaptionLateralDoesNotFit;
}

fn plainCell(paragraph: model.Paragraph) bool {
    for (paragraph.tokens) |token| {
        if (token.encoding != .utf16le) return false;
        if (token.kind == .text) continue;
        if (!std.mem.eql(u8, token.raw, &.{ 13, 0 })) return false;
    }
    return true;
}

fn plan(a: std.mem.Allocator, decoded: []const []const u8, version: Version, current: model.Section, section: u32, table_node: u32, ticket: Ticket, read_only: bool, axis: Axis) !Plan {
    if (read_only) return error.TableCaptionSideReadOnly;
    if (section >= decoded.len) return error.InvalidSection;
    const payload_len: usize = switch (version.raw) {
        0x05000107 => 22,
        0x05010001 => 30,
        else => return unsupported,
    };
    if (axis == .lateral and payload_len != 22) return unsupported;
    const raw = decoded[section];
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    if (table_node >= tree.nodes.len) return unsupported;
    const marker = tree.nodes[table_node];
    if (marker.record.value != .table or marker.subtree_end != @as(usize, table_node) + 1)
        return unsupported;
    const control_node = marker.parent orelse return unsupported;
    const control = tree.nodes[control_node];
    const host_node = control.parent orelse return unsupported;
    if (tree.nodes[host_node].record.value != .header or tree.nodes[host_node].parent != null)
        return unsupported;
    var lists = try @import("../body/table_lists.zig").Iterator.init(tree, control_node);
    if (lists.table_node != table_node) return error.SourceBindingMismatch;
    const common = try @import("../body/object_common.zig").parseControl(control.record.value.control_header);
    if (common.sizeProtected() or common.flags & 0x40000000 != 0) return error.TableCaptionSideReadOnly;
    // Both public cohorts use this unchanged floating placement.
    if (common.flags != 0x282a2210 or common.instance_id == 0) return unsupported;
    const selected = lists.next() orelse return unsupported;
    if (selected.kind != .caption or selected.node != control_node + 1) return unsupported;
    const first_cell = lists.next() orelse return unsupported;
    if (first_cell.kind != .cell or first_cell.node != marker.subtree_end) return unsupported;
    const list_node = tree.nodes[selected.node];
    const record = list_node.record.framing;
    const list = list_node.record.value.list_header;
    if (record.payload.len != payload_len or list.count_raw != 1 or list_node.subtree_end != selected.node + 1)
        return unsupported;
    const view = try list.view(.observed8);
    if (view.unknown != 0 or switch (axis) {
        .vertical => view.attributes != 0,
        .lateral => !(view.attributes == 0 or view.attributes == 0x20 or view.attributes == 0x40),
    }) return unsupported;
    const value = try @import("../body/caption.zig").Caption.parse(view.extra);
    if (value.flags & ~@as(u32, 7) != 0 or value.width == 0 or value.gap < 0 or
        !std.mem.allEqual(u8, value.extra, 0)) return unsupported;
    const side: Side = @fromBackingInt(@intCast(@as(u2, @truncate(value.flags))));
    if (side.axis() != axis) return unsupported;
    var lateral_cell: ?usize = null;
    switch (axis) {
        .vertical => if (value.max_text_width != common.width) return unsupported,
        .lateral => {
            const table = marker.record.value.table;
            if (value.flags & 4 != 0 or value.width > std.math.maxInt(i32) or value.max_text_width != value.width or
                common.width == 0 or common.height == 0 or common.offset_x != 0 or common.offset_y != 0 or
                common.margins[0] != common.margins[1] or common.margins[0] < 0 or common.margins[2] < 0 or common.margins[3] < 0 or
                table.row_count != 1 or table.column_count != 1 or table.cell_spacing != 0 or table.flags != 0x04000006 or
                table.extra.len != 0 or (table.zones != null and table.zones.?.count() != 0) or
                lists.next() != null) return unsupported;
            const cell_list = tree.nodes[first_cell.node];
            const cell_view = try cell_list.record.value.list_header.view(.observed8);
            const cell = try @import("../body/table_cell.zig").Cell.parse(cell_view.extra);
            if (cell_list.record.framing.payload.len != 38 or cell_list.record.value.list_header.count_raw != 1 or
                cell_view.unknown != 0 or cell_view.attributes != 0x20 or
                cell.column != 0 or cell.row != 0 or cell.column_span != 1 or cell.row_span != 1 or
                cell.width != common.width or cell.height == 0 or cell.height > common.height or
                cell.extra.len != 4 or std.mem.readInt(u32, cell.extra[0..4], .little) != cell.width) return unsupported;
            if (current.table_cell_sizes) |sizes| for (sizes) |size| {
                if (size.source_list_node == first_cell.node) return unsupported;
            };
            lateral_cell = first_cell.node;
        },
    }
    const caption_paragraph_node = selected.node + 1;
    const caption_paragraph = tree.nodes[caption_paragraph_node];
    if (caption_paragraph.record.value != .header or caption_paragraph.parent != control_node or
        caption_paragraph.subtree_end != table_node) return unsupported;
    const number_node = try captionNumber(tree, caption_paragraph_node);

    // Bind both source paragraphs to the current model and the caption to the
    // logical list independently of its physical adjacency to the table marker.
    const flows = try @import("paragraph_flow_snapshot.zig").read(a, raw, version, current);
    defer a.free(flows);
    var host: ?usize = null;
    var caption: ?usize = null;
    var cell_paragraph: ?usize = null;
    for (flows) |flow| {
        if (flow.source_node != null and flow.source_node.? == host_node) {
            if (host != null or flow.host != .body or !flow.top_level or flow.generated) return error.SourceBindingMismatch;
            host = flow.paragraph;
        }
        if (lateral_cell != null and flow.list_node == lateral_cell) {
            if (cell_paragraph != null or flow.generated or flow.host != .table_cell or !plainCell(current.paragraphs[flow.paragraph]))
                return unsupported;
            cell_paragraph = flow.paragraph;
        }
        if (flow.list_node != selected.node) continue;
        if (caption != null or flow.generated or flow.host != .table_caption or (flow.source_node orelse return error.SourceBindingMismatch) != caption_paragraph_node or
            (flow.parent_node orelse return error.SourceBindingMismatch) != control_node) return error.SourceBindingMismatch;
        caption = flow.paragraph;
    }
    if (lateral_cell != null and cell_paragraph == null) return unsupported;
    const host_index = host orelse return error.SourceBindingMismatch;
    const caption_index = caption orelse return error.SourceBindingMismatch;
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    const anchor = try linkedUnit(links.items, control_node, host_node, rules.table_id, 11, current.paragraphs[host_index]);
    _ = try linkedUnit(links.items, number_node, caption_paragraph_node, rules.id("atno"), 18, current.paragraphs[caption_index]);
    if (axis == .lateral) try proveLateralEnvelope(a, raw, version, current, flows, links.items, host_index, anchor, common, value);

    var protection = try @import("text_source_protection.zig").read(a, decoded, version, section, current);
    defer protection.deinit(a);
    if (host_index >= protection.protected_paragraphs.len or caption_index >= protection.protected_paragraphs.len)
        return error.SourceBindingMismatch;
    if (protection.protected_paragraphs[host_index] or protection.protected_paragraphs[caption_index])
        return error.TableCaptionSideReadOnly;
    if (cell_paragraph) |index| {
        if (index >= protection.protected_paragraphs.len) return error.SourceBindingMismatch;
        if (protection.protected_paragraphs[index]) return error.TableCaptionSideReadOnly;
    }
    const fields = try @import("local_field_spans.zig").collectReadableBound(a, raw, version, current);
    defer a.free(fields);
    const anchor_end = try std.math.add(u32, anchor, 8);
    for (fields) |field| {
        if (field.begin.paragraph <= caption_index and field.end.paragraph >= caption_index)
            return error.TableCaptionSideReadOnly;
        if (cell_paragraph) |index| {
            if (field.begin.paragraph <= index and field.end.paragraph >= index)
                return error.TableCaptionSideReadOnly;
        }
        const before_anchor_end = field.begin.paragraph < host_index or (field.begin.paragraph == host_index and field.begin.unit <= anchor_end);
        const after_anchor_start = field.end.paragraph > host_index or (field.end.paragraph == host_index and field.end.unit >= anchor);
        if (before_anchor_end and after_anchor_start) return error.TableCaptionSideReadOnly;
    }
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(raw, &digest, .{});
    return .{ .binding = .{
        .ticket = ticket,
        .section = section,
        .table_node = table_node,
        .control_node = control_node,
        .caption_node = @intCast(selected.node),
        .caption_paragraph_node = caption_paragraph_node,
        .number_node = number_node,
        .host_paragraph_node = host_node,
        .anchor_unit = anchor,
        .source_sha256 = digest,
        .side = side,
    }, .flags_offset = record.offset + record.raw.len - record.payload.len + 8 };
}

pub fn observe(a: std.mem.Allocator, decoded: []const []const u8, version: Version, current: model.Section, section: u32, table_node: u32, ticket: Ticket, read_only: bool, axis: Axis) !Binding {
    return (try plan(a, decoded, version, current, section, table_node, ticket, read_only, axis)).binding;
}

pub fn write(a: std.mem.Allocator, decoded: []const []const u8, version: Version, current: model.Section, request: Request, ticket: Ticket, read_only: bool) !?[]u8 {
    if (!std.meta.eql(request.binding.ticket, ticket)) return error.StaleTableCaptionSideLease;
    const axis = request.binding.side.axis();
    if (request.expected.axis() != axis or request.side.axis() != axis) return unsupported;
    const section = request.binding.section;
    const actual = try plan(a, decoded, version, current, section, request.binding.table_node, ticket, read_only, axis);
    if (!std.meta.eql(actual.binding, request.binding) or actual.binding.side != request.expected)
        return error.StaleTableCaptionSideLease;
    if (request.expected == request.side) return null;
    const bytes = try a.dupe(u8, decoded[section]);
    bytes[actual.flags_offset] = (bytes[actual.flags_offset] & 0xfc) | @as(u8, @backingInt(request.side));
    return bytes;
}
