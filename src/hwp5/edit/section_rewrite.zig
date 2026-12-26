//! Tables that divide or join, objects that turn, and groups, in the records of one section.
const std = @import("std");
const model = @import("../../model/section_rewrite.zig");
const wire = @import("../record.zig");
const Version = @import("../version.zig").Version;
const Tree = @import("../body/tree.zig").Tree;
const Links = @import("../body/control_links.zig").Links;
const Component = @import("../body/shape_component.zig").Component;
const rules = @import("../body/control_rules.zig");
const max_section = 64 * 1024 * 1024;

pub const Tag = struct {
    pub const paragraph = 66;
    pub const text = 67;
    pub const shapes = 68;
    pub const lines = 69;
    pub const ranges = 70;
    pub const control = 71;
    pub const list = 72;
    pub const component = 76;
    pub const table = 77;
};
/// Places in the payload of a table or a drawing, after its ID.
pub const Common = struct {
    pub const flags = 4;
    pub const down = 8;
    pub const across = 12;
    pub const width = 16;
    pub const height = 20;
    pub const order = 24;
    pub const instance = 36;
    pub const size = 44;
};

/// `source` holds the current text. Its records can have other numbers than those of `active`,
/// but the controls keep their order. The caller owns the result.
pub fn write(a: std.mem.Allocator, active: []const u8, source: []const u8, version: Version, request: model.Request, ids: []const u32) ![]u8 {
    try model.validate(request);
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    var raw = source;
    const members = try scratch.dupe(model.Member, request.members);
    var own = request;
    own.members = members;
    const total = (try place(scratch, active, version, null)).total;
    if (total != (try place(scratch, source, version, null)).total) return error.SourceBindingMismatch;
    own.node = (try place(scratch, active, version, request.node)).ordinal;
    for (members) |*member| member.node = (try place(scratch, active, version, member.node)).ordinal;
    const nth = if (request.inside) |node| inside: {
        const tree = try @import("source_tree.zig").parse(scratch, active, version, .{});
        break :inside try @import("object_detail.zig").ordinal(tree, try controlAt(active, own.node), node);
    } else null;
    // The saved lines around the objects no longer hold.
    raw = try @import("text_list_owner.zig").retireLines(scratch, raw, version, try controlAt(raw, own.node), max_section);
    for (members) |member| raw = try @import("text_list_owner.zig").retireLines(scratch, raw, version, try controlAt(raw, member.node), max_section);
    own.node = try controlAt(raw, own.node);
    for (members) |*member| member.node = try controlAt(raw, member.node);
    var sheet: Sheet = .{ .a = scratch, .raw = raw, .version = version, .tree = try @import("source_tree.zig").parse(scratch, raw, version, .{}), .ids = ids };
    if (nth) |value| own.inside = try @import("object_detail.zig").component(&sheet, own.node, value);
    switch (request.action) {
        .table_divide => try @import("table_divide.zig").divide(&sheet, own.node, @intCast(own.value)),
        .table_join => try @import("table_divide.zig").join(&sheet, own.node),
        .turn_by, .turn_to, .flip_horizontal, .flip_vertical => try @import("object_turn.zig").turn(&sheet, own),
        .place => try @import("object_frame.zig").place(&sheet, own),
        .resize => try @import("object_frame.zig").resize(&sheet, own),
        .table_flip_rows, .table_flip_columns, .table_transpose => try @import("table_flip.zig").flip(&sheet, own.node, request.action),
        .table_line => try @import("table_line.zig").move(&sheet, own),
        .table_size => {
            const common = try sheet.own(own.node);
            if (try get(u32, common, 0) != @import("../body/control_rules.zig").table_id) return error.InvalidSourceTableTarget;
            if (common.len < Common.size) return error.UnsupportedObjectStructure;
            put(u32, common, Common.width, own.width);
            put(u32, common, Common.height, own.height);
        },
        .picture_look => try @import("object_look.zig").picture(&sheet, own),
        .shadow => try @import("object_look.zig").shadow(&sheet, own),
        .fix_size => try @import("object_look.zig").fixSize(&sheet, own),
        .lock => return error.UnsupportedObjectLock,
        .drop_cap => try @import("object_detail.zig").dropCap(&sheet, own),
        .caption => try @import("object_detail.zig").caption(&sheet, own),
        .number_kind => try @import("object_detail.zig").numberKind(&sheet, own),
        .points => try @import("object_detail.zig").points(&sheet, own),
        .shift, .part_remove => try @import("object_detail.zig").arrange(&sheet, own),
        .line_look => try @import("object_look.zig").line(&sheet, own),
        .fill => try @import("object_look.zig").fill(&sheet, own),
        .flow, .stand, .margins => try @import("object_frame.zig").flow(&sheet, own),
        .group => try @import("object_group.zig").group(&sheet, own),
        .ungroup => try @import("object_group.zig").ungroup(&sheet, own.node),
    }
    return a.dupe(u8, try sheet.finish());
}
/// The place of the control around a node among all controls.
fn place(a: std.mem.Allocator, raw: []const u8, version: Version, node: ?usize) !struct { ordinal: usize, total: usize } {
    const tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    var control: ?usize = null;
    if (node) |value| {
        if (value >= tree.nodes.len) return error.InvalidObjectOrderTarget;
        var next: ?usize = value;
        while (next) |index| : (next = tree.nodes[index].parent) if (tree.nodes[index].record.value == .control_header) {
            control = index;
            break;
        };
        if (control == null) return error.InvalidObjectOrderTarget;
    }
    var total: usize = 0;
    var ordinal: usize = 0;
    for (tree.nodes, 0..) |entry, index| if (entry.record.value == .control_header) {
        if (index == control) ordinal = total;
        total += 1;
    };
    return .{ .ordinal = ordinal, .total = total };
}
fn controlAt(raw: []const u8, ordinal: usize) !usize {
    var it = wire.Iterator.init(raw, .{});
    var node: usize = 0;
    var seen: usize = 0;
    while (try it.next()) |record| : (node += 1) if (record.tag == Tag.control) {
        if (seen == ordinal) return node;
        seen += 1;
    };
    return error.SourceBindingMismatch;
}

pub fn get(comptime T: type, bytes: []const u8, at: usize) !T {
    if (at + @sizeOf(T) > bytes.len) return error.UnsupportedObjectStructure;
    return std.mem.readInt(T, bytes[at..][0..@sizeOf(T)], .little);
}
pub fn put(comptime T: type, bytes: []u8, at: usize, value: T) void {
    std.mem.writeInt(T, bytes[at..][0..@sizeOf(T)], value, .little);
}

/// The changes of one edit. Everything lives in an arena.
pub const Sheet = struct {
    a: std.mem.Allocator,
    raw: []const u8,
    version: Version,
    tree: Tree,
    /// Numbers that no object has.
    ids: []const u32,
    used: usize = 0,
    edits: std.ArrayList(Edit) = .empty,
    owned: std.AutoArrayHashMapUnmanaged(usize, []u8) = .empty,

    const Edit = struct {
        start: usize,
        end: usize,
        bytes: []const u8,
        fn less(_: void, left: Edit, right: Edit) bool {
            return if (left.start == right.start) left.end < right.end else left.start < right.start;
        }
    };
    pub fn id(self: *Sheet) !u32 {
        if (self.used == self.ids.len) return error.LimitExceeded;
        defer self.used += 1;
        return self.ids[self.used];
    }
    pub fn tag(self: *const Sheet, node: usize) u10 {
        return self.tree.nodes[node].record.framing.tag;
    }
    pub fn level(self: *const Sheet, node: usize) u10 {
        return self.tree.nodes[node].record.framing.level;
    }
    pub fn payload(self: *const Sheet, node: usize) []const u8 {
        return self.owned.get(node) orelse self.tree.nodes[node].record.framing.payload;
    }
    pub fn start(self: *const Sheet, node: usize) usize {
        return if (node == self.tree.nodes.len) self.raw.len else self.tree.nodes[node].record.framing.offset;
    }
    pub fn end(self: *const Sheet, node: usize) usize {
        return self.start(self.tree.nodes[node].subtree_end);
    }
    /// A copy of the payload that the edit may change. Its record is written anew.
    pub fn own(self: *Sheet, node: usize) ![]u8 {
        const found = try self.owned.getOrPut(self.a, node);
        if (!found.found_existing) found.value_ptr.* = try self.a.dupe(u8, self.tree.nodes[node].record.framing.payload);
        return found.value_ptr.*;
    }
    pub fn set(self: *Sheet, node: usize, bytes: []u8) !void {
        try self.owned.put(self.a, node, bytes);
    }
    pub fn insert(self: *Sheet, at: usize, bytes: []const u8) !void {
        try self.edits.append(self.a, .{ .start = at, .end = at, .bytes = bytes });
    }
    pub fn cut(self: *Sheet, from: usize, to: usize) !void {
        if (from < to) try self.edits.append(self.a, .{ .start = from, .end = to, .bytes = "" });
    }
    pub fn record(self: *const Sheet, out: *std.ArrayList(u8), record_tag: u10, record_level: usize, bytes: []const u8) !void {
        try @import("../record_writer.zig").append(self.a, out, record_tag, std.math.cast(u10, record_level) orelse return error.LimitExceeded, bytes, max_section);
    }
    /// The first child of a kind.
    pub fn child(self: *const Sheet, node: usize, wanted: u10) ?usize {
        var next = node + 1;
        while (next < self.tree.nodes[node].subtree_end) : (next = self.tree.nodes[next].subtree_end) if (self.tag(next) == wanted) return next;
        return null;
    }
    pub fn host(self: *const Sheet, control: usize) !usize {
        const parent = self.tree.nodes[control].parent orelse return error.UnsupportedObjectStructure;
        return if (self.tag(parent) == Tag.paragraph) parent else error.UnsupportedObjectStructure;
    }
    /// Lists count their paragraphs. The text of the body is no list.
    pub fn listCount(self: *Sheet, paragraph: usize, change: i32) !void {
        const parent = self.tree.nodes[paragraph].parent orelse return;
        var node = paragraph;
        while (node > parent + 1) {
            node -= 1;
            if (self.tree.nodes[node].parent != parent or self.tag(node) != Tag.list) continue;
            const bytes = try self.own(node);
            const count = @as(i32, try get(u16, bytes, 0)) + change;
            put(u16, bytes, 0, std.math.cast(u16, count) orelse return error.LimitExceeded);
            return;
        }
        return error.UnsupportedObjectStructure;
    }
    pub fn nextOrder(self: *const Sheet) i32 {
        var result: i32 = 0;
        for (self.tree.nodes, 0..) |_, node| if (self.order(node)) |value| {
            result = @max(result, value +| 1);
        };
        return result;
    }
    pub fn order(self: *const Sheet, node: usize) ?i32 {
        if (self.tag(node) != Tag.control) return null;
        const bytes = self.payload(node);
        const kind = get(u32, bytes, 0) catch return null;
        if (kind != rules.drawing_id and kind != rules.table_id and kind != rules.equation_id) return null;
        return get(i32, bytes, Common.order) catch null;
    }

    /// Takes controls out of a paragraph, or repeats the marker of one.
    pub fn retext(self: *Sheet, paragraph: usize, removed: []const usize, repeated: ?struct { unit: usize, times: usize }) !void {
        const node = self.child(paragraph, Tag.text) orelse return error.UnsupportedObjectStructure;
        const old = self.payload(node);
        const Map = struct {
            gone: []const usize,
            unit: usize,
            more: usize,
            fn at(map: @This(), unit: usize) usize {
                var result = unit;
                for (map.gone) |begin| if (unit > begin) {
                    result -= @min(8, unit - begin);
                };
                return if (unit > map.unit) result + map.more else result;
            }
        };
        const map: Map = .{ .gone = removed, .unit = if (repeated) |value| value.unit else std.math.maxInt(usize), .more = if (repeated) |value| value.times * 8 else 0 };
        var text: std.ArrayList(u8) = .empty;
        var unit: usize = 0;
        while (unit * 2 + 1 < old.len) {
            if (std.mem.indexOfScalar(usize, removed, unit) != null) {
                unit += 8;
                continue;
            }
            if (repeated) |value| if (value.unit == unit) {
                const marker = old[unit * 2 ..][0..16];
                for (0..value.times + 1) |_| try text.appendSlice(self.a, marker);
                unit += 8;
                continue;
            };
            try text.appendSlice(self.a, old[unit * 2 ..][0..2]);
            unit += 1;
        }
        const units: u32 = @intCast(text.items.len / 2);
        const header = try self.own(paragraph);
        var shape_count: u16 = 0;
        if (self.child(paragraph, Tag.shapes)) |shapes| {
            const pairs = self.payload(shapes);
            var out: std.ArrayList(u8) = .empty;
            var at: usize = 0;
            while (at + 8 <= pairs.len) : (at += 8) {
                const position: u32 = @intCast(map.at(try get(u32, pairs, at)));
                if (out.items.len != 0 and position >= units) break;
                if (out.items.len != 0 and try get(u32, out.items, out.items.len - 8) == position) out.items.len -= 8;
                var pair: [8]u8 = pairs[at..][0..8].*;
                put(u32, &pair, 0, position);
                try out.appendSlice(self.a, &pair);
            }
            shape_count = @intCast(out.items.len / 8);
            try self.set(shapes, out.items);
        }
        var range_count: u16 = 0;
        if (self.child(paragraph, Tag.ranges)) |ranges| {
            const rows = self.payload(ranges);
            var out: std.ArrayList(u8) = .empty;
            var at: usize = 0;
            while (at + 12 <= rows.len) : (at += 12) {
                var row: [12]u8 = rows[at..][0..12].*;
                const from: u32 = @intCast(map.at(try get(u32, rows, at)));
                const to: u32 = @intCast(map.at(try get(u32, rows, at + 4)));
                if (from >= to) continue;
                put(u32, &row, 0, from);
                put(u32, &row, 4, to);
                try out.appendSlice(self.a, &row);
            }
            range_count = @intCast(out.items.len / 12);
            if (out.items.len == 0) try self.cut(self.start(ranges), self.end(ranges)) else try self.set(ranges, out.items);
        }
        @import("../body/paragraph_header.zig").Header.writeTextCounts(header, units, shape_count, range_count);
        put(u32, header, 4, try controlMask(text.items));
        // A paragraph without text has no record for it.
        if (units <= 1) try self.cut(self.start(node), self.end(node)) else try self.set(node, text.items);
    }
    fn finish(self: *Sheet) ![]u8 {
        var it = self.owned.iterator();
        while (it.next()) |entry| {
            const node = entry.key_ptr.*;
            const from = self.start(node);
            const covered = for (self.edits.items) |edit| {
                if (edit.start <= from and from < edit.end) break true;
            } else false;
            if (covered) continue;
            var bytes: std.ArrayList(u8) = .empty;
            try self.record(&bytes, self.tag(node), self.level(node), entry.value_ptr.*);
            try self.edits.append(self.a, .{ .start = from, .end = from + self.tree.nodes[node].record.framing.raw.len, .bytes = bytes.items });
        }
        std.sort.block(Edit, self.edits.items, {}, Edit.less);
        var out: std.ArrayList(u8) = .empty;
        var cursor: usize = 0;
        for (self.edits.items) |edit| {
            if (edit.start < cursor) return error.OutputValidationFailed;
            try out.appendSlice(self.a, self.raw[cursor..edit.start]);
            try out.appendSlice(self.a, edit.bytes);
            cursor = edit.end;
        }
        try out.appendSlice(self.a, self.raw[cursor..]);
        if (out.items.len > max_section) return error.LimitExceeded;
        return out.items;
    }
};
/// One bit for every kind of control character in the text.
fn controlMask(text: []const u8) !u32 {
    var tokens = try @import("../body/reader.zig").text.Iterator.init(text);
    var mask: u32 = 0;
    while (try tokens.next()) |token| if (token.value == .control) {
        // The end of the paragraph does not count.
        const code = token.value.control.code;
        if (code != 13 and code < 32) mask |= @as(u32, 1) << @intCast(code);
    };
    return mask;
}
pub fn alignment(value: u32) model.Align {
    return switch (value & 7) {
        1 => .center,
        2, 4 => .end,
        else => .start,
    };
}
/// Moves the distances of a floating object from its paragraph or page.
pub fn stand(bytes: []u8, outer: [2]i64, at: [2]i64, inner: [2]i64) !void {
    const flags = try get(u32, bytes, Common.flags);
    if (flags & 1 != 0) return;
    put(i32, bytes, Common.across, try model.placed(alignment(flags >> 10), try get(i32, bytes, Common.across), outer[0], at[0], inner[0]));
    put(i32, bytes, Common.down, try model.placed(alignment(flags >> 5), try get(i32, bytes, Common.down), outer[1], at[1], inner[1]));
}

/// The matrices of a component.
pub const Shape = struct {
    value: Component,
    translation: model.Matrix,
    pairs: []model.Pair,
    pub fn read(a: std.mem.Allocator, bytes: []const u8, layout: @import("../body/shape_component.zig").Layout) !Shape {
        const value = try Component.parse(bytes, layout);
        const pairs = try a.alloc(model.Pair, value.rendering.pairs.count());
        for (pairs, 0..) |*pair, index| {
            const source = value.rendering.pairs.get(index).?;
            pair.* = .{ matrix(source.scale), matrix(source.rotation) };
        }
        return .{ .value = value, .translation = matrix(value.rendering.translation), .pairs = pairs };
    }
    fn matrix(value: @import("../body/rendering.zig").Matrix) model.Matrix {
        var result: model.Matrix = undefined;
        for (&result, value.bits) |*part, bits| part.* = @bitCast(bits);
        return result;
    }
    /// The same component on another level of groups. `bytes` is where it was read from.
    pub fn write(self: Shape, a: std.mem.Allocator, bytes: []const u8, layout: @import("../body/shape_component.zig").Layout, offset: [2]i32, depth: u16) ![]u8 {
        var out: std.ArrayList(u8) = .empty;
        for (0..if (layout == .double_id) 2 else 1) |_| try number(a, &out, u32, self.value.id);
        for (offset) |distance| try number(a, &out, i32, distance);
        try number(a, &out, u16, depth);
        try number(a, &out, u16, self.value.local_version);
        const sizes = self.value.current_size_offset - 8;
        try out.appendSlice(a, bytes[sizes..self.value.rendering_offset]);
        try number(a, &out, u16, @intCast(self.pairs.len));
        try matrices(a, &out, self.translation);
        for (self.pairs) |pair| for (pair) |part| try matrices(a, &out, part);
        try out.appendSlice(a, self.value.extra);
        return out.items;
    }
};
pub fn number(a: std.mem.Allocator, out: *std.ArrayList(u8), comptime T: type, value: T) !void {
    var bytes: [@sizeOf(T)]u8 = undefined;
    std.mem.writeInt(T, &bytes, value, .little);
    try out.appendSlice(a, &bytes);
}
pub fn matrices(a: std.mem.Allocator, out: *std.ArrayList(u8), value: model.Matrix) !void {
    for (value) |part| try number(a, out, u64, @bitCast(part + 0.0));
}
