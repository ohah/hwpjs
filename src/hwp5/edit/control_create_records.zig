//! Records of one new drawing, header or footer. Field values follow files
//! saved by Hancom Office; no template bytes are kept. A reader skips what a
//! later version appends to a record (section 4.1 of the format), so versions
//! between the observed ones take the records of the next earlier one.
const std = @import("std");
const values = @import("../../model/control_insertion.zig");
const rules = @import("../body/control_rules.zig");
const anchor = @import("../body/object_anchor_write.zig");
const Header = @import("../body/paragraph_header.zig").Header;
const Version = @import("../version.zig").Version;
const append = @import("../record_writer.zig").append;

pub const Identity = struct { instance: u32, z_order: i32 };
pub const Fragment = struct {
    allocator: std.mem.Allocator,
    anchor: [16]u8,
    records: []u8,
    record_count: u32,
    pub fn deinit(self: *Fragment) void {
        self.allocator.free(self.records);
        self.* = undefined;
    }
};

pub fn controlId(kind: values.Kind) u32 {
    return switch (kind) {
        .rectangle, .ellipse, .line, .triangle, .diamond, .arc, .polygon, .curve, .textbox => rules.drawing_id,
        .header => rules.id("head"),
        .footer => rules.id("foot"),
        .memo => @import("memo_create_records.zig").field_id,
        .page_number => rules.id("pgnp"),
        .new_number => rules.id("nwno"),
        .page_hiding => rules.id("pghd"),
        .columns => rules.column_id,
        .page_border, .page_area_pages, .section_settings, .section_break, .field_texts, .recalculate, .master_page => rules.section_id,
        // These add no record to a section.
        .paragraph_style, .numbering, .cell_picture, .tab_stop, .document_info => 0,
        .caption => rules.id("atno"),
        .click_field => @import("click_field_records.zig").id,
        .cross_reference => @import("click_field_records.zig").reference_id,
        .bookmark => rules.id("bokm"),
        .result_field => @import("result_field_records.zig").formula_id,
        .dutmal => rules.id("tdut"),
        .overlap => rules.id("tcps"),
    };
}

pub fn create(a: std.mem.Allocator, version: Version, value: values.Values, id: Identity, host_level: u10, limit: usize) !Fragment {
    try version.requireSupported();
    try values.validate(value);
    // Fields stand in two places, and a caption or columns change what is already there. They have
    // writers of their own.
    if (value.kind == .memo or value.fieldText() != null or value.kind == .caption or value.kind == .columns or value.kind == .page_border or value.kind == .page_area_pages or value.kind == .paragraph_style or value.kind == .numbering or value.kind == .cell_picture or value.kind == .tab_stop or value.kind == .document_info or value.kind == .section_settings or value.kind == .section_break or value.kind == .field_texts or value.kind == .recalculate or value.kind == .master_page) return error.InvalidControlInsertRequest;
    if (value.kind.text() and value.resources == null) return error.MissingControlInsertStyle;
    if (value.kind.drawing() and id.instance == 0) return error.InvalidControlInsertIdentity;
    if (host_level > std.math.maxInt(u10) - 4) return error.LimitExceeded;
    var out: Records = .{ .a = a, .limit = limit, .version = version };
    errdefer out.bytes.deinit(a);
    if (value.bookmark) |mark| try bookmark(&out, mark, host_level) else if (value.dutmal) |letters| try dutmal(&out, letters, host_level) else if (value.overlap) |letters| try overlap(&out, letters, host_level) else if (value.page_number) |number| try pageNumber(&out, number, host_level) else if (value.new_number) |new| try newNumber(&out, new, host_level) else if (value.page_hiding) |hiding| try pageHiding(&out, hiding, host_level) else if (value.kind.drawing()) try drawing(&out, value, id, host_level) else try pageArea(&out, value, host_level);
    const control = controlId(value.kind);
    return .{
        .allocator = a,
        .anchor = anchor.extended(rules.expectedCode(control).?, control),
        .records = try out.bytes.toOwnedSlice(a),
        .record_count = out.count,
    };
}

const Records = struct {
    a: std.mem.Allocator,
    limit: usize,
    version: Version,
    bytes: std.ArrayList(u8) = .empty,
    count: u32 = 0,
    fn add(self: *Records, tag: u10, level: u10, payload: []const u8) !void {
        try append(self.a, &self.bytes, tag, level, payload, self.limit);
        self.count += 1;
    }
};

fn put(comptime T: type, bytes: []u8, at: *usize, value: T) void {
    std.mem.writeInt(T, bytes[at.*..][0..@sizeOf(T)], value, .little);
    at.* += @sizeOf(T);
}

/// An empty paragraph keeps only its header and character run, without text.
pub fn appendParagraph(a: std.mem.Allocator, bytes: *std.ArrayList(u8), version: Version, resources: values.Resources, level: u10, limit: usize) !void {
    var out: Records = .{ .a = a, .limit = limit, .version = version, .bytes = bytes.* };
    defer bytes.* = out.bytes;
    try paragraph(&out, resources, level);
}
fn paragraph(out: *Records, resources: values.Resources, level: u10) !void {
    var header: [24]u8 = @splat(0);
    std.mem.writeInt(u32, header[Header.character_count_offset..][0..4], 0x80000000, .little);
    Header.writeTextCounts(&header, 1, 1, 0);
    std.mem.writeInt(u16, header[Header.para_shape_id_offset..][0..2], std.math.cast(u16, resources.paragraph) orelse return error.InvalidParagraphShapeReference, .little);
    header[Header.style_id_offset] = std.math.cast(u8, resources.style) orelse return error.InvalidStyleReference;
    var runs: [8]u8 = @splat(0);
    std.mem.writeInt(u32, runs[4..8], resources.character, .little);
    // 5.0.3.2 added the merge tracking word.
    try out.add(66, level, header[0..if (out.version.raw >= 0x05000302) 24 else 22]);
    try out.add(68, level + 1, &runs);
}

fn pageArea(out: *Records, value: values.Values, host_level: u10) !void {
    const area = value.area.?;
    var control: [12]u8 = @splat(0);
    var at: usize = 0;
    put(u32, &control, &at, controlId(value.kind));
    put(u32, &control, &at, switch (area.pages) {
        .both => 0,
        .even => 1,
        .odd => 2,
    });
    var list: [34]u8 = @splat(0);
    at = 0;
    put(u32, &list, &at, 1);
    // The text of a footer stands at the bottom of its area.
    put(u32, &list, &at, if (value.kind == .footer) 2 << 5 else 0);
    put(u32, &list, &at, area.width);
    put(u32, &list, &at, area.height);
    try out.add(71, host_level + 1, &control);
    try out.add(72, host_level + 2, &list);
    try paragraph(out, value.resources.?, host_level + 2);
}

fn pageNumber(out: *Records, value: values.PageNumber, host_level: u10) !void {
    var control: [16]u8 = @splat(0);
    var at: usize = 0;
    put(u32, &control, &at, controlId(.page_number));
    put(u32, &control, &at, @backingInt(value.format) | @as(u32, @backingInt(value.position)) << 8);
    // No symbol of the user, and no letters right beside the number.
    at += 6;
    put(u16, &control, &at, if (value.dashes) '-' else 0);
    try out.add(71, host_level + 1, &control);
}

/// The control itself is only its id. The name stands in the record below it.
fn bookmark(out: *Records, value: values.Bookmark, host_level: u10) !void {
    var control: [4]u8 = undefined;
    std.mem.writeInt(u32, &control, controlId(.bookmark), .little);
    try out.add(71, host_level + 1, &control);
    const data = try @import("click_field_records.zig").nameData(out.a, value.name);
    defer out.a.free(data);
    try out.add(87, host_level + 2, data);
}

/// Two texts, then the place, the size, the options, the style and the alignment.
fn dutmal(out: *Records, value: values.Dutmal, host_level: u10) !void {
    var control: std.ArrayList(u8) = .empty;
    defer control.deinit(out.a);
    try appendNumber(out.a, &control, u32, controlId(.dutmal));
    for ([_][]const u8{ value.main, value.sub }) |text| try string(out.a, &control, text);
    for ([_]u32{ @backingInt(value.position), 0, 0, 0, @backingInt(value.alignment) }) |word| try appendNumber(out.a, &control, u32, word);
    try out.add(71, host_level + 1, control.items);
}

/// Before 5.0.3.0 a file holds the letters only.
fn overlap(out: *Records, value: values.Overlap, host_level: u10) !void {
    var control: std.ArrayList(u8) = .empty;
    defer control.deinit(out.a);
    try appendNumber(out.a, &control, u32, controlId(.overlap));
    try string(out.a, &control, value.text);
    if (out.version.raw >= 0x05000300) {
        for ([_]u8{ value.frame, @bitCast(value.size), @intFromBool(value.stacked), values.Overlap.shapes }) |byte| try appendNumber(out.a, &control, u8, byte);
        // No letter has a shape of its own.
        for (0..values.Overlap.shapes) |_| try appendNumber(out.a, &control, u32, std.math.maxInt(u32));
    }
    try out.add(71, host_level + 1, control.items);
}
fn appendNumber(a: std.mem.Allocator, bytes: *std.ArrayList(u8), comptime T: type, value: T) !void {
    var wire: [@sizeOf(T)]u8 = undefined;
    std.mem.writeInt(T, &wire, value, .little);
    try bytes.appendSlice(a, &wire);
}
fn string(a: std.mem.Allocator, bytes: *std.ArrayList(u8), text: []const u8) !void {
    const units = try std.unicode.utf8ToUtf16LeAlloc(a, text);
    defer a.free(units);
    try appendNumber(a, bytes, u16, std.math.cast(u16, units.len) orelse return error.LimitExceeded);
    try bytes.appendSlice(a, std.mem.sliceAsBytes(units));
}

fn newNumber(out: *Records, value: values.NewNumber, host_level: u10) !void {
    var control: [10]u8 = @splat(0);
    var at: usize = 0;
    put(u32, &control, &at, controlId(.new_number));
    // Kind 0 is the number of a page.
    put(u32, &control, &at, 0);
    put(u16, &control, &at, value.number);
    try out.add(71, host_level + 1, &control);
}

fn pageHiding(out: *Records, value: values.PageHiding, host_level: u10) !void {
    var control: [8]u8 = @splat(0);
    var at: usize = 0;
    put(u32, &control, &at, controlId(.page_hiding));
    put(u32, &control, &at, value.bits());
    try out.add(71, host_level + 1, &control);
}

fn drawing(out: *Records, value: values.Values, id: Identity, host_level: u10) !void {
    const box = value.box.?;
    const absolute = (4 << 15) | (2 << 18) | (1 << 26);
    const common = try @import("../body/object_common_write.zig").write(out.a, rules.drawing_id, box.width, box.height, id.instance, .{
        // In a line: paragraph origin and square wrap. Floating: overlap allowed, and from the
        // paper in front of the text unless the drawing says otherwise.
        .flags = absolute | (if (box.in_line) @as(u32, 1 | (2 << 3) | (3 << 8)) else (1 << 14) | box.look.flags()),
        .offset_y = box.y,
        .offset_x = box.x,
        .z_order = id.z_order,
        .margins = @splat(0),
        .prevent_page_break = false,
        .description = "",
    }, out.limit);
    defer out.a.free(common);
    try out.add(71, host_level + 1, common);
    var component: [252]u8 = @splat(0);
    try out.add(76, host_level + 2, component[0..componentPayload(&component, value.kind, box, id.instance, out.version)]);
    if (value.kind == .textbox) {
        var list: [33]u8 = @splat(0);
        var at: usize = 0;
        put(u32, &list, &at, 1);
        put(u32, &list, &at, 1 << 5);
        for (0..4) |_| put(u16, &list, &at, values.text_margin);
        put(u32, &list, &at, box.width);
        try out.add(72, host_level + 3, &list);
        try paragraph(out, value.resources.?, host_level + 3);
    }
    var short: [60]u8 = @splat(0);
    const long = if (box.points) |points| try out.a.alloc(u8, 4 + points.len * 9 + 4) else null;
    defer if (long) |bytes| out.a.free(bytes);
    if (long) |bytes| @memset(bytes, 0);
    const leaf = long orelse &short;
    var at: usize = 0;
    const tag: u10 = switch (value.kind) {
        .rectangle, .textbox => blk: {
            leaf[0] = box.corner;
            at = 1;
            for ([_][2]u32{ .{ 0, 0 }, .{ box.width, 0 }, .{ box.width, box.height }, .{ 0, box.height } }) |point| for (point) |axis| put(u32, leaf, &at, axis);
            break :blk 79;
        },
        .ellipse => blk: {
            at = 4;
            for ([_][2]u32{ .{ box.width / 2, box.height / 2 }, .{ box.width / 2, 0 }, .{ box.width, box.height / 2 } }) |point| for (point) |axis| put(u32, leaf, &at, axis);
            at = 60;
            break :blk 80;
        },
        .line => blk: {
            const stored = values.stored(box);
            for ([_]u32{ 0, if (box.rising) stored.height else 0, stored.width, if (box.rising) 0 else stored.height }) |axis| put(u32, leaf, &at, axis);
            at = 20;
            break :blk 78;
        },
        .arc => blk: {
            // One byte for an arc whose ends are not joined, then three points.
            const arc = values.arc(box);
            at = 1;
            for ([_][2]u32{ arc.center, arc.ends[0], arc.ends[1] }) |point| for (point) |axis| put(u32, leaf, &at, axis);
            break :blk 81;
        },
        .triangle, .diamond, .polygon => blk: {
            // A saved polygon has a wide count, its points one by one and four more bytes.
            var buffer: [5][2]u32 = undefined;
            const corners = values.polygon(value.kind, box, &buffer);
            put(u32, leaf, &at, @intCast(corners.len));
            for (corners) |point| for (point) |axis| put(u32, leaf, &at, axis);
            at += 4;
            break :blk 82;
        },
        .curve => blk: {
            // The points, then one byte for the way from each of them to the next.
            const points = box.points.?;
            put(u32, leaf, &at, @intCast(points.len));
            for (points) |point| for (point) |axis| put(u32, leaf, &at, axis);
            @memset(leaf[at..][0 .. points.len - 1], 1);
            at += points.len - 1 + 4;
            break :blk 83;
        },
        .header, .footer, .memo, .page_number, .new_number, .page_hiding, .caption, .click_field, .bookmark, .columns, .page_border, .page_area_pages, .paragraph_style, .numbering, .cell_picture, .tab_stop, .document_info, .section_settings, .section_break, .cross_reference, .result_field, .dutmal, .overlap, .field_texts, .recalculate, .master_page => unreachable,
    };
    try out.add(tag, host_level + 3, leaf[0..at]);
}

fn componentPayload(bytes: *[252]u8, kind: values.Kind, box: values.Box, instance: u32, version: Version) usize {
    const id: u32 = switch (kind) {
        .rectangle, .textbox => rules.id("$rec"),
        .ellipse => rules.id("$ell"),
        .line => rules.id("$lin"),
        .triangle, .diamond, .polygon => rules.id("$pol"),
        .curve => rules.id("$cur"),
        .arc => rules.id("$arc"),
        .header, .footer, .memo, .page_number, .new_number, .page_hiding, .caption, .click_field, .bookmark, .columns, .page_border, .page_area_pages, .paragraph_style, .numbering, .cell_picture, .tab_stop, .document_info, .section_settings, .section_break, .cross_reference, .result_field, .dutmal, .overlap, .field_texts, .recalculate, .master_page => unreachable,
    };
    var at: usize = 0;
    put(u32, bytes, &at, id);
    put(u32, bytes, &at, id);
    at += 8 + 2;
    put(u16, bytes, &at, 1);
    const stored = values.stored(box);
    for ([_]u32{ stored.width, stored.height, box.width, box.height }) |side| put(u32, bytes, &at, side);
    at += 4 + 2;
    put(u32, bytes, &at, box.width / 2);
    put(u32, bytes, &at, box.height / 2);
    put(u16, bytes, &at, 1);
    for ([_][2]f64{ .{ 1, 1 }, stored.scale, .{ 1, 1 } }) |scale| {
        for ([_]f64{ scale[0], 0, 0, 0, scale[1], 0 }) |cell| put(u64, bytes, &at, @bitCast(cell));
    }
    // The line has flat ends. Its filled medium arrow heads show where a style names one.
    const look = box.look;
    put(u32, bytes, &at, @byteSwap(look.line_color));
    put(u32, bytes, &at, look.line_width);
    put(u32, bytes, &at, 0xd1000040 | @as(u32, @backingInt(look.line_style)) | @as(u32, @intFromBool(box.starts())) << 10 | @as(u32, @intFromBool(box.ends())) << 16);
    at += 1;
    // Nothing fills a line whose ends do not meet.
    const fill = if (values.open(kind, box)) null else look.fill;
    if (fill) |color| {
        put(u32, bytes, &at, 1);
        put(u32, bytes, &at, @byteSwap(color));
        put(u32, bytes, &at, 0);
        put(u32, bytes, &at, 0xffffffff);
        at += 4;
    } else at += 4 + 4;
    // Saved files have the opacity of the fill, the shadow and the instance
    // id since 5.0.3.0. A 5.0.1.7 file ends here.
    if (version.raw < 0x05000300) return at;
    if (fill != null) at += 1;
    at += 16;
    put(u32, bytes, &at, instance);
    return at + 2;
}

test "new HWP5 drawing records match the sizes of saved files" {
    const t = std.testing;
    const saved: Version = .{ .raw = 0x05010001 };
    const resources: values.Resources = .{ .paragraph = 0, .character = 0, .style = 0 };
    const box: values.Box = .{ .width = 11865, .height = 8214, .x = 11054, .y = 11468 };
    const Case = struct { value: values.Values, tags: []const u10, sizes: []const usize };
    for ([_]Case{
        .{ .value = .{ .kind = .rectangle, .box = box }, .tags = &.{ 71, 76, 79 }, .sizes = &.{ 46, 252, 33 } },
        .{ .value = .{ .kind = .line, .box = box }, .tags = &.{ 71, 76, 78 }, .sizes = &.{ 46, 239, 20 } },
        .{ .value = .{ .kind = .arc, .box = box }, .tags = &.{ 71, 76, 81 }, .sizes = &.{ 46, 239, 25 } },
        .{ .value = .{ .kind = .polygon, .box = .{ .width = 5, .height = 5, .points = &.{ .{ 0, 5 }, .{ 3, 0 }, .{ 5, 4 } } } }, .tags = &.{ 71, 76, 82 }, .sizes = &.{ 46, 239, 32 } },
        .{ .value = .{ .kind = .ellipse, .box = box }, .tags = &.{ 71, 76, 80 }, .sizes = &.{ 46, 252, 60 } },
        .{ .value = .{ .kind = .textbox, .box = box, .resources = resources }, .tags = &.{ 71, 76, 72, 66, 68, 79 }, .sizes = &.{ 46, 252, 33, 24, 8, 33 } },
        .{ .value = .{ .kind = .header, .area = .{ .width = 42520, .height = 4252 }, .resources = resources }, .tags = &.{ 71, 72, 66, 68 }, .sizes = &.{ 12, 34, 24, 8 } },
    }) |case| {
        var fragment = try create(t.allocator, saved, case.value, .{ .instance = 7, .z_order = 6 }, 0, 4096);
        defer fragment.deinit();
        try t.expectEqual(case.tags.len, fragment.record_count);
        var it = @import("../record.zig").Iterator.init(fragment.records, .{});
        var index: usize = 0;
        while (try it.next()) |record| : (index += 1) {
            try t.expectEqual(case.tags[index], record.tag);
            try t.expectEqual(case.sizes[index], record.payload.len);
        }
    }
    // Observed: 7.. shaperect.hwp first rectangle, except its ids and fill.
    for ([_]values.Kind{ .rectangle, .line }, [_]usize{ 229, 217 }) |kind, size| {
        var early = try create(t.allocator, .{ .raw = 0x05000107 }, .{ .kind = kind, .box = box }, .{ .instance = 7, .z_order = 6 }, 0, 4096);
        defer early.deinit();
        var it = @import("../record.zig").Iterator.init(early.records, .{});
        _ = try it.next();
        try t.expectEqual(size, (try it.next()).?.payload.len);
    }
    var fragment = try create(t.allocator, saved, .{ .kind = .rectangle, .box = box }, .{ .instance = 7, .z_order = 6 }, 0, 4096);
    defer fragment.deinit();
    const common = "206f736700406a04cc2c00002e2b0000592e000016200000060000000000000000000000";
    var expected: [36]u8 = undefined;
    try t.expectEqualSlices(u8, try std.fmt.hexToBytes(&expected, common), fragment.records[4..40]);
}
