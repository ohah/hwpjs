//! Current paragraph label descriptors, derived with the command's policy.
const std = @import("std");
pub const Target = struct { begin_element: u32, start: u32, end: u32 };

pub fn list(self: anytype, section_index: usize, paragraph: usize, max_targets: usize) ![]Target {
    if (section_index >= self.sections.len) return error.InvalidSectionIndex;
    const section = &self.sections[section_index];
    if (paragraph < section.first_paragraph or paragraph > section.last_paragraph) return error.InvalidParagraphIndex;
    const a = self.allocator;
    var targets: std.ArrayList(Target) = .empty;
    defer targets.deinit(a);
    const has_fields = try @import("source_field_analysis.zig").hasFields(self, section_index);
    if (!has_fields) return targets.toOwnedSlice(a);
    var analysis = try @import("source_field_analysis.zig").leaseForLabels(self, section_index);
    defer analysis.deinit(a);
    const report = analysis.source.report;
    const ranges = analysis.source.fields;
    // The reason that a display shows for the text of a field without an end.
    if (@import("source_field_analysis.zig").behindOpenField(self, &report, section_index, paragraph) catch |err| switch (err) {
        error.MissingTextSite => true,
        else => return err,
    }) return error.InvalidFieldLinks;
    if (section.structure_values) |*current| {
        const index = paragraph - section.first_paragraph;
        if (index >= current.paragraphs.len) return error.InvalidParagraphIndex;
        const own = &current.paragraphs[index];
        var materialized = false;
        for (current.paragraphs) |row| if (row.field_positions != null) {
            materialized = true;
        };
        // A row that still is its source paragraph reads its labels from the source, whatever
        // another row went through. Only a split, merged or formatted row carries its own markers.
        if (materialized and (own.field_positions != null or own.generated_id != null or own.pieces != null)) {
            if (section.sites.items.len != 0) return error.DuplicateCurrentTextOwner;
            const trees = try a.alloc(@import("xml_part_tree.zig").Tree, self.sections.len);
            defer a.free(trees);
            for (self.sections, trees) |input, *tree| tree.* = input.tree;
            const frames = try @import("field_frame_lease.zig").lease(a, section);
            defer frames.deinit();
            const spans = try @import("field_current_spans.zig").build(a, trees, section_index, current, &report, 200_000);
            defer a.free(spans);
            for (spans) |span| {
                if (span.paragraph_index != paragraph - section.first_paragraph) continue;
                const field = chosen: {
                    for (ranges) |range| if (range.section == section_index and report.markers[range.begin_marker].element_index == span.begin_element) break :chosen range;
                    return error.InvalidFieldLinks;
                };
                @import("field_label_session.zig").validateRow(self, section_index, paragraph, field, &report, ranges, frames.rows, null) catch |err| switch (err) {
                    // The rows of this section were split or merged, so the proof does not apply.
                    error.UnsupportedStructuralFieldEdit, error.SourceBindingMismatch => continue,
                    else => {
                        if (skipped(err)) continue;
                        return err;
                    },
                };
                if (targets.items.len >= max_targets) return error.LimitExceeded;
                try targets.append(a, .{ .begin_element = std.math.cast(u32, span.begin_element) orelse return error.LimitExceeded, .start = std.math.cast(u32, span.start) orelse return error.LimitExceeded, .end = std.math.cast(u32, span.end) orelse return error.LimitExceeded });
            }
            return targets.toOwnedSlice(a);
        }
    }
    for (ranges) |range| {
        if (range.section == section_index) break;
    } else return targets.toOwnedSlice(a);
    const segments = @import("field_label_session.zig").linkedSegments(self, section_index, paragraph) catch |err| {
        if (skipped(err)) return targets.toOwnedSlice(a);
        return err;
    };
    defer a.free(segments);
    var frames: ?@import("field_frame_lease.zig").Lease = null;
    defer if (frames) |value| value.deinit();
    for (ranges) |range| {
        // Validation compares a field with every other field, so only the fields
        // that cross this paragraph go through it.
        const span = @import("field_text_positions.zig").project(range, section_index, segments) orelse continue;
        if (frames == null) frames = try @import("field_frame_lease.zig").lease(a, section);
        const index = report.markers[range.begin_marker].element_index;
        const prepared = @import("field_label_session.zig").prepareLinked(self, section_index, paragraph, index, &report, ranges, frames.?.rows) catch |err| {
            if (skipped(err)) continue;
            return err;
        };
        defer prepared.deinit(a);
        if (targets.items.len == max_targets) return error.LimitExceeded;
        try targets.append(a, .{ .begin_element = @intCast(index), .start = @intCast(span.start_unit), .end = @intCast(span.end_unit) });
    }
    return targets.toOwnedSlice(a);
}

/// A field this paragraph shows but does not let the user edit as a label.
fn skipped(err: anyerror) bool {
    return switch (err) {
        error.UnsupportedFieldLabel, error.UnsupportedNestedFieldLabel, error.UnsupportedFieldLabelContent, error.UnsupportedFieldOwnership, error.MissingTextSite, error.UnsupportedInlineControl => true,
        else => false,
    };
}
