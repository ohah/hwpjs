//! Unsaved cell styles follow a structural edit of their table. Their resources
//! exist only in the header a save writes, while the edited section keeps the
//! original header. Each styled cell therefore carries a temporary border number
//! through the edit, and every copy of it becomes a style of the new section.
const std = @import("std");
const editor = @import("editor_session.zig");
const cell = @import("table_cell_background_session.zig");
const save = @import("table_cell_background_save.zig");
const fields = @import("table_xml_fields.zig");
const resource = @import("border_fill_resource_patch.zig");
const p = @import("../model/border_fill_patch.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const zip_writer = @import("../zip/replace_writer.zig");

/// No file numbers its border resources this high.
const first_marker: u32 = 0x4000_0000;

pub const Rectangle = struct { top: u32, left: u32, bottom: u32, right: u32 };
/// Border values of the merged cell. The edit keeps those of the first cell.
pub const Outline = struct { source_id: u32, patch: p.Patch };

pub const Pending = struct {
    /// Styles of the edited section.
    own: []const cell.Entry,
    /// Styles of other sections. The edit does not touch them.
    others: []cell.Entry,

    pub fn init(a: std.mem.Allocator, values: []const cell.Entry, section: usize) !Pending {
        var own: std.ArrayList(cell.Entry) = .empty;
        errdefer own.deinit(a);
        var others: std.ArrayList(cell.Entry) = .empty;
        errdefer others.deinit(a);
        for (values) |entry| try (if (entry.section == section) &own else &others).append(a, entry);
        const selected = try own.toOwnedSlice(a);
        errdefer a.free(selected);
        return .{ .own = selected, .others = try others.toOwnedSlice(a) };
    }
    pub fn deinit(self: *Pending, a: std.mem.Allocator) void {
        a.free(self.own);
        a.free(self.others);
    }

    /// The saved file whose styled cells hold their temporary numbers.
    /// Only attribute values change, so element numbers stay the same.
    pub fn mark(self: Pending, a: std.mem.Allocator, live: *const Tree, saved: []const u8, current: *const editor.Section, section: usize, options: editor.Options) ![]u8 {
        if (self.own.len > first_marker) return error.LimitExceeded;
        const ids = try a.alloc(u32, self.own.len);
        defer a.free(ids);
        const indices = try a.alloc(usize, self.own.len);
        defer a.free(indices);
        for (ids, indices, 0..) |*id, *index, i| {
            id.* = first_marker + @as(u32, @intCast(i));
            index.* = i;
        }
        const xml = try save.section(a, live, current.tree.source, self.own, ids, indices, section, options.max_xml_bytes);
        defer a.free(xml);
        return zip_writer.write(a, saved, &.{.{ .entry_index = current.entry_index, .bytes = xml }}, .{ .max_output_bytes = options.max_output_bytes });
    }
};

pub const Restored = struct {
    /// Section with the original border numbers.
    xml: []u8,
    /// Every unsaved style of the document after the edit.
    values: cell.Values,

    pub fn deinit(self: *Restored, a: std.mem.Allocator) void {
        a.free(self.xml);
        self.values.deinit(a);
    }
};

/// Turn the temporary numbers back into styles. A copied cell keeps the style of
/// its source, and a deleted cell takes its style with it.
pub fn restore(a: std.mem.Allocator, tree: *const Tree, pending: Pending, section: usize, merged_cell: ?usize, outline_values: ?Outline, limit: usize) !Restored {
    var values: cell.Values = .empty;
    errdefer values.deinit(a);
    try values.appendSlice(a, pending.others);
    var changes: std.ArrayList(@import("xml_source_writer.zig").Change) = .empty;
    defer {
        for (changes.items) |change| a.free(change.start_tag.?);
        changes.deinit(a);
    }
    for (tree.elements, 0..) |element, node| {
        if (!fields.childIs(tree, node, "tc")) continue;
        const selected = if (merged_cell == node) outline_values else null;
        const id = try fields.optionalUnsigned(a, tree, node, "borderFillIDRef", 4096) orelse continue;
        if (id < first_marker and selected == null) continue;
        var entry: cell.Entry = .{ .section = section, .table_node = 0, .cell_node = node, .list_node = 0, .source_id = id };
        if (id >= first_marker) {
            if (id - first_marker >= pending.own.len) return error.SourceBindingMismatch;
            entry = pending.own[id - first_marker];
            entry.cell_node = node;
            const tag = try @import("xml_unsigned_attributes_write.zig").write(a, tree, node, &.{"borderFillIDRef"}, .{entry.source_id}, limit);
            changes.append(a, .{ .start = element.start_tag.start, .end = element.start_tag.end, .text = "", .start_tag = tag }) catch |err| {
                a.free(tag);
                return err;
            };
        }
        if (selected) |value| {
            if (value.source_id != entry.source_id) return error.SourceBindingMismatch;
            entry.border = value.patch.border;
        }
        if (!p.has(cell.patch(entry))) continue;
        const row = element.parent orelse return error.SourceBindingMismatch;
        entry.table_node = tree.elements[row].parent orelse return error.SourceBindingMismatch;
        var missing: usize = 0;
        var duplicate: usize = 0;
        entry.list_node = fields.uniqueChild(tree, node, "subList", &missing, &duplicate) orelse return error.SourceBindingMismatch;
        try values.append(a, entry);
    }
    return .{ .xml = try @import("xml_source_writer.zig").write(a, tree.source, changes.items, limit), .values = values };
}

const right_edge = 1;
const bottom_edge = 3;

/// The right edge of a merged cell comes from the last cell of its first row, and
/// the bottom edge from the first cell of its last row. Null keeps the first
/// cell's border: the outline already matches, or its values cannot be read.
pub fn outline(a: std.mem.Allocator, session: *const editor.Session, pending: Pending, section: usize, table: usize, rectangle: Rectangle) !?Outline {
    const tree = &session.sections[section].tree;
    const first = try find(a, tree, table, rectangle.top, rectangle.left) orelse return null;
    const end_of_row = try find(a, tree, table, rectangle.top, rectangle.right - 1) orelse return null;
    const end_of_column = try find(a, tree, table, rectangle.bottom - 1, rectangle.left) orelse return null;
    const base = try style(a, tree, pending, first) orelse return null;
    const parts = [_]struct { usize, Style }{
        .{ right_edge, try style(a, tree, pending, end_of_row) orelse return null },
        .{ bottom_edge, try style(a, tree, pending, end_of_column) orelse return null },
    };
    for (parts) |part| {
        if (part[1].source_id != base.source_id or !std.meta.eql(part[1].patch.border, base.patch.border)) break;
    } else return null;
    return resolve(a, session, base, &parts) catch |err| switch (err) {
        error.OutOfMemory => err,
        // Such a header also refuses a cell border edit. The merge does not need it.
        else => null,
    };
}

const Style = struct { source_id: u32, patch: p.Patch };
fn style(a: std.mem.Allocator, tree: *const Tree, pending: Pending, node: usize) !?Style {
    const id = try fields.optionalUnsigned(a, tree, node, "borderFillIDRef", 4096) orelse return null;
    for (pending.own) |entry| if (entry.cell_node == node) return .{ .source_id = id, .patch = cell.patch(entry) };
    return .{ .source_id = id, .patch = .{} };
}

fn resolve(a: std.mem.Allocator, session: *const editor.Session, base: Style, parts: []const struct { usize, Style }) !?Outline {
    const xml = @import("border_fill_xml_patch.zig");
    const profile = try cell.profile(session);
    var document = try @import("package.zig").inspectDocument(a, session.source, .{});
    defer document.deinit(a);
    var header = try document.readHeaderTree(a, .{});
    defer header.deinit(a);
    var patch: p.Patch = .{};
    var mask: [4]bool = @splat(false);
    for (parts) |part| {
        const edge = part[0];
        mask[edge] = true;
        var only: [4]bool = @splat(false);
        only[edge] = true;
        const observed = try xml.observeSelected(a, &header, try resource.sourceNode(a, &header, part[1].source_id), profile, only, false);
        var value: p.Edge = part[1].patch.border.edges[edge] orelse .{};
        inline for (.{ "style", "width_hundredth_mm", "color" }) |name| {
            if (@field(value, name) == null) @field(value, name) = @field(observed.edges[edge], name);
        }
        // An unknown line would leave a border that belongs to no cell.
        const line = value.style orelse return null;
        if (line != .NONE and (value.width_hundredth_mm == null or value.color == null)) return null;
        patch.border.edges[edge] = value;
    }
    const source = try xml.observeSelected(a, &header, try resource.sourceNode(a, &header, base.source_id), profile, mask, false);
    const next = p.canonical(source, p.merge(base.patch, patch));
    if (std.meta.eql(next.border, base.patch.border)) return null;
    if (p.has(next)) {
        const written = try resource.write(a, &header, base.source_id, next, session.options.max_xml_bytes, profile);
        a.free(written.bytes);
    }
    return .{ .source_id = base.source_id, .patch = next };
}

/// The cell whose own address is this row and column.
pub fn find(a: std.mem.Allocator, tree: *const Tree, table: usize, row: u32, column: u32) !?usize {
    for (tree.elements, 0..) |element, node| {
        if (!fields.childIs(tree, node, "tc")) continue;
        const parent = element.parent orelse continue;
        if (tree.elements[parent].parent != table) continue;
        var missing: usize = 0;
        var duplicate: usize = 0;
        const address = fields.uniqueChild(tree, node, "cellAddr", &missing, &duplicate) orelse continue;
        if (try fields.optionalUnsigned(a, tree, address, "rowAddr", 4096) == row and
            try fields.optionalUnsigned(a, tree, address, "colAddr", 4096) == column) return node;
    }
    return null;
}
