//! The look of pasted text: a character shape or a patch for each run, and a shape for each line.
//! The plan of a replacement holds every line in one paragraph and splits it from the last line back.
//! Runs are set before the splits, and a line gets its shape just before it is split off.
const std = @import("std");
const Format = @import("../model/document.zig").Format;
const m = @import("../model/formatting_patch.zig");
const plans = @import("paragraph_replace_commands.zig");
const requests = @import("formatting_patch_request.zig");
const V = std.json.Value;

pub const limits = struct {
    pub const bytes = 4 * 1024 * 1024;
    pub const runs = 16384;
    pub const lines = 4096;
};
const Run = struct { range: m.Range, id: ?u32, patch: ?m.Patch };
const Line = struct { id: ?u32, patch: ?m.Patch };

pub const Look = struct {
    arena: std.heap.ArenaAllocator,
    /// In units of the inserted text without its line ends, as the format stores it.
    runs: []const Run,
    /// Empty, or one for each line.
    lines: []const Line,

    pub fn deinit(self: *Look) void {
        self.arena.deinit();
        self.* = undefined;
    }

    /// The plan with the look between its commands. Caller frees the list.
    pub fn build(self: *const Look, comptime format: Format, a: std.mem.Allocator, commands: []const plans.Command(format)) ![]plans.Command(format) {
        var output: std.ArrayList(plans.Command(format)) = .empty;
        errdefer output.deinit(a);
        var operations: std.ArrayList(m.Operation) = .empty;
        defer operations.deinit(a);
        var line: usize = 0;
        for (commands) |command| line += @intFromBool(splitOwner(format, command) != null);
        if (self.lines.len != 0 and self.lines.len != line + 1) return error.InvalidTextPosition;
        var owner: ?m.Owner = null;
        var shaped: ?Line = null;
        for (commands) |command| {
            if (splitOwner(format, command)) |target| {
                owner = target;
                try self.shape(a, &operations, target, line, &shaped);
                try flush(format, a, &operations, &output);
                line -= 1;
            }
            try output.append(a, command);
            const input = @import("replacement_insertion.zig").read(format, command) orelse continue;
            const target: m.Owner = .{ .section = input.section, .paragraph = input.paragraph };
            owner = target;
            for (self.runs) |run| {
                const range: m.Range = .{ .startUnit = std.math.add(u32, input.start, run.range.startUnit) catch return error.InvalidTextPosition, .endUnit = std.math.add(u32, input.start, run.range.endUnit) catch return error.InvalidTextPosition };
                if (run.id) |id| try operations.append(a, .{ .character_resource = .{ .owner = target, .range = range, .id = id } });
                if (run.patch) |patch| if (patch.hasCharacter()) try m.CharacterIntent.init(patch).appendRange(a, &operations, target, range);
            }
            try flush(format, a, &operations, &output);
        }
        if (owner) |target| try self.shape(a, &operations, target, 0, &shaped);
        try flush(format, a, &operations, &output);
        // One new shape for a line, however many of its values are set.
        if (format == .hwpx) output.shrinkRetainingCapacity(@import("../hwpx/paragraph_shape_change.zig").join(output.items).len);
        return output.toOwnedSlice(a);
    }

    /// The rest of the paragraph keeps the shape of the line that was split off last.
    fn shape(self: *const Look, a: std.mem.Allocator, operations: *std.ArrayList(m.Operation), owner: m.Owner, line: usize, shaped: *?Line) !void {
        if (self.lines.len == 0) return;
        const value = self.lines[line];
        if (shaped.*) |last| if (std.meta.eql(last, value)) return;
        shaped.* = value;
        if (value.id) |id| try operations.append(a, .{ .paragraph_resource = .{ .owner = owner, .id = id } });
        const paragraph = (value.patch orelse return).paragraph;
        if (paragraph.alignment) |alignment| try operations.append(a, .{ .alignment = .{ .owner = owner, .value = alignment } });
        if (!std.meta.eql(paragraph.margins, .{})) try operations.append(a, .{ .margins = .{ .owner = owner, .value = paragraph.margins } });
        if (paragraph.spacing) |spacing| try operations.append(a, .{ .spacing = .{ .owner = owner, .value = spacing } });
    }
};

fn flush(comptime format: Format, a: std.mem.Allocator, operations: *std.ArrayList(m.Operation), output: *std.ArrayList(plans.Command(format))) !void {
    if (operations.items.len == 0) return;
    const added = try output.addManyAsSlice(a, operations.items.len);
    try @import("formatting_patch_commands.zig").lowerInto(format, operations.items, added);
    operations.clearRetainingCapacity();
}

fn splitOwner(comptime format: Format, command: plans.Command(format)) ?m.Owner {
    if (format == .hwp5) return switch (command) {
        .split_paragraph => |split| .{ .section = split.section, .paragraph = split.paragraph },
        else => null,
    };
    return if (command.kind == .split or command.kind == .split_anchored) .{ .section = command.section, .paragraph = command.paragraph } else null;
}

/// Strict JSON: `{"runs":[{"startUnit","endUnit","id"|"patch"}],"lines":[{"id","patch"}]}`.
pub fn decode(a: std.mem.Allocator, bytes: []const u8) !Look {
    if (bytes.len > limits.bytes) return error.LimitExceeded;
    var arena = std.heap.ArenaAllocator.init(a);
    errdefer arena.deinit();
    const aa = arena.allocator();
    const root = try std.json.parseFromSliceLeaky(V, aa, bytes, .{ .allocate = .alloc_always, .duplicate_field_behavior = .@"error" });
    try requests.keys(root, &.{ "runs", "lines" });
    const run_items = try requests.array(try requests.required(root, "runs"));
    const line_items = try requests.array(try requests.required(root, "lines"));
    if (run_items.len > limits.runs or line_items.len > limits.lines) return error.LimitExceeded;
    const runs = try aa.alloc(Run, run_items.len);
    var previous: u32 = 0;
    for (run_items, runs) |item, *run| {
        try requests.keys(item, &.{ "startUnit", "endUnit", "id", "patch" });
        const start: u32 = @intCast(try requests.uint(try requests.required(item, "startUnit"), 0xffffffff));
        const end: u32 = @intCast(try requests.uint(try requests.required(item, "endUnit"), 0xffffffff));
        if (start >= end or start < previous) return error.InvalidTextPosition;
        previous = end;
        run.* = .{ .range = .{ .startUnit = start, .endUnit = end }, .id = try identifier(item), .patch = if (requests.get(item, "patch")) |patch| try requests.decodePatch(patch) else null };
    }
    const lines = try aa.alloc(Line, line_items.len);
    for (line_items, lines) |item, *line| {
        try requests.keys(item, &.{ "id", "patch" });
        line.* = .{ .id = try identifier(item), .patch = if (requests.get(item, "patch")) |patch| try requests.decodePatch(patch) else null };
    }
    return .{ .arena = arena, .runs = runs, .lines = lines };
}

fn identifier(item: V) !?u32 {
    return if (requests.get(item, "id")) |id| @intCast(try requests.uint(id, 0xffffffff)) else null;
}

test "styled paste sets runs before the splits and each line before it is split off" {
    const a = std.testing.allocator;
    const ranges = [_]@import("character_range_batch.zig").Range{.{ .section = 0, .paragraph = 2, .start = 4, .end = 4 }};
    var look = try decode(a,
        \\{"runs":[{"startUnit":0,"endUnit":2,"id":7},{"startUnit":2,"endUnit":3,"patch":{"character":{"bold":true}}}],
        \\"lines":[{"id":1},{"id":2,"patch":{"paragraph":{"alignment":"CENTER"}}}]}
    );
    defer look.deinit();
    inline for (.{ Format.hwp5, Format.hwpx }) |format| {
        const plan = try plans.build(format, a, &ranges, &.{4}, "가나\n다");
        defer plan.deinit(a);
        const commands = try look.build(format, a, plan.commands);
        defer a.free(commands);
        try std.testing.expectEqual(@as(usize, 7), commands.len);
        if (format == .hwp5) {
            try std.testing.expectEqual(@as(u32, 7), commands[1].set_character_format.char_shape_id);
            try std.testing.expectEqual(@as(u32, 6), commands[1].set_character_format.end_unit);
            try std.testing.expectEqual(@as(?bool, true), commands[2].set_character_properties.properties.bold);
            try std.testing.expectEqual(@as(u16, 2), commands[3].set_paragraph_format.para_shape_id);
            try std.testing.expectEqual(@as(u32, 3), commands[4].set_paragraph_alignment.alignment);
            try std.testing.expectEqual(@as(u32, 6), commands[5].split_paragraph.at_unit);
            try std.testing.expectEqual(@as(u16, 1), commands[6].set_paragraph_format.para_shape_id);
        } else {
            try std.testing.expectEqual(@as(u32, 4), commands[1].start);
            try std.testing.expectEqual(@as(u32, 2), commands[1].deleted);
            try std.testing.expect(commands[5].kind == .split);
            try std.testing.expectEqual(@as(u32, 1), commands[6].paragraph_shape_id);
        }
    }
    const single = try plans.build(.hwpx, a, &ranges, &.{4}, "가나다");
    defer single.deinit(a);
    try std.testing.expectError(error.InvalidTextPosition, look.build(.hwpx, a, single.commands));
    try std.testing.expectError(error.InvalidTextPosition, decode(a, "{\"runs\":[{\"startUnit\":1,\"endUnit\":1,\"id\":0}],\"lines\":[]}"));
}
