//! Actual header IDs, not counts or array indices. Caller owns the result.
const std = @import("std");
pub fn ids(session: *const @import("editor_session.zig").Session) ![]u32 {
    var inventory = try buildMembershipIndex(session);
    inventory.current.deinit(session.allocator);
    std.mem.sort(u32, inventory.ids, {}, std.sort.asc(u32));
    return inventory.ids;
}
pub const Index = struct {
    allocator: std.mem.Allocator,
    ids: []u32,
    current: std.AutoHashMapUnmanaged(u32, void),
    pub fn deinit(self: *Index) void {
        self.current.deinit(self.allocator);
        self.allocator.free(self.ids);
        self.* = undefined;
    }
};
/// Request-local membership in Native source IDs and current COW IDs. Preserve
/// the sorted ids() API, while a whole text batch needs no per-entry scan/sort.
pub fn buildMembershipIndex(session: *const @import("editor_session.zig").Session) !Index {
    const a = session.allocator;
    var preparation = try @import("header_read_context.zig").lease(session);
    defer preparation.deinit();
    const resources = try preparation.get().originalResources();
    const original = resources.table(.char_shape).ids.items;
    var output: std.ArrayList(u32) = .empty;
    errdefer output.deinit(a);
    var source_ids: std.AutoHashMapUnmanaged(u32, void) = .empty;
    defer source_ids.deinit(a);
    var current: std.AutoHashMapUnmanaged(u32, void) = .empty;
    errdefer current.deinit(a);
    for (original) |id| {
        try source_ids.put(a, id, {});
        try current.put(a, id, {});
    }
    try output.appendSlice(a, original);
    for (session.character_resources.entries.items) |entry| {
        if (!source_ids.contains(entry.source_id)) return error.InvalidCharacterShapeReference;
        if ((try current.getOrPut(a, entry.id)).found_existing) return error.DuplicateCharacterResourceId;
        try output.append(a, entry.id);
    }
    return .{ .allocator = a, .ids = try output.toOwnedSlice(a), .current = current };
}

test "document text HX character resource index preserves sorted API sparse IDs and source guards through OOM" {
    const a = std.testing.allocator;
    const bytes = try @import("../new_document/root.zig").hwpx(a);
    defer a.free(bytes);
    var session = try @import("editor_session.zig").open(a, bytes, .{});
    defer session.deinit();
    var original = try buildMembershipIndex(&session);
    defer original.deinit();
    try std.testing.expect(original.ids.len != 0);
    const source = original.ids[0];
    const first = std.math.maxInt(u32);
    const second = first - 1;
    try std.testing.expect(!original.current.contains(first) and !original.current.contains(second));
    try session.character_resources.entries.append(a, .{ .source_id = source, .id = first, .properties = .{ .bold = true } });
    try session.character_resources.entries.append(a, .{ .source_id = source, .id = second, .properties = .{ .italic = true } });
    const Check = struct {
        fn run(allocator: std.mem.Allocator, live: *const @import("editor_session.zig").Session) !void {
            var reader = live.*;
            reader.allocator = allocator;
            var inventory = try buildMembershipIndex(&reader);
            defer inventory.deinit();
            const sorted = try ids(&reader);
            defer allocator.free(sorted);
            try std.testing.expectEqual(sorted.len, inventory.ids.len);
            for (sorted, 0..) |id, ordinal| {
                try std.testing.expect(inventory.current.contains(id));
                if (ordinal != 0) try std.testing.expect(sorted[ordinal - 1] < id);
            }
            try std.testing.expect(inventory.current.contains(std.math.maxInt(u32)));
            try std.testing.expect(inventory.current.contains(std.math.maxInt(u32) - 1));
        }
    };
    try Check.run(a, &session);
    try @import("../testing/allocation_failures.zig").check(Check.run, .{@as(*const @import("editor_session.zig").Session, &session)});
    session.character_resources.entries.items[1].source_id = first;
    try std.testing.expectError(error.InvalidCharacterShapeReference, buildMembershipIndex(&session));
    session.character_resources.entries.items[1].source_id = source;
    session.character_resources.entries.items[1].id = source;
    try std.testing.expectError(error.DuplicateCharacterResourceId, buildMembershipIndex(&session));
}

/// Formatting-patch-only request index. Original inventory and current COW IDs
/// remain separate; no serialized header or model/source references are retained.
pub fn batchContains(session: *const @import("editor_session.zig").Session, id: u32) !bool {
    const context = session.formatting_batch.?;
    const a = session.allocator;
    errdefer context.invalidateSections();
    if (!context.ids_initialized) {
        const document = try context.originalDocument(a, session.source);
        const resources = try context.originalResources(a, document);
        for (resources.table(.char_shape).ids.items) |original| {
            try context.original_ids.put(a, original, {});
            try context.current_ids.put(a, original, {});
        }
        context.ids_initialized = true;
    }
    while (context.indexed_entries < session.character_resources.entries.items.len) {
        const index = context.indexed_entries;
        const entry = session.character_resources.entries.items[index];
        if (!context.original_ids.contains(entry.source_id)) return error.InvalidCharacterShapeReference;
        const slot = try context.current_ids.getOrPut(a, entry.id);
        if (slot.found_existing) return error.DuplicateCharacterResourceId;
        try context.intent_indices.put(a, entry.id, index);
        context.indexed_entries += 1;
    }
    return context.current_ids.contains(id);
}
pub fn batchShape(session: *const @import("editor_session.zig").Session, id: u32) !@import("character_shape_display.zig").Shape {
    const context = session.formatting_batch.?;
    const a = session.allocator;
    errdefer context.invalidateSections();
    if (!try batchContains(session, id)) return error.InvalidCharacterShapeReference;
    if (!context.shapes_initialized) {
        const document = try context.originalDocument(a, session.source);
        const resources = try context.originalResources(a, document);
        var tree = try document.readHeaderTree(a, .{});
        defer tree.deinit(a);
        const originals = try normalizeColors(session, try collect(a, &tree, resources.table(.char_shape).ids.items));
        defer a.free(originals);
        for (originals) |shape| {
            try context.original_shapes.put(a, shape.id.?, shape);
            try context.current_shapes.put(a, shape.id.?, shape);
        }
        context.shape_inventory_builds += 1;
        context.shapes_initialized = true;
    }
    while (context.projected_entries < session.character_resources.entries.items.len) {
        const entry = session.character_resources.entries.items[context.projected_entries];
        const source = context.original_shapes.get(entry.source_id) orelse return error.InvalidCharacterShapeReference;
        const shape = try @import("character_shape_intent.zig").project(source, entry.id, entry.properties);
        try context.current_shapes.put(a, entry.id, shape);
        context.projected_entries += 1;
    }
    return context.current_shapes.get(id) orelse error.InvalidCharacterShapeReference;
}

/// Temporary read-only resource projection, never an editable style cache.
pub fn displayShapes(session: *const @import("editor_session.zig").Session) ![]@import("character_shape_display.zig").Shape {
    if (try @import("header_read_context.zig").lookup(session)) |context| {
        if (context.shapes == null) context.shapes = try displayShapesCurrent(session);
        return session.allocator.dupe(@import("character_shape_display.zig").Shape, context.shapes.?);
    }
    return displayShapesCurrent(session);
}
fn displayShapesCurrent(session: *const @import("editor_session.zig").Session) ![]@import("character_shape_display.zig").Shape {
    if (session.paragraph_resources.entries.items.len != 0 or session.font_resources.entries.items.len != 0) return displayShapesSerialized(session);
    return displayShapesProjected(session);
}

/// 비교 oracle과 추가 문단/글꼴 리소스 검증 경로를 유지합니다.
pub fn displayShapesSerialized(session: *const @import("editor_session.zig").Session) ![]@import("character_shape_display.zig").Shape {
    const a = session.allocator;
    if (session.character_resources.entries.items.len != 0 or session.paragraph_resources.entries.items.len != 0 or session.font_resources.entries.items.len != 0) {
        const expected = try ids(session);
        defer a.free(expected);
        var preparation = try @import("header_read_context.zig").lease(session);
        defer preparation.deinit();
        const tree = try preparation.get().currentHeader(false);
        return normalizeColors(session, try collect(a, tree, expected));
    }
    var preparation = try @import("header_read_context.zig").lease(session);
    defer preparation.deinit();
    const resources = try preparation.get().originalResources();
    const tree = try preparation.get().originalHeader();
    const expected = resources.table(.char_shape).ids.items;
    return normalizeColors(session, try collect(a, tree, expected));
}
fn collect(a: std.mem.Allocator, tree: *const @import("xml_part_tree.zig").Tree, expected: []const u32) ![]@import("character_shape_display.zig").Shape {
    const Shape = @import("character_shape_display.zig").Shape;
    const output = try a.alloc(Shape, expected.len);
    errdefer a.free(output);
    var count: usize = 0;
    for (tree.elements, 0..) |_, index| {
        if (!@import("character_shape_owner.zig").contains(tree, index)) continue;
        if (count == output.len) return error.SourceBindingMismatch;
        output[count] = try @import("character_shape_display.zig").read(a, tree, index, 4096);
        if (output[count].id == null) return error.SourceBindingMismatch;
        count += 1;
    }
    if (count != expected.len) return error.SourceBindingMismatch;
    std.mem.sort(Shape, output, {}, struct {
        fn less(_: void, left: Shape, right: Shape) bool {
            return left.id.? < right.id.?;
        }
    }.less);
    for (output, expected) |shape, id| if (shape.id.? != id) return error.SourceBindingMismatch;
    return output;
}

/// 원본 조회와 현재 의도를 조합하는 비교 후보입니다. 반환 값은 호출자가 소유합니다.
pub fn displayShapesProjected(session: *const @import("editor_session.zig").Session) ![]@import("character_shape_display.zig").Shape {
    const a = session.allocator;
    const Shape = @import("character_shape_display.zig").Shape;
    var preparation = try @import("header_read_context.zig").lease(session);
    defer preparation.deinit();
    const resources = try preparation.get().originalResources();
    const tree = try preparation.get().originalHeader();
    const originals = try normalizeColors(session, try collect(a, tree, resources.table(.char_shape).ids.items));
    defer a.free(originals);
    const output = try a.alloc(Shape, try std.math.add(usize, originals.len, session.character_resources.entries.items.len));
    errdefer a.free(output);
    @memcpy(output[0..originals.len], originals);
    for (session.character_resources.entries.items, output[originals.len..]) |entry, *shape| {
        const source = for (originals) |original| {
            if (original.id == entry.source_id) break original;
        } else return error.InvalidCharacterShapeReference;
        shape.* = try @import("character_shape_intent.zig").project(source, entry.id, entry.properties);
    }
    std.mem.sort(Shape, output, {}, struct {
        fn less(_: void, left: Shape, right: Shape) bool {
            return left.id.? < right.id.?;
        }
    }.less);
    for (output, 0..) |shape, index| if (index != 0 and output[index - 1].id == shape.id) return error.DuplicateCharacterResourceId;
    return output;
}

// Session-level DTOs are canonical RGB; original header/XML readers stay raw.
fn normalizeColors(session: *const @import("editor_session.zig").Session, shapes: []@import("character_shape_display.zig").Shape) ![]@import("character_shape_display.zig").Shape {
    errdefer session.allocator.free(shapes);
    const policy = @import("source_color_profile.zig");
    if (for (shapes) |shape| {
        if (shape.text_color != null or shape.shadow.color != null or (if (shape.shade) |shade| shade == .color else false)) break false;
    } else true) return shapes;
    const selected_profile = try @import("document_provenance.zig").profile(session);
    for (shapes) |*shape| {
        if (shape.text_color) |*color| color.* = try policy.decodeNumber(selected_profile, .character_text_color, color.*);
        if (shape.shadow.color) |*color| color.* = try policy.decodeNumber(selected_profile, .character_decoration_color, color.*);
        if (shape.shade) |*shade| switch (shade.*) {
            .color => |*color| color.* = try policy.decodeNumber(selected_profile, .character_decoration_color, color.*),
            else => {},
        };
    }
    return shapes;
}

test "HWPX projected shapes match serialized current header through mixed edits" {
    const a = std.testing.allocator;
    for ([_][]const u8{ "charshape", "parashape", "linespacing", "facename", "underline-styles" }) |name| {
        const path = try std.fmt.allocPrint(a, "legacy/rust/crates/hwp-core/tests/fixtures/{s}.hwpx", .{name});
        defer a.free(path);
        const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(4_000_000));
        defer a.free(input);
        var session = try @import("editor_session.zig").open(a, input, .{});
        defer session.deinit();
        const Patch = @import("../model/document.zig").CharacterPropertyPatch;
        for ([_]Patch{
            .{ .size = 1700, .bold = true, .italic = false, .strike_enabled = true, .text_color = 0, .font_ids = .{ 0, null, null, null, null, null, null } },
            .{ .size = 0, .bold = false, .italic = true, .strike_enabled = false, .text_color = 0x123456, .underline_kind = .bottom },
        }) |patch| {
            _ = try session.setCharacterProperties(0, 2, 0, 1, patch);
            const serialized = try displayShapesSerialized(&session);
            defer a.free(serialized);
            const projected = try displayShapesProjected(&session);
            defer a.free(projected);
            try std.testing.expectEqualDeep(serialized, projected);
        }
        const saved = try session.save();
        defer a.free(saved);
        var reopened = try @import("editor_session.zig").open(a, saved, .{});
        defer reopened.deinit();
        const expected = try displayShapesSerialized(&session);
        defer a.free(expected);
        const actual = try displayShapesProjected(&reopened);
        defer a.free(actual);
        try std.testing.expectEqualDeep(expected, actual);
        const source_id = session.character_resources.entries.items[0].source_id;
        session.character_resources.entries.items[0].id = source_id;
        try std.testing.expectError(error.DuplicateCharacterResourceId, displayShapesProjected(&session));
        session.character_resources.entries.items[0].source_id = std.math.maxInt(u32);
        try std.testing.expectError(error.InvalidCharacterShapeReference, displayShapesProjected(&session));
    }
}

test "HWPX projected shapes small allocation failures keep source and resource intents" {
    const a = std.testing.allocator;
    const fixture = @import("test_package_fixture.zig");
    const input = try fixture.storedZip(a, &.{
        .{ .name = "mimetype", .data = @import("package.zig").mime },
        .{ .name = "META-INF/container.xml", .data = fixture.package_container },
        .{ .name = "Contents/content.hpf", .data = "<o:package xmlns:o='http://www.idpf.org/2007/opf/'><o:manifest><o:item id='h' href='Contents/header.xml' media-type='application/xml'/><o:item id='s' href='Contents/section0.xml' media-type='application/xml'/></o:manifest><o:spine><o:itemref idref='h'/><o:itemref idref='s'/></o:spine></o:package>" },
        .{ .name = "Contents/header.xml", .data = "<h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head' secCnt='1'><h:refList><h:charProperties itemCnt='1'><h:charPr id='7' height='1000'><h:bold/></h:charPr></h:charProperties></h:refList></h:head>" },
        .{ .name = "Contents/section0.xml", .data = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph'><p:p><p:run charPrIDRef='7'><p:t>A</p:t></p:run></p:p></s:sec>" },
    });
    defer a.free(input);
    var session = try @import("editor_session.zig").open(a, input, .{});
    defer session.deinit();
    const id = try session.character_resources.add(a, &.{7}, 7, .{ .size = 0, .bold = false, .text_color = 0 });
    const before = session.character_resources.entries.items[0];
    try std.testing.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator, original: *const @import("editor_session.zig").Session, generated: u32) !void {
            var borrowed = original.*;
            borrowed.allocator = allocator;
            const output = try displayShapesProjected(&borrowed);
            defer allocator.free(output);
            try std.testing.expectEqual(@as(usize, 2), output.len);
            const shape = for (output) |item| {
                if (item.id == generated) break item;
            } else return error.MissingProjectedResource;
            try std.testing.expectEqual(@as(?i32, 0), shape.height);
            try std.testing.expect(!shape.bold);
            try std.testing.expectEqual(@as(?u32, 0), shape.text_color);
        }
    }.run, .{ &session, id });
    try std.testing.expectEqualDeep(before, session.character_resources.entries.items[0]);
    try std.testing.expectEqualSlices(u8, input, session.source);
}
