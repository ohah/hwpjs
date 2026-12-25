//! Temporary host paragraph with one new table token; no source/cache mutation.
const std = @import("std");
const model = @import("../../model/document.zig");

pub fn prepare(a: std.mem.Allocator, p: model.Paragraph, unit: u32, ranges: ?@import("../body/reader.zig").Ranges, char_count: usize, limit: usize) !model.Paragraph {
    return prepareObject(a, p, unit, ranges, char_count, limit, @import("../body/control_rules.zig").table_id);
}

/// Shared actual eight-unit object token; admission stays with each command.
pub fn prepareObject(a: std.mem.Allocator, p: model.Paragraph, unit: u32, ranges: ?@import("../body/reader.zig").Ranges, char_count: usize, limit: usize, control_id: u32) !model.Paragraph {
    return prepareExtended(a, p, unit, ranges, char_count, limit, try @import("../body/object_anchor_write.zig").create(control_id));
}

pub fn prepareExtended(a: std.mem.Allocator, p: model.Paragraph, unit: u32, ranges: ?@import("../body/reader.zig").Ranges, char_count: usize, limit: usize, marker: [16]u8) !model.Paragraph {
    return replaceExtended(a, p, unit, ranges, char_count, limit, .{ .insert = marker }, true);
}

pub fn removeExtended(a: std.mem.Allocator, p: model.Paragraph, unit: u32, ranges: ?@import("../body/reader.zig").Ranges, char_count: usize, limit: usize, marker: [16]u8) !model.Paragraph {
    return replaceExtended(a, p, unit, ranges, char_count, limit, .{ .remove = marker }, true);
}

/// Prepare paired markers on a private draft. The intermediate unmatched end
/// is never exposed to callers or the serializer.
pub fn wrapWebField(a: std.mem.Allocator, p: model.Paragraph, start: u32, end: u32, ranges: ?@import("../body/reader.zig").Ranges, char_count: usize, limit: usize) !model.Paragraph {
    const id = @import("hyperlink_web.zig").id;
    const markers = @import("../body/object_anchor_write.zig");
    // A link holds text only.
    const before = try @import("plain_text_content.zig").editableTextBytes(a, p);
    defer a.free(before);
    try @import("control_boundaries.zig").validate(before, start, end);
    try @import("../body/field_span.zig").protectFormulaLabels(before, start, end);
    return wrapField(a, p, start, end, ranges, char_count, limit, markers.extended(3, id), markers.extended(4, id & 0x00ffffff));
}

pub fn wrapField(a: std.mem.Allocator, p: model.Paragraph, start: u32, end: u32, ranges: ?@import("../body/reader.zig").Ranges, char_count: usize, limit: usize, first: [16]u8, last: [16]u8) !model.Paragraph {
    const before = try @import("plain_text_content.zig").editableTextBytes(a, p);
    defer a.free(before);
    // The text between the marks stays, whatever it holds. The check below finds a field that is cut.
    for ([_]u32{ start, end }) |unit| try @import("control_boundaries.zig").validate(before, unit, unit);
    try @import("../body/field_span.zig").protectFormulas(before, start, end);
    var with_end = try replaceExtended(a, p, end, ranges, char_count, limit, .{ .insert = last }, false);
    defer with_end.deinit(a);
    var result = try replaceExtended(a, with_end, start, ranges, char_count, limit, .{ .insert = first }, false);
    errdefer result.deinit(a);
    const after = try @import("plain_text_content.zig").textBytes(a, result);
    defer a.free(after);
    try @import("../body/field_span.zig").validateLocal(after);
    return result;
}

/// Take both marks of a field away. The text between them stays.
pub fn unwrapField(a: std.mem.Allocator, p: model.Paragraph, start: u32, end: u32, ranges: ?@import("../body/reader.zig").Ranges, char_count: usize, limit: usize, first: [16]u8, last: [16]u8) !model.Paragraph {
    var without_end = try replaceExtended(a, p, end, ranges, char_count, limit, .{ .remove = last }, false);
    defer without_end.deinit(a);
    var result = try replaceExtended(a, without_end, start, ranges, char_count, limit, .{ .remove = first }, false);
    errdefer result.deinit(a);
    const after = try @import("plain_text_content.zig").textBytes(a, result);
    defer a.free(after);
    try @import("../body/field_span.zig").validateLocal(after);
    return result;
}

const ExtendedEdit = union(enum) { insert: [16]u8, remove: [16]u8 };
fn replaceExtended(a: std.mem.Allocator, p: model.Paragraph, unit: u32, ranges: ?@import("../body/reader.zig").Ranges, char_count: usize, limit: usize, edit: ExtendedEdit, check_fields: bool) !model.Paragraph {
    const content = @import("plain_text_content.zig");
    const before = try content.editableTextBytes(a, p);
    defer a.free(before);
    try @import("control_boundaries.zig").validateRetainedText(before);
    const end = if (edit == .remove) std.math.add(u32, unit, 8) catch return error.InvalidTextPosition else unit;
    try @import("control_boundaries.zig").validate(before, unit, unit);
    if (end != unit) try @import("control_boundaries.zig").validate(before, end, end);
    // A memo or a form field elsewhere in the paragraph is no obstacle.
    if (check_fields) try @import("../body/field_span.zig").protectFormulas(before, unit, end);
    try @import("character_runs.zig").validate(p.character_runs, before, char_count);
    const added: u32 = if (edit == .insert) 8 else 0;
    const at = @as(usize, unit) * 2;
    const tail = @as(usize, end) * 2;
    if (edit == .remove and !std.mem.eql(u8, before[at..tail], &edit.remove)) return error.InvalidInlineFragment;
    const length = std.math.add(usize, before.len - (tail - at), added * 2) catch return error.LimitExceeded;
    if (length > limit or length / 2 > 0x7fffffff) return error.LimitExceeded;
    const after = try a.alloc(u8, length);
    defer a.free(after);
    @memcpy(after[0..at], before[0..at]);
    if (edit == .insert) @memcpy(after[at..][0..16], &edit.insert);
    @memcpy(after[at + added * 2 ..], before[tail..]);
    var draft = try @import("../../model/clone.zig").paragraph(a, p);
    errdefer draft.deinit(a);
    const next_ranges = try @import("text_ranges.zig").prepareDisjoint(a, p.range_tags, ranges, before, unit, end, added);
    errdefer a.free(next_ranges);
    const next_runs = try @import("character_runs.zig").replace(a, p.character_runs, unit, end, added, null);
    errdefer a.free(next_runs);
    const next_tokens = try @import("token_ownership.zig").fromText(a, after);
    for (draft.tokens) |token| a.free(token.raw);
    a.free(draft.tokens);
    draft.tokens = next_tokens;
    a.free(draft.character_runs);
    draft.character_runs = next_runs;
    if (draft.range_tags) |old| a.free(old);
    draft.range_tags = next_ranges;
    draft.declared_units = @intCast(length / 2);
    draft.text_present = true;
    return draft;
}
