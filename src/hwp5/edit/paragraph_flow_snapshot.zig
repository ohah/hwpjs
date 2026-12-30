//! Current paragraph order and source break provenance; no invented page flow.
const std = @import("std");
const model = @import("../../model/document.zig");
const Version = @import("../version.zig").Version;
pub const MemoText = struct { start: Point, end: Point };
pub const Point = struct { paragraph: usize, unit: u32 };
pub const Flow = struct {
    paragraph: usize,
    source_node: ?u32,
    template_node: u32,
    parent_node: ?u32,
    generated: bool,
    top_level: bool,
    break_flags: u8,
    section_break: bool,
    multicolumn_break: bool,
    page_break: bool,
    column_break: bool,
    host: @import("paragraph_flow_host.zig").Host = .other,
    list_node: ?usize = null,
    memo_index: ?u32 = null,
    memo_node: ?usize = null,
    /// The paragraph whose text this memo is about.
    memo_anchor: ?usize = null,
    /// The text between the marks of the memo, in the units of the file.
    memo_text: ?MemoText = null,
    /// Where this memo comes among the memos of the text; the lists keep the order of creation.
    memo_order: ?usize = null,
    memo_writer: ?@import("../../model/memo_writer.zig").Writer = null,
    empty_line_eligible: bool = false,
    /// False in the text of a drawing or a table that has no lines in the file, as after an edit.
    stored_lines: bool = true,
    stored_single_line: ?@import("stored_single_line.zig").Line = null,
};
pub fn read(a: std.mem.Allocator, decoded: []const u8, version: Version, section: model.Section) ![]Flow {
    var tree = try @import("../body/tree.zig").Tree.parseTextPreview(a, decoded, version, .{});
    defer tree.deinit(a);
    var plan = try @import("structure_plan.zig").buildWithDeletions(a, tree, section, version, true);
    defer plan.deinit(a);
    var groups = try @import("paragraph_owner.zig").inspectGroups(a, tree, version);
    defer groups.deinit(a);
    _ = try @import("../body/memo_validation.zig").inspect(tree, groups.items);
    var memos: std.AutoHashMapUnmanaged(usize, @import("../body/list_groups.zig").Group.Memo) = .empty;
    defer memos.deinit(a);
    for (groups.items) |group| if (group.memo) |memo| {
        try memos.put(a, group.header_node, memo);
    };
    var flows = try @import("../body/paragraph_flows.zig").Flows.build(a, tree, groups.items);
    defer flows.deinit(a);
    var lists: @import("../body/table_list_index.zig").Index = .{ .tree = tree };
    defer lists.deinit(a);
    const rows = try a.alloc(Flow, section.paragraphs.len);
    errdefer a.free(rows);
    for (section.paragraphs, rows, 0..) |p, *row, index| {
        const template = p.source_node orelse p.header_template orelse return error.MissingParagraphSource;
        if (template >= tree.nodes.len or tree.nodes[template].record.value != .header) return error.SourceBindingMismatch;
        const node = tree.nodes[template];
        const parent: ?u32 = if (node.parent) |value| @intCast(value) else null;
        if (p.parent_node != parent) return error.SourceBindingMismatch;
        const generated = p.source_node == null;
        const flags = try @import("paragraph_breaks.zig").current(generated, node.record.value.header.break_flags, p.break_before);
        const context = try @import("paragraph_flow_host.zig").read(a, &lists, flows, template);
        row.* = .{ .paragraph = index, .source_node = p.source_node, .template_node = template, .parent_node = parent, .generated = generated, .top_level = parent == null, .break_flags = flags, .section_break = flags & 1 != 0, .multicolumn_break = flags & 2 != 0, .page_break = flags & 4 != 0, .column_break = flags & 8 != 0 };
        row.host = context.host;
        row.list_node = context.list_node;
        row.stored_lines = row.top_level or (!generated and node.record.value.header.line_segment_count != 0);
        if (row.top_level and context.host == .body and node.record.value.header.line_segment_count == 1)
            row.stored_single_line = @import("stored_single_line.zig").read(tree, p);
        row.empty_line_eligible = @import("empty_paragraph_source.zig").eligible(tree, template, p);
        if (context.list_node) |list| if (memos.get(list)) |memo| {
            row.memo_node = memo.node;
            row.memo_index = tree.nodes[memo.node].record.value.memo_list.memo_index;
        };
    }
    if (memos.count() != 0) {
        try anchorMemos(a, section, rows);
        try nameWriters(a, tree, rows);
    }
    return rows;
}

/// The field of a memo names it by number, and its command tells who wrote it and when.
fn nameWriters(a: std.mem.Allocator, tree: @import("../body/tree.zig").Tree, rows: []Flow) !void {
    for (tree.nodes) |node| {
        if (node.record.value != .control_header) continue;
        const header = node.record.value.control_header;
        if (!@import("../body/field_start.zig").supports(header.id)) continue;
        const field = @import("../body/field_start.zig").Properties.parse(header.properties) catch continue;
        const memo = (@import("../body/memo_field.zig").fromField(header.id, field) catch continue) orelse continue;
        const index = memo.index orelse continue;
        if (field.command.len > 8192) continue;
        const units = try a.alloc(u16, field.command.len / 2);
        defer a.free(units);
        for (units, 0..) |*unit, at| unit.* = std.mem.readInt(u16, field.command[at * 2 ..][0..2], .little);
        const command = std.unicode.utf16LeToUtf8Alloc(a, units) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => continue,
        };
        defer a.free(command);
        const writer = @import("../../model/memo_writer.zig").read(command);
        for (rows) |*row| if (row.memo_index == index) {
            row.memo_writer = writer;
        };
    }
}

/// The end mark of a memo field carries the number of its memo. Fields close in the order in
/// which they opened, also when they go on into another paragraph.
fn anchorMemos(a: std.mem.Allocator, section: model.Section, rows: []Flow) !void {
    var open: std.ArrayList(Point) = .empty;
    defer open.deinit(a);
    var order: usize = 0;
    for (section.paragraphs, 0..) |p, index| {
        var unit: u32 = 0;
        for (p.tokens) |token| {
            const at = unit;
            unit += @intCast(token.raw.len / 2);
            if (token.kind != .control or token.raw.len != 16) continue;
            switch (std.mem.readInt(u16, token.raw[0..2], .little)) {
                3 => try open.append(a, .{ .paragraph = index, .unit = unit }),
                4 => {
                    const start = open.pop();
                    const end = try @import("../body/memo_end.zig").parse(token.raw[2..14]) orelse continue;
                    for (rows) |*row| if (row.memo_index == end.memo_index) {
                        row.memo_anchor = index;
                        row.memo_order = order;
                        if (start) |first| row.memo_text = .{ .start = first, .end = .{ .paragraph = index, .unit = at } };
                    };
                    order += 1;
                },
                else => {},
            }
        }
    }
}

test "HWP5 current empty flow follows generated paragraph edits" {
    const a = std.testing.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/charshape.hwp", a, .limited(4_000_000));
    defer a.free(input);
    const session = try @import("style_preservation.zig").Session.open(a, input);
    defer session.close();
    const end = try session.editableTextLength(a, 0, 1);
    try session.apply(.{ .split_paragraph = .{ .section = 0, .paragraph = 1, .at_unit = end } });
    const empty = try session.paragraphFlow(a, 0);
    defer a.free(empty);
    try std.testing.expect(empty[2].generated);
    try std.testing.expect(empty[2].empty_line_eligible);
    try session.apply(.{ .splice_text = .{ .section = 0, .paragraph = 2, .start_unit = 0, .end_unit = 0, .utf8 = "x" } });
    const text = try session.paragraphFlow(a, 0);
    defer a.free(text);
    try std.testing.expect(!text[2].empty_line_eligible);
}

test "HWP5 current paragraph flow actual split generated continuation and all allocation failures" {
    const a = std.testing.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/charshape.hwp", a, .limited(4_000_000));
    defer a.free(input);
    const session = try @import("style_preservation.zig").Session.open(a, input);
    defer session.close();
    const before = try session.paragraphFlow(a, 0);
    defer a.free(before);
    try session.apply(.{ .split_paragraph = .{ .section = 0, .paragraph = 1, .at_unit = 1 } });
    const rows = try session.paragraphFlow(a, 0);
    defer a.free(rows);
    try std.testing.expectEqual(before.len + 1, rows.len);
    try std.testing.expectEqual(before[1].break_flags, rows[1].break_flags);
    try std.testing.expect(rows[2].generated);
    try std.testing.expect(rows[2].source_node == null);
    try std.testing.expectEqual(@as(u8, 0), rows[2].break_flags);
    try std.testing.expectEqual(before[1].template_node, rows[2].template_node);
    try @import("../../testing/allocation_failures.zig").check(struct {
        fn run(allocator: std.mem.Allocator, s: *const @import("style_preservation.zig").Session, expected: []const Flow) !void {
            const values = try s.paragraphFlow(allocator, 0);
            defer allocator.free(values);
            try std.testing.expectEqualDeep(expected, values);
        }
    }.run, .{ session, rows });
    try std.testing.expectError(error.InvalidSection, session.paragraphFlow(a, 1));
}

test "HWP5 current paragraph flow actual table header and note logical hosts" {
    const a = std.testing.allocator;
    const Host = @import("paragraph_flow_host.zig").Host;
    for ([_][]const u8{ "table", "headerfooter", "footnote-endnote" }, [_]Host{ .table_cell, .header, .footnote }) |name, expected| {
        const path = try std.fmt.allocPrint(a, "legacy/rust/crates/hwp-core/tests/fixtures/{s}.hwp", .{name});
        defer a.free(path);
        const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(4_000_000));
        defer a.free(bytes);
        const session = try @import("style_preservation.zig").Session.open(a, bytes);
        defer session.close();
        const rows = try session.paragraphFlow(a, 0);
        defer a.free(rows);
        var found: usize = 0;
        for (rows) |row| {
            if (row.host == expected) {
                try std.testing.expect(!row.top_level);
                try std.testing.expect(row.list_node != null);
                found += 1;
            }
            if (row.top_level) try std.testing.expectEqual(Host.body, row.host);
        }
        try std.testing.expect(found > 0);
    }
}
