//! Where the fields of one section lie in its source. Objects may be added or
//! removed anywhere else; a field itself is never split or left half removed.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;

pub const Span = struct {
    /// First and past-the-last byte of the begin and end marker elements.
    start: usize,
    end: usize,
    begin: ?usize = null,
    finish: ?usize = null,

    fn crosses(self: Span, start: usize, end: usize) bool {
        if (start == end) return self.start < start and start < self.end;
        return self.start < end and start < self.end;
    }
};

pub const Spans = struct {
    items: []Span,

    pub fn deinit(self: *Spans, a: std.mem.Allocator) void {
        a.free(self.items);
        self.* = undefined;
    }

    pub fn inside(self: Spans, start: usize, end: usize) ?Span {
        for (self.items) |span| if (span.crosses(start, end)) return span;
        return null;
    }

    /// The smallest field around these bytes. The others around them hold it too.
    pub fn innermost(self: Spans, start: usize, end: usize) ?Span {
        var found: ?Span = null;
        for (self.items) |span| {
            if (span.crosses(start, end) and (found == null or span.end - span.start < found.?.end - found.?.start)) found = span;
        }
        return found;
    }

    /// Whether these bytes lie directly in the field that begins with this mark, or in none for null.
    pub fn directly(self: Spans, start: usize, end: usize, field: ?usize) bool {
        const own = self.innermost(start, end) orelse return field == null;
        return own.begin != null and own.begin == field;
    }

    /// The replaced bytes, or the insertion point when both ends are equal.
    pub fn insertion(self: Spans, start: usize, end: usize) !void {
        if (self.inside(start, end) != null) return error.ProtectedFieldRange;
    }

    /// A field that lies completely in the removed bytes goes with them.
    pub fn removal(self: Spans, start: usize, end: usize) !void {
        for (self.items) |span| {
            if (span.crosses(start, end) and (span.start < start or span.end > end)) return error.ProtectedFieldRange;
        }
    }
};

/// A begin marker without its end protects the rest of its text list. An end
/// marker without its begin leaves the start unknown and protects the section.
pub fn collect(a: std.mem.Allocator, tree: *const Tree, limit: usize) !Spans {
    var report = try @import("field_markers.zig").inspectSection(a, tree, .{ .max_owned_bytes = limit });
    defer report.deinit();
    var items: std.ArrayList(Span) = .empty;
    errdefer items.deinit(a);
    for (report.markers) |marker| {
        const element = tree.elements[marker.element_index];
        if (marker.matched_marker_index) |other| {
            if (marker.kind != .begin) continue;
            const node = report.markers[other].element_index;
            const last = tree.elements[node];
            try items.append(a, .{
                .start = @min(element.start_tag.start, last.start_tag.start),
                .end = @max(element.end, last.end),
                .begin = marker.element_index,
                .finish = node,
            });
        } else if (marker.kind == .begin) {
            const envelope = try @import("field_source_scope.zig").forBegin(tree, marker.element_index);
            try items.append(a, .{ .start = envelope.start, .end = envelope.end });
        } else try items.append(a, .{ .start = 0, .end = tree.source.len });
    }
    return .{ .items = try items.toOwnedSlice(a) };
}
