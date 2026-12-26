//! Splice boundaries for retained control tokens. Control semantics and owning
//! records remain the responsibility of source eligibility and linkage checks.
const std = @import("std");
const Text = @import("../body/text.zig").Text;
const content = @import("plain_text_content.zig");
const scalars = @import("../../text/scalars.zig");

/// Text characters that HWP5 stores as controls: tab, line break, hyphen and the
/// two fixed spaces. They own no record, so deleting the whole token is a text edit.
pub const character_mask: u32 = (1 << 9) | (1 << 10) | (1 << 24) | (1 << 30) | (1 << 31);
pub fn isCharacter(code: u16) bool {
    return code < 32 and character_mask & (@as(u32, 1) << @intCast(code)) != 0;
}

/// Whether [start, end) holds any control, including text characters.
pub fn contains(bytes: []const u8, start: u32, end: u32) !bool {
    var tokens = (try Text.parse(bytes)).tokens();
    while (try tokens.next()) |token| {
        if (token.start_unit >= end) return false;
        if (token.value == .control and token.start_unit + token.raw.len / 2 > start) return true;
    }
    return false;
}

pub const retained_mask: u32 = (1 << 2) | (1 << 3) | (1 << 4) | (1 << 8) | (1 << 9) | (1 << 10) | (1 << 11) | (1 << 13) | (1 << 16) | (1 << 17) | (1 << 18) | (1 << 21) | (1 << 22) | (1 << 23) | (1 << 24) | (1 << 30) | (1 << 31);

/// Retained tabs and known anchors. Source eligibility separately validates
/// extended control/header linkage and local hyperlink marker ownership.
pub fn validateRetainedText(bytes: []const u8) !void {
    const text = try Text.parse(bytes);
    var it = text.tokens();
    while (try it.next()) |token| switch (token.value) {
        .control => |c| {
            if (c.code == 8) {
                _ = try @import("../body/title_mark.zig").parse(c);
            } else if (c.code == 13) {
                if (token.start_unit + 1 != text.unitCount()) return error.UnsupportedTextControl;
            } else if (c.code >= 32 or retained_mask & (@as(u32, 1) << @intCast(c.code)) == 0)
                return error.UnsupportedTextControl;
        },
        .text => |raw| {
            var at = scalars.skipOrdinary(raw, 0);
            while (try scalars.read(raw, at, .utf16le)) |c| at = scalars.skipOrdinary(raw, c.end);
        },
    };
}

/// Every control except a text character is retained byte-for-byte, and so is the
/// final PARA_BREAK. Positions at either side of a control are valid; its interior is not.
pub fn validate(bytes: []const u8, start: u32, end: u32) !void {
    return validateTokens(bytes, start, end, true);
}
/// Formatting changes no text, so a range may hold whole controls but never cut one.
pub fn validateFormat(bytes: []const u8, start: u32, end: u32) !void {
    return validateTokens(bytes, start, end, false);
}
fn validateTokens(bytes: []const u8, start: u32, end: u32, deletes: bool) !void {
    const text = try Text.parse(bytes);
    if (bytes.len < 2 or std.mem.readInt(u16, bytes[bytes.len - 2 ..][0..2], .little) != 13)
        return error.UnsupportedParagraphTerminator;
    if (start > end or end > bytes.len / 2 - 1) return error.InvalidTextPosition;
    try content.boundary(bytes, start);
    try content.boundary(bytes, end);
    var tokens = text.tokens();
    while (try tokens.next()) |token| {
        if (token.value != .control) continue;
        const first = token.start_unit;
        const last = first + token.raw.len / 2;
        if ((start > first and start < last) or (end > first and end < last))
            return error.SplitControlToken;
        if (deletes and start < last and end > first and !isCharacter(token.value.control.code)) return error.UnsupportedControlDeletion;
    }
}

/// Ordered ordinary splices: same scalar/control authority as validate(), with
/// one forward control cursor. Caller validates retained text once beforehand.
/// Returns actual tokens visited for bounded work accounting.
pub fn validateIndependent(bytes: []const u8, edits: []const @import("../../model/independent_text_edits.zig").Edit) !if (@import("builtin").is_test) usize else void {
    return validateOrdered(bytes, edits, "start", "end", true);
}
pub fn validateFormattingRanges(bytes: []const u8, ranges: []const @import("../../model/formatting_patch.zig").Range) !if (@import("builtin").is_test) usize else void {
    return validateOrdered(bytes, ranges, "startUnit", "endUnit", false);
}
fn validateOrdered(bytes: []const u8, rows: anytype, comptime start_field: []const u8, comptime end_field: []const u8, comptime deletes: bool) !if (@import("builtin").is_test) usize else void {
    const text = try Text.parse(bytes);
    if (bytes.len < 2 or std.mem.readInt(u16, bytes[bytes.len - 2 ..][0..2], .little) != 13) return error.UnsupportedParagraphTerminator;
    var iterator = text.tokens();
    var control: ?@import("../body/text.zig").Token = null;
    var exhausted = false;
    var visited: if (@import("builtin").is_test) usize else void = if (@import("builtin").is_test) 0 else {};
    for (rows) |row| {
        const start = @field(row, start_field);
        const end = @field(row, end_field);
        if (start > end or end > bytes.len / 2 - 1) return error.InvalidTextPosition;
        try content.boundary(bytes, start);
        try content.boundary(bytes, end);
        while (true) {
            while (!exhausted and (control == null or control.?.start_unit + control.?.raw.len / 2 <= start)) {
                control = null;
                while (try iterator.next()) |token| {
                    if (@import("builtin").is_test) visited += 1;
                    if (token.value == .control) {
                        control = token;
                        break;
                    }
                } else exhausted = true;
            }
            const token = control orelse break;
            const first = token.start_unit;
            const last = first + token.raw.len / 2;
            if ((start > first and start < last) or (end > first and end < last)) return error.SplitControlToken;
            if (start >= last or end <= first) break;
            if (deletes and !isCharacter(token.value.control.code)) return error.UnsupportedControlDeletion;
            control = null;
        }
    }
    return visited;
}

/// Internal prefix/suffix projection on split drafts, not an ordinary delete.
pub fn validatePartition(bytes: []const u8, start: u32, end: u32) !void {
    const text = try Text.parse(bytes);
    var iterator = text.tokens();
    while (try iterator.next()) |token| if (token.value == .control) {
        if (token.raw.len != 2 or (token.value.control.code != 10 and token.value.control.code != 13)) return error.UnsupportedStructuralControl;
    };
    if (bytes.len < 2 or (start != 0 and end != bytes.len / 2 - 1)) return error.InvalidTextPosition;
    return validate(bytes, start, end);
}

test "control splice boundaries preserve inline payload and both edge positions" {
    const bytes = [_]u8{ 9, 0, 0xa0, 0x0f, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 9, 0, '-', 0, ' ', 0, 13, 0 };
    try validate(&bytes, 0, 0);
    try validate(&bytes, 8, 8);
    try validate(&bytes, 8, 10);
    for (1..8) |i| {
        try std.testing.expectError(error.SplitControlToken, validate(&bytes, @intCast(i), @intCast(i)));
        try std.testing.expectError(error.SplitControlToken, validate(&bytes, 0, @intCast(i)));
    }
    try validate(&bytes, 0, 8);
    try validate(&bytes, 0, 10);
    try std.testing.expectError(error.InvalidTextPosition, validate(&bytes, 10, 11));
    try std.testing.expect(try contains(&bytes, 0, 8));
    try std.testing.expect(!try contains(&bytes, 0, 0));
    try std.testing.expect(!try contains(&bytes, 8, 10));
}

test "control splice boundaries retain field markers and Unicode scalar boundaries" {
    const bytes = [_]u8{ 3, 0, 'k', 'l', 'h', '%', 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0x3d, 0xd8, 0, 0xde, 4, 0, 'k', 'l', 'h', 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 13, 0 };
    try validate(&bytes, 8, 10);
    try validate(&bytes, 10, 10);
    try std.testing.expectError(error.SplitSurrogatePair, validate(&bytes, 9, 9));
    try std.testing.expectError(error.UnsupportedControlDeletion, validate(&bytes, 8, 18));
    try std.testing.expectError(error.SplitControlToken, validate(&bytes, 8, 11));
}

test "control splice boundaries reject malformed framing and missing terminator" {
    try std.testing.expectError(error.InvalidTextSize, validate(&.{13}, 0, 0));
    try std.testing.expectError(error.UnsupportedParagraphTerminator, validate(&.{ 'x', 0 }, 0, 0));
    try std.testing.expectError(error.InvalidControlTerminator, validate(&.{ 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 8, 0, 13, 0 }, 0, 0));
}

test "control boundaries retain official nonbreaking and fixed width spaces and delete them whole" {
    const bytes = [_]u8{ 30, 0, 'x', 0, 31, 0, 13, 0 };
    try validateRetainedText(&bytes);
    for (0..4) |unit| try validate(&bytes, @intCast(unit), @intCast(unit));
    try validate(&bytes, 0, 1);
    try validate(&bytes, 0, 3);
    inline for (.{ 0, 25, 26, 27, 28, 29 }) |code| {
        try std.testing.expectError(error.UnsupportedTextControl, validateRetainedText(&.{ code, 0, 13, 0 }));
    }
    try std.testing.expect(retained_mask & (@as(u32, 1) << 30) != 0);
    try std.testing.expect(retained_mask & (@as(u32, 1) << 31) != 0);
}

test "control boundaries delete the official hyphen but do not split at it" {
    const bytes = [_]u8{ 'a', 0, 24, 0, 'b', 0, 13, 0 };
    try validateRetainedText(&bytes);
    for (0..4) |unit| try validate(&bytes, @intCast(unit), @intCast(unit));
    try validate(&bytes, 0, 1);
    try validate(&bytes, 2, 3);
    try validate(&bytes, 1, 2);
    try validate(&bytes, 0, 3);
    try std.testing.expectError(error.UnsupportedStructuralControl, validatePartition(&bytes, 0, 1));
    try std.testing.expect(retained_mask & (@as(u32, 1) << 24) != 0);
}

test "control boundaries preserve observed title slot and reject deletion and unknown inline IDs" {
    var bytes = [_]u8{ 8, 0, 't', 'i', 't', 'M', 0, 0, 0, 0, 0, 0, 0, 0, 8, 0, 'x', 0, 13, 0 };
    try validateRetainedText(&bytes);
    try validate(&bytes, 0, 0);
    try validate(&bytes, 8, 8);
    try validate(&bytes, 8, 9);
    for (1..8) |unit| try std.testing.expectError(error.SplitControlToken, validate(&bytes, @intCast(unit), @intCast(unit)));
    try std.testing.expectError(error.UnsupportedControlDeletion, validate(&bytes, 0, 8));
    bytes[2] = 'x';
    try std.testing.expectError(error.UnsupportedTitleMark, validateRetainedText(&bytes));
    bytes[2] = 't';
    bytes[6] = 1;
    try std.testing.expectError(error.UnsupportedTitleMarkData, validateRetainedText(&bytes));
}

test "control splice boundaries delete line breaks alone and with the text around them" {
    const bytes = [_]u8{ 'a', 0, 10, 0, 'b', 0, 13, 0 };
    try validateRetainedText(&bytes);
    try validate(&bytes, 0, 0);
    try validate(&bytes, 1, 1);
    try validate(&bytes, 2, 2);
    try validate(&bytes, 2, 3);
    try validate(&bytes, 1, 2);
    try validate(&bytes, 0, 3);
}

test "control splice boundaries check every control inside one edit" {
    const Edit = @import("../../model/independent_text_edits.zig").Edit;
    const tab = [_]u8{ 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 0 };
    const field = [_]u8{ 3, 0, 'k', 'l', 'h', '%', 0, 0, 0, 0, 0, 0, 0, 0, 3, 0 };
    const bytes = [_]u8{ 'a', 0 } ++ tab ++ [_]u8{ 'b', 0, 10, 0 } ++ field ++ [_]u8{ 13, 0 };
    _ = try validateIndependent(&bytes, &[_]Edit{ .{ .start = 0, .end = 9, .text = "" }, .{ .start = 10, .end = 11, .text = "" }, .{ .start = 19, .end = 19, .text = "" } });
    try std.testing.expectError(error.UnsupportedControlDeletion, validateIndependent(&bytes, &[_]Edit{.{ .start = 0, .end = 19, .text = "" }}));
    try std.testing.expectError(error.UnsupportedControlDeletion, validate(&bytes, 0, 19));
    try std.testing.expectError(error.SplitControlToken, validateIndependent(&bytes, &[_]Edit{ .{ .start = 0, .end = 1, .text = "" }, .{ .start = 9, .end = 12, .text = "" } }));
}

test "control split projections permit only prefix or suffix movement of line breaks" {
    const bytes = [_]u8{ 'A', 0, 10, 0, 'B', 0, 10, 0, 'C', 0, 13, 0 };
    for (0..6) |cut| {
        try validatePartition(&bytes, 0, @intCast(cut));
        try validatePartition(&bytes, @intCast(cut), 5);
    }
    try std.testing.expectError(error.InvalidTextPosition, validatePartition(&bytes, 1, 2));
    try std.testing.expectError(error.InvalidTextPosition, validatePartition(&bytes, 0, 6));
    try validate(&bytes, 0, 5);
    const tab = [_]u8{ 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 0, 13, 0 };
    try std.testing.expectError(error.UnsupportedStructuralControl, validatePartition(&tab, 0, 8));
}
