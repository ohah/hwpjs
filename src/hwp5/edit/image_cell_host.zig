//! Existing physical HWP5 cells only. No external owner flags or layout estimates.
//! Tables 69, 75, 79–80 and 107.
const std = @import("std");
const Tree = @import("../body/tree.zig").Tree;
const Version = @import("../version.zig").Version;
const Link = @import("../body/control_links.zig").Link;
const model = @import("../../model/document.zig");
const cells = @import("cell_object_host.zig");
const Fragment = @import("equation_create_records.zig").Fragment;
const unsupported = error.UnsupportedPictureInsertionHost;
const mismatch = error.SourceBindingMismatch;

/// Require stable physical identities before and after the normal text writer.
/// Splits in one list have a separate paragraph proof. All other records
/// must retain their position relative to the verified insertion.
pub fn checkSource(a: std.mem.Allocator, before: Tree, emitted: Tree, current: model.Section, index: usize, section: usize, pending: @import("created_table_values.zig").Values, backgrounds: @import("cell_background_values.zig").Values, resources: @import("created_table_records.zig").Resources, max_cells: usize, _: Version) !void {
    // An unsaved table in body text adds no record to either tree.
    if (!try @import("created_table_rebind.zig").inBody(a, &pending, &current)) return unsupported;
    for (backgrounds.entries) |entry| if (entry.edit.section == section) return unsupported;
    if (current.table_cell_sizes) |sizes| if (sizes.len != 0) return unsupported;
    const split = @import("image_cell_split.zig");
    if (index >= current.paragraphs.len) return mismatch;
    const paragraph = current.paragraphs[index];
    const owner: usize = paragraph.source_node orelse paragraph.header_template orelse return mismatch;
    if (owner >= before.nodes.len) return mismatch;
    const divided = before.nodes.len != emitted.nodes.len;
    const added = if (divided) try split.verify(a, before, emitted, current, index, owner) else 0;
    if (!divided and try paragraph.originalNode() != owner) return mismatch;
    const host = try cells.findText(a, before, owner);
    if (host.slots > max_cells) return error.LimitExceeded;
    const target = before.nodes[owner];
    _ = try @import("../body/paragraphs.zig").inspect(emitted, resources.paragraphs);
    const references = @import("../docinfo/reference_rules.zig");
    var pi: usize = 0;
    for (before.nodes, 0..) |old, i| {
        const offset = if (i >= target.subtree_end) added * split.record_count else 0;
        const new = emitted.nodes[i + offset];
        const parent = if (old.parent) |id| id + (if (id >= target.subtree_end) offset else 0) else null;
        const left = old.record.framing;
        const right = new.record.framing;
        if (left.tag != right.tag or left.level != right.level or parent != new.parent) return mismatch;
        if (old.record.value == .header) {
            if (pi >= current.paragraphs.len or try current.paragraphs[pi].originalNode() != i) return mismatch;
            if (old.record.value.header.instance_id != current.paragraphs[pi].instance_id or
                old.record.value.header.instance_id != new.record.value.header.instance_id) return mismatch;
            pi += if (i == owner) added + 1 else 1;
        }
        if (old.parent == host.control and i >= host.table_node) {
            const border = switch (old.record.value) {
                .table => |table| table.border_fill_id,
                .list_header => |list| (try @import("../body/reader.zig").Cell.parse((try list.view(.observed8)).extra)).border_fill_id,
                else => null,
            };
            if (border) |id| if (references.resolve(.optional_one_based, id, resources.border_count) == .invalid) return error.InvalidResourceReference;
        }
        if (divided and i + 1 == owner) continue; // Only the proven LIST count changed.
        if (i == owner or (old.parent == owner and (old.record.value == .text or old.record.value == .char_runs))) continue;
        if (!std.mem.eql(u8, left.raw, right.raw)) return mismatch;
    }
    if (pi != current.paragraphs.len) return mismatch;
}

/// Without an owner section, the caller supplies the expected text itself.
pub fn inspect(a: std.mem.Allocator, tree: Tree, raw: []const u8, _: Version, p: model.Paragraph, request: @import("image_create_request.zig").Request, _: u16, limit: usize) !void {
    if (raw.len > limit) return error.LimitExceeded;
    const member = try p.originalNode();
    try requireSelected(tree, p, request.target.anchor);
    if (!std.mem.eql(u8, request.expected_text_utf16le, try cells.textOf(tree, member))) return mismatch;
    try cells.requireSpace(tree, try cells.findText(a, tree, member), member, request.target.anchor.unit, request.box);
}

fn requireSelected(tree: Tree, p: model.Paragraph, anchor: @import("created_table_anchor.zig").Anchor) !void {
    const member = try p.originalNode();
    if (member >= tree.nodes.len or anchor.host != .original_node or anchor.host.original_node != member) return mismatch;
    if ((p.parent_node orelse return unsupported) != tree.nodes[member].parent) return mismatch;
}

fn inspectCurrent(a: std.mem.Allocator, tree: Tree, raw: []const u8, current: model.Section, index: usize, anchor: @import("created_table_anchor.zig").Anchor, box: cells.Box, limit: usize) !void {
    if (raw.len > limit) return error.LimitExceeded;
    if (index >= current.paragraphs.len) return mismatch;
    const p = current.paragraphs[index];
    try requireSelected(tree, p, anchor);
    const member = try p.originalNode();
    try cells.requireText(a, tree, member, p);
    try cells.requireSpace(tree, try cells.findText(a, tree, member), member, anchor.unit, box);
}

pub fn inspectPicture(a: std.mem.Allocator, tree: Tree, raw: []const u8, current: model.Section, index: usize, request: @import("image_create_request.zig").Request, limit: usize) !void {
    return inspectCurrent(a, tree, raw, current, index, request.target.anchor, request.box, limit);
}

pub fn inspectChart(a: std.mem.Allocator, tree: Tree, raw: []const u8, _: Version, current: model.Section, index: usize, request: @import("../chart/create_request.zig").Request, _: u32, _: u16, limit: usize) !void {
    inspectCurrent(a, tree, raw, current, index, request.target.anchor, request.box, limit) catch |err| switch (err) {
        error.InvalidPictureInsertionSize => return error.InvalidChartCreateBox,
        error.UnsupportedPictureInsertionHost => return error.UnsupportedChartHost,
        else => return err,
    };
}

pub fn inspectEquation(a: std.mem.Allocator, tree: Tree, raw: []const u8, current: model.Section, index: usize, request: @import("equation_create_request.zig").Request, limit: usize) !void {
    inspectCurrent(a, tree, raw, current, index, request.target.anchor, request.box, limit) catch |err| switch (err) {
        error.InvalidPictureInsertionSize => return error.InvalidEquationBox,
        error.UnsupportedPictureInsertionHost => return error.UnsupportedEquationHost,
        else => return err,
    };
}

pub fn verifyChart(before: Tree, after: Tree, links: []const Link, owner: usize, unit: u32, fragment: Fragment) !void {
    verify(before, after, links, owner, unit, fragment) catch |err| switch (err) {
        error.PictureInsertionVerificationFailed => return error.ChartCreationVerificationFailed,
        else => return err,
    };
}

pub fn verifyEquation(before: Tree, after: Tree, links: []const Link, owner: usize, unit: u32, fragment: anytype) !void {
    verify(before, after, links, owner, unit, fragment) catch |err| switch (err) {
        error.PictureInsertionVerificationFailed => return error.EquationCreationVerificationFailed,
        else => return err,
    };
}

/// The emitted section is the source with exactly these records and this marker.
pub fn verify(before: Tree, after: Tree, links: []const Link, owner: usize, unit: u32, fragment: anytype) !void {
    const control = for (links) |link| {
        if (link.paragraph_node == owner and link.start_unit == unit) break link.control_node;
    } else return error.PictureInsertionVerificationFailed;
    try cells.verifySplice(before, after, links, owner, control, after.nodes[control].subtree_end - control, unit, fragment.anchor);
    var remaining: []const u8 = fragment.records;
    for (after.nodes[control..after.nodes[control].subtree_end]) |entry| {
        const record = entry.record.framing.raw;
        if (!std.mem.startsWith(u8, remaining, record)) return error.PictureInsertionVerificationFailed;
        remaining = remaining[record.len..];
    }
    if (remaining.len != 0) return error.PictureInsertionVerificationFailed;
}
