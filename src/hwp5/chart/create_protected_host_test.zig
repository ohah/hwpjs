//! A nested paragraph alone no longer rules out a chart. Check that the
//! retained click field protects this list, then require that exact refusal.
const std = @import("std");
const retained = @import("../edit/click_retained_fixture.zig");
const text = @import("../edit/plain_text_content.zig");
const Tables = @import("../edit/created_table_values.zig").Values;

pub fn expectRetainedClick(input: @import("create_request.zig").Request) !void {
    const a = std.testing.allocator;
    const raw = try retained.bytes(a);
    defer a.free(raw);
    const before = try a.dupe(u8, raw);
    defer a.free(before);
    var document = try @import("../model_projection.zig").fromDecodedSections(a, retained.version, &.{raw});
    defer document.deinit(a);
    const section = &document.sections[0];
    var protection = try @import("../edit/text_source_protection.zig").read(a, &.{raw}, retained.version, 0, section.*);
    defer protection.deinit(a);
    try std.testing.expectEqual(.retained_click, protection.mode);
    try std.testing.expectEqual(@as(?usize, 1), protection.retained_headers);
    try std.testing.expectEqualSlices(bool, &.{ false, true }, protection.protected_paragraphs);

    const paragraph = section.paragraphs[1];
    try std.testing.expect(paragraph.parent_node != null);
    const expected = try text.textBytes(a, paragraph);
    defer a.free(expected);
    var request = input;
    request.target.anchor = .{ .host = .{ .original_node = try paragraph.originalNode() }, .unit = 8 };
    request.expected_text_utf16le = expected;
    try std.testing.expectError(error.UnsupportedChartProtectedHost, @import("create_session.zig").prepare(a, &.{raw}, &document, &[_]Tables{.{}}, .{}, retained.version, request, 1, .{
        .paragraphs = .{ .char_shapes = 1, .para_shapes = 1, .styles = 1 },
        .border_count = 1,
    }, .{ .max_cells = 16, .max_bytes = 1048576 }));
    const after = try text.textBytes(a, section.paragraphs[1]);
    defer a.free(after);
    try std.testing.expectEqualSlices(u8, expected, after);
    try std.testing.expectEqualSlices(u8, before, raw);
}
