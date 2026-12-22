//! Exact root-owned original equation and current code-11 anchor.
const std = @import("std");
const model = @import("../../model/document.zig");
const Version = @import("../version.zig").Version;
const Ticket = @import("../../model/history_mutation_epoch.zig").Ticket;
const Tree = @import("../body/tree.zig").Tree;
const rules = @import("../body/control_rules.zig");
const equation_tag = @import("../body/equation.zig").tag;

const Owner = struct { paragraph_node: usize, instance_id: u32 };
pub const Observation = struct {
    binding: Ticket,
    /// Node numbers belong to the section as the current save writes it.
    settled: bool = false,
    section: usize,
    equation_node: usize,
    control_node: usize,
    paragraph_node: usize,
    paragraph: usize,
    source_unit: usize,
    current_unit: u32,
    instance_id: u32,
};

pub fn validateOwner(tree: Tree, control: usize, verified_cell: bool) !Owner {
    if (control >= tree.nodes.len) return error.UnsupportedEquationDeletionOwner;
    const node = tree.nodes[control];
    const host = node.parent orelse return error.UnsupportedEquationDeletionOwner;
    if (node.record.value != .control_header or node.record.value.control_header.id != rules.equation_id or
        node.subtree_end != control + 2 or tree.nodes[control + 1].parent != control or
        tree.nodes[control + 1].subtree_end != control + 2 or
        tree.nodes[control + 1].record.framing.tag != equation_tag or
        (tree.nodes[host].parent != null) != verified_cell or tree.nodes[host].record.value != .header)
        return error.UnsupportedEquationDeletionOwner;
    const object = try @import("../body/object_common.zig").parseControl(node.record.value.control_header);
    if (object.sizeProtected()) return error.UnsupportedEquationProtectedHost;
    if (object.flags & 1 == 0 or object.hasCaption() or object.instance_id == 0 or object.extra.len != 0)
        return error.UnsupportedEquationDeletionOwner;
    return .{ .paragraph_node = host, .instance_id = object.instance_id };
}

pub fn validateMarker(token: []const u8) !void {
    const expected = [_]u8{ 11, 0, 'd', 'e', 'q', 'e', 0, 0, 0, 0, 0, 0, 0, 0, 11, 0 };
    if (!std.mem.eql(u8, token, &expected)) return error.SourceBindingMismatch;
}

fn refuseDependencies(decoded: []const []u8, selected: usize, offset: usize, instance: u32) !void {
    for (decoded, 0..) |raw, section| {
        var records = @import("../record.zig").Iterator.init(raw, .{});
        while (try records.next()) |record| {
            if (record.tag != 71 or (section == selected and record.offset == offset)) continue;
            const control = try @import("../body/control_header.zig").Header.parse(record.payload);
            if (control.id == rules.equation_id and
                (try @import("../body/object_common.zig").parseControl(control)).instance_id == instance)
                return error.UnsupportedEquationDeletionAmbiguousOwner;
            if (try @import("../body/number_control.zig").parse(control.id, control.properties)) |number| {
                const kind = switch (number) {
                    .auto => |value| value.header.kind(),
                    .restart => |value| value.header.kind(),
                };
                if (kind == 5) return error.UnsupportedEquationDeletionDependency;
            }
            if (control.id != rules.id("%xrf")) continue;
            const field = @import("../body/field_start.zig").Properties.parse(control.properties) catch
                return error.UnsupportedEquationDeletionDependency;
            const view = @import("../body/cross_reference_command.zig").View.parse(field.command) catch
                return error.UnsupportedEquationDeletionDependency;
            const semantic = view.semantics() catch return error.UnsupportedEquationDeletionDependency;
            if (view.external_document == null and semantic.targetSpace() == .object_instance and
                view.target.numeric == instance)
                return error.UnsupportedEquationDeletionDependency;
        }
    }
}

pub fn observe(a: std.mem.Allocator, decoded: []const []u8, version: Version, part: model.Section, section: usize, leaf: usize, binding: Ticket) !Observation {
    const raw = decoded[section];
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    if (leaf >= tree.nodes.len or tree.nodes[leaf].record.framing.tag != equation_tag)
        return error.UnsupportedEquationDeletionOwner;
    const control = tree.nodes[leaf].parent orelse return error.UnsupportedEquationDeletionOwner;
    const host = tree.nodes[control].parent orelse return error.UnsupportedEquationDeletionOwner;
    const cell = tree.nodes[host].parent != null;
    if (cell and !try @import("equation_cell_owner.zig").admits(a, raw, version, part, leaf)) return error.UnsupportedEquationDeletionOwner;
    const owner = try validateOwner(tree, control, cell);
    if (leaf != control + 1) return error.UnsupportedEquationDeletionOwner;
    const sites = try @import("equation_sources.zig").sites(a, raw, version, part.paragraphs, .{});
    defer a.free(sites);
    const site = for (sites) |row| {
        if (row.equation_node == leaf and row.control_node == control and
            row.paragraph_node == owner.paragraph_node) break row;
    } else return error.SourceBindingMismatch;
    if (site.paragraph >= part.paragraphs.len or (part.paragraphs[site.paragraph].parent_node != null) != cell or
        try part.paragraphs[site.paragraph].originalNode() != owner.paragraph_node)
        return error.SourceBindingMismatch;
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    for (links.items) |link| {
        if (link.control_node != control or link.paragraph_node != owner.paragraph_node or
            link.start_unit != site.source_unit or link.code != 11 or link.identity != .exact or
            link.id != rules.equation_id or link.header_id != rules.equation_id) continue;
        const bytes = tree.nodes[link.text_node].record.framing.payload;
        const offset = try std.math.mul(usize, link.start_unit, 2);
        if (offset > bytes.len or bytes.len - offset < 16) return error.SourceBindingMismatch;
        try validateMarker(bytes[offset..][0..16]);
        break;
    } else return error.SourceBindingMismatch;
    try refuseDependencies(decoded, section, tree.nodes[control].record.framing.offset, owner.instance_id);
    var protection = try @import("text_source_protection.zig").read(a, decoded, version, section, part);
    defer protection.deinit(a);
    if (cell and protection.mode != .strict) return error.UnsupportedEquationProtectedHost;
    if (site.paragraph >= protection.protected_paragraphs.len or protection.protected_paragraphs[site.paragraph])
        return error.UnsupportedEquationProtectedHost;
    const fields = try @import("local_field_spans.zig").collectReadableBound(a, raw, version, part);
    defer a.free(fields);
    const end = try std.math.add(u32, site.current_unit, 8);
    for (fields) |field| {
        if (site.paragraph < field.begin.paragraph or site.paragraph > field.end.paragraph) continue;
        if ((site.paragraph != field.begin.paragraph or end >= field.begin.unit) and
            (site.paragraph != field.end.paragraph or site.current_unit <= field.end.unit))
            return error.UnsupportedEquationFieldHost;
    }
    return .{
        .binding = binding,
        .section = section,
        .equation_node = leaf,
        .control_node = control,
        .paragraph_node = owner.paragraph_node,
        .paragraph = site.paragraph,
        .source_unit = site.source_unit,
        .current_unit = site.current_unit,
        .instance_id = owner.instance_id,
    };
}
