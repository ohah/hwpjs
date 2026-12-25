//! Record fragment of a new note, in the layout that files of its version have.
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
    decorations: @import("note_create_numbering.zig").Decorations = .{},
    /// The level of the paragraph that takes the note. Deeper in a table cell.
    host_level: u10 = 0,
};

pub const Fragment = struct {
    allocator: std.mem.Allocator,
    anchor_bytes: [16]u8,
    records: []u8,
    paragraph_count: u16,

    pub fn recordCount(self: Fragment) u32 {
        return record_count + 3 * (@as(u32, self.paragraph_count) - 1);
    }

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
    const profile = note.Profile.of(version) orelse return error.UnsupportedNoteCreationProfile;
    if (host_level > std.math.maxInt(u10) - 3 or options.body.len > limit) return error.LimitExceeded;
    if (options.number == 0 or options.instance_id == 0) return error.InvalidNoteCreationIdentity;

    const id = switch (options.kind) {
        .footnote => rules.id("fn  "),
        .endnote => rules.id("en  "),
    };
    const number_id = comptime rules.id("atno");
    const paragraph_count = std.math.cast(u16, std.mem.count(u8, options.body, "\n") + 1) orelse return error.LimitExceeded;
    var control: [20]u8 = @splat(0);
    put(u32, &control, 0, id);
    put(u32, &control, 4, options.number);
    put(u16, &control, 8, options.decorations.prefix);
    put(u16, &control, 10, options.decorations.suffix);
    put(u32, &control, 16, options.instance_id);
    var list: [16]u8 = @splat(0);
    put(u16, &list, 0, paragraph_count);
    var numbering: [16]u8 = @splat(0);
    put(u32, &numbering, 0, number_id);
    put(u32, &numbering, 4, if (options.kind == .footnote) 1 else 2);
    put(u16, &numbering, 8, options.number);
    put(u16, &numbering, 12, options.decorations.prefix);
    put(u16, &numbering, 14, options.decorations.suffix);

    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    try append(a, &out, 71, host_level + 1, control[0..profile.control_size], limit);
    try append(a, &out, 72, host_level + 2, list[0..profile.list_size], limit);
    var lines = std.mem.splitScalar(u8, options.body, '\n');
    var ordinal: u16 = 0;
    while (lines.next()) |line| : (ordinal += 1) {
        const body = if (ordinal + 1 < paragraph_count and std.mem.endsWith(u8, line, "\r")) line[0 .. line.len - 1] else line;
        try appendParagraph(a, &out, version, body, options, host_level, limit, if (ordinal == 0) &numbering else null);
    }
    return .{
        .allocator = a,
        .anchor_bytes = anchor.extended(rules.expectedCode(id).?, id),
        .records = try out.toOwnedSlice(a),
        .paragraph_count = paragraph_count,
    };
}

fn appendParagraph(a: std.mem.Allocator, out: *std.ArrayList(u8), version: Version, line: []const u8, options: Options, host_level: u10, limit: usize, numbering: ?*const [16]u8) !void {
    const id = comptime rules.id("atno");
    const number_code: u5 = comptime @intCast(rules.expectedCode(id).?);
    const marker = anchor.extended(number_code, id);
    const prefix: usize = if (numbering != null) marker.len + 2 else 0;
    const encoded = try std.unicode.utf8ToUtf16LeAlloc(a, line);
    defer a.free(encoded);
    const body = std.mem.sliceAsBytes(encoded);
    const length = std.math.add(usize, prefix + 2, body.len) catch return error.LimitExceeded;
    if (length > limit or length / 2 > 0x7fffffff) return error.LimitExceeded;
    const text = try a.alloc(u8, length);
    defer a.free(text);
    if (numbering != null) {
        @memcpy(text[0..marker.len], &marker);
        put(u16, text, marker.len, ' ');
    }
    @memcpy(text[prefix .. length - 2], body);
    put(u16, text, length - 2, 13);
    var tokens = try @import("../body/text.zig").Iterator.init(text[prefix..]);
    while (try tokens.next()) |token| {
        if (token.value == .control and token.start_unit + 1 != (length - prefix) / 2) return error.InvalidNoteBody;
    }
    try @import("plain_text_content.zig").validatePlain(text[prefix..]);
    var header: [24]u8 = @splat(0);
    put(u32, &header, Header.character_count_offset, 0x80000000);
    Header.writeTextCounts(&header, @intCast(length / 2), 1, 0);
    if (numbering != null) put(u32, &header, Header.control_mask_offset, @as(u32, 1) << number_code);
    put(u16, &header, Header.para_shape_id_offset, options.paragraph_shape);
    header[Header.style_id_offset] = options.style;
    var runs: [8]u8 = @splat(0);
    put(u32, &runs, 4, options.character_shape);

    // 5.0.3.2 added the merge tracking word.
    try append(a, out, 66, host_level + 2, header[0..if (version.raw >= 0x05000302) 24 else 22], limit);
    try append(a, out, 67, host_level + 3, text, limit);
    try append(a, out, 68, host_level + 3, &runs, limit);
    if (numbering) |value| try append(a, out, 71, host_level + 3, value, limit);
}
