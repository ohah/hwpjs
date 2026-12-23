//! hp:t content from model text. A tab and a line break are elements there, not
//! XML whitespace; a raw tab or newline is lost by other HWPX readers.
const std = @import("std");
const encodeText = @import("../xml/text_writer.zig").encode;

/// Namespace prefix, with its colon, of the start tag at this offset.
pub fn prefix(source: []const u8, tag: usize) []const u8 {
    if (tag >= source.len or source[tag] != '<') return "";
    const name = source[tag + 1 ..];
    const end = std.mem.indexOfAny(u8, name, ": \t\r\n/>") orelse return "";
    return if (name[end] == ':') name[0 .. end + 1] else "";
}

/// `name_prefix` belongs to the hp:t that receives the content.
pub fn encode(a: std.mem.Allocator, name_prefix: []const u8, text: []const u8, limit: usize) ![]u8 {
    var output: std.ArrayList(u8) = .empty;
    defer output.deinit(a);
    var at: usize = 0;
    while (true) {
        const end = std.mem.indexOfAnyPos(u8, text, at, "\t\n") orelse text.len;
        const escaped = try encodeText(a, text[at..end], limit -| output.items.len);
        defer a.free(escaped);
        try output.appendSlice(a, escaped);
        if (end == text.len) return output.toOwnedSlice(a);
        // The width is only a cache of the last layout; Hangul writes 4000 for a plain left tab.
        const name = if (text[end] == '\t') "tab width=\"4000\" leader=\"0\" type=\"1\"" else "lineBreak";
        if (name_prefix.len + name.len + "</>".len > limit -| output.items.len) return error.LimitExceeded;
        for ([_][]const u8{ "<", name_prefix, name, "/>" }) |part| try output.appendSlice(a, part);
        at = end + 1;
    }
}

test "hp:t content writes a tab and a line break as elements of its namespace" {
    const a = std.testing.allocator;
    const result = try encode(a, "hp:", "가\t<&\n\n끝\r", 200);
    defer a.free(result);
    try std.testing.expectEqualStrings("가<hp:tab width=\"4000\" leader=\"0\" type=\"1\"/>&lt;&amp;<hp:lineBreak/><hp:lineBreak/>끝&#13;", result);
    const plain = try encode(a, "", "\t", 200);
    defer a.free(plain);
    try std.testing.expectEqualStrings("<tab width=\"4000\" leader=\"0\" type=\"1\"/>", plain);
    const empty = try encode(a, "hp:", "", 0);
    defer a.free(empty);
    try std.testing.expectEqual(@as(usize, 0), empty.len);
    try std.testing.expectError(error.LimitExceeded, encode(a, "hp:", "\n", 14));
    try std.testing.expectError(error.InvalidXmlCharacter, encode(a, "hp:", "\t\x02", 200));
}

test "hp:t content reads the prefix of a start tag" {
    try std.testing.expectEqualStrings("hp:", prefix("<hp:t>", 0));
    try std.testing.expectEqualStrings("x:", prefix("ab<x:run charPrIDRef='1'>", 2));
    for ([_][]const u8{ "<t>", "<t/>", "<run a:b='1'>", "", "hp:t", "<" }) |source| try std.testing.expectEqualStrings("", prefix(source, 0));
}

test "hp:t content releases output at every allocation failure" {
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(a: std.mem.Allocator) !void {
            const result = try encode(a, "hp:", "가\t나\n다", 1000);
            a.free(result);
        }
    }.run, .{});
}
