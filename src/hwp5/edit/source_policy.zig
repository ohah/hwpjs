//! Whole-section preservation policy for isolated plain-text edits.
//! Payload retention is not a claim that object layout is still current.
const std = @import("std");
const body = @import("../body/reader.zig");
const framing = @import("../record.zig");
const controls = @import("../body/control_rules.zig");

/// Routing only; does not grant source eligibility or editing permission.
pub fn hasNamedFields(source: []const u8) !bool {
    var found = false;
    var it = framing.Iterator.init(source, .{});
    while (try it.next()) |entry| {
        if (entry.tag == @backingInt(body.Tag.control_header)) {
            const id = (try body.ControlHeader.parse(entry.payload)).id;
            if (id == controls.id("%clk") or id == controls.id("%bmk") or id == controls.id("%xrf") or id == controls.id("%unk") or id == controls.id("%sig")) found = true;
        }
    }
    return found;
}

fn objectRecord(tag: u10) bool {
    const preserved = [_]u10{
        @import("../body/shape_component.zig").tag,
        @import("../body/shape_line.zig").tag,
        @import("../body/shape_rectangle.zig").tag,
        @import("../body/shape_ellipse.zig").tag,
        @import("../body/shape_arc.zig").tag,
        @import("../body/shape_polygon.zig").tag,
        @import("../body/shape_curve.zig").tag,
        @import("../body/ole.zig").tag,
        @import("../body/shape_picture.zig").tag,
        @import("../body/equation.zig").tag,
        @import("../body/form_object.zig").tag,
        @import("../body/video_data.zig").tag,
    };
    for (preserved) |known| if (tag == known) return true;
    return false;
}

pub fn validate(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version) !void {
    _ = try inspect(a, source, version, false, false, false);
}

/// Unchanged sections may retain validated local named fields. Formula and
/// external/reference-result restrictions remain in force across sections.
pub fn validateUnselectedSection(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version) !void {
    _ = try inspect(a, source, version, false, true, false);
    if (try hasNamedFields(source)) try @import("field_source_bindings.zig").validate(a, source, version);
}

/// Structure commands leave other sections byte-for-byte unchanged. Local
/// named fields still require their existing immutable topology validation.
pub fn validateUnselectedStructureSection(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version) !void {
    validateUnselectedStructureBase(a, source, version) catch |err| switch (err) {
        error.UnsupportedSectionControl, error.UnsupportedSectionStructure => {
            if (try @import("unselected_memo_retention.zig").validate(a, source, version)) return;
            return err;
        },
        else => return err,
    };
}

fn validateUnselectedStructureBase(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version) !void {
    if (try hasNamedFields(source)) {
        try validateUnselectedSection(a, source, version);
    } else _ = try hasFormulas(a, source, version);
}

test "unselected source allows validated click fields but keeps formula and unknown fields blocked" {
    const a = std.testing.allocator;
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "reference/rhwp/samples/issue1891/80250_regulatory_analysis.hwpx", a, .limited(2_000_000));
    defer a.free(input);
    var original = try @import("../text_source.zig").Source.open(a, input);
    defer original.deinit();
    const bytes = try original.decodeSection(a, 0);
    defer a.free(bytes);
    try std.testing.expect(try hasNamedFields(bytes));
    try validateUnselectedSection(a, bytes, original.header.version());
    try validateUnselectedStructureSection(a, bytes, original.header.version());
    for ([_]u32{ controls.id("%fmu"), controls.id("%usr"), controls.id("zzzz") }) |id| {
        var source: [8]u8 = undefined;
        std.mem.writeInt(u32, source[0..4], 71 | (@as(u32, 4) << 20), .little);
        std.mem.writeInt(u32, source[4..8], id, .little);
        try std.testing.expectError(error.UnsupportedSectionControl, validateUnselectedSection(a, &source, original.header.version()));
        // Named-field routing must not make arbitrary controls admissible.
        if (id != controls.id("%fmu")) try std.testing.expectError(error.UnsupportedSectionControl, validateUnselectedStructureSection(a, &source, original.header.version()));
    }
}

/// Only for an isolated text splice in another section. This section's model
/// is unchanged by that transaction, so retain local object-number fields with
/// the existing position-preserving checks. Never grant target/structure edits.
pub fn validateUnselectedTextSection(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version) !void {
    _ = inspect(a, source, version, false, true, true) catch |err| switch (err) {
        error.UnsupportedSectionControl, error.UnsupportedSectionStructure => {
            if (try @import("unselected_memo_retention.zig").validate(a, source, version)) return;
            return err;
        },
        else => return err,
    };
    if (try hasNamedFields(source)) try @import("field_source_bindings.zig").validateText(a, source, version);
}

/// Formula-aware text/format callers and isolated body structure retain known fields.
pub fn hasFormulas(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version) !bool {
    return inspectDetailed(a, source, version, true, false, false, true, false);
}

/// Click fields and references stay beside memos under the rules of a section without memos. Their
/// marks are checked once, where the open text of the section is found (memo_text_protection.zig).
pub fn validateMemoTransaction(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version) !void {
    const named = try hasNamedFields(source);
    _ = try inspectDetailed(a, source, version, true, named, named, true, false);
}

/// Named fields beside memos and table formulas, when a paragraph elsewhere is divided or joined.
/// Tells whether there are formulas.
pub fn validateFieldsBesideOthers(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version) !bool {
    const formulas = try inspectDetailed(a, source, version, true, true, true, true, false);
    try @import("field_source_bindings.zig").validateText(a, source, version);
    return formulas;
}

/// Only for section transactions that separately validate mixed field bindings.
pub fn validateFieldTransaction(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version) !void {
    _ = try inspect(a, source, version, true, true, false);
}

/// Text-only field transactions retain local object-number labels. The caller
/// must separately protect derived result spans and retain object declarations.
pub fn validateFieldTextTransaction(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version) !void {
    _ = try inspect(a, source, version, true, true, true);
}

/// Character formatting cannot change text, object IDs or numbering declarations.
/// Keep local object-number results byte-for-byte, including pre-existing orphans.
pub fn validateCharacterFormat(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version) !void {
    _ = try inspect(a, source, version, true, true, false);
    if (try hasNamedFields(source)) try @import("field_source_bindings.zig").validateCharacterFormat(a, source, version);
}

/// Unselected sections are retained unchanged during character formatting only.
pub fn validateUnselectedCharacterFormat(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version) !void {
    _ = inspect(a, source, version, false, true, false) catch |err| switch (err) {
        error.UnsupportedSectionControl, error.UnsupportedSectionStructure => {
            if (try @import("unselected_memo_retention.zig").validate(a, source, version)) return;
            return err;
        },
        else => return err,
    };
    if (try hasNamedFields(source)) try @import("field_source_bindings.zig").validateCharacterFormat(a, source, version);
}

/// Company source 전용. 호출자는 retained_extended_field.read로 완전 binding도 검증해야 한다.
pub fn validateCompanyTextSection(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version) !void {
    _ = try inspectDetailed(a, source, version, false, false, false, false, true);
}

fn inspect(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version, allow_formulas: bool, allow_named_fields: bool, retain_revision_signs: bool) !bool {
    return inspectDetailed(a, source, version, allow_formulas, allow_named_fields, retain_revision_signs, false, false);
}
fn inspectDetailed(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version, allow_formulas: bool, allow_named_fields: bool, retain_revision_signs: bool, retain_memos: bool, retain_company: bool) !bool {
    return inspectDetailedWith(a, source, version, allow_formulas, allow_named_fields, retain_revision_signs, retain_memos, retain_company, if (@import("builtin").is_test) null else {});
}
/// Test-only actual policy work; production has no work pointer or storage.
pub const OffsetWork = @import("source_record_offset_cursor.zig").Work;
pub fn validateOffsetMeasured(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version, work: *OffsetWork) !void {
    if (!@import("builtin").is_test) @compileError("offset measurements are test-only");
    _ = try inspectDetailedWith(a, source, version, false, false, false, false, false, work);
}
fn inspectDetailedWith(a: std.mem.Allocator, source: []const u8, version: @import("../version.zig").Version, allow_formulas: bool, allow_named_fields: bool, retain_revision_signs: bool, retain_memos: bool, retain_company: bool, work: if (@import("builtin").is_test) ?*OffsetWork else void) !bool {
    var formulas = false;
    var memos_checked = false;
    var forms: ?@import("form_source_retention.zig").Report = null;
    defer if (forms) |*value| value.deinit(a);
    var tree: ?@import("../body/tree.zig").Tree = null;
    var offsets: @import("source_record_offset_cursor.zig").Cursor = .{};
    defer if (tree) |*value| value.deinit(a);
    var it = framing.Iterator.init(source, .{});
    while (try it.next()) |entry| {
        const tag = std.enums.fromInt(body.Tag, entry.tag) orelse {
            if (entry.tag == 87) {
                if (tree == null) tree = try @import("../body/tree.zig").Tree.parseTextPreview(a, source, version, .{});
                const index = try offsets.find(tree.?, entry.offset, work);
                _ = try @import("control_data_policy.zig").validateRetainedNode(a, tree.?, index);
                continue;
            }
            if (objectRecord(entry.tag)) continue;
            return error.UnsupportedSectionRecord;
        };
        switch (tag) {
            .control_header => {
                const header = try body.ControlHeader.parse(entry.payload);
                if (header.id == controls.form_id) {
                    if (forms == null) forms = try @import("form_source_retention.zig").collect(a, source, version);
                    if (!forms.?.allows(entry.offset, entry.payload)) return error.SourceBindingMismatch;
                    continue;
                }
                const code = controls.expectedCode(header.id) orelse return error.UnsupportedSectionControl;
                if (retain_company and header.id == controls.id("%usr")) {
                    const classified = try @import("../body/retained_extended_field.zig").classify(header, version);
                    if (classified.kind != .company) return error.UnsupportedSectionControl;
                    continue;
                }
                if (retain_memos and try @import("memo_source_retention.zig").field(header)) {
                    if (!memos_checked) try @import("memo_source_retention.zig").inspect(a, source, version);
                    memos_checked = true;
                    continue;
                }
                // Cross-reference/custom fields can carry unresolved external
                // text positions. A local hyperlink alone is not that policy.
                if (allow_named_fields and retain_revision_signs and try @import("revision_sign_text_retention.zig").header(header)) {
                    // The text transaction separately validates the empty span.
                } else if (header.id == controls.id("%fmu") and allow_formulas) {
                    formulas = true;
                } else if ((header.id == controls.id("%clk") or header.id == controls.id("%bmk")) and allow_named_fields) {
                    _ = try @import("../body/field_start.zig").Properties.parse(header.properties);
                } else if (header.id == controls.id("%xrf") and allow_named_fields) {
                    const properties = try @import("../body/field_start.zig").Properties.parse(header.properties);
                    const view = try @import("../body/cross_reference_command.zig").View.parse(properties.command);
                    // What it shows is text until somebody works it out again, as in Hancom Office.
                    if (!try @import("cross_reference_format_retention.zig").local(view)) return error.UnsupportedSectionControl;
                } else if (code == 3 and header.id != controls.id("%hlk")) return error.UnsupportedSectionControl;
            },
            .memo_list => {
                if (!retain_memos) return error.UnsupportedSectionStructure;
                if (!memos_checked) try @import("memo_source_retention.zig").inspect(a, source, version);
                memos_checked = true;
            },
            else => {},
        }
    }
    return formulas;
}
