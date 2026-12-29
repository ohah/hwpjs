//! Table 137 master-page area, excluding the owner's LIST_HEADER prefix.
const std = @import("std");
const Reader = @import("../../binary/reader.zig").Reader;

/// Observed on counted level-one masters. Zero denotes the last page,
/// positive numbers count pages within this section, starting at one.
const last_code: u32 = 3;
pub const max_page_number = std.math.maxInt(u32) - last_code;
pub const Range = struct { first_node: usize, end_node: usize, page_number: u32 };

pub fn tail(page_number: u32) ![16]u8 {
    var bytes: [16]u8 = @splat(0);
    std.mem.writeInt(u32, bytes[0..4], std.math.add(u32, last_code, page_number) catch return error.InvalidMasterPage, .little);
    return bytes;
}

fn framing(row: anytype) @import("../record.zig").Record {
    return if (@hasField(@TypeOf(row), "record")) row.record.framing else row;
}

/// Both the editor's wire records and the converter's document tree must
/// agree on the *separate* range. Never include intervening body paragraphs.
pub fn trailing(rows: anytype, declared: u32) ?Range {
    if (declared > 1) return null;
    var last = rows.len;
    while (last != 0) {
        last -= 1;
        if (framing(rows[last]).level == 0) break;
    }
    if (last >= rows.len or framing(rows[last]).level != 0 or framing(rows[last]).tag != 66) return null;
    for (rows[last + 1 ..], last + 1..) |row, at| {
        const rec = framing(row);
        if (rec.level != 1) continue;
        if (rec.tag == 93) return null; // memo list
        if (rec.tag != 72) continue;
        if (rec.payload.len != 34 or !std.mem.allEqual(u8, rec.payload[22..], 0)) return null;
        const code = std.mem.readInt(u32, rec.payload[18..22], .little);
        // Older HWPJS files used an uncounted 4 for the last page.
        const number = if (declared == 1) std.math.sub(u32, code, last_code) catch return null else if (code == 4) 0 else return null;
        const count = std.mem.readInt(u16, rec.payload[0..2], .little);
        if (count == 0) return null;
        var next = at + 1;
        for (0..count) |_| {
            if (next == rows.len or framing(rows[next]).level != 1 or framing(rows[next]).tag != 66) return null;
            next += 1;
            while (next < rows.len and framing(rows[next]).level > 1) next += 1;
        }
        if (next < rows.len and (framing(rows[next]).level != 1 or framing(rows[next]).tag != 93)) return null;
        return .{ .first_node = at, .end_node = next, .page_number = number };
    }
    return null;
}

pub const Area = struct {
    width: u32,
    height: u32,
    text_reference: u8,
    number_reference: u8,
    extra: []const u8,

    pub fn parse(bytes: []const u8) !Area {
        var r: Reader = .{ .bytes = bytes };
        return .{
            .width = try r.readInt(u32),
            .height = try r.readInt(u32),
            .text_reference = try r.readInt(u8),
            .number_reference = try r.readInt(u8),
            .extra = bytes[r.offset..],
        };
    }
};

test "master page area requires its complete prefix and retains extensions" {
    const bytes = [_]u8{ 1, 0, 0, 0, 2, 0, 0, 0, 255, 128, 7, 8 };
    for (0..10) |len| try std.testing.expectError(error.UnexpectedEnd, Area.parse(bytes[0..len]));
    const area = try Area.parse(&bytes);
    try std.testing.expectEqual(@as(u32, 1), area.width);
    try std.testing.expectEqual(@as(u32, 2), area.height);
    try std.testing.expectEqual(@as(u8, 255), area.text_reference);
    try std.testing.expectEqual(@as(u8, 128), area.number_reference);
    try std.testing.expectEqualSlices(u8, bytes[10..], area.extra);
    const empty = try Area.parse(&(@as([10]u8, @splat(0))));
    try std.testing.expectEqual(@as(u32, 0), empty.width);
}
