//! Bounded preview of delimiter errors. The parser's source and diagnostics
//! are retained, and only a complete second parse may be used for display.
const std = @import("std");
const ast = @import("ast.zig");
const parser = @import("parser.zig");

const Kind = enum { cases_at_end, exponent_closer, radical_closer, factorial_group, crossed_box };
const Change = struct { kind: Kind, offset: usize, other: usize = 0 };
pub const Preview = struct {
    tree: ast.Tree,
    change: Change,

    pub fn restoreSpans(self: Preview, requests: []@import("measurement_types.zig").Request) !void {
        if (self.change.kind != .factorial_group) return;
        for (requests) |*r| {
            if (r.source_end <= self.change.offset) continue;
            if (r.source_start <= self.change.offset) return error.InvalidEquationTree;
            r.source_start -= 1;
            r.source_end -= 1;
        }
    }
};

fn children(tree: *const ast.Tree, row: ast.Row) []const usize {
    return tree.children[row.start..][0..row.len];
}

fn closer(tree: *const ast.Tree, offset: usize) ?Change {
    const nodes = tree.nodes;
    const row = children(tree, nodes[tree.root].data.row);
    for (row, 0..) |id, i| {
        if (nodes[id].data != .unmatched_delimiter or nodes[id].start != offset or i == 0) continue;
        const prior = nodes[row[i - 1]];
        if (prior.data == .scripts) {
            const script = prior.data.scripts;
            const power = nodes[script.sup orelse return null];
            if (script.sub == null and script.side == .right and power.data == .symbol and power.data.symbol.role == .operand and power.end == offset)
                return .{ .kind = .exponent_closer, .offset = offset };
        }
        if (prior.data == .radical and i + 1 == row.len) {
            const body = nodes[prior.data.radical].data;
            if (body != .scripts or body.scripts.sub != null or body.scripts.sup == null) return null;
            const group = nodes[body.scripts.base];
            if (group.data != .group or !group.data.group.closed or group.end == 0 or tree.source[group.end - 1] != '}') return null;
            const terms = children(tree, nodes[group.data.group.body].data.row);
            if (terms.len < 2 or nodes[terms[terms.len - 1]].data != .group) return null;
            return .{ .kind = .radical_closer, .offset = group.end - 1 };
        }
        if (i >= 2 and prior.data == .literal and std.mem.eql(u8, prior.data.literal.value, "!")) {
            const pair = nodes[row[i - 2]].data;
            if (pair != .fraction) return null;
            const bottom = nodes[pair.fraction.bottom];
            if (bottom.data == .literal and bottom.data.literal.kind == .number and bottom.end == prior.start and prior.end == offset)
                return .{ .kind = .factorial_group, .offset = bottom.start };
        }
    }
    return null;
}
fn choose(tree: *const ast.Tree) ?Change {
    const nodes = tree.nodes;
    const diagnostics = tree.diagnostics;
    if (diagnostics.len == 1 and diagnostics[0].kind == .unexpected_closing_brace)
        return closer(tree, diagnostics[0].offset);
    if (diagnostics.len > 0) {
        if (diagnostics.len > 2) return null;
        for (diagnostics) |d| if (d.kind != .missing_closing_brace) return null;
        const row = children(tree, nodes[tree.root].data.row);
        if (row.len == 0) return null;
        const last = nodes[row[row.len - 1]];
        if (last.data != .grid or last.data.grid.kind != .cases or last.data.grid.closed or last.data.grid.rows.len < 2) return null;
        const rows = children(tree, last.data.grid.rows);
        for (rows) |id| {
            const cells = children(tree, nodes[id].data.row);
            if (cells.len != 1 or nodes[cells[0]].data.row.len == 0) return null;
        }
        return .{ .kind = .cases_at_end, .offset = diagnostics[0].offset, .other = diagnostics.len };
    }
    // LEFT ( ` { BOX {...} ` RIGHT ) } crosses the structural group.
    // Move only the invisible group boundary, keeping every visible token.
    const row = children(tree, nodes[tree.root].data.row);
    if (row.len < 4) return null;
    const tail = row[row.len - 4 ..];
    const left = nodes[tail[0]].data;
    if (left != .command or left.command.family != .left_delimiter) return null;
    for (tail[1..3], [_]@import("token.zig").Kind{ .left_paren, .thin_space }) |id, kind| {
        if (nodes[id].data != .literal or nodes[id].data.literal.kind != kind) return null;
    }
    const group = nodes[tail[3]];
    if (group.data != .group or !group.data.group.closed) return null;
    const inside = children(tree, nodes[group.data.group.body].data.row);
    if (inside.len != 4) return null;
    const box = nodes[inside[0]].data;
    const space = nodes[inside[1]].data;
    const right = nodes[inside[2]].data;
    const end = nodes[inside[3]].data;
    if (box != .decoration or !std.ascii.eqlIgnoreCase(box.decoration.token.value, "box") or nodes[box.decoration.body].data != .group) return null;
    if (space != .literal or space.literal.kind != .thin_space or right != .command or right.command.family != .right_delimiter) return null;
    if (end != .literal or end.literal.kind != .right_paren) return null;
    return .{ .kind = .crossed_box, .offset = group.start, .other = group.end - 1 };
}

pub fn attempt(a: std.mem.Allocator, original: *const ast.Tree) !?Preview {
    const change = choose(original) orelse return null;
    const input = original.source;
    const extra: usize = switch (change.kind) {
        .factorial_group => 1,
        .cases_at_end => change.other,
        else => 0,
    };
    if (input.len > 1024 * 1024 - extra) return null;
    const bytes = try a.alloc(u8, input.len + extra);
    defer a.free(bytes);
    @memcpy(bytes[0..input.len], input);
    switch (change.kind) {
        .cases_at_end => @memset(bytes[input.len..], '}'),
        .factorial_group => {
            bytes[change.offset] = '{';
            @memcpy(bytes[change.offset + 1 ..], input[change.offset..]);
        },
        .crossed_box => {
            bytes[change.offset] = ' ';
            bytes[change.other] = ' ';
        },
        else => bytes[change.offset] = ' ',
    }
    var tree = parser.parse(a, bytes, .{}) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return null,
    };
    if (tree.diagnostics.len != 0) {
        tree.deinit();
        return null;
    }
    return .{ .tree = tree, .change = change };
}
