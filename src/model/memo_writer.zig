//! Who wrote a memo and when. Both formats keep this in the command of the memo field.
const std = @import("std");
const max_name = 256;
/// 1970 on a clock that counts milliseconds since 1601, and the end of the year 9999 since 1970.
const epoch = 11644473600000;
const max_created = 253402300799999;

pub const Writer = struct {
    bytes: [max_name]u8 = @splat(0),
    len: usize = 0,
    /// Milliseconds since 1970 in UTC.
    created: ?u64 = null,

    pub fn name(self: *const Writer) []const u8 {
        return self.bytes[0..self.len];
    }

    pub fn jsonStringify(self: Writer, writer: anytype) !void {
        try writer.write(.{ .name = self.name(), .created = self.created });
    }
};

/// Reads `MEMO/shape/number/low/high/name/\;;`. The two numbers are the halves of a time in units of
/// 100 nanoseconds since 1601. Null for another form, and when neither a name nor a time is there.
pub fn read(command: []const u8) ?Writer {
    var parts = std.mem.splitScalar(u8, command, '/');
    if (!std.mem.eql(u8, parts.first(), "MEMO")) return null;
    _ = parts.next() orelse return null;
    _ = parts.next() orelse return null;
    const low = std.fmt.parseInt(u32, parts.next() orelse return null, 10) catch 0;
    const high = std.fmt.parseInt(u32, parts.next() orelse return null, 10) catch 0;
    const rest = parts.rest();
    var result: Writer = .{};
    const name = rest[0 .. std.mem.lastIndexOfScalar(u8, rest, '/') orelse return null];
    if (name.len <= max_name and std.unicode.utf8ValidateSlice(name)) {
        @memcpy(result.bytes[0..name.len], name);
        result.len = name.len;
    }
    const time = (@as(u64, high) << 32 | low) / 10000;
    if (time > epoch and time - epoch <= max_created) result.created = time - epoch;
    return if (result.len == 0 and result.created == null) null else result;
}

test "the command of a memo tells who wrote it and when" {
    const t = std.testing;
    const saved = read("MEMO/65535/1/1517431184/31247371/user/\\;;").?;
    try t.expectEqualStrings("user", saved.name());
    // 14 April 2026, 21:36:44 in Korea.
    try t.expectEqual(@as(?u64, 1776170204841), saved.created);
    const json = try std.json.Stringify.valueAlloc(t.allocator, saved, .{});
    defer t.allocator.free(json);
    try t.expectEqualStrings("{\"name\":\"user\",\"created\":1776170204841}", json);
    const timeless = read("MEMO/65535/1/0/0/김 검토/\\;;").?;
    try t.expectEqualStrings("김 검토", timeless.name());
    try t.expectEqual(@as(?u64, null), timeless.created);
    try t.expectEqualStrings("", read("MEMO/65535/1/1517431184/31247371//\\;;").?.name());
    try t.expectEqual(@as(u64, 0), read("MEMO/65535/1/4294967295/4294967295/x/\\;;").?.created orelse 0);
    for ([_][]const u8{ "", "MEMO", "MEMO/65535/1/0/0//\\;;", "MEMO/65535/1/2/3", "CLICK/65535/1/2/3/a/\\;;" }) |other|
        try t.expect(read(other) == null);
    const long: [max_name + 1]u8 = @splat('a');
    try t.expect(read("MEMO/65535/1/0/0/" ++ long ++ "/\\;;") == null);
}
