//! Narrow PARA_HEADER mask patch for the tab and the line break, which editing can add and
//! remove. Unrelated control bits remain raw source data.
const std = @import("std");
const Token = @import("../../model/document.zig").Token;
const Header = @import("../body/paragraph_header.zig").Header;
const tab: u32 = 1 << 9;
const line_break: u32 = 1 << 10;

pub fn write(header: []u8, tokens: []const Token) !void {
    if (header.len < Header.control_mask_offset + 4) return error.UnexpectedEnd;
    var present: u32 = 0;
    for (tokens) |token| {
        if (token.kind != .control) continue;
        if (token.raw.len < 2) return error.InvalidTextSize;
        switch (std.mem.readInt(u16, token.raw[0..2], .little)) {
            9 => {
                if (token.raw.len != 16) return error.InvalidControlSize;
                present |= tab;
            },
            10 => {
                if (token.raw.len != 2) return error.InvalidControlSize;
                present |= line_break;
            },
            else => {},
        }
    }
    const field = header[Header.control_mask_offset..][0..4];
    const original = std.mem.readInt(u32, field, .little);
    std.mem.writeInt(u32, field, (original & ~(tab | line_break)) | present, .little);
}

test "tab and line break masks patch only their bits and refuse malformed input atomically" {
    var header: [28]u8 = @splat(0xa5);
    const before = header;
    var raw = [_]u8{ 10, 0 };
    const token: Token = .{ .start_unit = 0, .kind = .control, .encoding = .utf16le, .raw = &raw };
    try write(&header, &.{token});
    try std.testing.expectEqual(@as(u32, 0xa5a5a5a5 | line_break), std.mem.readInt(u32, header[4..8], .little));
    try std.testing.expectEqualSlices(u8, before[0..4], header[0..4]);
    try std.testing.expectEqualSlices(u8, before[8..], header[8..]);
    try write(&header, &.{});
    try std.testing.expectEqual(@as(u32, 0xa5a5a5a5 & ~line_break), std.mem.readInt(u32, header[4..8], .little));
    var tab_raw: [16]u8 = @splat(0);
    tab_raw[0] = 9;
    tab_raw[14] = 9;
    var tab_token = token;
    tab_token.raw = &tab_raw;
    try write(&header, &.{tab_token});
    try std.testing.expectEqual(@as(u32, 0xa5a5a5a5 & ~line_break | tab), std.mem.readInt(u32, header[4..8], .little));
    const unchanged = header;
    var malformed = token;
    var invalid = [_]u8{ 10, 0, 0, 0 };
    malformed.raw = &invalid;
    try std.testing.expectError(error.InvalidControlSize, write(&header, &.{malformed}));
    try std.testing.expectEqualSlices(u8, &unchanged, &header);
    try std.testing.expectError(error.UnexpectedEnd, write(header[0..7], &.{token}));
}
