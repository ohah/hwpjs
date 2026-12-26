//! Tables that divide or join, objects that turn, and groups, in the XML of one section.
const std = @import("std");
const model = @import("../model/section_rewrite.zig");
const editor = @import("editor_session.zig");
const trees = @import("xml_part_tree.zig");
const Tree = trees.Tree;
const writer = @import("xml_source_writer.zig");
const fields = @import("table_xml_fields.zig");
const orders = @import("object_order.zig");
const uri = @import("document_xml.zig").paragraph_uri;

/// `before` holds the current text. Its nodes can have other numbers than those of the session.
pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, request: model.Request, options: editor.Options) !?editor.Session {
    try model.validate(request);
    if (request.section >= session.sections.len) return error.InvalidObjectOrderTarget;
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    var saved = try editor.open(a, before, options);
    defer saved.deinit();
    const section = &saved.sections[request.section];
    const tree = &section.tree;
    var own = request;
    own.node = try follow(scratch, &session.sections[request.section].tree, tree, if (request.action == .ungroup) outermost(&session.sections[request.section].tree, request.node) else request.node);
    const members = try scratch.dupe(model.Member, request.members);
    for (members) |*member| member.node = try follow(scratch, &session.sections[request.section].tree, tree, member.node);
    own.members = members;
    if (request.inside) |node| own.inside = try @import("object_detail.zig").inside(scratch, &session.sections[request.section].tree, request.node, node, tree, own.node);
    var doc = try @import("package.zig").inspectDocument(a, before, .{});
    defer doc.deinit(a);
    try @import("file_transform_security.zig").validate(a, &doc, options.max_xml_bytes);
    const ids = try @import("inline_object_insert.zig").nextPackageIds(scratch, &doc, 600, options.max_xml_bytes, options.max_output_bytes);
    var work: Work = .{ .a = scratch, .tree = tree, .limit = options.max_xml_bytes, .ids = ids, .order = try @import("control_insert.zig").nextOrder(&saved), .colors = try @import("document_provenance.zig").profile(&saved) };
    var raised: ?Tree = null;
    defer if (raised) |*value| value.deinit(a);
    switch (request.action) {
        .table_divide => try @import("table_divide.zig").divide(&work, own.node, @intCast(own.value)),
        .table_join => try @import("table_divide.zig").join(&work, own.node),
        .turn_by, .turn_to, .flip_horizontal, .flip_vertical => try @import("object_turn.zig").turn(&work, own),
        .place => try @import("object_frame.zig").place(&work, own),
        .resize => try @import("object_frame.zig").resize(&work, own),
        .table_flip_rows, .table_flip_columns, .table_transpose => try @import("table_flip.zig").flip(&work, own.node, request.action),
        .table_line => try @import("table_line.zig").move(&work, own),
        .table_size => {
            if (!fields.childIs(tree, own.node, "tbl")) return error.InvalidSourceTableTarget;
            const guards = try @import("object_geometry_owner.zig").protection(scratch, tree, own.node);
            if (guards.size or guards.locked) return error.ObjectGeometryReadOnly;
            try work.add(try work.tag(try work.need(own.node, "sz"), &.{ "width", "height" }, .{ try work.print("{d}", .{own.width}), try work.print("{d}", .{own.height}) }));
            try work.flow(own.node);
        },
        .picture_look => try @import("object_look.zig").picture(&work, own),
        .shadow => try @import("object_look.zig").shadow(&work, own),
        .fix_size => try @import("object_look.zig").fixSize(&work, own),
        .line_look => try @import("object_look.zig").line(&work, own),
        .fill => try @import("object_look.zig").fill(&work, own),
        .flow, .stand, .margins => try @import("object_frame.zig").flow(&work, own),
        .caption => try @import("object_detail.zig").caption(&work, own),
        .number_kind => try @import("object_detail.zig").numberKind(&work, own),
        .drop_cap => try @import("object_detail.zig").dropCap(&work, own),
        .points => try @import("object_detail.zig").points(&work, own),
        .shift, .part_remove => try @import("object_detail.zig").arrange(&work, own),
        .lock => try work.add(try work.tag(own.node, &.{"lock"}, .{if (own.value == 0) "0" else "1"})),
        .group => try @import("object_group.zig").group(&work, own),
        .ungroup => {
            const groups = @import("object_group.zig");
            const bytes = try groups.raise(scratch, tree, own.node, options.max_xml_bytes);
            raised = try trees.parse(a, bytes, .section, request.section, tree.item_index, .{ .max_xml_bytes = options.max_xml_bytes });
            work.tree = &raised.?;
            try groups.ungroup(&work, own.node);
        },
    }
    if (work.changes.items.len == 0) return null;
    std.mem.sort(writer.Change, work.changes.items, {}, @import("source_table_grid.zig").less);
    const edited = try writer.write(scratch, work.tree.source, work.changes.items, options.max_xml_bytes);
    const package = try @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = section.entry_index, .bytes = edited }}, .{ .max_output_bytes = options.max_output_bytes });
    defer a.free(package);
    return try editor.open(a, package, options);
}
/// A member stands for its whole group.
fn outermost(tree: *const Tree, node: usize) usize {
    var result = node;
    var next: ?usize = if (node < tree.elements.len) node else null;
    while (next) |index| : (next = tree.elements[index].parent) {
        if (fields.childIs(tree, index, "container")) result = index;
        if (fields.childIs(tree, index, "run")) break;
    }
    return result;
}
fn follow(a: std.mem.Allocator, from: *const Tree, to: *const Tree, node: usize) !usize {
    const place = try orders.ordinal(a, from, node) orelse return error.InvalidObjectOrderTarget;
    if (try orders.count(a, from) != try orders.count(a, to)) return error.StaleObjectOrderTarget;
    return try orders.nodeAt(a, to, place) orelse error.StaleObjectOrderTarget;
}

/// The changes of one edit. Everything lives in an arena.
pub const Work = struct {
    a: std.mem.Allocator,
    tree: *const Tree,
    limit: usize,
    ids: []const u32,
    order: u32,
    /// How the document writes its colors.
    colors: @import("source_color_profile.zig").Profile = .{},
    used: usize = 0,
    changes: std.ArrayList(writer.Change) = .empty,
    flowed: std.ArrayList(usize) = .empty,

    pub fn id(self: *Work) !u32 {
        if (self.used == self.ids.len) return error.LimitExceeded;
        defer self.used += 1;
        return self.ids[self.used];
    }
    pub fn child(self: *const Work, node: usize, name: []const u8) ?usize {
        var next = self.tree.elements[node].first_child;
        while (next) |at| : (next = self.tree.elements[at].next_sibling) if (fields.childIs(self.tree, at, name)) return at;
        return null;
    }
    pub fn need(self: *const Work, node: usize, name: []const u8) !usize {
        return self.child(node, name) orelse error.UnsupportedObjectStructure;
    }
    pub fn text(self: *const Work, node: usize, name: []const u8) !?[]const u8 {
        const raw = try self.tree.attributeValue(self.a, node, "", name) orelse return null;
        return std.mem.trim(u8, try raw.toUtf8(self.a, 4096), " \t\r\n");
    }
    pub fn is(self: *const Work, node: usize, name: []const u8, value: []const u8) !bool {
        return std.mem.eql(u8, try self.text(node, name) orelse return false, value);
    }
    pub fn yes(self: *const Work, node: usize, name: []const u8) !bool {
        const value = try self.text(node, name) orelse return false;
        return std.mem.eql(u8, value, "1") or std.mem.eql(u8, value, "true");
    }
    pub fn unsigned(self: *const Work, node: usize, name: []const u8) !u32 {
        return try fields.optionalUnsigned(self.a, self.tree, node, name, 4096) orelse error.UnsupportedObjectStructure;
    }
    /// Files write negative distances as large numbers too.
    pub fn signed(self: *const Work, node: usize, name: []const u8) !i32 {
        const value = std.fmt.parseInt(i64, try self.text(node, name) orelse return 0, 10) catch return error.UnsupportedObjectStructure;
        return if (value < std.math.minInt(i32) or value > std.math.maxInt(u32)) error.UnsupportedObjectStructure else @bitCast(@as(u32, @truncate(@as(u64, @bitCast(value)))));
    }
    pub fn print(self: *const Work, comptime format: []const u8, args: anytype) ![]u8 {
        return std.fmt.allocPrint(self.a, format, args);
    }
    pub fn tag(self: *const Work, node: usize, comptime names: []const []const u8, values: [names.len][]const u8) !writer.Change {
        const span = self.tree.elements[node].start_tag;
        return .{ .start = span.start, .end = span.end, .text = "", .serialized_xml = try @import("xml_scalar_attributes_upsert.zig").write(self.a, self.tree, node, names, values, self.limit) };
    }
    pub fn whole(self: *const Work, node: usize, xml: []const u8) writer.Change {
        const element = self.tree.elements[node];
        return .{ .start = element.start_tag.start, .end = element.end, .text = "", .serialized_xml = xml };
    }
    pub fn after(self: *const Work, node: usize, xml: []const u8) writer.Change {
        const end = self.tree.elements[node].end;
        return .{ .start = end, .end = end, .text = "", .serialized_xml = xml };
    }
    pub fn add(self: *Work, change: writer.Change) !void {
        try self.changes.append(self.a, change);
    }
    pub fn remove(self: *const Work, list: *std.ArrayList(writer.Change), node: usize, names: []const []const u8) !void {
        for (names) |name| if (self.child(node, name)) |at| try list.append(self.a, self.whole(at, ""));
    }
    /// An element with some changes inside.
    pub fn part(self: *const Work, node: usize, list: *std.ArrayList(writer.Change)) ![]u8 {
        return @import("source_table_grid.zig").fragment(self.a, self.tree, node, list.items, self.limit, false);
    }
    pub fn host(self: *const Work, node: usize) !usize {
        const run = self.tree.elements[node].parent orelse return error.UnsupportedObjectStructure;
        const paragraph = self.tree.elements[run].parent orelse return error.UnsupportedObjectStructure;
        if (!fields.childIs(self.tree, run, "run") or !fields.childIs(self.tree, paragraph, "p")) return error.UnsupportedObjectStructure;
        return paragraph;
    }
    /// The saved lines around an object no longer hold.
    pub fn flow(self: *Work, node: usize) !void {
        var next: ?usize = node;
        while (next) |at| : (next = self.tree.elements[at].parent) {
            if (!fields.childIs(self.tree, at, "p")) continue;
            if (std.mem.indexOfScalar(usize, self.flowed.items, at) != null) continue;
            try self.flowed.append(self.a, at);
            if (self.child(at, "linesegarray")) |lines| try self.add(self.whole(lines, ""));
        }
    }
    pub fn unlocked(self: *const Work, node: usize) !void {
        if ((try @import("object_geometry_owner.zig").protection(self.a, self.tree, node)).locked) return error.ObjectOrderReadOnly;
    }
    /// The place of a floating object. Null for one that stands in a line of text.
    pub fn distance(self: *const Work, node: usize) !?Distance {
        const pos = try self.need(node, "pos");
        if (try self.yes(pos, "treatAsChar")) return null;
        return .{ .pos = pos, .across = try alignment(try self.text(pos, "horzAlign") orelse "LEFT"), .down = try alignment(try self.text(pos, "vertAlign") orelse "TOP"), .x = try self.signed(pos, "horzOffset"), .y = try self.signed(pos, "vertOffset") };
    }
    pub fn relocate(self: *const Work, distance_value: Distance, outer: [2]i64, inner_at: [2]i64, inner: [2]i64) !writer.Change {
        const x = try model.placed(distance_value.across, distance_value.x, outer[0], inner_at[0], inner[0]);
        const y = try model.placed(distance_value.down, distance_value.y, outer[1], inner_at[1], inner[1]);
        return self.tag(distance_value.pos, &.{ "vertOffset", "horzOffset" }, .{ try self.wrapped(y), try self.wrapped(x) });
    }
    pub fn wrapped(self: *const Work, value: i32) ![]u8 {
        return self.print("{d}", .{@as(u32, @bitCast(value))});
    }

    /// The matrices of an object.
    pub fn rendering(self: *const Work, node: usize) !Rendering {
        const info = try self.need(node, "renderingInfo");
        var list: std.ArrayList(model.Matrix) = .empty;
        var next = self.tree.elements[info].first_child;
        while (next) |matrix| : (next = self.tree.elements[matrix].next_sibling) {
            var values: model.Matrix = undefined;
            inline for (.{ "e1", "e2", "e3", "e4", "e5", "e6" }, 0..) |name, index|
                values[index] = std.fmt.parseFloat(f64, try self.text(matrix, name) orelse return error.UnsupportedObjectStructure) catch return error.UnsupportedObjectStructure;
            try list.append(self.a, values);
        }
        if (list.items.len < 3 or list.items.len % 2 == 0) return error.UnsupportedObjectStructure;
        const pairs = try self.a.alloc(model.Pair, list.items.len / 2);
        for (pairs, 0..) |*pair, index| pair.* = .{ list.items[1 + index * 2], list.items[2 + index * 2] };
        return .{ .node = info, .translation = list.items[0], .pairs = pairs };
    }
    pub fn matrices(self: *const Work, translation: model.Matrix, pairs: []const model.Pair) ![]u8 {
        var out: std.Io.Writer.Allocating = .init(self.a);
        const w = &out.writer;
        w.print("<hp:renderingInfo xmlns:hp=\"{s}\" xmlns:hc=\"http://www.hancom.co.kr/hwpml/2011/core\">", .{uri}) catch return error.OutOfMemory;
        try matrixXml(w, "trans", translation);
        for (pairs) |pair| {
            try matrixXml(w, "sca", pair[0]);
            try matrixXml(w, "rot", pair[1]);
        }
        w.writeAll("</hp:renderingInfo>") catch return error.OutOfMemory;
        return out.written();
    }
};
fn matrixXml(w: *std.Io.Writer, name: []const u8, value: model.Matrix) !void {
    w.print("<hc:{s}Matrix", .{name}) catch return error.OutOfMemory;
    for (value, 1..) |number, index| w.print(" e{d}=\"{d}\"", .{ index, @round(number * 1e6) / 1e6 + 0.0 }) catch return error.OutOfMemory;
    w.writeAll("/>") catch return error.OutOfMemory;
}
pub const Rendering = struct { node: usize, translation: model.Matrix, pairs: []model.Pair };
pub const Distance = struct { pos: usize, across: model.Align, down: model.Align, x: i32, y: i32 };
fn alignment(name: []const u8) !model.Align {
    if (std.mem.eql(u8, name, "CENTER")) return .center;
    for ([_][]const u8{ "RIGHT", "BOTTOM", "OUTSIDE" }) |end| if (std.mem.eql(u8, name, end)) return .end;
    return .start;
}
