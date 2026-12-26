//! Writes the start number of a section and what its first page hides into its definition.
const std = @import("std");
const model = @import("../../model/section_settings.zig");
const Hidden = @import("../../model/control_insertion.zig").PageHiding;
const Iterator = @import("../record.zig").Iterator;
const section_id = @import("../body/control_rules.zig").section_id;

const parts = 0x3f;
/// The border and the background that show on the first page only.
const only_first = .{ .border = 1 << 8, .fill = 1 << 9 };
const empty_line = 1 << 19;

/// The definition keeps its length.
pub fn write(a: std.mem.Allocator, raw: []const u8, value: model.Values) ![]u8 {
    var it = Iterator.init(raw, .{});
    while (try it.next()) |record| {
        if (record.tag != 71 or record.payload.len < 28 or std.mem.readInt(u32, record.payload[0..4], .little) != section_id) continue;
        const at = record.offset + record.raw.len - record.payload.len;
        const out = try a.dupe(u8, raw);
        const definition = out[at..][0..record.payload.len];
        var flags = std.mem.readInt(u32, definition[4..8], .little);
        if (value.hide_first) |hidden| {
            // Both list the parts in the order of these bits.
            flags = flags & ~@as(u32, parts) | hidden.bits();
            if (hidden.border) flags &= ~@as(u32, only_first.border);
            if (hidden.fill) flags &= ~@as(u32, only_first.fill);
        }
        if (value.hide_empty_line) |hide| flags = if (hide) flags | empty_line else flags & ~@as(u32, empty_line);
        std.mem.writeInt(u32, definition[4..8], flags, .little);
        if (value.outline) |id| std.mem.writeInt(u16, definition[18..20], id, .little);
        if (value.page_start) |start| std.mem.writeInt(u16, definition[20..22], start, .little);
        return out;
    }
    return error.MissingSectionDefinition;
}

test "a section takes a start number and hides parts of its first page" {
    const a = std.testing.allocator;
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/noori.hwp", a, .limited(8_000_000));
    defer a.free(bytes);
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    const read = @import("section_settings_snapshot.zig").read;
    const before = try read(a, raw, source.header.version());
    const changed = try write(a, raw, .{ .page_start = 7, .hide_first = .{ .header = true, .page_number = true }, .hide_empty_line = true });
    defer a.free(changed);
    const now = try read(a, changed, source.header.version());
    try std.testing.expectEqual(@as(u16, 7), now.page_start);
    try std.testing.expectEqual(before.flags & ~@as(u32, parts) | 0b100001 | empty_line, now.flags);
    try std.testing.expectEqual(before.numbering_id, now.numbering_id);
}
