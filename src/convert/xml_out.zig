//! 만들어 가는 XML 글. 글과 속성값은 HWP5의 UTF-16LE 바이트를 그대로 받아 옮긴다.
const std = @import("std");

pub const Out = struct {
    a: std.mem.Allocator,
    list: std.ArrayList(u8) = .empty,

    pub fn deinit(self: *Out) void {
        self.list.deinit(self.a);
        self.* = undefined;
    }

    pub fn raw(self: *Out, bytes: []const u8) !void {
        try self.list.appendSlice(self.a, bytes);
    }

    pub fn print(self: *Out, comptime format: []const u8, args: anytype) !void {
        try self.list.print(self.a, format, args);
    }

    /// 짝이 없는 대리 문자는 대체 글자로, XML이 받지 않는 글자는 빼고 적는다.
    pub fn text(self: *Out, utf16: []const u8) !void {
        var offset: usize = 0;
        while (offset + 1 < utf16.len) : (offset += 2) {
            const high = std.mem.readInt(u16, utf16[offset..][0..2], .little);
            var scalar: u21 = high;
            if (high >= 0xd800 and high < 0xe000) {
                scalar = 0xfffd;
                if (high < 0xdc00 and offset + 3 < utf16.len) {
                    const low = std.mem.readInt(u16, utf16[offset + 2 ..][0..2], .little);
                    if (low >= 0xdc00 and low < 0xe000) {
                        scalar = 0x10000 + (@as(u21, high - 0xd800) << 10) + (low - 0xdc00);
                        offset += 2;
                    }
                }
            }
            try self.character(scalar);
        }
    }

    pub fn character(self: *Out, scalar: u21) !void {
        switch (scalar) {
            '&' => try self.raw("&amp;"),
            '<' => try self.raw("&lt;"),
            '>' => try self.raw("&gt;"),
            '"' => try self.raw("&quot;"),
            '\r' => try self.raw("&#13;"),
            '\n' => try self.raw("&#10;"),
            '\t' => try self.raw("&#9;"),
            0...8, 11, 12, 14...31, 0xfffe, 0xffff => {},
            else => {
                var buffer: [4]u8 = undefined;
                const length = std.unicode.utf8Encode(scalar, &buffer) catch return;
                try self.raw(buffer[0..length]);
            },
        }
    }

    pub fn unit(self: *Out, value: u16) !void {
        if (value != 0 and (value < 0xd800 or value >= 0xe000)) try self.character(value);
    }

    /// COLORREF는 빨강이 낮은 바이트다. 맨 위 바이트가 채워진 값은 색 없음이거나 투명 값이다.
    pub fn color(self: *Out, value: u32) !void {
        if (value == 0xffffffff) return self.raw("none");
        const rgb = ((value & 0xff) << 16) | (value & 0xff00) | ((value >> 16) & 0xff);
        if (value >> 24 != 0) return self.print("#{X:0>2}{X:0>6}", .{ value >> 24, rgb });
        try self.print("#{X:0>6}", .{rgb});
    }

    /// 소수 여섯 자리까지 적고 끝의 0은 뺀다.
    pub fn number(self: *Out, value: f64) !void {
        if (!std.math.isFinite(value) or @abs(value) > 1e15) return self.raw("0");
        var buffer: [64]u8 = undefined;
        var digits: []const u8 = try std.fmt.bufPrint(&buffer, "{d:.6}", .{value});
        while (digits[digits.len - 1] == '0') digits.len -= 1;
        if (digits[digits.len - 1] == '.') digits.len -= 1;
        try self.raw(if (std.mem.eql(u8, digits, "-0")) "0" else digits);
    }
};

test "옮긴 글은 XML 글자와 대리 문자를 지킨다" {
    var out: Out = .{ .a = std.testing.allocator };
    defer out.deinit();
    try out.text(std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral("가<&\"😀")));
    try out.text(&.{ 0x01, 0x00, 0x3d, 0xd8 });
    try out.color(0x000000ff);
    try out.color(0xffffffff);
    try out.number(0.4008670001);
    try out.number(-3);
    try std.testing.expectEqualStrings("가&lt;&amp;&quot;😀\u{fffd}#FF0000none0.400867-3", out.list.items);
}
