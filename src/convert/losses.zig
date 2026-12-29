//! HWPX로 옮기지 못한 것. 조용히 버리지 않고 저장하기 전에 알린다.
const std = @import("std");

pub const Kind = enum {
    linked_picture,
    missing_binary,
    video,
    unknown_object,
    unknown_control,
    unknown_field,
    unknown_form,
    damaged_object,
    damaged_control,
    picture_effect,
    word_layout,
    tracked_change,
    history,
    script,
    xml_template,
    gradient_position,
    formatting,
    chart,
};
/// 처음 나온 자리와 개수.
pub const Row = struct { kind: Kind, count: usize, section: ?u32, paragraph: ?u32 };

pub const Losses = struct {
    a: std.mem.Allocator,
    rows: std.ArrayList(Row) = .empty,
    picture_link_count: usize = 0,
    verified_picture_links: bool = false,
    empty_picture_count: usize = 0,
    empty_equation_count: usize = 0,
    verified_empty_frames: bool = false,
    unclosed_click_count: usize = 0,
    blocked_link_count: usize = 0,
    discarded_line_starts: usize = 0,
    embedded_font_links: usize = 0,
    stored_font_links: usize = 0,
    field_metadata: usize = 0,
    verified_unclosed_click: bool = false,
    section: ?u32 = null,
    paragraph: ?u32 = null,

    pub fn singleUnclosedClick(self: *const Losses) bool {
        const rows = self.rows.items;
        return rows.len == 1 and rows[0].kind == .unknown_field and rows[0].count == 1 and
            rows[0].section == 0 and rows[0].paragraph != null and self.unclosed_click_count == 1;
    }

    pub fn deinit(self: *Losses) void {
        self.rows.deinit(self.a);
    }
    pub fn add(self: *Losses, kind: Kind) !void {
        for (self.rows.items) |*row| if (row.kind == kind) {
            row.count += 1;
            return;
        };
        try self.rows.append(self.a, .{ .kind = kind, .count = 1, .section = self.section, .paragraph = self.paragraph });
    }
    pub fn json(self: *const Losses) ![]u8 {
        var out: std.ArrayList(u8) = .empty;
        errdefer out.deinit(self.a);
        try out.append(self.a, '[');
        for (self.rows.items, 0..) |row, index| {
            if (index != 0) try out.append(self.a, ',');
            try out.print(self.a, "{{\"kind\":\"{s}\",\"count\":{d}", .{ @tagName(row.kind), row.count });
            if (row.section) |section| try out.print(self.a, ",\"section\":{d}", .{section});
            if (row.paragraph) |paragraph| try out.print(self.a, ",\"paragraph\":{d}", .{paragraph});
            if (row.kind == .formatting and row.count == 1 and self.discarded_line_starts != 0)
                try out.print(self.a, ",\"discardedLineStarts\":{d}", .{self.discarded_line_starts});
            if (row.kind == .formatting) {
                if (self.embedded_font_links != 0)
                    try out.print(self.a, ",\"embeddedFontLinks\":{d},\"storedFontLinks\":{d}", .{ self.embedded_font_links, self.stored_font_links });
                if (self.field_metadata != 0)
                    try out.print(self.a, ",\"fieldMetadataCount\":{d}", .{self.field_metadata});
            }
            if (row.kind == .unknown_field and row.count == 2 * self.blocked_link_count + self.unclosed_click_count) {
                if (self.blocked_link_count != 0)
                    try out.print(self.a, ",\"blockedLinkCount\":{d}", .{self.blocked_link_count});
                if (self.unclosed_click_count != 0)
                    try out.print(self.a, ",\"unclosedClickStarts\":{d}", .{self.unclosed_click_count});
            }
            if (self.verified_unclosed_click and row.kind == .unknown_field)
                try out.appendSlice(self.a, ",\"preservedUnclosedClick\":true");
            if (self.verified_picture_links and row.kind == .linked_picture)
                try out.appendSlice(self.a, ",\"preservedPictureLink\":true");
            if (self.verified_empty_frames and row.kind == .missing_binary) {
                if (self.empty_picture_count == row.count)
                    try out.appendSlice(self.a, ",\"preservedEmptyPicture\":true")
                else if (self.empty_equation_count == row.count)
                    try out.appendSlice(self.a, ",\"preservedEmptyEquation\":true");
            }
            try out.append(self.a, '}');
        }
        try out.append(self.a, ']');
        return out.toOwnedSlice(self.a);
    }
};

test "빠진 것은 종류마다 개수와 처음 자리로 모인다" {
    var losses: Losses = .{ .a = std.testing.allocator };
    defer losses.deinit();
    losses.section = 1;
    losses.paragraph = 3;
    try losses.add(.video);
    losses.paragraph = 9;
    try losses.add(.video);
    losses.section = null;
    losses.paragraph = null;
    try losses.add(.history);
    const text = try losses.json();
    defer std.testing.allocator.free(text);
    try std.testing.expectEqualStrings("[{\"kind\":\"video\",\"count\":2,\"section\":1,\"paragraph\":3},{\"kind\":\"history\",\"count\":1}]", text);
}
