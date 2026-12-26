//! The colors of drawings as RGB. The readers of the source keep the order in which
//! the document stores them; every answer that leaves the engine goes through here.
const std = @import("std");
const policy = @import("source_color_profile.zig");
const fill = @import("fill_brush.zig");
const Values = @import("line_stroke_values.zig").Values;

/// Looks the producer up once, and only when a color reads differently in the other order.
pub const Colors = struct {
    session: *const @import("editor_session.zig").Session,
    profile: ?policy.Profile = null,

    fn producer(self: *Colors) !policy.Profile {
        if (self.profile == null) self.profile = try @import("document_provenance.zig").profile(self.session);
        return self.profile.?;
    }
    pub fn line(self: *Colors, value: *Values) !void {
        const raw = value.color orelse return;
        if (raw >> 16 & 0xff != raw & 0xff) value.color = try policy.decodeNumber(try self.producer(), .line_color, raw);
    }
    pub fn stroke(self: *Colors, value: *?Values) !void {
        if (value.*) |*present| try self.line(present);
    }
    /// The color of a shadow follows that of the line.
    pub fn shadow(self: *Colors, value: *@import("drawing_paint_values.zig").Values) !void {
        if (value.shadow) |*present| present.color = try policy.decodeNumber(try self.producer(), .line_color, present.color);
    }
    fn other(self: *Colors, field: policy.Field, raw: []const u8) !?u32 {
        const color = policy.decode(try self.producer(), field, raw) orelse return null;
        return if (color == policy.decode(.{}, field, raw)) null else color;
    }
    /// `report` belongs to `a`.
    pub fn fills(self: *Colors, a: std.mem.Allocator, report: *fill.Report) !void {
        for (report.nodes) |*node| inline for (.{
            .{ fill.Field.face_color, policy.Field.win_brush_face_color },
            .{ fill.Field.hatch_color, policy.Field.win_brush_hatch_color },
            .{ fill.Field.color_value, policy.Field.gradation_color_value },
        }) |entry| {
            const slot = &node.raw[@backingInt(entry[0])];
            if (slot.*) |raw| if (try self.other(entry[1], raw)) |color| {
                const text = try policy.format(a, color);
                a.free(raw);
                slot.* = text;
            };
        };
    }
};

test "HWPX drawing colors follow the producer of the document" {
    const a = std.testing.allocator;
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/shaperect.hwpx", a, .limited(4_000_000));
    defer a.free(bytes);
    var session = try @import("editor_session.zig").open(a, bytes, .{});
    defer session.deinit();
    // Hancom's own HTML export of this file draws #66ccff and #ff0033.
    const rows = try @import("rectangle_rendering_sources.zig").read(a, &session, 0);
    defer a.free(rows);
    var strokes: [4]?u32 = @splat(null);
    var styles: [4]?u32 = @splat(null);
    try std.testing.expectEqual(strokes.len, rows.len);
    for (rows, &strokes, &styles) |row, *color, *style| {
        color.* = row.source.stroke.?.color;
        style.* = row.source.stroke.?.style;
    }
    try std.testing.expectEqualDeep([4]?u32{ 0, 0, 0, 0xff0033 }, strokes);
    // ... and a dashed line for "DOT", a dotted one for "DASH".
    try std.testing.expectEqualDeep([4]?u32{ 0, 3, 2, 4 }, styles);
    var colors: Colors = .{ .session = &session };
    try std.testing.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator, reader: *Colors) !void {
            var report = try fill.inspectSections(allocator, &.{reader.session.sections[0].tree}, .{});
            defer report.deinit(allocator);
            try reader.fills(allocator, &report);
            for (report.nodes) |node| if (node.get(.face_color)) |value| {
                try std.testing.expectEqualStrings("#66ccff", value);
                break;
            };
        }
    }.run, .{&colors});
}
