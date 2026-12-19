//! Derive expected Canvas primitives from the parsed expression before
//! accepting host metrics. Each entry corresponds to a complete AST node.
const std = @import("std");
const Tree = @import("ast.zig").Tree;
const Plan = @import("measurement_types.zig").Plan;
pub const Ink = struct {
    source_bytes: usize,
    glyphs: usize,
    rules: usize = 0,
    rectangles: usize = 0,
    paths: usize = 0,
    curves: usize = 0,
};
pub fn inventory(tree: *const Tree, plan: *const Plan) ?Ink {
    if (!plan.ready() or plan.requests.len == 0 or plan.recovered_open_groups != 0 or tree.diagnostics.len != 0 or tree.nodes.len > 65536) return null;
    var ink: Ink = .{ .source_bytes = tree.source.len, .glyphs = plan.requests.len };
    for (tree.nodes) |n| switch (n.data) {
        .literal, .symbol, .row, .function => {},
        .group => |group| if (!group.closed) return null,
        .fraction => ink.rules += 1,
        .radical => ink.paths += 1,
        .scripts => |scripts| if (scripts.side != .right) return null,
        .command => |cmd| switch (cmd.family) {
            .integral => {
                if (@import("integral_geometry.zig").resolve(cmd.token.value) != .int) return null;
                ink.curves += 1;
            },
            .lower_limit, .big_operator => {},
            else => return null,
        },
        .decoration => |d| ink.curves += switch (@import("decoration_geometry.zig").resolve(d.token.value) orelse return null) {
            .bar => 1,
            .vec => 3,
            else => return null,
        },
        .grid => |grid| {
            if (!grid.closed) return null;
            switch (grid.kind) {
                .pmatrix, .cases => ink.curves += 2,
                else => return null,
            }
        },
        .delimited => |pair| {
            const left = pair.left orelse return null;
            const right = pair.right orelse return null;
            if (!std.mem.eql(u8, left.value, "|") or !std.mem.eql(u8, right.value, "|")) return null;
            ink.rectangles += 2;
        },
        else => return null,
    };
    return ink;
}
