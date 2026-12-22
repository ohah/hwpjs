//! An unsaved table has no source record, only an anchor in body text. When the
//! section below it is rewritten, the table keeps its identity and moves with
//! the same body paragraph.
const std = @import("std");
const model = @import("../../model/document.zig");
const Values = @import("created_table_values.zig").Values;
const Entry = @import("created_table_values.zig").Entry;
const anchors = @import("created_table_anchor.zig");
const mismatch = error.SourceBindingMismatch;

/// A place in a body paragraph of the old section.
pub const Point = struct { paragraph: usize, unit: u32 };
/// How the body changed besides text that stayed where it was.
pub const Change = union(enum) {
    none,
    /// One control of eight units was taken out here.
    removed: Point,
    /// The paragraph was cut here. A table at the cut goes to the new paragraph.
    split: Point,
    /// The next body paragraph was taken in after this many units.
    joined: Point,
};

/// Cells can be added, removed or merged. Only body paragraphs keep their order.
pub fn inBody(a: std.mem.Allocator, tables: *const Values, section: *const model.Section) !bool {
    for (tables.entries) |entry| {
        const index = try anchors.resolve(a, section, entry.anchor);
        if (section.paragraphs[index].parent_node != null) return false;
    }
    return true;
}

/// Copy the tables and bind each one to the same body paragraph of the new section.
pub fn body(a: std.mem.Allocator, tables: *const Values, before: *const model.Section, after: *const model.Section, change: Change, limit: usize) !Values {
    var result = try tables.clone(a, limit);
    errdefer result.deinit(a);
    if (result.entries.len == 0) return result;
    const old = try bodyParagraphs(a, before);
    defer a.free(old);
    const new = try bodyParagraphs(a, after);
    defer a.free(new);
    const place = switch (change) {
        .none => null,
        inline else => |point| std.mem.indexOfScalar(usize, old, point.paragraph) orelse return mismatch,
    };
    if (switch (change) {
        .none, .removed => old.len != new.len,
        .split => old.len + 1 != new.len,
        .joined => old.len != new.len + 1,
    }) return mismatch;
    // Tables of a joined pair can share one point now. The left ones stay first.
    const sides = try a.alloc(usize, result.entries.len);
    defer a.free(sides);
    for (result.entries, sides) |*entry, *side| {
        const index = try anchors.resolve(a, before, entry.anchor);
        const ordinal = std.mem.indexOfScalar(usize, old, index) orelse return mismatch;
        side.* = ordinal;
        var next = ordinal;
        var unit = entry.anchor.unit;
        var renumbered = false;
        switch (change) {
            .none => {},
            .removed => |point| if (ordinal == place.?) {
                unit = try @import("../../model/protected_point_splice.zig").unit(unit, point.unit, 8, 0);
            },
            .split => |point| if (ordinal > place.?) {
                next += 1;
            } else if (ordinal == place.? and unit >= point.unit) {
                next += 1;
                unit -= point.unit;
                renumbered = true;
            },
            .joined => |point| if (ordinal > place.?) {
                next -= 1;
                if (next == place.?) {
                    unit = std.math.add(u32, unit, point.unit) catch return error.LimitExceeded;
                    renumbered = true;
                }
            },
        }
        const target = new[next];
        if (!renumbered and before.paragraphs[index].instance_id != after.paragraphs[target].instance_id) return mismatch;
        entry.anchor = try anchors.capture(a, after, target, unit);
    }
    if (change == .joined) try leftFirst(a, result.entries, sides, place.?);
    return result;
}

fn leftFirst(a: std.mem.Allocator, entries: []Entry, sides: []const usize, left: usize) !void {
    const ordered = try a.alloc(Entry, entries.len);
    defer a.free(ordered);
    var count: usize = 0;
    for ([_]usize{ left, left + 1 }) |side| for (entries, sides) |entry, value| if (value == side) {
        ordered[count] = entry;
        count += 1;
    };
    var next: usize = 0;
    for (entries, sides) |*entry, value| if (value == left or value == left + 1) {
        entry.* = ordered[next];
        next += 1;
    };
}

/// Paragraph numbers these tables will write. New source cells must not reuse them.
pub fn paragraphIds(a: std.mem.Allocator, tables: *const Values) ![]u32 {
    var count: usize = 0;
    for (tables.entries) |entry| count += entry.value.table.cells.len;
    const ids = try a.alloc(u32, count);
    var next: usize = 0;
    for (tables.entries) |entry| for (entry.value.table.cells) |cell| {
        ids[next] = cell.paragraph_id;
        next += 1;
    };
    return ids;
}

fn bodyParagraphs(a: std.mem.Allocator, section: *const model.Section) ![]usize {
    var rows: std.ArrayList(usize) = .empty;
    errdefer rows.deinit(a);
    for (section.paragraphs, 0..) |p, index| if (p.parent_node == null) try rows.append(a, index);
    return rows.toOwnedSlice(a);
}
