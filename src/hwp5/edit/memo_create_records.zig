//! Records of one new memo: a field around its text, and the memo itself in the
//! list at the end of the section. Values follow files saved by Hancom Office.
const std = @import("std");
const values = @import("../../model/control_insertion.zig");
const rules = @import("../body/control_rules.zig");
const anchor = @import("../body/object_anchor_write.zig");
const Version = @import("../version.zig").Version;
const append = @import("../record_writer.zig").append;

/// The text names the field one way and its control record another.
pub const field_id = rules.id("%%me");
const control_id = rules.id("%unk");
/// Read only in form mode, and changed since the first save.
const attributes = 0x8001;

pub const Fragment = struct {
    allocator: std.mem.Allocator,
    begin: [16]u8,
    end: [16]u8,
    /// The control record of the field, for the paragraph of the text.
    field: []u8,
    /// Everything that the last paragraph of the section takes.
    list: []u8,
    pub fn deinit(self: *Fragment) void {
        self.allocator.free(self.field);
        self.allocator.free(self.list);
        self.* = undefined;
    }
};

pub const Identity = struct {
    number: u32,
    instance: u32,
    /// Where the control records of the paragraph with the text stand. Deeper in a table cell.
    level: u10 = 1,
};

/// The next number after every memo, and the next after every field.
pub fn nextIdentity(decoded: []const []u8) !Identity {
    var number: u32 = 0;
    for (decoded) |raw| {
        var it = @import("../record.zig").Iterator.init(raw, .{});
        while (try it.next()) |record| if (record.tag == @import("../body/memo_list.zig").tag) {
            number = @max(number, (try @import("../body/memo_list.zig").Header.parse(record.payload)).memo_index);
        };
    }
    return .{
        .number = std.math.add(u32, number, 1) catch return error.LimitExceeded,
        .instance = try @import("hyperlink_insert.zig").nextInstance(decoded),
    };
}

pub fn create(a: std.mem.Allocator, version: Version, value: values.Values, id: Identity, limit: usize) !Fragment {
    try version.requireSupported();
    try values.validate(value);
    const memo = value.memo orelse return error.InvalidControlInsertRequest;
    const resources = value.resources orelse return error.MissingControlInsertStyle;

    const text = try memo.command(a, id.number);
    defer a.free(text);
    const command = try std.unicode.utf8ToUtf16LeAlloc(a, text);
    defer a.free(command);
    var number: [4]u8 = undefined;
    std.mem.writeInt(u32, &number, id.number, .little);
    const properties: @import("../body/field_start.zig").Properties = .{ .attributes = attributes, .other = 0, .command = "", .instance_id = id.instance, .extra = &number };
    const body = try properties.withCommand(a, std.mem.sliceAsBytes(command), attributes);
    defer a.free(body);
    const payload = try a.alloc(u8, 4 + body.len);
    defer a.free(payload);
    std.mem.writeInt(u32, payload[0..4], control_id, .little);
    @memcpy(payload[4..], body);
    var field: std.ArrayList(u8) = .empty;
    errdefer field.deinit(a);
    try append(a, &field, 71, id.level, payload, limit);

    var list: std.ArrayList(u8) = .empty;
    errdefer list.deinit(a);
    try append(a, &list, @import("../body/memo_list.zig").tag, 1, &number, limit);
    // One paragraph, and no size of its own.
    var header: [16]u8 = @splat(0);
    header[0] = 1;
    try append(a, &list, 72, 1, &header, limit);
    try @import("control_create_records.zig").appendParagraph(a, &list, version, resources, 1, limit);

    var end = anchor.extended(4, field_id & 0x00ffffff);
    std.mem.writeInt(u32, end[6..10], 0x00ffff01, .little);
    std.mem.writeInt(u32, end[10..14], id.number, .little);
    const owned = try field.toOwnedSlice(a);
    errdefer a.free(owned);
    return .{ .allocator = a, .begin = anchor.extended(3, field_id), .end = end, .field = owned, .list = try list.toOwnedSlice(a) };
}

test "a new memo repeats the records of a saved one" {
    const a = std.testing.allocator;
    const memo: values.Memo = .{ .length = 3, .author = "user", .created = 1776170204841 };
    const value: values.Values = .{ .kind = .memo, .memo = memo, .resources = .{ .paragraph = 0, .character = 13, .style = 0x17 } };
    var fragment = try create(a, .{ .raw = 0x05010100 }, value, .{ .number = 1, .instance = 0x7f4d72e3 }, 4096);
    defer fragment.deinit();
    const hex = std.fmt.bytesToHex;
    try std.testing.expectEqualStrings("0300656d252500000000000000000300", &hex(fragment.begin, .lower));
    try std.testing.expectEqualStrings("0400656d250001ffff00010000000400", &hex(fragment.end, .lower));
    // aift.hwp, section 2.
    const saved = "6b6e7525018000000029004d0045004d004f002f00360035003500330035002f0031002f0031003500310037003400330031003100380034002f00330031003200340037003300370031002f0075007300650072002f005c003b003b00e3724d7f01000000";
    try std.testing.expectEqualStrings(saved, &hex(fragment.field[4..][0..101].*, .lower));
    var it = @import("../record.zig").Iterator.init(fragment.list, .{});
    const number = (try it.next()).?;
    try std.testing.expectEqual(@as(u10, 93), number.tag);
    try std.testing.expectEqualStrings("01000000", &hex(number.payload[0..4].*, .lower));
    const header = (try it.next()).?;
    try std.testing.expectEqualStrings("01000000000000000000000000000000", &hex(header.payload[0..16].*, .lower));
    const paragraph = (try it.next()).?;
    try std.testing.expectEqual(@as(u10, 66), paragraph.tag);
    try std.testing.expectEqualStrings("010000800000000000001700010000000000000000000000", &hex(paragraph.payload[0..24].*, .lower));
}

test "a new memo releases partial output" {
    const value: values.Values = .{ .kind = .memo, .memo = .{ .length = 1, .created = 0 }, .resources = .{ .paragraph = 0, .character = 0, .style = 0 } };
    try std.testing.checkAllAllocationFailures(std.testing.allocator, struct {
        fn run(a: std.mem.Allocator, wanted: values.Values) !void {
            var fragment = try create(a, .{ .raw = 0x05010001 }, wanted, .{ .number = 1, .instance = 1 }, 4096);
            fragment.deinit();
        }
    }.run, .{value});
}
