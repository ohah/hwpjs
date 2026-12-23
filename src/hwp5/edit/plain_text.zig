//! Controlled UTF-16 splices. Layout and opaque relocation are not implemented.
const std = @import("std");
const model = @import("../../model/document.zig");
const Version = @import("../version.zig").Version;
const scalars = @import("../../text/scalars.zig");

pub const Splice = struct {
    section: usize,
    paragraph: usize,
    start_unit: u32,
    end_unit: u32,
    utf8: []const u8,
    /// Explicit experimental convention, not inferred from the HWP specification.
    range_policy: enum { reject, half_open } = .reject,
};

pub const textBytes = @import("plain_text_content.zig").textBytes;

/// The control a typed tab becomes. The width is only a cache of the last layout;
/// Hangul writes 4000 for a plain left tab.
const tab_control = [_]u8{ 9, 0, 0xa0, 0x0f, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 9, 0 };

/// Replacement text of a batch, which stays free of controls.
pub fn inserted(a: std.mem.Allocator, utf8: []const u8) ![]u8 {
    return encode(a, utf8, false);
}

/// Typed or pasted text of one splice, where a tab and a line break are characters.
pub fn typed(a: std.mem.Allocator, utf8: []const u8) ![]u8 {
    return encode(a, utf8, true);
}

/// Whether the splice would write a control for this text.
pub fn hasControls(utf8: []const u8) bool {
    return std.mem.indexOfAny(u8, utf8, "\t\n") != null;
}

fn encode(a: std.mem.Allocator, utf8: []const u8, controls: bool) ![]u8 {
    if (utf8.len > 4 * 1024 * 1024) return error.LimitExceeded;
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    var offset: usize = 0;
    while (try scalars.read(utf8, offset, .utf8)) |c| {
        if (c.value == '\t' and controls) {
            try out.appendSlice(a, &tab_control);
            offset = c.end;
            continue;
        }
        if (c.value < 32 and !(c.value == '\n' and controls)) return error.UnsupportedTextControl;
        var buf: [4]u8 = undefined;
        if (c.value <= 0xffff) {
            std.mem.writeInt(u16, buf[0..2], @intCast(c.value), .little);
            try out.appendSlice(a, buf[0..2]);
        } else {
            const v = c.value - 0x10000;
            std.mem.writeInt(u16, buf[0..2], @intCast(0xd800 + (v >> 10)), .little);
            std.mem.writeInt(u16, buf[2..4], @intCast(0xdc00 + (v & 1023)), .little);
            try out.appendSlice(a, &buf);
        }
        offset = c.end;
    }
    return out.toOwnedSlice(a);
}

pub fn apply(a: std.mem.Allocator, source: []const u8, version: Version, p: *model.Paragraph, edit: Splice, char_count: usize) !void {
    return applyWith(a, source, version, p, edit, char_count, false, false, false, false, false);
}

/// One ordinary-policy paragraph transaction on immutable source coordinates.
/// Section field/formula/company dispatch and History integration remain caller
/// responsibilities. This does not grant any permission beyond ordinary apply.
pub const IndependentOptions = @import("plain_text_bulk.zig").Options;
pub const IndependentWork = @import("plain_text_bulk.zig").Work;
pub fn applyIndependent(a: std.mem.Allocator, source: []const u8, version: Version, p: *model.Paragraph, edits: []const @import("../../model/independent_text_edits.zig").Edit, char_count: usize, options: IndependentOptions) !bool {
    return @import("plain_text_bulk.zig").apply(a, source, version, p, edits, char_count, options);
}

/// Same ordinary authority as applyIndependent; request-local source preparation
/// owns immutable evidence while each actual paragraph is validated live.
pub fn applyIndependentScoped(a: std.mem.Allocator, context: *@import("plain_text_source.zig").OrdinaryContext, source: []const u8, version: Version, p: *model.Paragraph, edits: []const @import("../../model/independent_text_edits.zig").Edit, char_count: usize, options: IndependentOptions) !bool {
    return @import("plain_text_bulk.zig").applyScoped(a, context, source, version, p, edits, char_count, options);
}

pub fn applyFormulaTransaction(a: std.mem.Allocator, source: []const u8, version: Version, p: *model.Paragraph, edit: Splice, char_count: usize) !void {
    return applyWith(a, source, version, p, edit, char_count, true, false, false, false, false);
}

pub fn applyHyperlinkTransaction(a: std.mem.Allocator, source: []const u8, version: Version, p: *model.Paragraph, edit: Splice, char_count: usize) !void {
    return applyWith(a, source, version, p, edit, char_count, false, true, false, false, false);
}

/// Private draft only; field_splice owns binding, dependent attributes and commit.
pub fn applyFieldTransaction(a: std.mem.Allocator, source: []const u8, version: Version, p: *model.Paragraph, edit: Splice, char_count: usize) !void {
    return applyWith(a, source, version, p, edit, char_count, false, true, false, true, false);
}

/// Private-model projection used by the paired paragraph split transaction.
pub fn applySplitProjection(a: std.mem.Allocator, source: []const u8, version: Version, p: *model.Paragraph, edit: Splice, char_count: usize, formulas: bool) !void {
    if (edit.utf8.len != 0 or p.field_attributes != null or p.formula_results != null) return error.UnsupportedStructuralControl;
    if (p.range_tags) |ranges| if (ranges.len != 0) return error.UnsupportedRangeSemantics;
    return applyWith(a, source, version, p, edit, char_count, formulas, false, true, false, false);
}

/// 비공개 draft만 변경한다. Company section transaction이 query와 같은 보호를 검증한다.
pub fn applyRetainedCompanyTransaction(a: std.mem.Allocator, source: []const u8, version: Version, p: *model.Paragraph, edit: Splice, char_count: usize) !void {
    return applyWith(a, source, version, p, edit, char_count, false, false, false, false, true);
}

fn applyWith(a: std.mem.Allocator, source: []const u8, version: Version, p: *model.Paragraph, edit: Splice, char_count: usize, formulas: bool, cross_fields: bool, partition: bool, field_mode: bool, company_mode: bool) !void {
    const validator = @import("plain_text_source.zig");
    const validated = if (company_mode) try validator.validateRetainedCompanyTransaction(a, source, version, p.*, char_count) else if (partition) try validator.validateStructureTransaction(a, source, version, p.*, char_count) else if (field_mode) try validator.validateFieldTransaction(a, source, version, p.*, char_count) else if (formulas) try validator.validateFormulaTransaction(a, source, version, p.*, char_count) else if (cross_fields) try validator.validateHyperlinkTransaction(a, source, version, p.*, char_count) else try validator.validate(a, source, version, p.*, char_count);
    if (partition and validated.preserved_direct_records != 0) return error.UnsupportedStructuralControl;
    const ranges = validated.ranges;
    if (partition) if (ranges) |value| if (value.count() != 0) return error.UnsupportedRangeSemantics;
    const before = try @import("plain_text_content.zig").editableTextBytes(a, p.*);
    defer a.free(before);
    try @import("control_boundaries.zig").validateRetainedText(before);
    if (partition) try @import("control_boundaries.zig").validatePartition(before, edit.start_unit, edit.end_unit) else try @import("control_boundaries.zig").validate(before, edit.start_unit, edit.end_unit);
    const add = try typed(a, edit.utf8);
    defer a.free(add);
    const output_len = before.len - @as(usize, edit.end_unit - edit.start_unit) * 2 + add.len;
    if (output_len > 8 * 1024 * 1024) return error.LimitExceeded;
    const units: u32 = @intCast(add.len / 2);
    const range_editor = @import("text_ranges.zig");
    const owned_ranges = if (edit.range_policy == .reject)
        try range_editor.prepareDisjoint(a, p.range_tags, ranges, before, edit.start_unit, edit.end_unit, units)
    else
        try range_editor.prepare(a, p.range_tags, ranges, before, edit.start_unit, edit.end_unit, units);
    errdefer a.free(owned_ranges);
    const after = try a.alloc(u8, output_len);
    defer a.free(after);
    const start = @as(usize, edit.start_unit) * 2;
    const end = @as(usize, edit.end_unit) * 2;
    @memcpy(after[0..start], before[0..start]);
    @memcpy(after[start..][0..add.len], add);
    @memcpy(after[start + add.len ..], before[end..]);
    if (std.mem.eql(u8, before, after)) {
        a.free(owned_ranges);
        return;
    }
    if (formulas) try @import("../body/field_span.zig").protectFormulaLabels(before, edit.start_unit, edit.end_unit);
    const run_editor = @import("character_runs.zig");
    try run_editor.validate(p.character_runs, before, char_count);
    const insertion_id = run_editor.typingInsertionId(p.character_runs, try run_editor.visibleTextEnd(before), edit.start_unit, edit.end_unit, units);
    const owned_runs = try run_editor.replace(a, p.character_runs, edit.start_unit, edit.end_unit, units, insertion_id);
    errdefer a.free(owned_runs);
    const owned_fields = if (cross_fields) (if (p.field_attributes) |fields| try a.dupe(model.FieldAttributes, fields) else null) else try @import("field_attributes.zig").prepare(a, source, version, p.*, before, edit.start_unit, edit.end_unit);
    errdefer if (owned_fields) |fields| a.free(fields);
    const owned_tokens = try @import("token_ownership.zig").fromText(a, after);
    for (p.tokens) |t| a.free(t.raw);
    a.free(p.tokens);
    a.free(p.character_runs);
    if (p.range_tags) |rr| a.free(rr);
    if (p.field_attributes) |fields| a.free(fields);
    p.tokens = owned_tokens;
    p.text_present = true;
    p.character_runs = owned_runs;
    p.range_tags = owned_ranges;
    p.field_attributes = owned_fields;
    p.declared_units = @intCast(after.len / 2);
    p.deferred_direct_records = validated.preserved_direct_records;
}
