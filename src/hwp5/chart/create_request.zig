//! Explicit Native experiment. No default profile or public ABI capability.
const std = @import("std");
pub const Profile = @import("create_profile.zig").Profile;
const caret = @import("../edit/equation_create_request.zig");
pub const Request = WithTarget(caret.Target);
pub const CreatedCellRequest = WithTarget(caret.CellTarget);

fn WithTarget(comptime T: type) type {
    return struct {
        target: T,
        expected_text_utf16le: []const u8,
        box: @import("../edit/equation_create_request.zig").Box,
        data: @import("../../hwpx/chart_create_data.zig").Data,
        rendered: @import("create_rendered_resources.zig").Payload,
        profile: Profile,
        // Keep the explicit Native spec24 experiment independent of the Viewer writer.
        ole_layout: @import("../body/ole.zig").Layout = .spec24,
        title: ?[]const u8 = null,

        pub fn resolveCell(self: @This(), anchor: caret.Target) Request {
            return .{ .target = anchor, .expected_text_utf16le = self.expected_text_utf16le, .box = self.box, .data = self.data, .rendered = self.rendered, .profile = self.profile, .ole_layout = self.ole_layout, .title = self.title };
        }
    };
}
pub fn validate(r: Request) !void {
    if (r.title) |title| try @import("../../hwpx/chart_create_title.zig").validate(title);
    try @import("create_profile.zig").validate(r.data, r.profile);
    if (r.box.width == 0 or r.box.height == 0 or r.box.width > std.math.maxInt(i32) or r.box.height > std.math.maxInt(i32)) return error.InvalidChartCreateBox;
    if (r.expected_text_utf16le.len % 2 != 0) return error.InvalidChartCreateExpectedText;
    if (r.target.binding == null) return error.SourceBindingMismatch;
}
