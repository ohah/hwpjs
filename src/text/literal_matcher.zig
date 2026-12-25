//! Query-local linear matching of literal text. UTF-8 inputs must be validated by the caller.
//! `packages/core/src/state/text-matcher.ts` finds the same matches in the browser.
const std = @import("std");
pub const Match = struct { start: u32, end: u32, from: usize, to: usize };
pub const Options = struct {
    match_case: bool = true,
    /// No letter or digit goes on before or behind the match.
    whole_word: bool = false,
    /// Spaces count neither in the query nor inside a match.
    ignore_space: bool = false,
};

pub fn isSpace(code: u21) bool {
    return code == ' ' or code == 0xa0 or code == 0x2007 or code == 0x3000;
}

/// Letters with one small form of the same length.
pub fn fold(code: u21) u21 {
    return switch (code) {
        'A'...'Z', 0xc0...0xd6, 0xd8...0xde, 0x391...0x3a1, 0x3a3...0x3ab, 0x410...0x42f, 0xff21...0xff3a => code + 0x20,
        0x400...0x40f => code + 0x50,
        0x2160...0x216f => code + 0x10,
        0x24b6...0x24cf => code + 0x1a,
        else => code,
    };
}

pub fn isWord(code: u21) bool {
    return switch (code) {
        '0'...'9', 'A'...'Z', 'a'...'z', '_', 0xaa, 0xb5, 0xba, 0xc0...0xd6, 0xd8...0xf6, 0xf8...0x1fff => true,
        0x2150...0x218f, 0x3005...0x3007, 0x3021...0x3029, 0x3031...0x3035, 0x3040...0xdfff, 0xf900...0xfeff => true,
        0xff10...0xff19, 0xff21...0xff3a, 0xff41...0xff5a, 0xff66...0xffdc, 0x20000...0x3ffff => true,
        else => false,
    };
}

fn units(code: u21) u32 {
    return if (code >= 0x10000) 2 else 1;
}

fn codeAt(text: []const u8, at: usize) u21 {
    const length = std.unicode.utf8ByteSequenceLength(text[at]) catch unreachable;
    return std.unicode.utf8Decode(text[at..][0..length]) catch unreachable;
}

fn before(text: []const u8, at: usize) usize {
    var from = at - 1;
    while (text[from] & 0xc0 == 0x80) from -= 1;
    return from;
}

pub const Matcher = struct {
    query: []const u21,
    prefix: []usize,
    options: Options,

    pub fn init(a: std.mem.Allocator, query: []const u8, options: Options) !Matcher {
        if (query.len == 0) return error.InvalidSearchQuery;
        if (try @import("../model/independent_text_edits.zig").utf16Units(query) > 200000) return error.LimitExceeded;
        var chosen = options;
        var codes: std.ArrayList(u21) = .empty;
        errdefer codes.deinit(a);
        // Nothing but spaces can only be looked for as it is.
        for (0..2) |_| {
            var at: usize = 0;
            while (at < query.len) : (at += std.unicode.utf8ByteSequenceLength(query[at]) catch unreachable) {
                const code = codeAt(query, at);
                if (chosen.ignore_space and isSpace(code)) continue;
                try codes.append(a, if (chosen.match_case) code else fold(code));
            }
            if (codes.items.len != 0) break;
            chosen.ignore_space = false;
        }
        const prefix = try a.alloc(usize, codes.items.len);
        errdefer a.free(prefix);
        @memset(prefix, 0);
        var matched: usize = 0;
        for (1..codes.items.len) |index| {
            while (matched != 0 and codes.items[index] != codes.items[matched]) matched = prefix[matched - 1];
            if (codes.items[index] == codes.items[matched]) matched += 1;
            prefix[index] = matched;
        }
        return .{ .query = try codes.toOwnedSlice(a), .prefix = prefix, .options = chosen };
    }
    pub fn deinit(self: *Matcher, a: std.mem.Allocator) void {
        a.free(self.query);
        a.free(self.prefix);
        self.* = undefined;
    }
    pub fn scan(self: *const Matcher, text: []const u8) Iterator {
        return .{ .matcher = self, .text = text };
    }
};
pub const Iterator = struct {
    matcher: *const Matcher,
    text: []const u8,
    offset: usize = 0,
    matched: usize = 0,
    units: u32 = 0,

    pub fn next(self: *Iterator) ?Match {
        const options = self.matcher.options;
        const query = self.matcher.query;
        while (self.offset < self.text.len) {
            const code = codeAt(self.text, self.offset);
            self.offset += std.unicode.utf8ByteSequenceLength(self.text[self.offset]) catch unreachable;
            self.units += units(code);
            if (options.ignore_space and isSpace(code)) continue;
            const wanted = if (options.match_case) code else fold(code);
            while (self.matched != 0 and wanted != query[self.matched]) self.matched = self.matcher.prefix[self.matched - 1];
            if (wanted == query[self.matched]) self.matched += 1;
            if (self.matched != query.len) continue;
            const match = self.found();
            if (options.whole_word and !self.whole(match)) {
                self.matched = self.matcher.prefix[self.matched - 1];
                continue;
            }
            self.matched = 0;
            return match;
        }
        return null;
    }

    fn found(self: *const Iterator) Match {
        var from = self.offset;
        var start = self.units;
        var left = self.matcher.query.len;
        while (left != 0) {
            from = before(self.text, from);
            const code = codeAt(self.text, from);
            start -= units(code);
            if (!self.matcher.options.ignore_space or !isSpace(code)) left -= 1;
        }
        return .{ .start = start, .end = self.units, .from = from, .to = self.offset };
    }

    fn whole(self: *const Iterator, match: Match) bool {
        const text = self.text;
        if (match.from != 0 and isWord(codeAt(text, before(text, match.from))) and isWord(codeAt(text, match.from))) return false;
        return match.to == text.len or !isWord(codeAt(text, match.to)) or !isWord(codeAt(text, before(text, match.to)));
    }
};

fn expect(query: []const u8, options: Options, text: []const u8, expected: []const [2]u32) !void {
    const a = std.testing.allocator;
    var matcher = try Matcher.init(a, query, options);
    defer matcher.deinit(a);
    var rows = matcher.scan(text);
    for (expected) |span| {
        const match = rows.next() orelse return error.MissingMatch;
        try std.testing.expectEqual(span, [2]u32{ match.start, match.end });
        try std.testing.expectEqual(match.end - match.start, try @import("../model/independent_text_edits.zig").utf16Units(text[match.from..match.to]));
    }
    try std.testing.expect(rows.next() == null);
}
test "document text literal matcher preserves nonoverlap and UTF16 scalar coordinates" {
    try expect("😀a", .{}, "한😀a😀a끝", &.{ .{ 1, 4 }, .{ 4, 7 } });
    try expect("aa", .{}, "aaaaa", &.{ .{ 0, 2 }, .{ 2, 4 } });
    try std.testing.expectError(error.InvalidSearchQuery, Matcher.init(std.testing.allocator, "", .{}));
}
test "document text matcher folds case, keeps whole words and passes over spaces" {
    try expect("hwp", .{ .match_case = false }, "HWP hwpx Ｈｗｐ", &.{ .{ 0, 3 }, .{ 4, 7 } });
    try expect("한글", .{ .whole_word = true }, "한글 한글은 (한글)", &.{ .{ 0, 2 }, .{ 8, 10 } });
    try expect("aa", .{ .whole_word = true }, "aaa aa", &.{.{ 4, 6 }});
    try expect("띄어 쓰기", .{ .ignore_space = true }, "띄어쓰기 띄 어 쓰 기 ", &.{ .{ 0, 4 }, .{ 5, 12 } });
    try expect(" ", .{ .ignore_space = true }, "a b", &.{.{ 1, 2 }});
}
