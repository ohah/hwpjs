//! Source proof for standalone shapes and bounded directly owned drawing groups.
const std = @import("std");
const Tree = @import("../body/tree.zig").Tree;
const model = @import("../../model/document.zig");
const Version = @import("../version.zig").Version;
const Ticket = @import("../../model/history_mutation_epoch.zig").Ticket;
const rules = @import("../body/control_rules.zig");
const rectangle = @import("../body/shape_rectangle.zig");
const line = @import("../body/shape_line.zig");
const polygon = @import("../body/shape_polygon.zig");
const curve = @import("../body/shape_curve.zig");
const arcs = @import("arc_line.zig");
const ellipse = @import("../body/shape_ellipse.zig");
const components = @import("../body/shape_component.zig");

pub const Shape = struct {
    component: usize,
    kind: enum { rectangle, line, ellipse, polygon, group } = .rectangle,
    body: ?usize = null,
    caption_list: ?usize = null,
    caption_body_count: usize = 0,
    caption_number: ?usize = null,
    group_body_count: usize = 0,
    instance: u32,
};

pub fn shape(tree: Tree, control: usize) !Shape {
    if (control >= tree.nodes.len) return error.UnsupportedDrawingDeletionOwner;
    const owner = tree.nodes[control];
    if (owner.record.value != .control_header or owner.record.value.control_header.id != rules.drawing_id)
        return error.UnsupportedDrawingDeletionOwner;
    const common = try @import("../body/object_common.zig").parseControl(owner.record.value.control_header);
    const caption = if (common.hasCaption()) try drawingCaption(tree, control) else null;
    const comp = if (caption) |value| value.component else control + 1;
    if (comp >= owner.subtree_end or tree.nodes[comp].parent != control or
        tree.nodes[comp].subtree_end != owner.subtree_end or tree.nodes[comp].record.framing.tag != 76)
        return error.UnsupportedDrawingDeletionOwner;
    const component = try components.Component.parse(tree.nodes[comp].record.framing.payload, .double_id);
    if (component.group_count != 0 or common.instance_id == 0)
        return error.UnsupportedDrawingDeletionOwner;
    if (common.sizeProtected()) return error.UnsupportedDrawingProtectedHost;
    var result: Shape = .{
        .component = comp,
        .instance = common.instance_id,
        .caption_list = if (caption != null) control + 1 else null,
        .caption_body_count = if (caption) |value| value.paragraph_count else 0,
        .caption_number = if (caption) |value| value.number else null,
    };
    if (component.id == rules.id("$con")) {
        if (component.second_id != component.id) return error.UnsupportedDrawingDeletionOwner;
        result.kind = .group;
        result.group_body_count = try groupBodyCount(tree, comp);
        return result;
    }
    const kind: @FieldType(Shape, "kind"), const leaf_tag: u10 = switch (component.id) {
        rules.id("$rec") => .{ .rectangle, rectangle.tag },
        rules.id("$lin") => .{ .line, line.tag },
        rules.id("$ell") => .{ .ellipse, ellipse.tag },
        rules.id("$pol") => .{ .polygon, polygon.tag },
        rules.id("$arc") => .{ .polygon, arcs.tag },
        rules.id("$cur") => .{ .polygon, curve.tag },
        else => return error.UnsupportedDrawingDeletionOwner,
    };
    if (kind != .rectangle and component.second_id != component.id)
        return error.UnsupportedDrawingDeletionOwner;
    const leaf = try @import("../body/owned_record.zig").componentChild(tree, comp, component.id, leaf_tag) orelse
        return error.UnsupportedDrawingDeletionOwner;
    if (caption != null and (kind != .rectangle or component.second_id != component.id or leaf == comp + 1))
        return error.UnsupportedDrawingDeletionOwner;
    if (leaf + 1 != owner.subtree_end or tree.nodes[leaf].subtree_end != leaf + 1)
        return error.UnsupportedDrawingDeletionOwner;
    const payload = tree.nodes[leaf].record.framing.payload;
    switch (kind) {
        .rectangle => if (payload.len != 33) return error.UnsupportedDrawingDeletionOwner,
        .line => {
            if (leaf != comp + 1) return error.UnsupportedDrawingDeletionOwner;
            try ordinaryLine(payload);
        },
        .polygon => if (leaf_tag == arcs.tag) {
            if (leaf != comp + 1) return error.UnsupportedDrawingDeletionOwner;
            try arcLine(payload);
        } else if (leaf_tag == curve.tag) {
            const parsed = try curve.Curve.parse(payload, .observed_i32_points);
            if (leaf != comp + 1 or parsed.points.count() < 2 or
                (parsed.extra.len != 0 and parsed.extra.len != 4))
                return error.UnsupportedDrawingDeletionOwner;
        } else {
            const parsed = try polygon.Polygon.parse(payload, .observed_i32_points);
            if (leaf != comp + 1 or parsed.points.count() < 2 or
                (parsed.extra.len != 0 and parsed.extra.len != 4))
                return error.UnsupportedDrawingDeletionOwner;
        },
        .group => unreachable,
        .ellipse => {
            if (leaf != comp + 1) return error.UnsupportedDrawingDeletionOwner;
            try fullEllipse(payload);
        },
    }
    result.kind = kind;
    if (leaf != comp + 1) result.body = try plainBody(tree, comp, leaf);
    return result;
}

fn ordinaryLine(payload: []const u8) !void {
    const parsed = try line.Line.parse(payload);
    if (parsed.attributes > 1 or (parsed.extra.len != 0 and !std.mem.eql(u8, parsed.extra, &.{ 0, 0 })))
        return error.UnsupportedDrawingDeletionOwner;
}

fn arcLine(payload: []const u8) !void {
    var buffer: arcs.Buffer = undefined;
    _ = arcs.read(payload, &buffer) catch return error.UnsupportedDrawingDeletionOwner;
}

fn fullEllipse(payload: []const u8) !void {
    const parsed = try ellipse.Ellipse.parse(payload);
    if (parsed.attributes != 0 or parsed.extra.len != 0) return error.UnsupportedDrawingDeletionOwner;
}

pub fn plainBody(tree: Tree, comp: usize, leaf: usize) !usize {
    // Admit exactly one direct body list and one plain sibling paragraph.
    const list = comp + 1;
    const body = list + 1;
    if (body >= leaf or tree.nodes[list].parent != comp or tree.nodes[list].subtree_end != body or
        tree.nodes[body].parent != comp or tree.nodes[body].subtree_end != leaf)
        return error.UnsupportedDrawingDeletionOwner;
    const list_record = tree.nodes[list].record.value;
    const body_record = tree.nodes[body].record.value;
    if (list_record != .list_header or body_record != .header or list_record.list_header.count_raw != 1)
        return error.UnsupportedDrawingDeletionOwner;
    const list_view = try list_record.list_header.view(.observed8);
    const props = try @import("../body/drawing_text_properties.zig").Properties.parse(list_view.extra);
    if (list_view.unknown != 0 or props.extra.len != 13)
        return error.UnsupportedDrawingDeletionOwner;
    for (props.extra) |byte| if (byte != 0) return error.UnsupportedDrawingDeletionOwner;
    _ = try captionParagraph(tree, body, false);
    return body;
}

const DrawingCaption = struct { component: usize, paragraph_count: usize, number: ?usize };
const auto_number = rules.id("atno");

fn drawingCaption(tree: Tree, control: usize) !DrawingCaption {
    const end = tree.nodes[control].subtree_end;
    const list = control + 1;
    if (list >= end) return error.UnsupportedDrawingDeletionOwner;
    const list_node = tree.nodes[list];
    if (list_node.parent != control or list_node.subtree_end != list + 1 or
        list_node.record.value != .list_header)
        return error.UnsupportedDrawingDeletionOwner;
    const header = list_node.record.value.list_header;
    const view = try header.view(.observed8);
    const caption = try @import("../body/caption.zig").Caption.parse(view.extra);
    if (header.count_raw == 0 or view.unknown != 0 or view.attributes & ~@as(u32, 127) != 0 or
        caption.flags & ~@as(u32, 7) != 0 or (caption.extra.len != 0 and caption.extra.len != 8))
        return error.UnsupportedDrawingDeletionOwner;
    for (caption.extra) |byte| if (byte != 0) return error.UnsupportedDrawingDeletionOwner;

    var paragraph = list + 1;
    var number: ?usize = null;
    for (0..header.count_raw) |_| {
        if (paragraph >= end or tree.nodes[paragraph].parent != control or
            tree.nodes[paragraph].record.value != .header)
            return error.UnsupportedDrawingDeletionOwner;
        if (try captionParagraph(tree, paragraph, true)) |node| {
            if (number != null) return error.UnsupportedDrawingDeletionOwner;
            number = node;
        }
        paragraph = tree.nodes[paragraph].subtree_end;
    }
    return .{ .component = paragraph, .paragraph_count = header.count_raw, .number = number };
}

fn captionParagraph(tree: Tree, body: usize, allow_number: bool) !?usize {
    const body_record = tree.nodes[body].record.value;
    if ((body_record.header.merge_tracking orelse 0) != 0 or body_record.header.range_tag_count != 0)
        return error.UnsupportedDrawingDeletionOwner;
    var number: ?usize = null;
    for (tree.nodes[body + 1 .. tree.nodes[body].subtree_end], body + 1..) |child, node| {
        if (child.parent != body or child.subtree_end != node + 1) return error.UnsupportedDrawingDeletionOwner;
        switch (child.record.value) {
            .text, .char_runs, .line_segments => {},
            .control_header => |header| {
                if (!allow_number or number != null or header.id != auto_number)
                    return error.UnsupportedDrawingDeletionOwner;
                const value = try @import("../body/number_control.zig").Auto.parse(header.properties);
                if (value.header.attributes != 3 or value.header.number == 0 or value.extra.len != 0 or
                    value.symbol != 0 or value.prefix != 0 or value.suffix != 0)
                    return error.UnsupportedDrawingDeletionOwner;
                number = node;
            },
            else => return error.UnsupportedDrawingDeletionOwner,
        }
    }
    const parts = try @import("../body/paragraph_children.zig").collect(tree, body);
    var token_unit: ?usize = null;
    if (parts.text_node) |node| {
        var tokens = tree.nodes[node].record.value.text.tokens();
        while (try tokens.next()) |token| {
            if (token.value != .control) continue;
            const control = token.value.control;
            if (control.code == 13 and token.raw.len == 2) continue;
            if (number == null or token_unit != null or control.code != 18 or control.kind != .extended or
                std.mem.readInt(u32, control.data[0..4], .little) != auto_number)
                return error.UnsupportedDrawingDeletionOwner;
            for (control.data[4..]) |byte| if (byte != 0) return error.UnsupportedDrawingDeletionOwner;
            token_unit = token.start_unit;
        }
    }
    if ((number != null) != (token_unit != null)) return error.UnsupportedDrawingDeletionOwner;
    if (number != null and body_record.header.control_mask != 1 << 18)
        return error.UnsupportedDrawingDeletionOwner;
    return number;
}

fn groupBodyCount(tree: Tree, root: usize) !usize {
    const node_end = tree.nodes[root].subtree_end;
    var report: @import("../body/group_validation.zig").Report = .{};
    var body_count: usize = 0;
    for (root..node_end) |index| {
        const node = tree.nodes[index];
        if (node.record.framing.tag != components.tag) continue;
        const layout = try @import("../body/shape_validation.zig").componentLayout(tree, index);
        const component = try components.Component.parse(node.record.framing.payload, layout);
        switch (component.id) {
            rules.id("$con") => {
                const declaration = try @import("../body/group_info.zig").Info.parse(component.extra, .with_instance);
                if (declaration.extra.len != 0 or declaration.ids.count() == 0)
                    return error.UnsupportedDrawingDeletionOwner;
                try report.add(tree, index, component);
                var child = index + 1;
                while (child < node.subtree_end) : (child = tree.nodes[child].subtree_end) {
                    if (tree.nodes[child].record.framing.tag != components.tag)
                        return error.UnsupportedDrawingDeletionOwner;
                }
            },
            rules.id("$rec") => {
                const leaf = try @import("../body/owned_record.zig").componentChild(tree, index, component.id, rectangle.tag) orelse
                    return error.UnsupportedDrawingDeletionOwner;
                if (leaf + 1 != node.subtree_end or tree.nodes[leaf].subtree_end != leaf + 1 or
                    tree.nodes[leaf].record.framing.payload.len != 33)
                    return error.UnsupportedDrawingDeletionOwner;
                if (leaf != index + 1) {
                    _ = try plainBody(tree, index, leaf);
                    body_count += 1;
                }
            },
            rules.id("$pic") => {
                const picture = @import("../body/shape_picture.zig");
                const leaf = index + 1;
                if (node.subtree_end != index + 2 or tree.nodes[leaf].parent != index or
                    tree.nodes[leaf].record.framing.tag != picture.tag)
                    return error.UnsupportedDrawingDeletionOwner;
                const parsed = try picture.Picture.parse(tree.nodes[leaf].record.framing.payload, .interleaved, .base73);
                if (parsed.image.bin_data_id == 0) return error.UnsupportedDrawingDeletionOwner;
            },
            rules.id("$lin") => {
                const leaf = index + 1;
                if (node.subtree_end != index + 2 or tree.nodes[leaf].parent != index or
                    tree.nodes[leaf].record.framing.tag != line.tag)
                    return error.UnsupportedDrawingDeletionOwner;
                try ordinaryLine(tree.nodes[leaf].record.framing.payload);
            },
            rules.id("$ell") => {
                const leaf = index + 1;
                if (node.subtree_end != index + 2 or tree.nodes[leaf].parent != index or
                    tree.nodes[leaf].record.framing.tag != ellipse.tag)
                    return error.UnsupportedDrawingDeletionOwner;
                try fullEllipse(tree.nodes[leaf].record.framing.payload);
            },
            rules.id("$arc") => {
                const leaf = index + 1;
                if (node.subtree_end != index + 2 or tree.nodes[leaf].parent != index or
                    tree.nodes[leaf].record.framing.tag != arcs.tag)
                    return error.UnsupportedDrawingDeletionOwner;
                try arcLine(tree.nodes[leaf].record.framing.payload);
            },
            rules.id("$cur") => {
                const leaf = index + 1;
                if (node.subtree_end != index + 2 or tree.nodes[leaf].parent != index or
                    tree.nodes[leaf].record.framing.tag != curve.tag)
                    return error.UnsupportedDrawingDeletionOwner;
                const parsed = curve.Curve.parse(tree.nodes[leaf].record.framing.payload, .observed_i32_points) catch
                    return error.UnsupportedDrawingDeletionOwner;
                if (parsed.points.count() < 2 or (parsed.extra.len != 0 and parsed.extra.len != 4))
                    return error.UnsupportedDrawingDeletionOwner;
                for (parsed.segments) |mode| if (mode > 1) return error.UnsupportedDrawingDeletionOwner;
            },
            rules.id("$pol") => {
                const leaf = index + 1;
                if (node.subtree_end != index + 2 or tree.nodes[leaf].parent != index or
                    tree.nodes[leaf].record.framing.tag != polygon.tag)
                    return error.UnsupportedDrawingDeletionOwner;
                const parsed = polygon.Polygon.parse(tree.nodes[leaf].record.framing.payload, .observed_i32_points) catch
                    return error.UnsupportedDrawingDeletionOwner;
                const count = parsed.points.count();
                if (count < 2 or (parsed.extra.len != 0 and parsed.extra.len != 4))
                    return error.UnsupportedDrawingDeletionOwner;
                if (std.meta.eql(parsed.points.get(0).?, parsed.points.get(count - 1).?)) {
                    if (count < 4) return error.UnsupportedDrawingDeletionOwner;
                } else {
                    const matrix = @import("../body/rendering_affine.zig").compose(component.rendering) catch
                        return error.UnsupportedDrawingDeletionOwner;
                    const transform = @import("../../geometry/affine_row.zig").transformPoint;
                    var first: [2]f64 = undefined;
                    for (0..count) |i| {
                        const point = parsed.points.get(i).?;
                        const projected = transform(matrix, .{ @floatFromInt(point.x), @floatFromInt(point.y) }) catch
                            return error.UnsupportedDrawingDeletionOwner;
                        if (i == 0) first = projected;
                        if (count == 2 and i == 1 and std.meta.eql(first, projected))
                            return error.UnsupportedDrawingDeletionOwner;
                    }
                }
            },
            else => return error.UnsupportedDrawingDeletionOwner,
        }
    }
    return body_count;
}

pub fn ownedBodyRange(part: model.Section, tree: Tree, owner: Shape, host: usize) !?@import("equation_create_map.zig").ParagraphRange {
    const count = owner.caption_body_count + owner.group_body_count + @as(usize, @intFromBool(owner.body != null));
    var range: ?@import("equation_create_map.zig").ParagraphRange = null;
    const begin = owner.caption_list orelse owner.component;
    var next_caption = if (owner.caption_list) |list| list + 1 else owner.component;
    const end = tree.nodes[owner.component].subtree_end;
    for (part.paragraphs, 0..) |paragraph, index| {
        const physical = paragraph.source_node orelse continue;
        if (physical <= begin or physical >= end) continue;
        if (index <= host or tree.nodes[physical].record.value != .header)
            return error.SourceBindingMismatch;
        const parent = tree.nodes[physical].parent orelse return error.SourceBindingMismatch;
        if (@as(usize, paragraph.parent_node orelse return error.SourceBindingMismatch) != parent)
            return error.SourceBindingMismatch;
        if (physical < owner.component) {
            if (physical != next_caption) return error.SourceBindingMismatch;
            next_caption = tree.nodes[physical].subtree_end;
        } else if (owner.body) |body| {
            if (physical != body) return error.SourceBindingMismatch;
        }
        if (range) |*current| {
            if (current.end != index) return error.SourceBindingMismatch;
            current.end += 1;
        } else range = .{ .first = index, .end = index + 1 };
    }
    const found = if (range) |current| current.end - current.first else 0;
    if (found != count or next_caption != owner.component) return error.SourceBindingMismatch;
    return range;
}

// Connector subject IDs and indices have no proved target relation. Without
// that relation even a zero slot cannot certify that a new deletion is safe.
pub fn refuseUnprovedConnectorDependencies(decoded: []const []u8) !void {
    for (decoded) |raw| {
        var records = @import("../record.zig").Iterator.init(raw, .{});
        while (try records.next()) |record| {
            if (record.tag == components.tag and try components.identity(record.payload) == rules.id("$col"))
                return error.UnsupportedDrawingDeletionConnectorDependency;
        }
    }
}

const FigureRun = struct {
    initial: usize = 0,
    restart_offset: ?usize = null,
    restarted: usize = 0,
};

fn inspectFigureRun(decoded: []const []u8, selected: usize, selected_number_offset: ?usize, instance: u32) !FigureRun {
    var run: FigureRun = .{};
    const numbers = @import("../body/number_control.zig");
    for (decoded, 0..) |raw, section| {
        var records = @import("../record.zig").Iterator.init(raw, .{});
        while (try records.next()) |record| {
            if (record.tag != 71) continue;
            const control = try @import("../body/control_header.zig").Header.parse(record.payload);
            if (selected_number_offset) |number_offset| {
                if (section == selected and record.offset == number_offset) continue;
                if (try numbers.parse(control.id, control.properties)) |typed| {
                    const kind = switch (typed) {
                        .auto => |number| number.header.kind(),
                        .restart => |number| number.header.kind(),
                    };
                    if (kind == 3) {
                        if (section != selected) return error.UnsupportedDrawingDeletionNumberDependency;
                        switch (typed) {
                            .auto => {
                                if (record.offset > number_offset and (run.restart_offset orelse 0) < number_offset)
                                    return error.UnsupportedDrawingDeletionNumberDependency;
                                if (run.restart_offset != null) {
                                    run.restarted += 1;
                                } else {
                                    run.initial += 1;
                                }
                            },
                            .restart => {
                                if (run.restart_offset != null)
                                    return error.UnsupportedDrawingDeletionNumberDependency;
                                run.restart_offset = record.offset;
                            },
                        }
                    }
                }
            }
            if (control.id != rules.id("%xrf")) continue;
            const properties = @import("../body/field_start.zig").Properties.parse(control.properties) catch
                return error.UnsupportedDrawingDeletionNumberDependency;
            const view = @import("../body/cross_reference_command.zig").View.parse(properties.command) catch
                return error.UnsupportedDrawingDeletionNumberDependency;
            const semantics = view.semantics() catch return error.UnsupportedDrawingDeletionNumberDependency;
            if (view.external_document == null and semantics.targetSpace() == .object_instance and
                view.target.numeric == instance)
                return error.UnsupportedDrawingDeletionNumberDependency;
        }
    }
    if (run.restart_offset) |offset| {
        if (offset > selected_number_offset.? and run.restarted == 0)
            return error.UnsupportedDrawingDeletionNumberDependency;
    }
    return run;
}

pub fn ownsCaptionNumberLink(tree: Tree, group_control: usize, number: usize, link: @import("../body/control_links.zig").Link) bool {
    return link.control_node == number and tree.nodes[number].parent == link.paragraph_node and
        tree.nodes[link.paragraph_node].parent == group_control and link.code == 18 and
        link.id == auto_number and link.header_id == auto_number and link.identity == .exact;
}

pub fn validateCaptionNumberLink(tree: Tree, part: model.Section, links: []const @import("../body/control_links.zig").Link, control: usize, number: usize) !void {
    for (links, 0..) |link, i| {
        if (!ownsCaptionNumberLink(tree, control, number, link)) continue;
        const current = for (part.paragraphs) |paragraph| {
            const physical = paragraph.source_node orelse continue;
            if (physical == link.paragraph_node) break paragraph;
        } else return error.SourceBindingMismatch;
        _ = try @import("current_control_anchor.zig").position(links, i, current);
        return;
    }
    return error.SourceBindingMismatch;
}

pub const NumberingDocument = struct {
    source: *const @import("../text_source.zig").Source,
    docinfo: ?[]const u8,
    max_stream: usize,
};

const NumberOwners = std.AutoHashMapUnmanaged(u32, usize);
const Link = @import("../body/control_links.zig").Link;
const number_dependency = error.UnsupportedDrawingDeletionNumberDependency;

const FigureRestart = struct { host: usize, paragraph: usize, start: u16 };

fn proveFigureRestart(
    a: std.mem.Allocator,
    tree: Tree,
    part: model.Section,
    links: []const Link,
    owners: NumberOwners,
    offset: usize,
) !FigureRestart {
    const selected = for (links) |link| {
        if (tree.nodes[link.control_node].record.framing.offset == offset) break link;
    } else return number_dependency;
    const restart_id = rules.id("nwno");
    if (selected.code != 21 or selected.id != restart_id or selected.header_id != restart_id or
        selected.identity != .exact or selected.start_unit != 0)
        return number_dependency;
    const host = selected.paragraph_node;
    const owner = tree.nodes[host];
    const control = tree.nodes[selected.control_node];
    if (owner.parent != null or owner.record.value != .header or
        control.parent != host or control.subtree_end != selected.control_node + 1)
        return number_dependency;
    const header = owner.record.value.header;
    if (header.break_flags != 0 or header.control_mask != 1 << 21 or header.characterUnits() != 9 or
        (header.merge_tracking orelse 0) != 0 or header.range_tag_count != 0 or header.extra.len != 0)
        return number_dependency;
    for (tree.nodes[host + 1 .. owner.subtree_end], host + 1..) |child, node| {
        if (child.parent != host or child.subtree_end != node + 1) return number_dependency;
        switch (child.record.value) {
            .text, .char_runs, .line_segments => {},
            .control_header => if (node != selected.control_node) return number_dependency,
            else => return number_dependency,
        }
    }
    const expected = [_]u8{ 21, 0, 'o', 'n', 'w', 'n', 0, 0, 0, 0, 0, 0, 0, 0, 21, 0, 13, 0 };
    if (!std.mem.eql(u8, tree.nodes[selected.text_node].record.framing.payload, &expected))
        return number_dependency;
    const current = owners.get(@intCast(host)) orelse return number_dependency;
    if (part.paragraphs[current].parent_node != null)
        return number_dependency;
    for (part.paragraphs) |paragraph| {
        if (paragraph.header_template == @as(?u32, @intCast(host)) or
            paragraph.restart_control_source == @as(?u32, @intCast(selected.control_node)))
            return number_dependency;
    }
    const current_text = try @import("plain_text_content.zig").textBytes(a, part.paragraphs[current]);
    defer a.free(current_text);
    if (!std.mem.eql(u8, current_text, &expected)) return number_dependency;
    const restart = try @import("../body/number_control.zig").Restart.parse(control.record.value.control_header.properties);
    if (restart.header.attributes != 3 or restart.header.number == 0 or restart.extra.len != 0)
        return number_dependency;
    return .{ .host = host, .paragraph = current, .start = restart.header.number };
}

fn proveFigureRun(
    a: std.mem.Allocator,
    tree: Tree,
    part: model.Section,
    links: []const @import("../body/control_links.zig").Link,
    target: @import("drawing_anchor_positions.zig").Anchor,
    target_number: usize,
    run: FigureRun,
    version: Version,
    document: NumberingDocument,
) !void {
    const dependency = number_dependency;
    const borrowed = document.docinfo;
    const owned = if (borrowed == null) try document.source.decodeDocInfo(a, document.max_stream) else null;
    defer if (owned) |bytes| a.free(bytes);
    const start = try @import("document_properties_snapshot.zig").read(borrowed orelse owned.?, version);
    const definition = try @import("../body/section_validation.zig").definitionOwner(tree);
    const section = try @import("../body/section_def.zig").Definition.parse(tree.nodes[definition].record.value.control_header.properties, version);
    if (start.section_count != 1 or start.picture_start != 1 or section.picture_start != 0)
        return dependency;
    const numbers = @import("../body/number_control.zig");
    const selected = try numbers.Auto.parse(tree.nodes[target_number].record.value.control_header.properties);

    var owners = try @import("current_paragraph_sources.zig").build(a, part.paragraphs);
    defer owners.deinit(a);
    var control_links: std.AutoHashMapUnmanaged(usize, usize) = .empty;
    defer control_links.deinit(a);
    for (links, 0..) |link, index| {
        if (link.id != rules.drawing_id) continue;
        const entry = try control_links.getOrPut(a, link.control_node);
        if (entry.found_existing) return dependency;
        entry.value_ptr.* = index;
    }

    const target_host = tree.nodes[target.control_node].parent orelse return dependency;
    const target_caption_node = tree.nodes[target_number].parent orelse return dependency;
    const target_caption = owners.get(@intCast(target_caption_node)) orelse return dependency;
    if (target_caption <= target.paragraph or
        part.paragraphs[target_caption].parent_node != @as(?u32, @intCast(target.control_node)))
        return dependency;
    const target_offset = tree.nodes[target_number].record.framing.offset;
    const after_restart = if (run.restart_offset) |offset| offset < target_offset else false;
    const restart = if (run.restart_offset) |offset|
        try proveFigureRestart(a, tree, part, links, owners, offset)
    else
        null;
    if (restart) |boundary| {
        if (after_restart) {
            if (target_host < tree.nodes[boundary.host].subtree_end or target.paragraph <= boundary.paragraph)
                return dependency;
        } else if (boundary.host < tree.nodes[target_host].subtree_end or boundary.paragraph <= target_caption) {
            return dependency;
        }
    }
    const expected_target = if (after_restart) @as(usize, restart.?.start) + run.restarted else run.initial + 1;
    if (selected.header.number != expected_target) return dependency;
    var previous_host: ?usize = null;
    var previous_paragraph: ?usize = null;
    var initial: usize = 0;
    var restarted: usize = 0;
    for (links, 0..) |link, index| {
        if (link.header_id != auto_number or link.control_node == target_number) continue;
        const number = try numbers.Auto.parse(tree.nodes[link.control_node].record.value.control_header.properties);
        if (number.header.kind() != 3) continue;
        const group_control = tree.nodes[link.paragraph_node].parent orelse return dependency;
        const prior = shape(tree, group_control) catch return dependency;
        if (prior.caption_number != link.control_node or
            !ownsCaptionNumberLink(tree, group_control, link.control_node, link))
            return dependency;
        const root_index = control_links.get(group_control) orelse return dependency;
        const root = links[root_index];
        if (root.code != 11 or root.identity != .exact or root.header_id != rules.drawing_id or
            tree.nodes[group_control].parent != root.paragraph_node or
            tree.nodes[root.paragraph_node].parent != null)
            return dependency;
        if (previous_host) |host| if (root.paragraph_node <= host) return dependency;
        const host = owners.get(@intCast(root.paragraph_node)) orelse return dependency;
        const caption = owners.get(@intCast(link.paragraph_node)) orelse return dependency;
        if (host >= caption or part.paragraphs[host].parent_node != null or
            part.paragraphs[caption].parent_node != @as(?u32, @intCast(group_control)))
            return dependency;
        if (previous_paragraph) |paragraph| if (host <= paragraph) return dependency;
        _ = @import("current_control_anchor.zig").position(links, root_index, part.paragraphs[host]) catch return dependency;
        _ = @import("current_control_anchor.zig").position(links, index, part.paragraphs[caption]) catch return dependency;
        previous_host = root.paragraph_node;
        previous_paragraph = caption;
        if (link.control_node < target_number) {
            if (tree.nodes[root.paragraph_node].subtree_end > target_host or caption >= target.paragraph)
                return dependency;
        } else if (root.paragraph_node < tree.nodes[target_host].subtree_end or host <= target_caption) {
            return dependency;
        }

        if (restart) |boundary| {
            if (root.paragraph_node >= tree.nodes[boundary.host].subtree_end) {
                if (host <= boundary.paragraph or number.header.number != @as(usize, boundary.start) + restarted)
                    return dependency;
                restarted += 1;
                continue;
            }
            if (tree.nodes[root.paragraph_node].subtree_end > boundary.host or caption >= boundary.paragraph)
                return dependency;
        }
        initial += 1;
        if (number.header.number != initial) return dependency;
    }
    if (initial != run.initial or restarted != run.restarted) return dependency;
}

pub const Observation = struct {
    binding: Ticket,
    section: usize,
    control: usize,
    paragraph: usize,
    source_unit: usize,
    current_unit: u32,
    owner: Shape,
    grouped_leaf: ?usize = null,
};

pub fn observe(a: std.mem.Allocator, decoded: []const []u8, version: Version, part: model.Section, section: usize, selector: usize, binding: Ticket, document: NumberingDocument) !Observation {
    const raw = decoded[section];
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    if (selector >= tree.nodes.len or tree.nodes[selector].record.framing.tag != 76)
        return error.UnsupportedDrawingDeletionOwner;
    const parent = tree.nodes[selector].parent orelse return error.UnsupportedDrawingDeletionOwner;
    const grouped = tree.nodes[parent].record.framing.tag == components.tag;
    const grouped_leaf: ?usize = if (grouped) tree.nodes[selector].subtree_end - 1 else null;
    const textbox = if (grouped_leaf) |leaf| leaf > selector + 1 else false;
    const root = if (textbox) tree.nodes[parent].parent orelse return error.UnsupportedDrawingDeletionOwner else parent;
    const control = if (grouped) tree.nodes[root].parent orelse return error.UnsupportedDrawingDeletionOwner else parent;
    const selected_body: ?usize = if (grouped_leaf) |leaf| block: {
        if (leaf <= selector or tree.nodes[leaf].parent != selector or tree.nodes[leaf].record.framing.payload.len != 33)
            return error.UnsupportedDrawingDeletionOwner;
        if (tree.nodes[control].record.value != .control_header) return error.UnsupportedDrawingDeletionOwner;
        const common = try @import("../body/object_common.zig").parseControl(tree.nodes[control].record.value.control_header);
        if (version.raw != 0x05010001 or common.flags != 0x046a4508) return error.UnsupportedDrawingDeletionOwner;
        _ = try @import("group_member_delete.zig").groupMember(tree, control, leaf, if (textbox) .textbox else .rectangle);
        break :block if (textbox) selector + 2 else null;
    } else null;
    const paragraph_node = tree.nodes[control].parent orelse return error.UnsupportedDrawingDeletionOwner;
    var owner = try shape(tree, control);
    if (owner.component != (if (grouped) root else selector) or tree.nodes[paragraph_node].parent != null or
        tree.nodes[paragraph_node].record.value != .header)
        return error.UnsupportedDrawingDeletionOwner;
    if (owner.kind != .rectangle or owner.caption_list != null) try refuseUnprovedConnectorDependencies(decoded);
    const drawings = try @import("drawing_sources.zig").read(a, raw, version);
    defer a.free(drawings);
    for (drawings) |row| {
        if (row.instance_id == owner.instance and row.control_node != control)
            return error.UnsupportedDrawingDeletionAmbiguousOwner;
    }
    const anchors = try @import("drawing_anchor_positions.zig").read(a, raw, version, part.paragraphs);
    defer a.free(anchors);
    const anchor = for (anchors) |row| {
        if (row.control_node == control and row.component_node == owner.component) break row;
    } else return error.SourceBindingMismatch;
    if (anchor.paragraph >= part.paragraphs.len or part.paragraphs[anchor.paragraph].parent_node != null or
        try part.paragraphs[anchor.paragraph].originalNode() != paragraph_node)
        return error.UnsupportedDrawingDeletionOwner;
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    for (links.items) |link| {
        if (link.control_node == control and link.paragraph_node == paragraph_node and link.start_unit == anchor.source_unit and
            link.code == 11 and link.identity == .exact and link.id == rules.drawing_id) break;
    } else return error.SourceBindingMismatch;
    if (owner.caption_number) |number| {
        const run = try inspectFigureRun(decoded, section, tree.nodes[number].record.framing.offset, owner.instance);
        if (run.initial != 0 or run.restart_offset != null) {
            if (decoded.len != 1) return number_dependency;
            try proveFigureRun(a, tree, part, links.items, anchor, number, run, version, document);
        }
        try validateCaptionNumberLink(tree, part, links.items, control, number);
    } else if (owner.kind == .rectangle and owner.caption_list != null) {
        _ = try inspectFigureRun(decoded, section, null, owner.instance);
    }
    var protection = try @import("text_source_protection.zig").read(a, decoded, version, section, part);
    defer protection.deinit(a);
    if (anchor.paragraph >= protection.protected_paragraphs.len or protection.protected_paragraphs[anchor.paragraph])
        return error.UnsupportedDrawingProtectedHost;
    if (grouped) owner = .{ .component = selector, .instance = owner.instance, .body = selected_body };
    if (try ownedBodyRange(part, tree, owner, anchor.paragraph)) |range| {
        for (range.first..range.end) |index| {
            if (index >= protection.protected_paragraphs.len or protection.protected_paragraphs[index])
                return error.UnsupportedDrawingProtectedHost;
        }
    }
    const fields = try @import("local_field_spans.zig").collectReadableBound(a, raw, version, part);
    defer a.free(fields);
    const end = try std.math.add(u32, anchor.current_unit, 8);
    for (fields) |field| {
        if (anchor.paragraph < field.begin.paragraph or anchor.paragraph > field.end.paragraph) continue;
        if ((anchor.paragraph != field.begin.paragraph or end >= field.begin.unit) and
            (anchor.paragraph != field.end.paragraph or anchor.current_unit <= field.end.unit))
            return error.UnsupportedDrawingFieldHost;
    }
    return .{ .grouped_leaf = grouped_leaf, .binding = binding, .section = section, .control = control, .paragraph = anchor.paragraph, .source_unit = anchor.source_unit, .current_unit = anchor.current_unit, .owner = owner };
}
