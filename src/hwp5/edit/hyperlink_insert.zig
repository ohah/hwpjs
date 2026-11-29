//! Insert a bounded inline web field using the existing physical host writer.
//! The observed public hyperlink.hwp profile is 5.1.0.1. The 5.0.3.0
//! noori.hwp profile stays closed until matching markers, field properties
//! and paragraph boundaries have been independently verified.
const std = @import("std");
const model = @import("../../model/document.zig");
const Version = @import("../version.zig").Version;
const inline_section = @import("inline_create_section.zig");
const mapping = @import("equation_create_map.zig");
const web = @import("hyperlink_web.zig");
const anchor = @import("created_table_anchor.zig");
pub const Request = struct {
    section: usize,
    ticket: @import("hyperlink_retarget.zig").Ticket,
    start: anchor.Anchor,
    end_unit: u32,
    /// At a selection, must match the current text. At a caret, becomes the new label.
    label: []const u8,
    address: []const u8,
};

pub fn prepare(a: std.mem.Allocator, decoded: []const []u8, current: model.Section, version: Version, req: Request, char_count: usize, styles: usize, limit: usize) !model.Section {
    if (version.raw != 0x05010001) return error.UnsupportedHyperlinkInsertionProfile;
    if (req.label.len == 0 or req.label.len > 4096) return error.InvalidHyperlinkLabel;
    const raw = decoded[req.section];
    const index = try anchor.resolve(a, &current, req.start);
    if (current.paragraphs[index].parent_node != null) return error.UnsupportedInlineHost;
    var protection = try @import("text_source_protection.zig").read(a, decoded, version, req.section, current);
    defer protection.deinit(a);
    if (protection.protected_paragraphs[index]) return error.UnsupportedHyperlinkFieldHost;

    const command = try web.command(a, req.address);
    defer a.free(command);
    const label = try @import("plain_text.zig").inserted(a, req.label);
    defer a.free(label);
    if (label.len == 0) return error.InvalidHyperlinkLabel;
    const start = req.start.unit;
    const existing = try @import("plain_text_content.zig").editableTextBytes(a, current.paragraphs[index]);
    defer a.free(existing);
    try @import("control_boundaries.zig").validate(existing, start, req.end_unit);
    if (start != req.end_unit and !std.mem.eql(u8, existing[@as(usize, start) * 2 .. @as(usize, req.end_unit) * 2], label)) return error.SourceBindingMismatch;
    const spans = try @import("local_field_spans.zig").collectReadableBound(a, raw, version, current);
    defer a.free(spans);
    for (spans) |span| {
        if (index < span.begin.paragraph or index > span.end.paragraph) continue;
        if ((index != span.begin.paragraph or req.end_unit > span.begin.unit - 8) and
            (index != span.end.paragraph or start < @as(usize, span.end.unit) + 8)) return error.UnsupportedHyperlinkFieldHost;
    }

    var draft = try @import("../../model/clone.zig").section(a, current);
    defer draft.deinit(a);
    if (start == req.end_unit) {
        try @import("plain_text.zig").applyHyperlinkTransaction(a, raw, version, &draft.paragraphs[index], .{
            .section = req.section,
            .paragraph = index,
            .start_unit = start,
            .end_unit = start,
            .utf8 = req.label,
        }, char_count);
    }
    const emitted = try @import("structure_section_writer.zig").writeWithDeletions(a, raw, draft, version, char_count, limit, true);
    defer a.free(emitted);
    var old_tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer old_tree.deinit(a);
    var emitted_tree = try @import("source_tree.zig").parse(a, emitted, version, .{});
    defer emitted_tree.deinit(a);
    var projected = try @import("../model_projection.zig").fromDecodedSections(a, version, &.{emitted});
    defer projected.deinit(a);
    var first = try mapping.fromNativeWriter(a, old_tree, emitted_tree, draft, projected.sections[0]);
    defer first.deinit(a);
    var normalized = try mapping.section(a, draft, projected.sections[0], first);
    defer normalized.deinit(a);

    const instance = try nextInstance(decoded);
    const payload = try web.payload(a, .{
        .attributes = 0xa800,
        .other = 0,
        .command = "",
        .instance_id = instance,
        .extra = &.{ 0, 0, 0, 0 },
    }, command);
    defer a.free(payload);
    var fragment: std.ArrayList(u8) = .empty;
    defer fragment.deinit(a);
    try @import("../record_writer.zig").append(a, &fragment, 71, 1, payload, limit);
    const marker = @import("../body/object_anchor_write.zig").extended(3, web.id);
    const end = std.math.add(u32, start, @intCast(label.len / 2)) catch return error.InvalidTextPosition;
    var changed = try inline_section.write(a, emitted, version, normalized, index, start, .{
        .anchor = marker,
        .records = fragment.items,
        .record_count = 1,
        .field_end = end,
    }, char_count, limit);
    defer changed.deinit(a);
    var final = try @import("../model_projection.zig").fromDecodedSections(a, version, &.{changed.raw});
    defer final.deinit(a);
    const parts = try @import("../body/paragraph_children.zig").collect(emitted_tree, try normalized.paragraphs[index].originalNode());
    if (parts.metadata.ranges != null) return error.UnsupportedRangeSemantics;
    var selected = try @import("created_table_host_draft.zig").wrapWebField(a, normalized.paragraphs[index], start, end, parts.metadata.ranges, char_count, limit);
    defer selected.deinit(a);
    std.mem.swap(model.Paragraph, &normalized.paragraphs[index], &selected);
    var result = try mapping.section(a, normalized, final.sections[0], changed.map);
    errdefer result.deinit(a);
    const observed = try @import("hyperlink_retarget.zig").read(a, changed.raw, version, result, changed.control_node);
    defer a.free(observed);
    if (!std.mem.eql(u8, observed, req.address)) return error.SourceBindingMismatch;
    const offsets = try @import("equation_create_session.zig").styleOffsets(a, changed.raw, version, result, styles);
    errdefer a.free(offsets);
    const bytes = try a.dupe(u8, changed.raw);
    if (result.rebased_source) |*basis| basis.deinit(a);
    result.rebased_source = .{ .bytes = bytes, .style_offsets = offsets, .original_record_count = if (current.rebased_source) |basis| basis.original_record_count else current.source_record_count };
    return result;
}

fn nextInstance(decoded: []const []u8) !u32 {
    var maximum: u32 = 0;
    for (decoded) |raw| {
        var records = @import("../record.zig").Iterator.init(raw, .{});
        while (try records.next()) |record| {
            if (record.tag != 71) continue;
            const header = try @import("../body/control_header.zig").Header.parse(record.payload);
            const field = @import("../body/field_start.zig");
            if (field.supports(header.id)) maximum = @max(maximum, (try field.Properties.parse(header.properties)).instance_id);
        }
    }
    return std.math.add(u32, maximum, 1) catch error.LimitExceeded;
}
