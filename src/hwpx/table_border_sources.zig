//! 원본 셀/목록 ID와 테두리 리소스를 연결합니다. 표시 기본값은 만들지 않습니다.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const fields = @import("table_xml_fields.zig");
const borders = @import("border_fill_source.zig");
pub const Cell = struct { table_node: usize, cell_node: usize, list_node: usize, border_fill_id: ?u32, style_index: ?usize };
/// A block of cells that has a style of its own (`cellzone`), as if it were one cell.
pub const Zone = struct { table_node: usize, zone_node: usize, start_row: u32, start_column: u32, end_row: u32, end_column: u32, border_fill_id: u32, style_index: usize };
pub const Report = struct {
    cells: []Cell,
    styles: []borders.Source,
    zones: []Zone = &.{},
    pub fn deinit(self: *Report, a: std.mem.Allocator) void {
        a.free(self.zones);
        for (self.styles) |*style| style.deinit();
        a.free(self.styles);
        a.free(self.cells);
        self.* = undefined;
    }
};
pub fn readTrees(a: std.mem.Allocator, section: *const Tree, header: *const Tree) !Report {
    var cells: std.ArrayList(Cell) = .empty;
    defer cells.deinit(a);
    var styles: std.ArrayList(borders.Source) = .empty;
    errdefer {
        for (styles.items) |*style| style.deinit();
        styles.deinit(a);
    }
    var indices: std.AutoHashMap(u32, usize) = .init(a);
    defer indices.deinit();
    // Prepare only when an actual cell first requests a style. No-ID cells
    // must not expose invalid header/container/ID errors or allocate an index.
    var source_index: ?borders.Index = null;
    defer if (source_index) |*index| index.deinit();
    for (section.elements, 0..) |element, node| {
        if (!fields.childIs(section, node, "tc")) continue;
        const row = element.parent orelse return error.InvalidTableBorderCell;
        if (!fields.childIs(section, row, "tr")) return error.InvalidTableBorderCell;
        const table = section.elements[row].parent orelse return error.InvalidTableBorderCell;
        if (!fields.childIs(section, table, "tbl")) return error.InvalidTableBorderCell;
        var missing: usize = 0;
        var duplicate: usize = 0;
        const list = fields.uniqueChild(section, node, "subList", &missing, &duplicate) orelse return error.InvalidTableBorderCell;
        const id = try fields.optionalUnsigned(a, section, node, "borderFillIDRef", 4096);
        var index: ?usize = null;
        if (id) |key| {
            if (indices.get(key)) |known| index = known else {
                if (styles.items.len >= 4096) return error.LimitExceeded;
                if (source_index == null) source_index = borders.Index.init(a, header);
                var style = try borders.readWithIndex(a, header, key, &source_index.?);
                errdefer style.deinit();
                const next = styles.items.len;
                try indices.put(key, next);
                try styles.append(a, style);
                index = next;
            }
        }
        if (cells.items.len >= 100000) return error.LimitExceeded;
        try cells.append(a, .{ .table_node = table, .cell_node = node, .list_node = list, .border_fill_id = id, .style_index = index });
    }
    try tableFills(a, section, header, &styles, &indices, &source_index);
    const zones = try cellZones(a, section, header, &styles, &indices, &source_index);
    errdefer a.free(zones);
    const owned = try cells.toOwnedSlice(a);
    errdefer a.free(owned);
    return .{ .cells = owned, .styles = try styles.toOwnedSlice(a), .zones = zones };
}
/// The zones whose place and style can be read. Another one leaves the cells as they are.
fn cellZones(a: std.mem.Allocator, section: *const Tree, header: *const Tree, styles: *std.ArrayList(borders.Source), indices: *std.AutoHashMap(u32, usize), source_index: *?borders.Index) ![]Zone {
    var zones: std.ArrayList(Zone) = .empty;
    errdefer zones.deinit(a);
    for (section.elements, 0..) |element, node| {
        if (!fields.childIs(section, node, "cellzone")) continue;
        const list = element.parent orelse continue;
        const table = section.elements[list].parent orelse continue;
        if (!fields.childIs(section, list, "cellzoneList") or !fields.childIs(section, table, "tbl") or zones.items.len >= 4096) continue;
        var values: [5]u32 = undefined;
        const complete = for ([_][]const u8{ "startRowAddr", "startColAddr", "endRowAddr", "endColAddr", "borderFillIDRef" }, &values) |name, *value| {
            value.* = (fields.optionalUnsigned(a, section, node, name, 4096) catch |err| switch (err) {
                error.OutOfMemory => return err,
                else => break false,
            }) orelse break false;
        } else true;
        if (!complete or values[2] < values[0] or values[3] < values[1] or values[4] == 0) continue;
        const index = indices.get(values[4]) orelse added: {
            if (styles.items.len >= 4096) continue;
            if (source_index.* == null) source_index.* = borders.Index.init(a, header);
            var style = borders.readWithIndex(a, header, values[4], &source_index.*.?) catch |err| switch (err) {
                error.OutOfMemory => return err,
                else => continue,
            };
            errdefer style.deinit();
            try indices.put(values[4], styles.items.len);
            try styles.append(a, style);
            break :added styles.items.len - 1;
        };
        try zones.append(a, .{ .table_node = table, .zone_node = node, .start_row = values[0], .start_column = values[1], .end_row = values[2], .end_column = values[3], .border_fill_id = values[4], .style_index = index });
    }
    return zones.toOwnedSlice(a);
}
/// A table can have a fill of its own, which shows where its cells have none. Its style joins those
/// of the cells. One that cannot be read leaves the cells as they are.
fn tableFills(a: std.mem.Allocator, section: *const Tree, header: *const Tree, styles: *std.ArrayList(borders.Source), indices: *std.AutoHashMap(u32, usize), source_index: *?borders.Index) !void {
    for (section.elements, 0..) |_, node| {
        if (!fields.childIs(section, node, "tbl")) continue;
        const id = (fields.optionalUnsigned(a, section, node, "borderFillIDRef", 4096) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => continue,
        }) orelse continue;
        if (id == 0 or indices.contains(id) or styles.items.len >= 4096) continue;
        if (source_index.* == null) source_index.* = borders.Index.init(a, header);
        var style = borders.readWithIndex(a, header, id, &source_index.*.?) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => continue,
        };
        if (style.fill_node == null) {
            style.deinit();
            continue;
        }
        errdefer style.deinit();
        try indices.put(id, styles.items.len);
        try styles.append(a, style);
    }
}
pub fn read(a: std.mem.Allocator, session: *const @import("editor_session.zig").Session, section: usize) !Report {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    if (session.cell_backgrounds.items.len != 0) return @import("table_cell_background_save.zig").borderSources(a, session, section);
    // No cell resource intents: the immutable header supplies the original values.
    // Reuse only a live, exact-owner context with the same allocator. A stale
    // context must not precede the original package/header/cell errors; the
    // existing provenance query checks it after readTrees, as before.
    if (@import("header_read_context.zig").lookup(session) catch null) |context| {
        if (a.vtable == context.allocator.vtable and a.ptr == context.allocator.ptr) {
            return readHeader(a, session, section, try context.originalHeader());
        }
    }
    var document = try @import("package.zig").inspectDocument(a, session.source, .{});
    defer document.deinit(a);
    var header = try document.readHeaderTree(a, .{});
    defer header.deinit(a);
    return readHeader(a, session, section, &header);
}
fn readHeader(a: std.mem.Allocator, session: *const @import("editor_session.zig").Session, section: usize, header: *const Tree) !Report {
    var result = try readTrees(a, &session.sections[section].tree, header);
    errdefer result.deinit(a);
    const selected_profile = try @import("document_provenance.zig").profile(session);
    try @import("source_color_projection.zig").enrichReport(&result, selected_profile);
    return result;
}
