//! Two neighbouring parts of one source paragraph become one row again, without a piece list.
//! Every part keeps all the sites of its source, so the texts go back into the sites they came from.
const std = @import("std");
const model = @import("paragraph_structure_values.zig");
const paint = @import("character_style_paint.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const max_spans = 1_000_000;

/// Null when the rows need the general merge. `last` tells that no other part follows the right one.
pub fn prepare(a: std.mem.Allocator, tree: *const Tree, left: *const model.Paragraph, right: *const model.Paragraph, last: bool) !?model.Paragraph {
    if (left.template_element != right.template_element or right.generated_id == null) return null;
    // Column settings in front of the text stay with the first part, which keeps its list of them.
    for (left.column_boundaries orelse &.{}) |boundary| if (boundary.unit != 0) return null;
    if (left.column_structure_changed or right.column_structure_changed) return null;
    if (right.column_boundaries) |boundaries| if (boundaries.len != 0) return null;
    var one = left.*;
    one.column_boundaries = null;
    var two = right.*;
    two.column_boundaries = null;
    // Anchors and tabs use sentinel indices, not positions in the text-site array.
    // Leave those rows to the protected merge before remapping any style spans.
    const head = try @import("field_head_split.zig").isGroup(tree, &.{ one, two });
    if ((!head and !(plain(&one) and plain(&two))) or two.source_ordinal != null) return null;
    const parts = try sharedSites(a, tree, left, right) orelse return null;
    defer {
        a.free(parts.sites);
        if (parts.styles) |styles| a.free(styles);
    }
    two.sites = .{ .items = parts.sites };
    two.character_styles = parts.styles;
    var merged = try join(a, tree, &one, &two, head) orelse return null;
    errdefer merged.deinit(a);
    // The only row of its source paragraph needs no list of what it holds.
    if (last and left.generated_id == null) if (merged.protected_positions) |items| {
        a.free(items);
        merged.protected_positions = null;
    };
    if (left.column_boundaries) |boundaries| merged.column_boundaries = try a.dupe(@TypeOf(boundaries[0]), boundaries);
    return merged;
}

/// A later part can have places for text in runs that held only settings. While they are empty they
/// add nothing to the sites both parts share.
const Shared = struct { sites: []@import("text_sites.zig").Site, styles: ?[]paint.Span };
fn sharedSites(a: std.mem.Allocator, tree: *const Tree, left: *const model.Paragraph, right: *const model.Paragraph) !?Shared {
    const indices = try a.alloc(?usize, right.sites.items.len);
    defer a.free(indices);
    var count: usize = 0;
    for (right.sites.items, indices) |site, *index| {
        index.* = null;
        if (count < left.sites.items.len and left.sites.items[count].element_index == site.element_index and left.sites.items[count].start == site.start) {
            index.* = count;
            count += 1;
        } else if (site.text.len != 0 or !@import("continuation_empty_run.zig").valid(tree, right.template_element, site)) return null;
    }
    const sites = try a.alloc(@import("text_sites.zig").Site, count);
    errdefer a.free(sites);
    for (right.sites.items, indices) |site, index| if (index) |target| {
        sites[target] = site;
    };
    const owned = right.character_styles orelse return .{ .sites = sites, .styles = null };
    var styles: std.ArrayList(paint.Span) = .empty;
    defer styles.deinit(a);
    for (owned) |span| {
        const target = if (span.site_index < indices.len) indices[span.site_index] else return error.InvalidTextSites;
        var kept = span;
        kept.site_index = target orelse continue;
        try styles.append(a, kept);
    }
    return .{ .sites = sites, .styles = try styles.toOwnedSlice(a) };
}

fn join(a: std.mem.Allocator, tree: *const Tree, left: *const model.Paragraph, right: *const model.Paragraph, head: bool) !?model.Paragraph {
    const sites = left.sites.items;
    if (sites.len == 0 or sites.len != right.sites.items.len) return null;
    var last_left: ?usize = null;
    var first_right: ?usize = null;
    for (sites, right.sites.items, 0..) |one, two, index| {
        if (one.element_index != two.element_index or one.start != two.start or one.end != two.end or one.empty_element != two.empty_element or one.missing_text != two.missing_text or one.anchor_boundary != two.anchor_boundary) return null;
        if (one.text.len != 0) last_left = index;
        if (two.text.len != 0 and first_right == null) first_right = index;
    }
    if (left.character_styles == null and right.character_styles == null and (first_right == null or (first_right.? >= last_left orelse 0 and try behindItems(a, tree, left, first_right.?))) and try noTitles(a, tree, left) and try noTitles(a, tree, right)) {
        return if (first_right == null) try left.clone(a) else try combine(a, tree, left, right, &.{}, &.{}, last_left);
    }
    if (head) return null;
    const left_spans = try spansOf(a, tree, left) orelse return null;
    defer a.free(left_spans);
    const right_spans = try spansOf(a, tree, right) orelse return null;
    defer a.free(right_spans);
    // An empty part has only its place and paragraph settings to give, no character shape.
    var merged = if (first_right == null) try left.clone(a) else try combine(a, tree, left, right, left_spans, right_spans, last_left);
    errdefer merged.deinit(a);
    const titles = try mergedTitles(a, tree, left, right, units(left_spans), units(right_spans));
    if (merged.title_positions) |old| a.free(old);
    merged.title_positions = titles;
    return merged;
}

/// Nothing that has a place of its own besides text and character shapes.
fn plain(row: *const model.Paragraph) bool {
    if (row.pieces != null or row.protected_positions != null or row.field_positions != null or row.column_boundaries != null) return false;
    if (row.title_fragment_owners != null or row.title_output_projection != null) return false;
    if (row.page_area_positions) |areas| if (areas.len != 0) return false;
    return true;
}

/// Whether a site stands behind every object and tab the first row holds.
fn behindItems(a: std.mem.Allocator, tree: *const Tree, row: *const model.Paragraph, site: usize) !bool {
    const segments = try @import("field_head_split.zig").items(a, tree, row) orelse return false;
    defer a.free(segments);
    var found = false;
    for (segments) |segment| {
        if (segment.kind == .text) {
            if (segment.index == site) found = true;
        } else if (found) return false;
    }
    return found;
}

fn noTitles(a: std.mem.Allocator, tree: *const Tree, row: *const model.Paragraph) !bool {
    const titles = try @import("title_mark_current.zig").read(a, tree, row);
    defer a.free(titles);
    return titles.len == 0;
}

fn units(spans: []const paint.Span) usize {
    return if (spans.len == 0) 0 else spans[spans.len - 1].end_unit;
}

fn spansOf(a: std.mem.Allocator, tree: *const Tree, row: *const model.Paragraph) !?[]paint.Span {
    if (row.character_styles) |owned| {
        for (owned) |span| if (span.tab_element != null or span.anchor_element != null or span.canonical_fragment != null) return null;
        return try a.dupe(paint.Span, owned);
    }
    const locations = try @import("paragraph_structure_locations.zig").build(a, tree, row);
    defer a.free(locations);
    const positions = @import("paragraph_text_positions.zig").build(a, tree, &row.sites, locations, 1) catch |err| switch (err) {
        error.UnsupportedInlineControl, error.UnsupportedParagraphControl => return null,
        else => return err,
    };
    defer a.free(positions);
    for (positions) |position| if (position.kind != .text) return null;
    const projected = try @import("character_style_projection.zig").build(a, tree, &row.sites, positions, max_spans);
    defer a.free(projected);
    return try paint.fromProjection(a, projected, max_spans);
}

fn mergedTitles(a: std.mem.Allocator, tree: *const Tree, left: *const model.Paragraph, right: *const model.Paragraph, left_units: usize, right_units: usize) !?[]@import("title_mark_position.zig").Position {
    const one = try @import("title_mark_current.zig").read(a, tree, left);
    defer a.free(one);
    const two = try @import("title_mark_current.zig").read(a, tree, right);
    defer a.free(two);
    return try @import("title_mark_position.zig").merge(a, one, two, left_units, right_units);
}

fn combine(a: std.mem.Allocator, tree: *const Tree, left: *const model.Paragraph, right: *const model.Paragraph, left_spans: []const paint.Span, right_spans: []const paint.Span, last_left: ?usize) !model.Paragraph {
    var merged = try left.clone(a);
    errdefer merged.deinit(a);
    // Text typed at the front of a part can sit in an earlier site than the text before it. It then
    // moves to the last site of the left part and keeps its character shape there.
    const floor = last_left orelse 0;
    var moved = false;
    for (right.sites.items, 0..) |site, index| {
        if (site.text.len == 0) continue;
        if (index < floor) moved = true;
        const target = &merged.sites.items[@max(index, floor)];
        const text = try std.mem.concat(a, u8, &.{ target.text, site.text });
        a.free(target.text);
        target.text = text;
    }
    if (moved or left.character_styles != null or right.character_styles != null) {
        const styles = try combineSpans(a, tree, left.sites.items.len, left_spans, right_spans, last_left);
        if (merged.character_styles) |old| a.free(old);
        merged.character_styles = styles;
    }
    return merged;
}

fn combineSpans(a: std.mem.Allocator, tree: *const Tree, count: usize, left: []const paint.Span, right: []const paint.Span, last_left: ?usize) ![]paint.Span {
    var output: std.ArrayList(paint.Span) = .empty;
    defer output.deinit(a);
    const floor = last_left orelse 0;
    // One span of every site, for its run and for the shape of a site that stays empty.
    const empties = if (last_left == null) right else left;
    var base: usize = 0;
    for (0..count) |site| {
        const own = for (empties) |span| {
            if (span.site_index == site) break span;
        } else return error.InvalidTextSites;
        const site_start = base;
        for ([_][]const paint.Span{ left, right }, 0..) |spans, side| for (spans) |span| {
            if (span.end_unit == span.start_unit) continue;
            const target = if (side == 0) span.site_index else @max(span.site_index, floor);
            if (target != site) continue;
            var mapped = span;
            if (mapped.run_element != own.run_element) {
                if (mapped.char_shape_id == null) mapped.char_shape_id = try @import("character_style_projection.zig").runId(a, tree, span.run_element);
                mapped.run_element = own.run_element;
            }
            mapped.site_index = site;
            mapped.site_start_unit = site_start;
            mapped.start_unit = base;
            mapped.end_unit = std.math.add(usize, base, span.end_unit - span.start_unit) catch return error.LimitExceeded;
            base = mapped.end_unit;
            try paint.append(a, &output, mapped, max_spans);
        };
        if (base == site_start) {
            var empty = own;
            empty.start_unit = base;
            empty.end_unit = base;
            empty.site_start_unit = base;
            try paint.append(a, &output, empty, max_spans);
        }
    }
    return output.toOwnedSlice(a);
}
