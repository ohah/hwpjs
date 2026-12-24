//! Prove original/current topology and owner identity, never text or permission.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const Range = @import("field_text_ranges.zig").Range;
const fields = @import("field_markers.zig");
pub fn validate(session: anytype, section: usize, paragraph: usize, report: *const fields.Report, ranges: []const Range, frames: []const @import("xml_tree_selection.zig").Frame) !usize {
    const part = &session.sections[section];
    const current = if (part.structure_values) |*v| v else return error.UnsupportedStructuralFieldEdit;
    // Nothing below depends on the paragraph. A display asks once per field and paragraph, and a
    // read scope blocks edits, so the first acceptance answers for the rest of the scope.
    const leases = @import("field_frame_lease.zig");
    const evidence = leases.Evidence.of(report.markers, ranges, frames);
    const scope = leases.scoped(part);
    const known = if (scope) |value| if (value.verified) |verified| std.meta.eql(verified, evidence) else false else false;
    if (!known) {
        try validateSection(session, section, report, ranges, frames);
        if (scope) |value| value.verified = evidence;
    }
    const index = paragraph - part.first_paragraph;
    if (index >= current.paragraphs.len) return error.InvalidParagraphIndex;
    return current.paragraphs[index].template_element;
}

fn validateSection(session: anytype, section: usize, report: *const fields.Report, ranges: []const Range, frames: []const @import("xml_tree_selection.zig").Frame) !void {
    const a = session.allocator;
    const part = &session.sections[section];
    const current = &part.structure_values.?;
    var bound = try @import("source_field_analysis.zig").lease(session);
    defer bound.deinit(a);
    // Cache is provenance only: fresh strict source analysis detects stale or
    // forged marker/range metadata. Current strings never come from either.
    var fresh = try @import("source_field_analysis.zig").build(a, session.sections);
    defer fresh.deinit(a);
    if (fresh.report.markers.len != report.markers.len or fresh.fields.len != ranges.len) return error.SourceBindingMismatch;
    for (fresh.report.markers, report.markers) |left, right| {
        if (!sameMetadata(fields.Marker, left, right)) return error.SourceBindingMismatch;
    }
    for (fresh.fields, ranges) |left, right| if (!std.meta.eql(left, right)) return error.SourceBindingMismatch;
    if (part.sites.items.len != 0) return error.DuplicateCurrentTextOwner;
    const Row = @import("paragraph_structure_values.zig").Paragraph;
    const Context = struct {
        tree: *const Tree,
        rows: []const Row,
        index: usize = 0,
        fn visit(raw: *anyopaque, event: @import("section_text.zig").Event) anyerror!void {
            const self: *@This() = @ptrCast(@alignCast(raw));
            const item = switch (event) {
                .paragraph_start => |v| v,
                else => return,
            };
            try paragraph(raw, try self.tree.startTagIndex(item.tag.raw), item.location);
        }
        fn paragraph(raw: *anyopaque, element: usize, location: @import("section_text.zig").Location) anyerror!void {
            const self: *@This() = @ptrCast(@alignCast(raw));
            if (self.index >= self.rows.len) return error.SourceBindingMismatch;
            const row = &self.rows[self.index];
            self.index += 1;
            if (row.template_element != element or row.source_ordinal != location.paragraph_ordinal) return error.SourceBindingMismatch;
            if (row.generated_id != null or row.pieces != null or row.protected_positions != null or row.title_positions != null or row.page_area_positions != null) return error.UnsupportedStructuralFieldEdit;
        }
    };
    var ctx = Context{ .tree = &part.tree, .rows = current.paragraphs };
    var counter = @import("section_text.zig").Report{ .paragraphs = (part.source_first_paragraph orelse part.first_paragraph) - 1 };
    const options = @import("editor_session.zig").siteOptions(session.options);
    const scan: @import("section_text.zig").Options = .{ .branch_policy = options.branch_policy, .max_attribute_bytes = options.max_attribute_bytes, .max_text_bytes = options.max_text_bytes };
    if (!try @import("section_text.zig").scanTree(a, &part.tree, scan, &counter, .{ .context = &ctx, .on_paragraph = Context.paragraph }))
        try @import("section_text.zig").scanSource(a, part.tree.source, section, part.tree.item_index, scan, &counter, .{ .context = &ctx, .on_event = Context.visit });
    if (ctx.index != current.paragraphs.len) return error.SourceBindingMismatch;
    try validateRecordedMarkers(a, &part.tree, section, current.paragraphs, report);
    // Rebuild only original binding metadata. Original strings are discarded;
    // current strings remain authoritative. Counted keys reject forged spans,
    // flags, missing/duplicate sites and foreign paragraph ownership.
    var source_sites = try @import("text_sites.zig").collect(a, &part.tree, options);
    defer source_sites.deinit(a);
    const Key = struct { element: usize, start: usize, end: usize, empty: bool, missing: bool, anchor: bool };
    const Value = struct { owner: usize, remaining: usize };
    var bindings: std.AutoHashMapUnmanaged(Key, Value) = .empty;
    defer bindings.deinit(a);
    for (source_sites.items) |site| {
        const key = Key{ .element = site.element_index, .start = site.start, .end = site.end, .empty = site.empty_element, .missing = site.missing_text, .anchor = site.anchor_boundary };
        const owner = try @import("paragraph_site_owner.zig").ancestor(&part.tree, site.element_index);
        const entry = try bindings.getOrPut(a, key);
        if (!entry.found_existing) entry.value_ptr.* = .{ .owner = owner, .remaining = 0 };
        if (entry.value_ptr.owner != owner) return error.SourceBindingMismatch;
        entry.value_ptr.remaining += 1;
    }
    for (current.paragraphs) |p| for (p.sites.items) |site| {
        const key = Key{ .element = site.element_index, .start = site.start, .end = site.end, .empty = site.empty_element, .missing = site.missing_text, .anchor = site.anchor_boundary };
        const binding = bindings.getPtr(key) orelse return error.SourceBindingMismatch;
        if (binding.owner != p.template_element or binding.remaining == 0) return error.SourceBindingMismatch;
        binding.remaining -= 1;
    };
    var entries = bindings.valueIterator();
    while (entries.next()) |binding| if (binding.remaining != 0) return error.SourceBindingMismatch;
    for (ranges) |field| {
        if (field.section != section) continue;
        for ([_]usize{ report.markers[field.begin_marker].element_index, report.markers[field.end_marker].element_index }) |marker| {
            const owner = try @import("field_marker_ownership.zig").paragraph(&part.tree, frames, marker);
            var count: usize = 0;
            for (current.paragraphs) |p| if (p.template_element == owner) {
                count += 1;
            };
            if (count != 1) return error.SourceBindingMismatch;
        }
    }
}
/// Formatting writes down where a row's markers are. That moves nothing: the row must hold exactly
/// the markers its source paragraph holds, in source order. Anything else was a structural edit.
fn validateRecordedMarkers(a: std.mem.Allocator, tree: *const Tree, section: usize, rows: []const @import("paragraph_structure_values.zig").Paragraph, report: *const fields.Report) !void {
    for (rows) |row| {
        if (row.field_positions != null) break;
    } else return;
    var owned: std.AutoHashMapUnmanaged(usize, std.ArrayList(usize)) = .empty;
    defer {
        var values = owned.valueIterator();
        while (values.next()) |markers| markers.deinit(a);
        owned.deinit(a);
    }
    for (rows) |row| if (row.field_positions != null) {
        const entry = try owned.getOrPut(a, row.template_element);
        if (entry.found_existing) return error.SourceBindingMismatch;
        entry.value_ptr.* = .empty;
    };
    for (report.markers) |marker| {
        if (marker.section_ordinal != section) continue;
        const owner = try @import("paragraph_site_owner.zig").ancestor(tree, marker.element_index);
        if (owned.getPtr(owner)) |markers| try markers.append(a, marker.element_index);
    }
    for (rows) |row| if (row.field_positions) |positions| {
        const markers = owned.getPtr(row.template_element).?.items;
        if (positions.len != markers.len) return error.UnsupportedStructuralFieldEdit;
        std.mem.sort(usize, markers, {}, std.sort.asc(usize));
        for (positions, markers) |position, marker| if (position.element_index != marker) return error.UnsupportedStructuralFieldEdit;
    };
}
// Compare decoded metadata by value, not fresh allocator addresses. The cache
// cannot impersonate CLICK_HERE or override child/link diagnostics.
fn sameMetadata(comptime T: type, left: T, right: T) bool {
    return switch (@typeInfo(T)) {
        .@"struct" => |info| block: {
            inline for (info.field_names, info.field_types) |name, FieldType| {
                if (!sameMetadata(FieldType, @field(left, name), @field(right, name))) break :block false;
            }
            break :block true;
        },
        .optional => |info| if (left) |value| (if (right) |other| sameMetadata(info.child, value, other) else false) else right == null,
        .pointer => |info| if (info.size == .slice and info.child == u8) std.mem.eql(u8, left, right) else @compileError("Unsupported marker metadata pointer"),
        else => left == right,
    };
}
