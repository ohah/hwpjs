//! Style only the inserted text, before the plan splits it into lines.
const std = @import("std");
const Format = @import("../model/document.zig").Format;
const plans = @import("paragraph_replace_commands.zig");
const properties = @import("../model/character_properties.zig");

pub fn buildWithFont(comptime format: Format, a: std.mem.Allocator, replacement: []const plans.Command(format), language: @import("../model/character_fonts.zig").Language, name: []const u8, patch: properties.Patch) ![]plans.Command(format) {
    try properties.validate(patch);
    const named = try @import("named_font_replacement_commands.zig").build(format, a, replacement, language, name);
    defer a.free(named);
    return build(format, a, named, patch);
}

pub fn build(comptime format: Format, a: std.mem.Allocator, replacement: []const plans.Command(format), patch: properties.Patch) ![]plans.Command(format) {
    try properties.validate(patch);
    var output: std.ArrayList(plans.Command(format)) = .empty;
    errdefer output.deinit(a);
    for (replacement) |command| {
        try output.append(a, command);
        const input = @import("replacement_insertion.zig").read(format, command) orelse continue;
        const styled = try @import("character_property_text_commands.zig").build(format, input, patch);
        try output.append(a, styled[1]);
    }
    return output.toOwnedSlice(a);
}

test "character property replacement commands preserve empty lines and Unicode ranges" {
    const a = std.testing.allocator;
    const Range = @import("character_range_batch.zig").Range;
    const ranges = [_]Range{.{ .section = 0, .paragraph = 2, .start = 1, .end = 3 }};
    inline for (.{ Format.hwp5, Format.hwpx }) |format| {
        const replacement = try plans.build(format, a, &ranges, &.{3}, "한😀\r\n\n끝");
        defer replacement.deinit(a);
        const batch = try build(format, a, replacement.commands, .{ .size = 1700, .bold = false, .italic = true });
        defer a.free(batch);
        try std.testing.expectEqual(@as(usize, 4), batch.len);
        try std.testing.expectEqualDeep(replacement.commands[0], batch[0]);
        try std.testing.expectEqualDeep(replacement.commands[1..], batch[2..]);
        if (format == .hwp5) {
            const styled = batch[1].set_character_properties;
            try std.testing.expectEqual(@as(u32, 1), styled.start_unit);
            try std.testing.expectEqual(@as(u32, 5), styled.end_unit);
            try std.testing.expectEqual(@as(?bool, false), styled.properties.bold);
        } else {
            try std.testing.expectEqual(@as(usize, 2), batch[1].paragraph);
            try std.testing.expectEqual(@as(u32, 4), batch[1].deleted);
        }
        const named = try @import("named_font_replacement_commands.zig").build(format, a, replacement.commands, .hangul, "Combined Paste Font");
        defer a.free(named);
        const combined = try buildWithFont(format, a, replacement.commands, .hangul, "Combined Paste Font", .{ .bold = true });
        defer a.free(combined);
        try std.testing.expectEqual(@as(usize, 5), combined.len);
        try std.testing.expectEqualDeep(named[0], combined[0]);
        try std.testing.expectEqualDeep(named[1..], combined[2..]);
        try std.testing.expectError(error.InvalidCharacterSize, build(format, a, replacement.commands, .{ .size = -1 }));
    }
}

test "character property replacement commands release all allocation failures" {
    const a = std.testing.allocator;
    const Range = @import("character_range_batch.zig").Range;
    const ranges = [_]Range{.{ .section = 0, .paragraph = 2, .start = 1, .end = 3 }};
    inline for (.{ Format.hwp5, Format.hwpx }) |format| {
        const replacement = try plans.build(format, a, &ranges, &.{3}, "한😀\n\n끝");
        defer replacement.deinit(a);
        inline for (.{ false, true }) |named| {
            try std.testing.checkAllAllocationFailures(a, struct {
                fn run(allocator: std.mem.Allocator, base: []const plans.Command(format)) !void {
                    const batch = if (named) try buildWithFont(format, allocator, base, .hangul, "Combined Paste Font", .{ .bold = true }) else try build(format, allocator, base, .{ .bold = true });
                    defer allocator.free(batch);
                    try std.testing.expectEqual(base.len + @as(usize, if (named) 2 else 1), batch.len);
                }
            }.run, .{replacement.commands});
        }
    }
}
