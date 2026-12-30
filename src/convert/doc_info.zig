//! 변환에 쓰는 DocInfo 레코드. 값은 풀린 스트림을 빌린다.
const std = @import("std");
const reader = @import("../hwp5/docinfo/reader.zig");
const Version = @import("../hwp5/version.zig").Version;
const Losses = @import("losses.zig").Losses;

pub const Table = struct {
    version: Version,
    properties: ?reader.Properties = null,
    print_settings: ?@import("document_settings.zig").Print = null,
    mappings: ?reader.IdMappings = null,
    binaries: std.ArrayList(reader.BinData) = .empty,
    embedded: @import("embedded_fonts.zig").Fonts = .{},
    faces: std.ArrayList(reader.FaceName) = .empty,
    border_fills: std.ArrayList(reader.BorderFill) = .empty,
    char_shapes: std.ArrayList(reader.CharShape) = .empty,
    tabs: std.ArrayList(reader.TabDef) = .empty,
    numberings: std.ArrayList(reader.Numbering) = .empty,
    bullets: std.ArrayList(reader.Bullet) = .empty,
    para_shapes: std.ArrayList(reader.ParaShape) = .empty,
    styles: std.ArrayList(reader.Style) = .empty,
    memo_shapes: std.ArrayList(reader.MemoShape) = .empty,
    target: @import("../hwp5/docinfo/compatible_document.zig").Target = .current_hwp,
    layout: ?reader.LayoutCompatibility = null,
    forbidden: ?@import("../hwp5/docinfo/forbidden_chars.zig").Lists = null,
    track_configuration: ?u32 = null,
    track_descriptor: bool = false,
    tracking: @import("tracking_records.zig").Records = .{},
    /// HWPX의 테두리 번호는 1부터다. 0을 쓰는 곳이 있으면 빈 테두리를 끝에 더한다.
    empty_border: bool = false,
    // The same BorderFill bits have a different role on the table itself.
    split_borders: std.AutoHashMapUnmanaged(u16, void) = .empty,

    pub fn tableBorder(self: *Table, a: std.mem.Allocator, id: u16) !usize {
        if (id != 0 and id <= self.border_fills.items.len and self.border_fills.items[id - 1].attributes == 0x0400)
            try self.split_borders.put(a, id, {});
        return self.border(id);
    }

    pub fn border(self: *Table, id: u16) usize {
        if (id != 0) return id;
        self.empty_border = true;
        return self.border_fills.items.len + 1;
    }

    pub fn read(a: std.mem.Allocator, bytes: []const u8, version: Version, losses: *Losses) !Table {
        var self: Table = .{ .version = version };
        var it = try reader.Iterator.init(bytes, version, .{});
        it.caret_policy = .observed_absent;
        it.font_type_policy = .observed_short_hft;
        it.style_character_policy = .observed_absent;
        it.character_tail_policy = .observed_unresolved_four_bytes;
        it.fill_additional_policy = .observed_absent;
        var data_seen = false;
        while (try it.next()) |record| switch (record.value) {
            .properties => |value| self.properties = value,
            .id_mappings => |value| self.mappings = value,
            .bin_data => |value| try self.binaries.append(a, value),
            .face_name => |value| try self.faces.append(a, value),
            .border_fill => |value| try self.border_fills.append(a, value),
            .char_shape => |value| try self.char_shapes.append(a, value),
            .tab_def => |value| try self.tabs.append(a, value),
            .numbering => |value| try self.numberings.append(a, value),
            .bullet => |value| try self.bullets.append(a, value),
            .para_shape => |value| try self.para_shapes.append(a, value),
            .style => |value| try self.styles.append(a, value),
            .memo_shape => |value| {
                if (value.unknown_raw >= @import("names.zig").memo_types.len or value.extra.len != 0) try losses.add(.formatting);
                try self.memo_shapes.append(a, value);
            },
            .compatible_document => |value| self.target = value.target,
            .layout_compatibility => |value| self.layout = value,
            .unknown => switch (record.framing.tag) {
                27 => {
                    const duplicate = data_seen;
                    data_seen = true;
                    if (record.framing.level != 0 or duplicate) {
                        self.print_settings = null;
                        try losses.add(.formatting);
                        continue;
                    }
                    self.print_settings = @import("document_settings.zig").Print.fromHwp(record.framing.payload);
                    if (self.print_settings == null) try losses.add(.formatting);
                },
                94 => {
                    const lists = @import("../hwp5/docinfo/forbidden_chars.zig").Lists.parseObserved(record.framing.payload) catch {
                        try losses.add(.formatting);
                        continue;
                    };
                    if (self.forbidden != null or lists.extra.len != 0) try losses.add(.formatting);
                    self.forbidden = lists;
                },
                @backingInt(reader.Tag.track_change), @backingInt(reader.Tag.track_change_author), @backingInt(reader.Tag.track_change_info) => {
                    const tag: reader.Tag = @fromBackingInt(record.framing.tag);
                    if (tag == .track_change_info) {
                        // The iterator validated the full 1,032 byte core.
                        if (self.track_configuration == null)
                            self.track_configuration = std.mem.readInt(u32, record.framing.payload[0..4], .little);
                    }
                    try self.tracking.collect(a, tag, record.framing.payload);
                },
                else => {},
            },
        };
        return self;
    }

    /// 언어마다 따로 번호를 세는 글꼴의 개수.
    pub fn faceCount(self: *const Table, language: usize) usize {
        const mappings = self.mappings orelse return 0;
        const count = mappings.get(@fromBackingInt(@as(u8, @intCast(language + 1)))) orelse 0;
        return if (count > 0) @intCast(count) else 0;
    }
};
