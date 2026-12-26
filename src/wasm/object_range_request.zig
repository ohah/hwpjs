//! Replace a selection that may hold objects. A plain selection keeps the ordinary
//! text plan. Where that does not apply, one command replaces the range and later
//! ones add the lines.
const std = @import("std");
const Format = @import("../model/document.zig").Format;
const Range = @import("../model/object_range.zig").Range;
const plans = @import("paragraph_replace_commands.zig");
const wire = @import("character_range_batch.zig");

/// `run` applies the commands as one edit or leaves the document as it was. `style` adds the
/// look of the inserted text to the plan with its `build`.
pub fn apply(comptime format: Format, a: std.mem.Allocator, session: anytype, bytes: []const u8, text: []const u8, style: anytype, comptime run: fn (@TypeOf(session), []const plans.Command(format)) anyerror!void) !void {
    if (text.len > 4 * 1024 * 1024) return error.LimitExceeded;
    const decoded = try wire.decode(a, bytes);
    defer a.free(decoded);
    if (decoded.len == 0) return error.InvalidTextPosition;
    const ranges = try a.alloc(Range, decoded.len);
    defer a.free(ranges);
    for (decoded, ranges) |range, *output| output.* = .{ .section = range.section, .paragraph = range.paragraph, .start = range.start, .end = range.end };
    if (!try needed(format, a, session, ranges)) {
        const refusal = if (ordinary(format, a, session, bytes, text, style, run)) |_| return else |err| err;
        switch (refusal) {
            error.OutOfMemory, error.LimitExceeded, error.HistoryNotEnabled => return refusal,
            else => {},
        }
        return replace(format, a, session, ranges, text, style, run) catch |err| if (err == error.OutOfMemory) err else refusal;
    }
    return replace(format, a, session, ranges, text, style, run);
}

fn ordinary(comptime format: Format, a: std.mem.Allocator, session: anytype, bytes: []const u8, text: []const u8, style: anytype, comptime run: anytype) !void {
    const plan = try @import("paragraph_replace_request.zig").prepare(format, a, session, bytes, text);
    defer plan.deinit(a);
    const commands = try style.build(format, a, plan.commands);
    defer a.free(commands);
    return run(session, commands);
}

fn replace(comptime format: Format, a: std.mem.Allocator, session: anytype, ranges: []const Range, text: []const u8, style: anytype, comptime run: anytype) !void {
    const first = ranges[0];
    for (ranges) |range| if (range.end < range.start) return error.InvalidTextPosition;
    const at = try (if (format == .hwp5) session.objectRangeCaret(a, ranges) else @import("../hwpx/object_range_delete.zig").caret(a, session, ranges));
    // Only the number of a note or settings are selected, and those stay.
    if (text.len == 0 and ranges.len == 1 and at == first.end) return error.ProtectedAnchorRange;
    // The plan for a bare caret holds the text and one split for each further line.
    const plan = try plans.build(format, a, &.{.{ .section = first.section, .paragraph = first.paragraph, .start = at, .end = at }}, &.{at}, text);
    defer plan.deinit(a);
    plan.commands[0] = if (format == .hwp5)
        .{ .replace_object_ranges = .{ .ranges = ranges, .utf8 = plan.text, .at = at } }
    else
        .{ .kind = .object_ranges, .section = first.section, .paragraph = first.paragraph, .start = at, .deleted = 0, .inserted = plan.text, .object_ranges = ranges };
    const commands = try style.build(format, a, plan.commands);
    defer a.free(commands);
    // The later lines can stand next to objects that stay in the paragraph.
    if (format == .hwpx) for (commands[1..]) |*command| switch (command.kind) {
        .plain => command.kind = .anchored,
        .split => command.kind = .split_anchored,
        else => {},
    };
    return run(session, commands);
}

/// A style for the inserted text. No name keeps the font and an empty patch the rest.
pub const Style = struct {
    language: u32,
    name: []const u8,
    mask: u32,
    size: i32,
    bold: u32,
    italic: u32,

    pub fn build(style: Style, comptime format: Format, a: std.mem.Allocator, commands: []const plans.Command(format)) ![]plans.Command(format) {
        return styled(format, a, commands, style);
    }
};

/// The plan with its style commands. Caller frees the list.
fn styled(comptime format: Format, a: std.mem.Allocator, commands: []const plans.Command(format), style: Style) ![]plans.Command(format) {
    const patch = try @import("character_property_args.zig").decode(style.mask, style.size, style.bold, style.italic);
    const properties = @import("character_property_replacement_commands.zig");
    if (style.name.len == 0) return if (style.mask == 0) a.dupe(plans.Command(format), commands) else properties.build(format, a, commands, patch);
    _ = try @import("character_font_args.zig").decode(style.language, 0);
    const language: @import("../model/character_fonts.zig").Language = @fromBackingInt(@intCast(style.language));
    if (style.mask == 0) return @import("named_font_replacement_commands.zig").build(format, a, commands, language, style.name);
    return properties.buildWithFont(format, a, commands, language, style.name, patch);
}

fn needed(comptime format: Format, a: std.mem.Allocator, session: anytype, ranges: []const Range) !bool {
    // Cells of a table in between are numbered between their neighbours.
    for (ranges[1..], ranges[0 .. ranges.len - 1]) |range, previous| if (range.paragraph != previous.paragraph + 1) return true;
    for (ranges) |range| if (try (if (format == .hwp5) session.rangeHoldsControl(a, range) else @import("../hwpx/object_range_delete.zig").holdsObject(a, session, range))) return true;
    return false;
}
