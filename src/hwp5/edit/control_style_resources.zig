//! Style, paragraph shape and character shape of a new text box, header or footer.
const std = @import("std");
const values = @import("../../model/control_insertion.zig");

pub fn read(session: *@import("style_preservation.zig").Session, a: std.mem.Allocator, kind: values.Kind) !values.Resources {
    var source = try session.formattingSource(a);
    defer source.deinit();
    const names = kind.styleNames();
    var first: ?values.Resources = null;
    var it = @import("../record.zig").Iterator.init(source.bytes, .{});
    var ordinal: u32 = 0;
    while (try it.next()) |record| {
        if (record.tag != 26) continue;
        defer ordinal += 1;
        const style = try @import("../docinfo/style.zig").Style.parseWithCharacterPolicy(record.payload, .observed_absent);
        // A character style cannot name the style of a paragraph.
        if (style.attributes & 7 != 0) continue;
        const found: values.Resources = .{ .paragraph = style.para_shape_id, .character = if (style.char_shape_present) style.char_shape_id else 0, .style = ordinal };
        if (try equals(a, style.local_utf16, names[0]) or try equals(a, style.english_utf16, names[1])) return found;
        if (first == null) first = found;
    }
    return first orelse error.MissingControlInsertStyle;
}

/// The character shape of the style for page numbers, which is a character style in new documents.
pub fn pageNumberShape(session: *const @import("style_preservation.zig").Session, a: std.mem.Allocator) !?u32 {
    var source = try session.formattingSource(a);
    defer source.deinit();
    var it = @import("../record.zig").Iterator.init(source.bytes, .{});
    var local: ?u32 = null;
    var ambiguous = false;
    while (try it.next()) |record| {
        if (record.tag != 26) continue;
        const style = try @import("../docinfo/style.zig").Style.parseWithCharacterPolicy(record.payload, .observed_absent);
        if (!style.char_shape_present) continue;
        if (try equals(a, style.english_utf16, "Page Number")) return style.char_shape_id;
        // Older paragraph styles can lack an English name. An explicit style always wins.
        if (style.attributes & 7 != 0 or style.english_utf16.len != 0 or !try equals(a, style.local_utf16, "쪽번호")) continue;
        if (local != null) ambiguous = true;
        local = style.char_shape_id;
    }
    return if (ambiguous) null else local;
}

fn equals(a: std.mem.Allocator, utf16: []const u8, expected: []const u8) !bool {
    const wanted = try std.unicode.utf8ToUtf16LeAlloc(a, expected);
    defer a.free(wanted);
    return std.mem.eql(u8, utf16, std.mem.sliceAsBytes(wanted));
}
