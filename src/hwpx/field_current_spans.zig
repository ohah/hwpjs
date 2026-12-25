//! 원본 필드 연결과 현재 마커 귀속으로 문단별 필드 범위를 계산합니다.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const Values = @import("paragraph_structure_values.zig").Values;
pub const Span = struct { begin_element: usize, paragraph_index: usize, start: usize, end: usize };
pub const Point = struct {
    row: usize,
    unit: usize,
    marker: @import("field_position.zig").Position,
    inherited: bool,
};
/// spans와 marker 귀속은 같은 strict 검증 및 같은 현재 모델에서 만들어집니다.
/// 호출 사이에 보관하거나 current/report 변경 뒤 재사용하지 않습니다.
pub const Projection = struct {
    spans: []Span,
    points: std.AutoHashMapUnmanaged(usize, Point),
    canonical: ?@import("field_canonical_bindings.zig").Inventory = null,
    pub fn deinit(self: *Projection, a: std.mem.Allocator) void {
        a.free(self.spans);
        self.points.deinit(a);
        if (self.canonical) |*inventory| inventory.deinit(a);
        self.* = undefined;
    }
    fn takeSpans(self: *Projection) []Span {
        const result = self.spans;
        self.spans = &.{};
        return result;
    }
};

pub fn build(a: std.mem.Allocator, trees: []const Tree, section: usize, current: *const Values, report: *const @import("field_markers.zig").Report, limit: usize) ![]Span {
    return buildMode(a, trees, section, current, report, limit, false);
}

pub fn buildWholeFormula(a: std.mem.Allocator, trees: []const Tree, section: usize, current: *const Values, report: *const @import("field_markers.zig").Report, limit: usize) ![]Span {
    return buildMode(a, trees, section, current, report, limit, true);
}

/// Raw calculated spans may only authorize a row with no owned markers.
pub fn buildForExterior(a: std.mem.Allocator, trees: []const Tree, section: usize, current: *const Values, index: usize, report: *const @import("field_markers.zig").Report, limit: usize) ![]Span {
    if (index >= current.paragraphs.len) return error.InvalidParagraphIndex;
    const positions = current.paragraphs[index].field_positions;
    return buildMode(a, trees, section, current, report, limit, positions != null and positions.?.len == 0);
}

/// 기존 exterior와 같은 정책으로 검증한 marker 투영도 함께 반환합니다.
pub fn projectForExterior(a: std.mem.Allocator, trees: []const Tree, section: usize, current: *const Values, index: usize, report: *const @import("field_markers.zig").Report, options: @import("text_sites.zig").Options, limit: usize) !Projection {
    if (index >= current.paragraphs.len) return error.InvalidParagraphIndex;
    const positions = current.paragraphs[index].field_positions;
    return projectMode(a, trees, section, current, report, limit, positions != null and positions.?.len == 0, options);
}

fn buildMode(a: std.mem.Allocator, trees: []const Tree, section: usize, current: *const Values, report: *const @import("field_markers.zig").Report, limit: usize, whole_formula: bool) ![]Span {
    var projection = try projectMode(a, trees, section, current, report, limit, whole_formula, null);
    defer projection.deinit(a);
    return projection.takeSpans();
}

fn projectMode(a: std.mem.Allocator, trees: []const Tree, section: usize, current: *const Values, report: *const @import("field_markers.zig").Report, limit: usize, whole_formula: bool, canonical_options: ?@import("text_sites.zig").Options) !Projection {
    if (section >= trees.len) return error.InvalidSectionIndex;
    const tree = &trees[section];
    // A field that never ends has no range. The paragraph of its mark stays protected.
    const ranges = try @import("field_text_ranges.zig").buildKnown(a, trees, report);
    defer a.free(ranges);
    // Only the new request API opts in. Legacy build wrappers retain their policy.
    var canonical: ?@import("field_canonical_bindings.zig").Inventory = if (canonical_options) |options| try @import("field_canonical_bindings.zig").Inventory.init(a, tree, options) else null;
    errdefer if (canonical) |*inventory| inventory.deinit(a);
    var points: std.AutoHashMapUnmanaged(usize, Point) = .empty;
    errdefer points.deinit(a);
    const lengths = try a.alloc(?usize, current.paragraphs.len);
    defer a.free(lengths);
    @memset(lengths, null);
    var index: usize = 0;
    while (index < current.paragraphs.len) {
        const row = &current.paragraphs[index];
        if (row.field_positions != null) {
            if (row.source_ordinal == null) return error.SourceBindingMismatch;
            if (row.pieces != null) {
                var end = index + 1;
                while (end < current.paragraphs.len and current.paragraphs[end].source_ordinal == null) : (end += 1) {}
                try @import("field_joined_partition.zig").validate(a, trees, section, current.paragraphs[index..end], report, limit);
                index = end;
                continue;
            }
            var end = index + 1;
            while (end < current.paragraphs.len and current.paragraphs[end].source_ordinal == null) : (end += 1) {}
            if (whole_formula) try @import("field_partition.zig").validateWholeFormula(a, trees, section, current.paragraphs[index..end], report, limit) else try @import("field_partition.zig").validateStyled(a, trees, section, current.paragraphs[index..end], report, limit);
            index = end;
        } else index += 1;
    }
    for (current.paragraphs, 0..) |*row, ordinal| {
        var inherited: ?[]@import("field_position.zig").Position = null;
        defer if (inherited) |items| a.free(items);
        // A later part of a split paragraph without a list holds no marker.
        if (row.field_positions == null and row.generated_id != null and row.pieces == null) continue;
        const owned = if (row.field_positions) |items| items else inherited_source: {
            var has_marker = false;
            for (report.markers) |marker| {
                if (marker.section_ordinal == section and try @import("paragraph_site_owner.zig").ancestor(tree, marker.element_index) == row.template_element) has_marker = true;
            }
            if (!has_marker) continue;
            if (canonical) |*inventory| {
                if (row.pieces != null or row.generated_id != null or row.source_ordinal == null) return error.SourceBindingMismatch;
                try inventory.validateRow(a, row);
            }
            inherited = try @import("field_source_positions.zig").buildInherited(a, trees, section, row, report, limit);
            break :inherited_source inherited.?;
        };
        for (owned) |position| {
            const entry = try points.getOrPut(a, position.element_index);
            if (entry.found_existing) return error.SourceBindingMismatch;
            entry.value_ptr.* = .{ .row = ordinal, .unit = position.unit, .marker = position, .inherited = row.field_positions == null };
        }
    }
    var spans: std.ArrayList(Span) = .empty;
    defer spans.deinit(a);
    for (ranges) |range| {
        if (range.section != section) continue;
        const begin_element = report.markers[range.begin_marker].element_index;
        const begin = points.get(begin_element) orelse return error.SourceBindingMismatch;
        const finish = points.get(report.markers[range.end_marker].element_index) orelse return error.SourceBindingMismatch;
        if (begin.row > finish.row or (begin.row == finish.row and begin.unit > finish.unit)) return error.InvalidFieldLinks;
        for (begin.row..finish.row + 1) |row| {
            // Rows of a table in the first paragraph come after it, but the field may begin behind the table.
            const part = current.paragraphs[row].template_element;
            if (part != current.paragraphs[begin.row].template_element and part != current.paragraphs[finish.row].template_element and !try between(tree, part, range)) continue;
            if (spans.items.len >= limit) return error.LimitExceeded;
            if (row != finish.row and lengths[row] == null) lengths[row] = try length(a, tree, &current.paragraphs[row]);
            try spans.append(a, .{ .begin_element = begin_element, .paragraph_index = row, .start = if (row == begin.row) begin.unit else 0, .end = if (row == finish.row) finish.unit else lengths[row].? });
        }
    }
    return .{ .spans = try spans.toOwnedSlice(a), .points = points, .canonical = canonical };
}

fn between(tree: *const Tree, paragraph: usize, range: @import("field_text_ranges.zig").Range) !bool {
    if (paragraph >= tree.elements.len) return error.SourceBindingMismatch;
    const element = tree.elements[paragraph];
    return element.start_tag.start >= range.content_start and element.end <= range.content_end;
}

fn length(a: std.mem.Allocator, tree: *const Tree, row: *const @import("paragraph_structure_values.zig").Paragraph) !usize {
    if (row.pieces != null and row.field_positions != null) {
        const joined = row.joined().?;
        const projected = try @import("paragraph_joined_positions.zig").buildWithFields(a, tree, &joined);
        defer a.free(projected);
        return if (projected.len == 0) 0 else projected[projected.len - 1].end_unit;
    }
    if (row.pieces != null or row.protected_positions != null) {
        const positions = try @import("paragraph_protected_positions.zig").build(a, tree, row);
        defer a.free(positions);
        return if (positions.len == 0) 0 else positions[positions.len - 1].end_unit;
    }
    const locations = try @import("paragraph_structure_locations.zig").build(a, tree, row);
    defer a.free(locations);
    // Objects take a unit in the row's own coordinates, as everywhere else it is shown or edited.
    const positions = if (row.field_positions == null and hasAnchor(tree, row.template_element))
        try @import("anchor_text_positions.zig").buildForFieldText(a, tree, &row.sites, locations, 1)
    else
        try @import("paragraph_text_positions.zig").build(a, tree, &row.sites, locations, 1);
    defer a.free(positions);
    return if (positions.len == 0) 0 else positions[positions.len - 1].end_unit;
}

fn hasAnchor(tree: *const Tree, paragraph: usize) bool {
    var run = tree.elements[paragraph].first_child;
    while (run) |index| : (run = tree.elements[index].next_sibling) {
        var child = tree.elements[index].first_child;
        while (child) |node| : (child = tree.elements[node].next_sibling) {
            if (@import("run_anchor.zig").kind(tree, node) != null) return true;
        }
    }
    return false;
}
