const std = @import("std");
pub const Encoding = enum { utf8, utf16le, utf16be };
pub const Scalar = struct { value: u21, start: usize, end: usize };
/// The next UTF-16LE unit from `offset` that is a surrogate or below U+0020. The
/// units it passes need no decoding, which long paragraphs would spend their time on.
pub fn skipOrdinary(bytes: []const u8, offset: usize) usize {
    var at = offset;
    while (at < bytes.len and bytes.len - at >= 2) : (at += 2) {
        if (bytes[at + 1] == 0) {
            if (bytes[at] < 32) break;
        } else if (bytes[at + 1] & 0xf8 == 0xd8) break;
    }
    return at;
}
/// Strict Unicode scalar decoding, without document-specific character policy.
pub fn read(bytes: []const u8, offset: usize, encoding: Encoding) !?Scalar {
    if (offset > bytes.len) return error.UnexpectedEnd;
    if (offset == bytes.len) return null;
    const rest = bytes[offset..];
    if (encoding == .utf8) {
        if (rest[0] < 0x80) return .{ .value = rest[0], .start = offset, .end = offset + 1 };
        const n = std.unicode.utf8ByteSequenceLength(rest[0]) catch return error.InvalidUnicodeEncoding;
        if (n > rest.len) return error.UnexpectedEnd;
        const c = std.unicode.utf8Decode(rest[0..n]) catch return error.InvalidUnicodeEncoding;
        return .{ .value = c, .start = offset, .end = offset + n };
    }
    if (rest.len < 2) return error.UnexpectedEnd;
    const order: std.builtin.Endian = if (encoding == .utf16le) .little else .big;
    const first = std.mem.readInt(u16, rest[0..2], order);
    if (first >= 0xdc00 and first <= 0xdfff) return error.InvalidUnicodeEncoding;
    if (first < 0xd800 or first > 0xdbff) return .{ .value = first, .start = offset, .end = offset + 2 };
    if (rest.len < 4) return error.UnexpectedEnd;
    const second = std.mem.readInt(u16, rest[2..4], order);
    if (second < 0xdc00 or second > 0xdfff) return error.InvalidUnicodeEncoding;
    return .{ .value = 0x10000 + (@as(u21, first - 0xd800) << 10) + (second - 0xdc00), .start = offset, .end = offset + 4 };
}

test "ordinary UTF-16 units end at a surrogate, a control or a cut unit" {
    const bytes = std.mem.sliceAsBytes(&[_]u16{ 'a', 0xac00, 0x2000, 0xd83d, 0xde00, 'b', 9, 0xe000, 0xffff });
    try std.testing.expectEqual(@as(usize, 6), skipOrdinary(bytes, 0));
    try std.testing.expectEqual(@as(usize, 6), skipOrdinary(bytes, 6));
    try std.testing.expectEqual(@as(usize, 8), skipOrdinary(bytes, 8));
    try std.testing.expectEqual(@as(usize, 12), skipOrdinary(bytes, 10));
    try std.testing.expectEqual(bytes.len, skipOrdinary(bytes, 14));
    try std.testing.expectEqual(@as(usize, 2), skipOrdinary(bytes[0..3], 0));
    try std.testing.expectEqual(@as(usize, 0), skipOrdinary(bytes[0..0], 0));
    try std.testing.expectEqual(@as(usize, 4), skipOrdinary(bytes[0..2], 4));
}
