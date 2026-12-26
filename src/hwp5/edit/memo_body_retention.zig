//! Original paragraphs of the body, table cells, notes, headers, footers and drawings without
//! fields that reach beyond them.
//! A link or the text of a memo inside one paragraph only keeps its marks.
const std = @import("std");
const Version = @import("../version.zig").Version;

/// Text of these stays open beside memos. The rest has rules of its own.
pub fn takesText(host: @import("paragraph_flow_host.zig").Host) bool {
    return switch (host) {
        .body, .table_cell, .header, .footer, .footnote, .endnote, .drawing => true,
        .table_caption, .master_page, .other => false,
    };
}

pub fn nodes(a: std.mem.Allocator, source: []const u8, version: Version) ![]u32 {
    return collect(a, source, version, false);
}

/// These and the paragraphs with a click field of their own, whose text goes through its own check
/// (field_splice.zig).
pub fn openNodes(a: std.mem.Allocator, source: []const u8, version: Version) ![]u32 {
    return collect(a, source, version, true);
}

fn collect(a: std.mem.Allocator, source: []const u8, version: Version, clicks: bool) ![]u32 {
    if (!try @import("memo_source_retention.zig").hasLists(source)) return a.alloc(u32, 0);
    try @import("source_policy.zig").validateMemoTransaction(a, source, version);
    var document = try @import("../model_projection.zig").fromDecodedSections(a, version, &.{source});
    defer document.deinit(a);
    const flows = try @import("paragraph_flow_snapshot.zig").read(a, source, version, document.sections[0]);
    defer a.free(flows);
    const spans = try @import("local_field_spans.zig").collectReadableBound(a, source, version, document.sections[0]);
    defer a.free(spans);
    var result: std.ArrayList(u32) = .empty;
    errdefer result.deinit(a);
    for (document.sections[0].paragraphs, 0..) |paragraph, index| {
        const root_body = paragraph.parent_node == null and flows[index].top_level and flows[index].host == .body;
        const owned = paragraph.parent_node != null and !flows[index].top_level and flows[index].host != .body and takesText(flows[index].host);
        if (!root_body and !owned) continue;
        var overlaps = false;
        for (spans) |span| {
            if (index < span.begin.paragraph or index > span.end.paragraph) continue;
            const known = @import("hyperlink_source.zig").keepsMarks(span.field_id) or (clicks and (span.field_id == @import("click_field_records.zig").id or span.field_id == @import("click_field_records.zig").reference_id));
            const local = span.begin.paragraph == span.end.paragraph and known;
            overlaps = overlaps or !local;
        }
        if (!overlaps) try result.append(a, try paragraph.originalNode());
    }
    return result.toOwnedSlice(a);
}

pub fn target(a: std.mem.Allocator, source: []const u8, version: Version, node: u32) !bool {
    const eligible = try nodes(a, source, version);
    defer a.free(eligible);
    return std.mem.indexOfScalar(u32, eligible, node) != null;
}
