//! What a file says about itself: its title, its author and the like. Both formats keep the same
//! values apart from the text.
const std = @import("std");

pub const Text = enum { title, subject, author, keywords, description };
pub const texts = std.enums.values(Text);
const max_text_bytes = 16 * 1024;
/// The end of the year 9999.
pub const max_time = 253402300799999;

/// Null keeps what the file has.
pub const Values = struct {
    title: ?[]const u8 = null,
    subject: ?[]const u8 = null,
    author: ?[]const u8 = null,
    keywords: ?[]const u8 = null,
    description: ?[]const u8 = null,
    /// Milliseconds since 1970 in UTC.
    created: ?u64 = null,

    pub fn text(self: Values, which: Text) ?[]const u8 {
        return switch (which) {
            inline else => |name| @field(self, @tagName(name)),
        };
    }
};
/// Textual date (PID 20) is independent of the two UTC timestamps.
pub const LocalTimes = [2][]const u8;
pub const Summary = struct {
    fields: Observed,
    date_text: []const u8 = "",
    local_times: LocalTimes = .{ "", "" },
};

/// Check calendar fields without assigning a time zone to the original text.
pub fn localClock(text: []const u8) []const u8 {
    if (text.len == 19) {
        if (text[10] != ' ' and text[10] != 'T') return "";
    } else if (text.len != 20 or !std.mem.eql(u8, text[10..12], "\u{a0}")) return "";
    var iso: [20]u8 = undefined;
    @memcpy(iso[0..10], text[0..10]);
    iso[10] = 'T';
    @memcpy(iso[11..19], text[text.len - 8 ..]);
    iso[19] = 'Z';
    const time = fromIsoTime(&iso) orelse return "";
    var canonical: [20]u8 = undefined;
    if (time > max_time or !std.mem.eql(u8, isoTime(&canonical, time), &iso)) return "";
    return text;
}

pub const Observed = struct {
    title: []const u8 = "",
    subject: []const u8 = "",
    author: []const u8 = "",
    keywords: []const u8 = "",
    description: []const u8 = "",
    created: ?u64 = null,
    /// When it was last saved, and by whom.
    modified: ?u64 = null,
    saved_by: []const u8 = "",
};

pub fn validate(value: Values) !void {
    var any = value.created != null;
    for (texts) |which| if (value.text(which)) |text| {
        any = true;
        if (text.len > max_text_bytes) return error.LimitExceeded;
        if (!std.unicode.utf8ValidateSlice(text)) return error.InvalidControlInsertRequest;
        for (text) |byte| if (byte < ' ' and !(which == .description and byte == '\n')) return error.InvalidControlInsertRequest;
    };
    if (!any or (value.created orelse 0) > max_time) return error.InvalidControlInsertRequest;
}

const epoch_1601 = 11644473600000;
/// 100 nanoseconds since 1601, the time of Windows files.
pub fn fileTime(milliseconds: u64) u64 {
    return (milliseconds + epoch_1601) * 10000;
}
pub fn fromFileTime(value: u64) ?u64 {
    const milliseconds = value / 10000;
    return if (milliseconds < epoch_1601 or milliseconds - epoch_1601 > max_time) null else milliseconds - epoch_1601;
}

/// "2026-04-14T12:36:44Z"
pub fn isoTime(buffer: *[20]u8, milliseconds: u64) []const u8 {
    const seconds: std.time.epoch.EpochSeconds = .{ .secs = milliseconds / 1000 };
    const year = seconds.getEpochDay().calculateYearDay();
    const month = year.calculateMonthDay();
    const day = seconds.getDaySeconds();
    return std.fmt.bufPrint(buffer, "{d:0>4}-{d:0>2}-{d:0>2}T{d:0>2}:{d:0>2}:{d:0>2}Z", .{ year.year, month.month.numeric(), month.day_index + 1, day.getHoursIntoDay(), day.getMinutesIntoHour(), day.getSecondsIntoMinute() }) catch unreachable;
}
pub fn fromIsoTime(text: []const u8) ?u64 {
    if (text.len < 19 or text[4] != '-' or text[7] != '-' or text[10] != 'T' or text[13] != ':' or text[16] != ':') return null;
    const at = struct {
        fn number(raw: []const u8, from: usize, to: usize) ?u32 {
            return std.fmt.parseInt(u32, raw[from..to], 10) catch null;
        }
    }.number;
    const year = at(text, 0, 4) orelse return null;
    const month = at(text, 5, 7) orelse return null;
    const day = at(text, 8, 10) orelse return null;
    const hour = at(text, 11, 13) orelse return null;
    const minute = at(text, 14, 16) orelse return null;
    const second = at(text, 17, 19) orelse return null;
    if (year < 1970 or month == 0 or month > 12 or day == 0 or day > 31 or hour > 23 or minute > 59 or second > 59) return null;
    var days: u64 = 0;
    for (1970..year) |one| days += std.time.epoch.getDaysInYear(@intCast(one));
    for (1..month) |one| days += std.time.epoch.getDaysInMonth(@intCast(year), @fromBackingInt(@as(u4, @intCast(one))));
    return ((days + day - 1) * 86400 + hour * 3600 + minute * 60 + second) * 1000;
}

test "times of a file go through both forms" {
    const t = std.testing;
    var buffer: [20]u8 = undefined;
    for ([_]u64{ 0, 951782400000, 1776170204000, max_time / 1000 * 1000 }) |time| {
        try t.expectEqual(time, fromIsoTime(isoTime(&buffer, time)).?);
        try t.expectEqual(time, fromFileTime(fileTime(time)).?);
    }
    try t.expectEqualStrings("2026-04-14T12:36:44Z", isoTime(&buffer, 1776170204841));
    try t.expectEqual(@as(?u64, null), fromIsoTime("2026-13-14T12:36:44Z"));
    try validate(.{ .title = "제목", .description = "한 줄\n두 줄" });
    try t.expectError(error.InvalidControlInsertRequest, validate(.{}));
    try t.expectError(error.InvalidControlInsertRequest, validate(.{ .title = "a\nb" }));
}
