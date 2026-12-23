const std = @import("std");
const a = std.testing.allocator;
const editor = @import("editor_session.zig");
const histories = @import("editor_history.zig");
const patch = @import("../model/border_fill_patch.zig");
const resource = @import("border_fill_resource_patch.zig");
const header_tree = @import("header_tree.zig");
const xml = @import("border_fill_xml_patch.zig");
const Request = @import("../model/created_cell_properties_values.zig").Request;
const limit = 1024 * 1024;
const profile: @import("source_color_profile.zig").Profile = .{ .id = "test-rgb", .encoding = .rgb24, .verified = true };
const cross: patch.DiagonalPatch = .{ .directions = .cross, .stroke = .{ .style = .SOLID, .width_hundredth_mm = 20, .color = 0x123456 } };

fn command(request: *const Request) histories.Command {
    return .{ .kind = .created_cell_properties, .section = 0, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .created_cell_properties = request };
}

fn expectSaved(session: *editor.Session, bytes: []const u8) !void {
    const saved = try session.save();
    defer a.free(saved);
    try std.testing.expectEqualSlices(u8, bytes, saved);
}

fn expectDiagonalOnlyOn(bytes: []const u8, expected: ?u32) !void {
    var document = try @import("package.zig").inspectDocument(a, bytes, .{});
    defer document.deinit(a);
    var header = try document.readHeaderTree(a, .{});
    defer header.deinit(a);
    var resources = try resource.resourceIndex(a, &header);
    defer resources.deinit();
    var source = resources.nodes.iterator();
    while (source.next()) |entry| {
        const id = entry.key_ptr.*;
        const node = entry.value_ptr.*;
        const selected = expected == id;
        for ([_][]const u8{ "slash", "backSlash", "diagonal" }) |name| {
            const leaf = try xml.direct(&header, node, @import("document_xml.zig").head_uri, name);
            try std.testing.expectEqual(selected, leaf != null);
        }
    }
}

fn exerciseGeneratedBlank(default_grid: bool) !void {
    const source = try @import("../new_document/root.zig").hwpx(a);
    defer a.free(source);
    var session = try editor.open(a, source, .{});
    defer session.deinit();
    var table = try @import("created_table_prepare.zig").prepare(&session, 0, 1, 0, 2, 2, 8000, 1000, .{ .paragraph = 0, .character = 0, .style = 0, .border_fill = 1 });
    defer table.deinit(a);
    table.default_grid = default_grid;
    try std.testing.expect(try @import("created_table_session.zig").stage(&session, 0, 1, 0, &table));
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    const unstyled = try session.save();
    defer a.free(unstyled);
    try expectDiagonalOnlyOn(unstyled, null);
    const plain_frame = try table.cell(0, 1);
    const plain: Request = .{
        .address = .{ .section = 0, .identity = table.identity, .row = 0, .column = 1 },
        .expected = .{ .width = plain_frame.width, .height = plain_frame.height },
        .expected_ticket = try session.createdCellPropertiesTicket(),
        .appearance = .{ .background = .{ .solid = .{ .color = 0xddeeff } } },
    };
    try std.testing.expect(try history.apply(&session, command(&plain)));
    const base = try session.save();
    defer a.free(base);
    try expectDiagonalOnlyOn(base, null);
    const frame = try table.cell(0, 0);
    var request: Request = .{
        .address = .{ .section = 0, .identity = table.identity, .row = 0, .column = 0 },
        .expected = .{ .width = frame.width, .height = frame.height },
        .expected_ticket = try session.createdCellPropertiesTicket(),
        .appearance = .{ .diagonal = .{ .directions = .none } },
    };
    const start = history.revision();
    try std.testing.expect(!try history.apply(&session, command(&request)));
    try std.testing.expectEqual(start, history.revision());
    try expectSaved(&session, base);
    request.expected_ticket = try session.createdCellPropertiesTicket();
    request.appearance.diagonal = cross;
    try std.testing.expect(try history.apply(&session, command(&request)));
    const styled = try session.save();
    defer a.free(styled);
    try std.testing.expectEqual(start + 1, history.revision());
    try std.testing.expectError(error.StaleMutationEpoch, history.apply(&session, command(&request)));
    try expectSaved(&session, styled);

    const styles = try session.createdCellPropertyStyles(a);
    defer {
        for (styles) |row| a.free(row.identity);
        a.free(styles);
    }
    try std.testing.expectEqual(@as(usize, 4), styles.len);
    try std.testing.expectEqual(patch.DiagonalDirections.cross, styles[0].value.diagonal.directions.?);
    try std.testing.expectEqual(@as(?u32, 0x123456), styles[0].value.diagonal.stroke.color);
    try std.testing.expectEqual(@as(?u16, 20), styles[0].value.diagonal.stroke.width_hundredth_mm);
    try expectDiagonalOnlyOn(styled, styles[0].resource_id);
    try std.testing.expectEqual(@as(u32, 0xddeeff), styles[1].value.background.?.solid.color);
    for (styles[1..]) |row| {
        try std.testing.expect(row.resource_id != styles[0].resource_id);
        if (row.column == 1 and row.row == 0) continue;
        try std.testing.expectEqual(patch.DiagonalDirections.none, row.value.diagonal.directions.?);
        try std.testing.expectEqual(styles[2].resource_id, row.resource_id);
        try std.testing.expect(row.resource_id != styles[1].resource_id);
    }

    var reopened = try editor.open(a, styled, .{});
    defer reopened.deinit();
    try std.testing.expectEqual(@as(usize, 0), reopened.sections[0].created_tables.entries.items.len);
    const bindings = try @import("table_display_bindings.zig").read(a, &reopened, 0);
    defer a.free(bindings);
    try std.testing.expectEqual(@as(usize, 4), bindings.len);
    for (bindings, styles) |binding, projected| {
        const tree = &reopened.sections[0].tree;
        const ref = (try tree.attributeValue(a, binding.owner.cell_node, "", "borderFillIDRef")).?;
        try std.testing.expectEqual(projected.resource_id, try @import("table_xml_fields.zig").unsigned(a, ref, 64));
    }
    var document = try @import("package.zig").inspectDocument(a, styled, .{});
    defer document.deinit(a);
    var header = try document.readHeaderTree(a, .{});
    defer header.deinit(a);
    var source_document = try @import("package.zig").inspectDocument(a, source, .{});
    defer source_document.deinit(a);
    var source_header = try source_document.readHeaderTree(a, .{});
    defer source_header.deinit(a);
    try std.testing.expectEqualStrings(
        source_header.sourceOf(try resource.sourceNode(a, &source_header, 1)),
        header.sourceOf(try resource.sourceNode(a, &header, 1)),
    );
    const physical = try xml.observeSelectedWithDiagonal(a, &header, try resource.sourceNode(a, &header, styles[0].resource_id), profile, @splat(true), false, cross);
    try std.testing.expectEqualDeep(styles[0].value.diagonal, physical.diagonal);

    try std.testing.expect(try history.undo(&session));
    try expectSaved(&session, base);
    try std.testing.expect(try history.redo(&session));
    try expectSaved(&session, styled);
}

test "generated HWPX blank receives explicit directions only in saved private resources" {
    try exerciseGeneratedBlank(false);
    try exerciseGeneratedBlank(true);
}

test "a border definition without direction elements receives them in schema order" {
    const source = try @import("../new_document/root.zig").hwpx(a);
    defer a.free(source);
    var document = try @import("package.zig").inspectDocument(a, source, .{});
    defer document.deinit(a);
    var header = try document.readHeaderTree(a, .{});
    defer header.deinit(a);
    const node = try resource.sourceNode(a, &header, 1);
    try std.testing.expectEqual(patch.DiagonalDirections.none, (try xml.observeSelectedWithDiagonal(a, &header, node, profile, @splat(true), true, cross)).diagonal.directions.?);
    const blank: resource.PatchRequest = .{ .source_id = 1, .patch = .{ .background = .{ .solid = .{ .color = 0xddeeff } }, .border = .{ .edges = .{ .{ .width_hundredth_mm = 10 }, .{ .width_hundredth_mm = 12 }, .{ .width_hundredth_mm = 70 }, .{ .width_hundredth_mm = 100 } } } } };
    var stats: resource.SolidBatchStats = .{};
    const colored = try resource.writePatchBatch(a, &header, &.{blank}, limit, profile, &stats);
    defer a.free(colored.bytes);
    defer a.free(colored.ids);
    try std.testing.expectEqualSlices(u32, &.{2}, colored.ids);
    var before = try header_tree.parse(a, colored.bytes, 0, .{});
    defer before.deinit(a);
    const at = before.elements[try resource.sourceNode(a, &before, 2)].start_tag.end;
    const partial_bytes = try @import("xml_source_writer.zig").write(a, before.source, &.{.{
        .start = at,
        .end = at,
        .text = "",
        .serialized_xml = "<hh:slash type=\"NONE\" Crooked=\"0\" isCounter=\"0\"/>",
    }}, limit);
    defer a.free(partial_bytes);
    // Without both directions, and with the first one only.
    for ([_][]const u8{ colored.bytes, partial_bytes }) |bytes| {
        var tree = try header_tree.parse(a, bytes, 0, .{});
        defer tree.deinit(a);
        const lined = try resource.writePatchBatch(a, &tree, &.{.{ .source_id = 2, .patch = .{ .diagonal = cross } }}, limit, profile, &stats);
        defer a.free(lined.bytes);
        defer a.free(lined.ids);
        try std.testing.expectEqualSlices(u32, &.{3}, lined.ids);
        var after = try header_tree.parse(a, lined.bytes, 0, .{});
        defer after.deinit(a);
        const added = try resource.sourceNode(a, &after, 3);
        try std.testing.expectEqual(patch.DiagonalDirections.cross, (try xml.observeSelectedWithDiagonal(a, &after, added, profile, @splat(true), true, cross)).diagonal.directions.?);
        var child = after.elements[added].first_child;
        for ([_][]const u8{ "slash", "backSlash", "leftBorder", "rightBorder", "topBorder", "bottomBorder", "diagonal" }, [_]?[]const u8{ null, null, "0.1 mm", "0.12 mm", "0.7 mm", "1.0 mm", "0.2 mm" }) |name, width| {
            try std.testing.expect(after.elements[child.?].is(@import("document_xml.zig").head_uri, name));
            if (width) |expected| {
                const text = try (try after.attributeValue(a, child.?, "", "width")).?.toUtf8(a, 64);
                defer a.free(text);
                try std.testing.expectEqualStrings(expected, text);
            }
            child = after.elements[child.?].next_sibling;
        }
        try std.testing.expect(after.elements[child.?].is("http://www.hancom.co.kr/hwpml/2011/core", "fillBrush"));
        try std.testing.expect(after.elements[child.?].next_sibling == null);
    }
}
