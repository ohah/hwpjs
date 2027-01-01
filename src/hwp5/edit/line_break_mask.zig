//! PARA_HEADER mask for text characters stored as control tokens.
//! Unrelated control bits remain raw source data.
const std = @import("std");
const Token = @import("../../model/document.zig").Token;
const Header = @import("../body/paragraph_header.zig").Header;
const tab: u32 = 1 << 9;
const line_break: u32 = 1 << 10;
const characters = @import("control_boundaries.zig").character_mask;
const retained = characters & ~(tab | line_break);

/// New paragraphs can inherit their header from an unrelated template.
pub fn write(header: []u8, tokens: []const Token) !void {
    return patch(header, tokens, null);
}

/// On an existing paragraph, keep even noncanonical flags for untouched
/// hyphens and spaces. Only a change of presence can alter those bits.
pub fn writeEdited(header: []u8, tokens: []const Token, source: []const u8) !void {
    return patch(header, tokens, source);
}

fn patch(header: []u8, tokens: []const Token, source: ?[]const u8) !void {
    if (header.len < Header.control_mask_offset + 4) return error.UnexpectedEnd;
    var present: u32 = 0;
    for (tokens) |token| {
        if (token.kind != .control) continue;
        if (token.raw.len < 2) return error.InvalidTextSize;
        const code = std.mem.readInt(u16, token.raw[0..2], .little);
        if (!@import("control_boundaries.zig").isCharacter(code)) continue;
        const length: usize = if (code == 9) 16 else 2;
        if (token.raw.len != length) return error.InvalidControlSize;
        present |= @as(u32, 1) << @intCast(code);
    }
    const field = header[Header.control_mask_offset..][0..4];
    const original = std.mem.readInt(u32, field, .little);
    var update = characters;
    if (source) |bytes| {
        if ((original ^ present) & retained != 0) {
            var before: u32 = 0;
            var it = try @import("../body/text.zig").Iterator.init(bytes);
            while (try it.next()) |t| {
                if (t.value == .control) before |= @as(u32, 1) << @intCast(t.value.control.code);
            }
            update = tab | line_break | ((before ^ present) & retained);
        }
    }
    std.mem.writeInt(u32, field, (original & ~update) | (present & update), .little);
}

test "tab and line break masks patch only their bits and refuse malformed input atomically" {
    var header: [28]u8 = @splat(0xa5);
    const before = header;
    var raw = [_]u8{ 10, 0 };
    const token: Token = .{ .start_unit = 0, .kind = .control, .encoding = .utf16le, .raw = &raw };
    try writeEdited(&header, &.{token}, "");
    try std.testing.expectEqual(@as(u32, 0xa5a5a5a5 | line_break), std.mem.readInt(u32, header[4..8], .little));
    try std.testing.expectEqualSlices(u8, before[0..4], header[0..4]);
    try std.testing.expectEqualSlices(u8, before[8..], header[8..]);
    try writeEdited(&header, &.{}, "");
    try std.testing.expectEqual(@as(u32, 0xa5a5a5a5 & ~line_break), std.mem.readInt(u32, header[4..8], .little));
    var tab_raw: [16]u8 = @splat(0);
    tab_raw[0] = 9;
    tab_raw[14] = 9;
    var tab_token = token;
    tab_token.raw = &tab_raw;
    try writeEdited(&header, &.{tab_token}, "");
    try std.testing.expectEqual(@as(u32, 0xa5a5a5a5 & ~line_break | tab), std.mem.readInt(u32, header[4..8], .little));
    const unchanged = header;
    var malformed = token;
    var invalid = [_]u8{ 10, 0, 0, 0 };
    malformed.raw = &invalid;
    try std.testing.expectError(error.InvalidControlSize, write(&header, &.{malformed}));
    try std.testing.expectEqualSlices(u8, &unchanged, &header);
    try std.testing.expectError(error.UnexpectedEnd, write(header[0..7], &.{token}));
}

test "character masks track the last copy, preserve unrelated flags and ignore control payloads" {
    const field = Header.control_mask_offset;
    const other: u32 = 1 << 2;
    var header: [28]u8 = @splat(0);
    const mask = header[field..][0..4];
    for ([_]u8{ 24, 30, 31 }) |code| {
        const bit = @as(u32, 1) << @intCast(code);
        var raw = [_]u8{ code, 0 };
        const one: Token = .{ .start_unit = 0, .kind = .control, .encoding = .utf16le, .raw = &raw };
        const two = [_]u8{ code, 0, code, 0, 13, 0 };
        std.mem.writeInt(u32, mask, other | bit, .little);
        try writeEdited(&header, &.{one}, &two);
        try std.testing.expectEqual(other | bit, std.mem.readInt(u32, mask, .little));
        try writeEdited(&header, &.{}, &two);
        try std.testing.expectEqual(other, std.mem.readInt(u32, mask, .little));
        try writeEdited(&header, &.{one}, &two);
        try std.testing.expectEqual(other, std.mem.readInt(u32, mask, .little));
        try write(&header, &.{one});
        try std.testing.expectEqual(other | bit, std.mem.readInt(u32, mask, .little));
        const embedded = [_]u8{ 9, 0, code, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 0, 13, 0 };
        try writeEdited(&header, &.{}, &embedded);
        try std.testing.expectEqual(other | bit, std.mem.readInt(u32, mask, .little));
        const unchanged = header;
        try std.testing.expectError(error.InvalidTextSize, writeEdited(&header, &.{}, &.{code}));
        try std.testing.expectEqualSlices(u8, &unchanged, &header);
        try write(&header, &.{});
        try std.testing.expectEqual(other, std.mem.readInt(u32, mask, .little));
    }
}
