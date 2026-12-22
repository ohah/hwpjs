//! Equation-specific admission and identity verification for shared inline insertion.
const std = @import("std");
const model = @import("../../model/document.zig");
const Request = @import("equation_create_request.zig").Request;
const Version = @import("../version.zig").Version;
const inline_section = @import("inline_create_section.zig");
pub const Result = inline_section.Result;

pub fn write(a: std.mem.Allocator, raw: []const u8, version: Version, current: model.Section, index: usize, req: Request, id: u32, char_count: usize, limit: usize) !Result {
    if (index >= current.paragraphs.len) return error.InvalidParagraph;
    const cell = current.paragraphs[index].parent_node != null;
    // A cell of a nested table is deeper than a cell of a body table.
    const level = blk: {
        var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
        defer tree.deinit(a);
        const owner = try current.paragraphs[index].originalNode();
        if (owner >= tree.nodes.len) return error.SourceBindingMismatch;
        break :blk tree.nodes[owner].record.framing.level;
    };
    var fragment = try @import("equation_create_records.zig").create(a, req, id, level, limit);
    defer fragment.deinit();
    var result = inline_section.write(a, raw, version, current, index, req.target.anchor.unit, .{
        .anchor = fragment.anchor,
        .records = fragment.records,
        .record_count = 2,
        .cell_equation = if (cell) req else null,
    }, char_count, limit) catch |err| switch (err) {
        error.UnsupportedInlineHost => return error.UnsupportedEquationHost,
        error.InvalidInlineCaret => return error.InvalidEquationCaret,
        else => return err,
    };
    errdefer result.deinit(a);
    var checked = try @import("source_tree.zig").parse(a, result.raw, version, .{});
    defer checked.deinit(a);
    var count: usize = 0;
    for (checked.nodes) |node| if (node.record.value == .control_header and node.record.value.control_header.id == @import("../body/control_rules.zig").equation_id) {
        const common = try @import("../body/object_common.zig").parseControl(node.record.value.control_header);
        if (common.instance_id == id) count += 1;
    };
    if (count != 1) return error.EquationCreationVerificationFailed;
    return result;
}
