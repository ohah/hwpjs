//! 현재 style_id와 실제 Style record의 리소스 참조만 사용합니다.
const std = @import("std");
const m = @import("../../model/formatting_patch.zig");
pub fn read(session: *@import("style_preservation.zig").Session, a: std.mem.Allocator, owner: m.Owner) !m.ResetResources {
    return readStyle(session, a, (try session.paragraph(owner.section, owner.paragraph)).style_id);
}
/// The styles that a paragraph can take. The number is the place in DocInfo.
pub fn paragraphStyles(session: *@import("style_preservation.zig").Session, a: std.mem.Allocator) ![]const @import("../../model/formatting_source_values.zig").Style {
    var source = try session.formattingSource(a);
    defer source.deinit();
    var output: std.ArrayList(@import("../../model/formatting_source_values.zig").Style) = .empty;
    var it = @import("../record.zig").Iterator.init(source.bytes, .{});
    var ordinal: u32 = 0;
    while (try it.next()) |record| if (record.tag == 26) {
        defer ordinal += 1;
        const style = try @import("../docinfo/style.zig").Style.parseWithCharacterPolicy(record.payload, .observed_absent);
        if (style.attributes & 7 != 0) continue;
        const units = try a.alloc(u16, style.local_utf16.len / 2);
        for (units, 0..) |*unit, index| unit.* = std.mem.readInt(u16, style.local_utf16[index * 2 ..][0..2], .little);
        try output.append(a, .{ .id = ordinal, .name = std.unicode.utf16LeToUtf8Alloc(a, units) catch |err| if (err == error.OutOfMemory) return err else continue });
    };
    return output.toOwnedSlice(a);
}
pub fn readStyle(session: *@import("style_preservation.zig").Session, a: std.mem.Allocator, style_id: u32) !m.ResetResources {
    var source = try session.formattingSource(a);
    defer source.deinit();
    var it = @import("../record.zig").Iterator.init(source.bytes, .{});
    var ordinal: u32 = 0;
    while (try it.next()) |record| if (record.tag == 26) {
        if (ordinal == style_id) {
            const style = try @import("../docinfo/style.zig").Style.parseWithCharacterPolicy(record.payload, .observed_absent);
            if (style.attributes & 7 != 0) return error.UnsupportedResetStyle;
            if (style.para_shape_id >= session.paragraphShapeCount()) return error.InvalidParagraphShapeReference;
            var result: m.ResetResources = .{ .style_id = style_id, .paragraph = style.para_shape_id };
            if (style.char_shape_present) {
                if (style.char_shape_id >= session.characterShapeCount()) return error.InvalidCharacterShapeReference;
                result.character = style.char_shape_id;
            }
            return result;
        }
        ordinal += 1;
    };
    return error.MissingResetStyle;
}
