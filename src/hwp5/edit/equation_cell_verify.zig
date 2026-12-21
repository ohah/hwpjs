//! Verify the emitted cell member before publishing any history change.
//! LIST and its paragraphs are siblings directly under the table control.
const std = @import("std");
const Tree = @import("../body/tree.zig").Tree;
const rules = @import("../body/control_rules.zig");
const invalid = error.EquationCreationVerificationFailed;

pub fn check(before: Tree, after: Tree, links: []const @import("../body/control_links.zig").Link, owner: usize, control: usize, unit: usize, fragment: @import("inline_create_section.zig").Fragment) !void {
    const end = before.nodes[owner].subtree_end;
    if (after.nodes.len != before.nodes.len + 2 or control < owner + 3 or control > end or
        after.nodes[owner].subtree_end != end + 2 or after.nodes[owner].parent != before.nodes[owner].parent or
        after.nodes[control].parent != owner or after.nodes[control + 1].parent != control or
        after.nodes[control].record.framing.level != 3 or after.nodes[control + 1].record.framing.level != 4 or
        after.nodes[control + 1].record.framing.tag != 88) return invalid;
    _ = try @import("cell_inline_grid.zig").objectRuns(after, owner);
    const old = before.nodes[owner].record.value.header;
    const new = after.nodes[owner].record.value.header;
    if (old.countHighBit() != new.countHighBit() or old.instance_id != new.instance_id or
        new.characterUnits() != old.characterUnits() + 8 or new.control_mask != (old.control_mask | 1 << 11) or
        new.line_segment_count != 0) return invalid;
    for (before.nodes, 0..) |prior, i| {
        if (i == owner or (prior.parent == owner and (prior.record.value == .text or prior.record.value == .char_runs))) continue;
        const next = after.nodes[if (i < control) i else i + 2];
        if (!std.mem.eql(u8, prior.record.framing.raw, next.record.framing.raw)) return invalid;
    }
    var rest = fragment.records;
    for (after.nodes[control..][0..2]) |part| {
        const raw = part.record.framing.raw;
        if (!std.mem.startsWith(u8, rest, raw)) return invalid;
        rest = rest[raw.len..];
    }
    if (rest.len != 0) return invalid;
    const p = try @import("../body/paragraph_children.zig").collect(before, owner);
    const left = before.nodes[p.text_node orelse return invalid].record.framing.payload;
    const at = unit * 2;
    var seen = false;
    for (links) |link| {
        if (link.paragraph_node != owner or link.start_unit != unit) continue;
        if (seen or link.control_node != control or link.code != 11 or link.id != rules.equation_id or
            link.start_unit != unit or link.identity != .exact) return invalid;
        const right = after.nodes[link.text_node].record.framing.payload;
        if (at > left.len or right.len != left.len + 16 or !std.mem.eql(u8, left[0..at], right[0..at]) or
            !std.mem.eql(u8, &fragment.anchor, right[at..][0..16]) or !std.mem.eql(u8, left[at..], right[at + 16 ..])) return invalid;
        seen = true;
    }
    if (!seen) return invalid;
}
