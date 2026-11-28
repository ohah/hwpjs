//! Record fragment for the observed HWP 5.1.0.1 note writer profile.
const std = @import("std");
const note = @import("../body/note_control.zig");
const rules = @import("../body/control_rules.zig");
const anchor = @import("../body/object_anchor_write.zig");
const Header = @import("../body/paragraph_header.zig").Header;
const Version = @import("../version.zig").Version;
const append = @import("../record_writer.zig").append;

pub const record_count: u32 = 6;

pub const Options = struct {
    kind: note.Kind,
    number: u16,
    instance_id: u32,
    paragraph_shape: u16,
    character_shape: u32,
    style: u8,
    body: []const u8,
};

pub const Fragment = struct {
    allocator: std.mem.Allocator,
    anchor_bytes: [16]u8,
    records: []u8,

    pub fn deinit(self: *Fragment) void {
        self.allocator.free(self.records);
        self.* = undefined;
    }
};

fn put(comptime T: type, dst: []u8, offset: usize, value: T) void {
    std.mem.writeInt(T, dst[offset..][0..@sizeOf(T)], value, .little);
}

/// Number, instance and resource admission belong to the document transaction.
pub fn create(a: std.mem.Allocator, version: Version, options: Options, host_level: u10, limit: usize) !Fragment {
    if (version.raw != 0x05010001) return error.UnsupportedNoteCreationProfile;
    if (host_level > std.math.maxInt(u10) - 3 or options.body.len > limit) return error.LimitExceeded;
    if (options.number == 0 or options.instance_id == 0) return error.InvalidNoteCreationIdentity;

    const id = switch (options.kind) {
        .footnote => rules.id("fn  "),
        .endnote => rules.id("en  "),
    };
    const number_id = comptime rules.id("atno");
    const number_code: u5 = comptime @intCast(rules.expectedCode(number_id).?);
    const marker = anchor.extended(number_code, number_id);
    const encoded = try std.unicode.utf8ToUtf16LeAlloc(a, options.body);
    defer a.free(encoded);
    const body = std.mem.sliceAsBytes(encoded);
    const length = std.math.add(usize, marker.len + 4, body.len) catch return error.LimitExceeded;
    if (length > limit or length / 2 > 0x7fffffff) return error.LimitExceeded;
    const text = try a.alloc(u8, length);
    defer a.free(text);
    @memcpy(text[0..marker.len], &marker);
    put(u16, text, marker.len, ' ');
    @memcpy(text[marker.len + 2 .. length - 2], body);
    put(u16, text, length - 2, 13);
    // The text after the auto-number must contain only a plain single paragraph.
    var tokens = try @import("../body/text.zig").Iterator.init(text[marker.len..]);
    while (try tokens.next()) |token| {
        if (token.value == .control and token.start_unit + 1 != (length - marker.len) / 2) return error.InvalidNoteBody;
    }
    try @import("plain_text_content.zig").validatePlain(text[marker.len..]);

    var control: [20]u8 = @splat(0);
    put(u32, &control, 0, id);
    put(u32, &control, 4, options.number);
    put(u16, &control, 10, ')');
    put(u32, &control, 16, options.instance_id);
    var list: [16]u8 = @splat(0);
    put(u16, &list, 0, 1);
    var header: [24]u8 = @splat(0);
    put(u32, &header, Header.character_count_offset, 0x80000000);
    Header.writeTextCounts(&header, @intCast(length / 2), 1, 0);
    put(u32, &header, Header.control_mask_offset, @as(u32, 1) << number_code);
    put(u16, &header, Header.para_shape_id_offset, options.paragraph_shape);
    header[Header.style_id_offset] = options.style;
    var runs: [8]u8 = @splat(0);
    put(u32, &runs, 4, options.character_shape);
    var numbering: [16]u8 = @splat(0);
    put(u32, &numbering, 0, number_id);
    put(u32, &numbering, 4, if (options.kind == .footnote) 1 else 2);
    put(u16, &numbering, 8, options.number);
    put(u16, &numbering, 14, ')');

    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    try append(a, &out, 71, host_level + 1, &control, limit);
    try append(a, &out, 72, host_level + 2, &list, limit);
    try append(a, &out, 66, host_level + 2, &header, limit);
    try append(a, &out, 67, host_level + 3, text, limit);
    try append(a, &out, 68, host_level + 3, &runs, limit);
    try append(a, &out, 71, host_level + 3, &numbering, limit);
    return .{
        .allocator = a,
        .anchor_bytes = anchor.extended(rules.expectedCode(id).?, id),
        .records = try out.toOwnedSlice(a),
    };
}
