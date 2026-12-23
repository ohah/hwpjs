const std = @import("std");
const values = @import("xml_values.zig");

// Hancom OWPML enumdef.h g_LineTypeList2 and g_LineWithList.
const line_types = [_][]const u8{
    "NONE",        "SOLID",      "DOT",        "DASH",            "DASH_DOT", "DASH_DOT_DOT", "LONG_DASH", "CIRCLE",
    "DOUBLE_SLIM", "SLIM_THICK", "THICK_SLIM", "SLIM_THICK_SLIM", "WAVE",     "DOUBLEWAVE",   "THICK3D",   "THICKREV3D",
    "3D",          "REV3D",
};
const widths = [_][]const u8{
    "0.1 mm", "0.12 mm", "0.15 mm", "0.2 mm", "0.25 mm", "0.3 mm", "0.4 mm", "0.5 mm",
    "0.6 mm", "0.7 mm",  "1.0 mm",  "1.5 mm", "2.0 mm",  "3.0 mm", "4.0 mm", "5.0 mm",
};

/// Hancom writes its dashed line as "DOT" and its dotted one as "DASH", in every
/// version whose drawing is known (docs/hwpx-line-style-names.md). The exchange is
/// its own inverse, so it gives the meaning of a stored name and the name to store.
pub fn exchanged(name: []const u8) []const u8 {
    if (std.mem.eql(u8, name, "DOT")) return "DASH";
    if (std.mem.eql(u8, name, "DASH")) return "DOT";
    return name;
}
/// Takes over `raw`, the name in the file, and gives the one that says what is drawn.
pub fn meaning(a: std.mem.Allocator, raw: []const u8) ![]const u8 {
    const name = exchanged(std.mem.trim(u8, raw, " \t\r\n"));
    if (std.mem.eql(u8, name, raw)) return raw;
    defer a.free(raw);
    return a.dupe(u8, name);
}

fn xmlSpace(byte: u8) bool {
    return byte == ' ' or byte == '\t' or byte == '\r' or byte == '\n';
}

fn collapsedEquals(raw: []const u8, expected: []const u8) bool {
    var input: usize = 0;
    var output: usize = 0;
    while (input < raw.len and xmlSpace(raw[input])) : (input += 1) {}
    while (input < raw.len) {
        if (xmlSpace(raw[input])) {
            while (input < raw.len and xmlSpace(raw[input])) : (input += 1) {}
            if (input == raw.len) break;
            if (output == expected.len or expected[output] != ' ') return false;
            output += 1;
        } else {
            if (output == expected.len or expected[output] != raw[input]) return false;
            output += 1;
            input += 1;
        }
    }
    return output == expected.len;
}

pub fn knownType(raw: []const u8) bool {
    return typeIndex(raw) != null;
}

/// The place of the drawn line in `line_types`.
pub fn typeIndex(raw: []const u8) ?u32 {
    const drawn = exchanged(std.mem.trim(u8, raw, " \t\r\n"));
    for (line_types, 0..) |name, index| if (std.mem.eql(u8, drawn, name)) return @intCast(index);
    return null;
}

pub fn knownWidth(raw: []const u8) bool {
    for (widths) |name| if (collapsedEquals(raw, name)) return true;
    return false;
}

pub fn canonicalColor(raw: []const u8) bool {
    return values.sixHexColor(raw);
}

test "HWPX line names say the other of the dashed and the dotted line" {
    const a = std.testing.allocator;
    // underline-styles.hwpx labels its lines in words: 대시밑줄 is stored as DOT, 점선밑줄 as DASH.
    try std.testing.expectEqualStrings("DASH", exchanged("DOT"));
    try std.testing.expectEqualStrings("DOT", exchanged("DASH"));
    try std.testing.expectEqual(@as(?u32, 3), typeIndex(" DOT "));
    try std.testing.expectEqual(@as(?u32, 2), typeIndex("DASH"));
    for ([_][]const u8{ "NONE", "SOLID", "DASH_DOT", "DASH_DOT_DOT", "LONG_DASH", "CIRCLE", "DOUBLE_SLIM" }) |name|
        try std.testing.expectEqualStrings(name, exchanged(name));
    try std.testing.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator) !void {
            const dashed = try meaning(allocator, try allocator.dupe(u8, "DOT"));
            defer allocator.free(dashed);
            try std.testing.expectEqualStrings("DASH", dashed);
            const solid = try meaning(allocator, try allocator.dupe(u8, "SOLID"));
            defer allocator.free(solid);
            try std.testing.expectEqualStrings("SOLID", solid);
        }
    }.run, .{});
}
