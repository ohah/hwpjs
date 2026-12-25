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
    var bound = try @import("source_field_analysis.zig").leaseForExterior(session);
    defer bound.deinit(a);
    // Cache is provenance only: fresh strict source analysis detects stale or
    // forged marker/range metadata. Current strings never come from either.
    var fresh = try @import("source_field_analysis.zig").buildForEditor(a, session.sections);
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
        /// Splitting puts the new rows right behind the row whose source they share.
        fn skipContinuations(self: *@This()) !void {
            if (self.index == 0) return;
            const source = self.rows[self.index - 1].template_element;
            while (self.index < self.rows.len and self.rows[self.index].generated_id != null) : (self.index += 1) {
                const row = &self.rows[self.index];
                if (row.template_element != source or row.source_ordinal != null) return error.SourceBindingMismatch;
                if (row.column_boundaries) |boundaries| if (boundaries.len != 0) return error.UnsupportedStructuralFieldEdit;
                if (moved(row)) return error.UnsupportedStructuralFieldEdit;
            }
        }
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
            try self.skipContinuations();
            if (self.index >= self.rows.len) return error.SourceBindingMismatch;
            const row = &self.rows[self.index];
            self.index += 1;
            if (row.template_element != element or row.source_ordinal != location.paragraph_ordinal) return error.SourceBindingMismatch;
            if (row.generated_id != null or moved(row)) return error.UnsupportedStructuralFieldEdit;
        }
    };
    var ctx = Context{ .tree = &part.tree, .rows = current.paragraphs };
    var counter = @import("section_text.zig").Report{ .paragraphs = (part.source_first_paragraph orelse part.first_paragraph) - 1 };
    const options = @import("editor_session.zig").siteOptions(session.options);
    const scan: @import("section_text.zig").Options = .{ .branch_policy = options.branch_policy, .max_attribute_bytes = options.max_attribute_bytes, .max_text_bytes = options.max_text_bytes };
    if (!try @import("section_text.zig").scanTree(a, &part.tree, scan, &counter, .{ .context = &ctx, .on_paragraph = Context.paragraph }))
        try @import("section_text.zig").scanSource(a, part.tree.source, section, part.tree.item_index, scan, &counter, .{ .context = &ctx, .on_event = Context.visit });
    try ctx.skipContinuations();
    if (ctx.index != current.paragraphs.len) return error.SourceBindingMismatch;
    try validateRecordedMarkers(a, &part.tree, section, current.paragraphs, report);
    try validateRecordedItems(a, &part.tree, current.paragraphs);
    // Rebuild only original binding metadata. Original strings are discarded;
    // current strings remain authoritative. Counted keys reject forged spans,
    // flags, missing/duplicate sites and foreign paragraph ownership.
    var source_sites = try @import("text_sites.zig").collect(a, &part.tree, options);
    defer source_sites.deinit(a);
    const Key = struct { element: usize, start: usize, end: usize, empty: bool, missing: bool, anchor: bool };
    const Value = struct { owner: usize, expected: usize, seen: usize };
    var bindings: std.AutoHashMapUnmanaged(Key, Value) = .empty;
    defer bindings.deinit(a);
    var totals: std.AutoHashMapUnmanaged(usize, usize) = .empty;
    defer totals.deinit(a);
    for (source_sites.items) |site| {
        const key = Key{ .element = site.element_index, .start = site.start, .end = site.end, .empty = site.empty_element, .missing = site.missing_text, .anchor = site.anchor_boundary };
        const owner = try @import("paragraph_site_owner.zig").ancestor(&part.tree, site.element_index);
        const entry = try bindings.getOrPut(a, key);
        if (!entry.found_existing) entry.value_ptr.* = .{ .owner = owner, .expected = 0, .seen = 0 };
        if (entry.value_ptr.owner != owner) return error.SourceBindingMismatch;
        entry.value_ptr.expected += 1;
        const total = try totals.getOrPut(a, owner);
        if (!total.found_existing) total.value_ptr.* = 0;
        total.value_ptr.* += 1;
    }
    // Every row, also each part of a split paragraph, keeps all the sites of its source paragraph.
    var covered: usize = 0;
    for (current.paragraphs) |p| {
        var matched: usize = 0;
        for (p.sites.items) |site| {
            const key = Key{ .element = site.element_index, .start = site.start, .end = site.end, .empty = site.empty_element, .missing = site.missing_text, .anchor = site.anchor_boundary };
            const binding = bindings.getPtr(key) orelse {
                // A later part writes a run without its settings, which leaves an empty place for text.
                if (p.generated_id != null and @import("continuation_empty_run.zig").valid(&part.tree, p.template_element, site)) continue;
                return error.SourceBindingMismatch;
            };
            if (binding.owner != p.template_element or binding.seen == binding.expected) return error.SourceBindingMismatch;
            binding.seen += 1;
            matched += 1;
        }
        if (matched != totals.get(p.template_element) orelse 0) return error.SourceBindingMismatch;
        if (p.generated_id == null) covered += matched;
        for (p.sites.items) |site| {
            const key = Key{ .element = site.element_index, .start = site.start, .end = site.end, .empty = site.empty_element, .missing = site.missing_text, .anchor = site.anchor_boundary };
            if (bindings.getPtr(key)) |binding| binding.seen = 0;
        }
    }
    if (covered != source_sites.items.len) return error.SourceBindingMismatch;
    for (ranges) |field| {
        if (field.section != section) continue;
        for ([_]usize{ report.markers[field.begin_marker].element_index, report.markers[field.end_marker].element_index }) |marker| {
            const owner = try @import("field_marker_ownership.zig").paragraph(&part.tree, frames, marker);
            // Several rows of one source paragraph have recorded who holds the marker.
            for (current.paragraphs) |p| {
                if (p.template_element == owner) break;
            } else return error.SourceBindingMismatch;
        }
    }
}
/// The row holds something whose place its source paragraph alone does not tell. A split leaves
/// empty lists behind; they hold nothing.
fn moved(row: *const @import("paragraph_structure_values.zig").Paragraph) bool {
    if (row.pieces != null) return true;
    if (row.title_positions) |titles| if (titles.len != 0) return true;
    if (row.page_area_positions) |areas| if (areas.len != 0) return true;
    return false;
}

/// The same for objects and tabs: together the rows of one source paragraph hold all of its items in
/// source order, so none of them went to another paragraph.
fn validateRecordedItems(a: std.mem.Allocator, tree: *const Tree, rows: []const @import("paragraph_structure_values.zig").Paragraph) !void {
    var index: usize = 0;
    while (index < rows.len) {
        const first = index;
        index += 1;
        while (index < rows.len and rows[index].generated_id != null) : (index += 1) {}
        for (rows[first..index]) |row| {
            if (row.protected_positions != null) break;
        } else continue;
        const segments = try @import("field_head_split.zig").items(a, tree, &rows[first]) orelse return error.UnsupportedStructuralFieldEdit;
        defer a.free(segments);
        var cursor: usize = 0;
        for (rows[first..index]) |row| {
            const items = row.protected_positions orelse return error.UnsupportedStructuralFieldEdit;
            for (items) |item| {
                while (cursor < segments.len and segments[cursor].kind == .text) : (cursor += 1) {}
                if (cursor == segments.len or segments[cursor].index != item.element_index or (segments[cursor].kind == .anchor) != (item.kind == .anchor)) return error.UnsupportedStructuralFieldEdit;
                cursor += 1;
            }
        }
        while (cursor < segments.len) : (cursor += 1) if (segments[cursor].kind != .text) return error.UnsupportedStructuralFieldEdit;
    }
}

/// Formatting and splitting write down where a row's markers are. The rows of one source paragraph
/// together must hold exactly its markers, in source order. Anything else moved a marker.
fn validateRecordedMarkers(a: std.mem.Allocator, tree: *const Tree, section: usize, rows: []const @import("paragraph_structure_values.zig").Paragraph, report: *const fields.Report) !void {
    for (rows) |row| {
        if (row.field_positions != null or row.generated_id != null) break;
    } else return;
    var owned: std.AutoHashMapUnmanaged(usize, std.ArrayList(usize)) = .empty;
    defer {
        var values = owned.valueIterator();
        while (values.next()) |markers| markers.deinit(a);
        owned.deinit(a);
    }
    for (rows) |row| if (row.field_positions != null or row.generated_id != null) {
        const entry = try owned.getOrPut(a, row.template_element);
        if (!entry.found_existing) entry.value_ptr.* = .empty;
    };
    for (report.markers) |marker| {
        if (marker.section_ordinal != section) continue;
        const owner = try @import("paragraph_site_owner.zig").ancestor(tree, marker.element_index);
        if (owned.getPtr(owner)) |markers| try markers.append(a, marker.element_index);
    }
    var index: usize = 0;
    while (index < rows.len) {
        const first = index;
        index += 1;
        while (index < rows.len and rows[index].generated_id != null) : (index += 1) {}
        const markers = (owned.getPtr(rows[first].template_element) orelse continue).items;
        std.mem.sort(usize, markers, {}, std.sort.asc(usize));
        var cursor: usize = 0;
        for (rows[first..index]) |row| {
            const positions = row.field_positions orelse {
                // Without a list, the first row holds all of them and the others none.
                if (row.generated_id == null) cursor = markers.len;
                continue;
            };
            for (positions) |position| {
                if (cursor == markers.len or position.element_index != markers[cursor]) return error.UnsupportedStructuralFieldEdit;
                cursor += 1;
            }
        }
        if (cursor != markers.len) return error.UnsupportedStructuralFieldEdit;
    }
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
