//! UTF-8 has shortcuts for ASCII; UTF-16 still goes character by character. The same document in
//! both encodings must therefore give the same events, counts and errors, whatever is wrong with it.
const std = @import("std");
const document = @import("document.zig");
const a = std.testing.allocator;

const Trace = struct {
    text: std.ArrayList(u8) = .empty,

    fn deinit(self: *Trace) void {
        self.text.deinit(a);
    }
    fn put(self: *Trace, label: u8, view: @import("text.zig").View) !void {
        try self.text.append(a, label);
        const content = @import("text_content.zig").View{ .kind = .cdata, .raw = view.raw, .encoding = view.encoding, .scalars = 0, .reference_options = .{} };
        const bytes = try content.toUtf8(a, 1 << 20);
        defer a.free(bytes);
        try self.text.appendSlice(a, bytes);
    }
    fn onTag(raw: *anyopaque, tag: @import("tags.zig").Tag, scope: *const @import("namespaces.zig").State, depth: usize) anyerror!void {
        const self: *Trace = @ptrCast(@alignCast(raw));
        try self.text.print(a, "[{t}{d}", .{ tag.kind, depth });
        const name = try scope.expandElement(tag.name);
        try self.text.appendSlice(a, name.uri);
        try self.put('|', name.local);
        for (tag.attributes) |attribute| {
            try self.put(' ', attribute.name);
            const value = try attribute.value.toUtf8(a, 1 << 20);
            defer a.free(value);
            try self.text.print(a, "={d},{d}:{s}", .{ attribute.value.stats.scalars, attribute.value.stats.references, value });
        }
    }
    fn onContent(raw: *anyopaque, value: @import("text_content.zig").View, depth: usize) anyerror!void {
        const self: *Trace = @ptrCast(@alignCast(raw));
        const bytes = try value.toUtf8(a, 1 << 20);
        defer a.free(bytes);
        try self.text.print(a, "({t}{d},{d}:{s}", .{ value.kind, depth, value.scalars, bytes });
    }
};

fn run(bytes: []const u8, options: document.Options, trace: *Trace) anyerror!document.Report {
    var report = try document.visit(a, bytes, options, .{ .context = trace, .on_tag = Trace.onTag, .on_content = Trace.onContent });
    report.bytes = 0;
    return report;
}

fn compare(source: []const u8, options: document.Options) !void {
    const narrow = try std.mem.concat(a, u8, &.{ "\u{feff}", source });
    defer a.free(narrow);
    const wide = try std.unicode.utf8ToUtf16LeAlloc(a, narrow);
    defer a.free(wide);
    var fast: Trace = .{};
    defer fast.deinit();
    var slow: Trace = .{};
    defer slow.deinit();
    const expected = run(std.mem.sliceAsBytes(wide), options, &slow);
    const actual = run(narrow, options, &fast);
    errdefer std.debug.print("source: {s}\n", .{source});
    if (expected) |report| {
        try std.testing.expectEqualDeep(report, try actual);
    } else |failure| try std.testing.expectError(failure, actual);
    // Events before a failure count too: a caller has already acted on them.
    try std.testing.expectEqualStrings(slow.text.items, fast.text.items);
}

const documents = [_][]const u8{
    "<?xml version='1.0'?>\r\n<!-- 가 --><r xmlns='urn:d' xmlns:p='urn:p' a='1' p:a=\"2\">A &amp; 가]]나&#x41;\r\n<p:b/>]</r>\n",
    "<h:a xmlns:h='u' xmlns:g='u' h:x='&lt;\t1' y='가'><![CDATA[<b>]]]]><?pi d?>-<h:b z='' ></h:b></h:a>",
    "<é.1-_:x xmlns:é.1-_='u'>~\x7f%';=?\\^</é.1-_:x>",
};
const replacements = [_][]const u8{ "", "<", ">", "&", "'", "\"", "=", "/", " ", "!", "?", "-", "]", ":", "\r", "\n", "\x01", "1", "a", "é", "가", "😀", "]]>", "xmlns" };

test "xml ascii shortcuts keep every event, count and error of the character parser" {
    for (documents) |source| {
        try compare(source, .{ .validate_namespaces = true });
        var at: usize = 0;
        while (at < source.len) {
            const size = try std.unicode.utf8ByteSequenceLength(source[at]);
            for (replacements) |text| {
                for ([_]usize{ at, at + size }) |tail| {
                    const changed = try std.mem.concat(a, u8, &.{ source[0..at], text, source[tail..] });
                    defer a.free(changed);
                    try compare(changed, .{ .validate_namespaces = true });
                }
            }
            try compare(source[0..at], .{ .validate_namespaces = true });
            at += size;
        }
    }
}

test "xml ascii shortcuts stop at the same character, element and attribute limits" {
    for (documents) |source| {
        const count = try std.unicode.utf8CountCodepoints(source);
        for (0..count + 3) |limit| {
            try compare(source, .{ .validate_namespaces = true, .prolog = .{ .input = .{ .max_characters = limit } } });
            try compare(source, .{ .max_elements = limit, .max_events = limit + 2 });
            try compare(source, .{ .max_attributes = limit, .max_references = limit });
        }
    }
}

test "xml ascii shortcuts keep byte limits of names, tags and text" {
    // Byte limits mean something else in UTF-16, so these are written out.
    const names = @import("names.zig");
    const Input = @import("input.zig").Input;
    for (0..7) |limit| {
        var input = try Input.init("abcde>", .utf8, .{});
        if (limit < 5) {
            try std.testing.expectError(error.LimitExceeded, names.parse(&input, limit));
            try std.testing.expectEqual(@as(usize, 0), input.offset);
        } else try std.testing.expectEqualStrings("abcde", (try names.parse(&input, limit)).raw);
    }
    for (0..12) |limit| {
        const exact = document.inspect(a, "<a>hello</a>", .{ .max_text_bytes = limit });
        if (limit < 5) try std.testing.expectError(error.LimitExceeded, exact) else _ = try exact;
        const wide = document.inspect(a, "<a>가나]</a>", .{ .max_text_bytes = limit });
        if (limit < 7) try std.testing.expectError(error.LimitExceeded, wide) else _ = try wide;
        const tag = document.inspect(a, "<abc d='e'/>", .{ .tags = .{ .max_bytes = limit } });
        try std.testing.expectError(error.LimitExceeded, tag);
    }
    _ = try document.inspect(a, "<abc d='e'/>", .{ .tags = .{ .max_bytes = 12 } });
}
