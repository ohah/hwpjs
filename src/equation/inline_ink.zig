//! Count the required Canvas primitives from the parsed expression before
//! accepting host metrics. A ready plan can still lack a printable contour.
const Tree = @import("ast.zig").Tree;
const Plan = @import("measurement_types.zig").Plan;
const delimiters = @import("delimiter_tokens.zig");
pub const Ink = struct {
    source_bytes: usize,
    resolved_font_scopes: usize,
    glyphs: usize,
    glyph_order: ?[]const usize,
    rules: usize = 0,
    rectangles: usize = 0,
    paths: usize = 0,
    curves: usize = 0,

    fn side(self: *Ink, shape: delimiters.Shape) void {
        switch (shape) {
            .parentheses, .angles => self.curves += 1,
            .braces => self.curves += 2,
            .bars => self.rectangles += 1,
            .double_bars => self.rectangles += 2,
            .brackets => self.rectangles += 3,
            .hidden => {},
        }
    }
};

// A valid ladder has a rule after each division and one vertical divider.
// The last operand row shifts right by one column, into the trailing empty cell.
fn ladderRules(tree: *const Tree, rows: @import("ast.zig").Row) ?usize {
    if (rows.len < 2 or rows.start > tree.children.len or rows.len > tree.children.len - rows.start) return null;
    var columns: ?usize = null;
    for (tree.children[rows.start..][0..rows.len], 0..) |id, i| {
        if (id >= tree.nodes.len or tree.nodes[id].data != .row) return null;
        const cells = tree.nodes[id].data.row;
        if (cells.len < 2 or cells.start > tree.children.len or cells.len > tree.children.len - cells.start) return null;
        if (cells.len != (columns orelse cells.len)) return null;
        columns = cells.len;
        if (i + 1 == rows.len) {
            const tail = tree.children[cells.start + cells.len - 1];
            if (tail >= id or tree.nodes[tail].data != .row or tree.nodes[tail].data.row.len != 0) return null;
        }
    }
    return rows.len;
}

pub fn inventory(tree: *const Tree, plan: *const Plan) ?Ink {
    if (!plan.ready() or plan.requests.len == 0 or plan.recovered_open_groups != 0 or tree.nodes.len > 65536) return null;
    // A ready plan has already linked each font carrier to an operand.
    // Structural recovery still prevents an independent ink inventory.
    for (tree.diagnostics) |d| if (d.kind != .unresolved_font_script_scope) return null;
    var ink: Ink = .{ .source_bytes = tree.source.len, .glyphs = plan.requests.len, .glyph_order = plan.glyph_order, .resolved_font_scopes = tree.diagnostics.len };
    for (tree.nodes) |n| switch (n.data) {
        .literal, .symbol, .row, .function, .atop, .scripts => {},
        // A style boundary produces no mark of its own. The operand or a
        // linked script is a separate node, visited once by the planner.
        .styled => {},
        .group => |group| if (!group.closed) return null,
        .fraction => ink.rules += 1,
        .radical, .indexed_radical => ink.paths += 1,
        .command => |cmd| switch (cmd.family) {
            .integral => ink.curves += switch (@import("integral_geometry.zig").resolve(cmd.token.value) orelse return null) {
                .int => 1,
                .dint => 2,
                .tint, .oint => 3,
                .odint => 4,
                .otint => 5,
            },
            .lower_limit, .upper_limit, .big_operator => {},
            else => return null,
        },
        .decoration => |d| ink.curves += switch (@import("decoration_geometry.zig").resolve(d.token.value) orelse return null) {
            .bar, .overline, .under, .underline, .acute, .grave, .arch, .tilde, .widetilde => 1,
            .hat, .widehat, .check, .dot => 2,
            .vec => 3,
            .ddot, .box => 4,
            .dyad => 5,
        },
        .grid => |grid| {
            if (!grid.closed) return null;
            switch (grid.kind) {
                .matrix, .pile, .lpile, .rpile, .eqalign => {},
                .pmatrix => ink.curves += 2,
                .bmatrix => ink.rectangles += 6,
                .dmatrix => ink.rectangles += 2,
                .cases => ink.side(.braces),
                .ladder => ink.rectangles += ladderRules(tree, grid.rows) orelse return null,
                .sladder => return null,
            }
        },
        .delimited => |pair| {
            for ([_]?@import("token.zig").Token{ pair.left, pair.right }) |end| {
                const token = end orelse return null;
                ink.side((delimiters.resolve(token.value) orelse return null).shape);
            }
        },
        .unmatched_delimiter => return null,
    };
    return ink;
}
