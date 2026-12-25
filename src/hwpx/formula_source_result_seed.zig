//! Restore preserved source displays into a candidate, never into a read query.
//! A body/cache mismatch is source provenance, not inferred user intent/dirty.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const Sites = @import("text_sites.zig").Sites;
const Values = @import("formula_result_override_values.zig").Values;

/// Results of the source that read differently from the stored calculation result. Somebody wrote
/// over them. The entries name their begin elements in the source tree.
const Shown = struct {
    values: Values = .{},
    stored: std.ArrayList([]u8) = .empty,
    fn deinit(self: *Shown, a: std.mem.Allocator) void {
        self.values.deinit(a);
        for (self.stored.items) |text| a.free(text);
        self.stored.deinit(a);
    }
};

/// Structure edits write the section first, with every result calculated again. A result that was
/// written over stays as long as the calculation still gives the value stored with it.
pub fn forStructure(a: std.mem.Allocator, trees: []const Tree, section: usize, written: []const u8, definitions: ?*const @import("formula_definition_values.zig").Values, existing: *const Values, options: @import("text_sites.zig").Options, limit: usize) !Values {
    if (section >= trees.len) return error.InvalidSectionIndex;
    var candidate = try existing.clone(a);
    errdefer candidate.deinit(a);
    if (!try @import("formula_source_query.zig").hasFormula(a, &trees[section])) return candidate;
    var shown = try inspect(a, trees, section, definitions, existing, options);
    defer shown.deinit(a);
    if (shown.values.entries.items.len == 0) return candidate;
    var tree = try @import("xml_part_tree.zig").parse(a, written, .section, section, trees[section].item_index, .{ .max_xml_bytes = limit });
    defer tree.deinit(a);
    const views = try a.dupe(Tree, trees);
    defer a.free(views);
    views[section] = tree;
    var parameters = try @import("parameter_lists.zig").inspect(a, views, .{});
    defer parameters.deinit();
    for (shown.values.entries.items, shown.stored.items) |entry, stored| {
        const node = @import("formula_definition_rebind.zig").findNode(a, &trees[section], &tree, entry.begin_element) catch |err| switch (err) {
            // The field went away with its paragraph, or cannot be told from its copy.
            error.MissingFormulaIdentity, error.DuplicateFormulaIdentity => continue,
            else => return err,
        };
        const view = (try @import("formula_parameters.zig").read(&parameters, section, node)) orelse continue;
        if (!std.mem.eql(u8, view.last_result orelse continue, stored)) continue;
        _ = try candidate.set(a, &trees[section], entry.begin_element, entry.display);
        candidate.entries.items[candidate.entries.items.len - 1].origin = .source_display;
    }
    return candidate;
}

pub fn prepare(a: std.mem.Allocator, trees: []const Tree, section: usize, current: *const Sites, definitions: ?*const @import("formula_definition_values.zig").Values, existing: *const Values, options: @import("text_sites.zig").Options) !Values {
    if (section >= trees.len) return error.InvalidSectionIndex;
    const tree = &trees[section];
    var candidate = try existing.clone(a);
    errdefer candidate.deinit(a);
    var shown = try inspect(a, trees, section, definitions, existing, options);
    defer shown.deinit(a);
    const seeded = &shown.values;
    // Earlier edits of this reopened source must suppress reseeding their
    // old display. This uses the same observer/invalidation transaction.
    if (seeded.entries.items.len == 0) return candidate;
    var original = try @import("text_sites.zig").collect(a, tree, options);
    defer original.deinit(a);
    var filtered = try @import("formula_result_override_invalidation.zig").prepare(a, trees, section, &original, current, definitions, seeded);
    defer filtered.deinit(a);
    const limit = (@import("formula_section_prepare.zig").Options{}).max_fields;
    if (candidate.entries.items.len > limit or filtered.entries.items.len > limit - candidate.entries.items.len) return error.LimitExceeded;
    try candidate.entries.ensureUnusedCapacity(a, filtered.entries.items.len);
    for (filtered.entries.items) |entry| candidate.entries.appendAssumeCapacity(entry);
    filtered.entries.items.len = 0;
    return candidate;
}

fn inspect(a: std.mem.Allocator, trees: []const Tree, section: usize, definitions: ?*const @import("formula_definition_values.zig").Values, existing: *const Values, options: @import("text_sites.zig").Options) !Shown {
    const tree = &trees[section];
    var original = try @import("text_sites.zig").collect(a, tree, options);
    defer original.deinit(a);
    var shown: Shown = .{};
    errdefer shown.deinit(a);
    var markers = try @import("field_markers.zig").inspect(a, trees, .{});
    defer markers.deinit();
    const ranges = try @import("field_text_ranges.zig").build(a, trees, &markers);
    defer a.free(ranges);
    var parameters = try @import("parameter_lists.zig").inspect(a, trees, .{});
    defer parameters.deinit();
    const frames = try @import("xml_tree_selection.zig").build(a, tree, options.branch_policy, options.max_attribute_bytes);
    defer a.free(frames);
    for (ranges) |range| {
        if (range.section != section) continue;
        const begin = markers.markers[range.begin_marker];
        const end = markers.markers[range.end_marker];
        if (!frames[begin.element_index].active or !frames[end.element_index].active) continue;
        if (!std.mem.eql(u8, begin.begin.?.type_raw orelse continue, "FORMULA")) continue;
        if (existing.origin(begin.element_index) != null) continue;
        if (definitions) |values| if (values.get(begin.element_index) != null) continue;
        const view = (try @import("formula_parameters.zig").read(&parameters, section, begin.element_index)) orelse return error.MissingFormulaParameters;
        const cached = view.last_result orelse continue;
        const display = try @import("formula_source_display.zig").read(a, tree, &original, range);
        defer a.free(display);
        if (std.mem.eql(u8, display, cached)) continue;
        var validated = try @import("formula_result_sites.zig").prepare(a, tree, &original, range, display);
        defer validated.deinit(a);
        const stored = try a.dupe(u8, cached);
        errdefer a.free(stored);
        try shown.stored.ensureUnusedCapacity(a, 1);
        _ = try shown.values.set(a, tree, begin.element_index, display);
        shown.values.entries.items[shown.values.entries.items.len - 1].origin = .source_display;
        shown.stored.appendAssumeCapacity(stored);
    }
    return shown;
}

test "HWPX source result seed owns provenance and never mutates live state under OOM" {
    const a = std.testing.allocator;
    const fixture = @import("test_formula_fixture.zig").section;
    const marker = std.mem.lastIndexOf(u8, fixture, "<p:t>2</p:t>").?;
    const xml = try std.mem.concat(a, u8, &.{ fixture[0..marker], "<p:t>수동</p:t>", fixture[marker + "<p:t>2</p:t>".len ..] });
    defer a.free(xml);
    const input = try @import("test_formula_fixture.zig").zipWithSection(a, xml);
    defer a.free(input);
    var session = try @import("editor_session.zig").open(a, input, .{});
    defer session.deinit();
    const section = &session.sections[0];
    const begin = for (section.tree.elements, 0..) |element, index| {
        if (element.is(@import("document_xml.zig").paragraph_uri, "fieldBegin")) break index;
    } else return error.TestExpectedEqual;
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(allocator: std.mem.Allocator, source: *const @import("editor_session.zig").Session, node: usize) !void {
            const value = &source.sections[0];
            defer std.testing.expectEqual(@as(usize, 0), value.formula_result_overrides.entries.items.len) catch @panic("source seeded in place");
            var seeded = try prepare(allocator, &.{value.tree}, 0, &value.sites, &value.formula_definitions, &value.formula_result_overrides, @import("editor_session.zig").siteOptions(source.options));
            defer seeded.deinit(allocator);
            try std.testing.expectEqualStrings("수동", seeded.get(node).?);
            try std.testing.expectEqual(@import("formula_result_override_values.zig").Origin.source_display, seeded.origin(node).?);
        }
    }.run, .{ &session, begin });
}

test "HWPX source result seed definition reset is atomic under OOM" {
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(a: std.mem.Allocator) !void {
            const fixture = @import("test_formula_fixture.zig").section;
            const marker = std.mem.lastIndexOf(u8, fixture, "<p:t>2</p:t>").?;
            const xml = try std.mem.concat(a, u8, &.{ fixture[0..marker], "<p:t>수동</p:t>", fixture[marker + "<p:t>2</p:t>".len ..] });
            defer a.free(xml);
            const input = try @import("test_formula_fixture.zig").zipWithSection(a, xml);
            defer a.free(input);
            var session = try @import("editor_session.zig").open(a, input, .{});
            defer session.deinit();
            const section = &session.sections[0];
            const begin = for (section.tree.elements, 0..) |element, index| {
                if (element.is(@import("document_xml.zig").paragraph_uri, "fieldBegin")) break index;
            } else return error.TestExpectedEqual;
            const changed = session.setFormulaDefinition(0, begin, "=SUM(A1:A1)") catch |err| {
                try std.testing.expectEqual(@as(usize, 0), section.formula_result_overrides.entries.items.len);
                try std.testing.expect(section.formula_definitions.get(begin) == null);
                try std.testing.expectEqualSlices(u8, input, session.source);
                return err;
            };
            try std.testing.expect(changed);
            try std.testing.expectEqual(@import("formula_result_override_values.zig").Origin.automatic, section.formula_result_overrides.origin(begin).?);
            try std.testing.expect(section.formula_result_overrides.get(begin) == null);
        }
    }.run, .{});
}

const Edit = enum { type, split, type_then_split, split_then_type, split_and_join };

/// The cell shows 100 where the calculation stored 2. The paragraph in front takes the edit.
fn aroundShownResult(a: std.mem.Allocator, edit: Edit, input_changes: bool) !void {
    const editor = @import("editor_session.zig");
    const owner = std.testing.allocator;
    const fixture = @import("test_formula_fixture.zig");
    const at = std.mem.lastIndexOf(u8, fixture.section, "<p:t>2</p:t>").?;
    const table = std.mem.indexOf(u8, fixture.section, "<p:tbl").?;
    const xml = try std.mem.concat(owner, u8, &.{ fixture.section[0..table], "<p:p id='7' paraPrIDRef='0' styleIDRef='0'><p:run charPrIDRef='0'><p:t>앞글</p:t></p:run></p:p>", fixture.section[table..at], "<p:t>100</p:t>", fixture.section[at + "<p:t>2</p:t>".len ..] });
    defer owner.free(xml);
    const input = try fixture.zipWithSection(owner, xml);
    defer owner.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    if (input_changes) _ = try session.splice(0, 2, 0, 1, "5");
    if (edit == .type or edit == .type_then_split) _ = try session.splice(0, 1, 0, 0, "새 ");
    if (edit != .type) _ = try session.splitParagraph(0, 1, 1, 0);
    if (edit == .split_then_type) _ = try session.splice(0, 2, 0, 0, "새 ");
    if (edit == .split_and_join) _ = try session.mergeParagraph(0, 1);
    const saved = try session.save();
    defer a.free(saved);
    var reopened = try editor.open(a, saved, .{});
    defer reopened.deinit();
    const source = reopened.sections[0].tree.source;
    try std.testing.expectEqual(!input_changes, std.mem.indexOf(u8, source, "<p:t>100</p:t>") != null);
    try std.testing.expect(std.mem.indexOf(u8, source, if (input_changes) "name='LastResult'>5<" else "name='LastResult'>2<") != null);
}

test "HWPX a formula result somebody wrote over stays through edits elsewhere until its input changes" {
    for (std.enums.values(Edit)) |edit| for ([_]bool{ false, true }) |input_changes| {
        errdefer std.debug.print("{t} input changes: {}\n", .{ edit, input_changes });
        try aroundShownResult(std.testing.allocator, edit, input_changes);
    };
}

test "HWPX keeping a written formula result releases everything on every allocation failure" {
    try @import("../testing/allocation_failures.zig").check(aroundShownResult, .{ Edit.split, false });
}
