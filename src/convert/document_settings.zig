//! Document properties (16) and the observed PrintInfo parameter set (27).
//! Preserve only complete, unambiguous sets. No printer or external path access.
const std = @import("std");
const src = @import("hwp5_source.zig");
const xml = @import("../hwpx/settings.zig");
const Losses = @import("losses.zig").Losses;
const S = src.Str;
const Out = @import("xml_out.zig").Out;

const tracking = @import("tracking_records.zig");

/// Both HWP layouts map to the same native presentation XML. The only
/// additional information necessary is which sections use the newer wire
/// layout. Never retain or restore previous fill values from settings.
pub const PresentationLayouts = struct {
    const name = "HWPJS.PresentationLayout.v1";
    expanded: std.StaticBitSet(1024) = .empty,

    pub fn write(self: *const PresentationLayouts, out: *Out) !void {
        if (self.expanded.count() == 0) return;
        try out.raw("<config:config-item-set name=\"" ++ name ++ "\"><config:config-item name=\"ExpandedSections\" type=\"string\">");
        var first = true;
        var it = self.expanded.iterator(.{});
        while (it.next()) |k| {
            if (!first) try out.raw(",");
            try out.print("{d}", .{k});
            first = false;
        }
        try out.raw("</config:config-item></config:config-item-set>");
    }
    fn read(items: []const xml.ConfigItem, sections: usize) ?PresentationLayouts {
        if (items.len != 1 or !src.eq(items[0].name orelse return null, "ExpandedSections") or !src.eq(items[0].type_name orelse return null, "string")) return null;
        const value = items[0].value.items;
        if (value.len == 0 or value.len > 5120 or sections > 1024) return null;
        var layouts = PresentationLayouts{};
        var it = std.mem.splitScalar(u8, value, ',');
        while (it.next()) |part| {
            if (part.len == 0 or part.len > 4 or (part.len > 1 and part[0] == '0')) return null;
            for (part) |c| if (!std.ascii.isDigit(c)) return null;
            const k = std.fmt.parseInt(usize, part, 10) catch return null;
            if (k >= sections or layouts.expanded.isSet(k)) return null;
            layouts.expanded.set(k);
        }
        return layouts;
    }
};

pub const Settings = struct {
    presentation: PresentationLayouts = .{},
    tracking: tracking.Records = .{},
    caret: [3]u32 = @splat(0),
    print: ?Print = null,

    pub fn read(a: std.mem.Allocator, doc: *const @import("../hwpx/package.zig").Document, losses: *Losses, track: @import("tracking_options.zig").Options, trees: *const @import("../hwpx/package.zig").XmlTrees) !Settings {
        var result = Settings{};
        var report = xml.inspect(a, doc.archive, doc.manifest.items, .{}) catch |err| {
            if (err == error.OutOfMemory) return err;
            try losses.add(.formatting);
            return result;
        };
        defer report.deinit(a);
        if (report.carets.len == 1) {
            const c = report.carets[0];
            const unsigned = @import("../hwpx/xml_values.zig").unsigned32;
            // The XML reader validated each present value. Keep the three
            // stored numbers, without relocating them by rendered position.
            result.caret = .{ try unsigned(c.list_id_ref orelse "0"), try unsigned(c.para_id_ref orelse "0"), try unsigned(c.pos orelse "0") };
        } else if (report.carets.len > 1) try losses.add(.formatting);
        var copies: usize = 0;
        var prints: usize = 0;
        var layouts: usize = 0;
        for (report.sets) |set| {
            const name = set.name orelse "";
            if (src.eq(name, tracking.set_name)) {
                copies += 1;
            } else if (src.eq(name, PresentationLayouts.name)) {
                layouts += 1;
            } else if (src.eq(name, "PrintInfo")) prints += 1;
        }
        if (copies + prints + layouts != report.sets.len or layouts > 1 or prints > 1 or report.other_elements != 0) try losses.add(.formatting);
        for (report.sets) |set| {
            const name = set.name orelse "";
            const items = report.items[set.first_item..][0..set.item_count];
            if (src.eq(name, tracking.set_name)) {
                if (copies == 1 and track.allow_copy and report.other_elements == 0) {
                    result.tracking = try tracking.Records.read(a, items, track.flags.?, trees) orelse {
                        try losses.add(.tracked_change);
                        continue;
                    };
                } else if (copies == 1) try losses.add(.tracked_change);
            } else if (src.eq(name, PresentationLayouts.name) and layouts == 1 and report.other_elements == 0) {
                result.presentation = PresentationLayouts.read(items, trees.sections.len) orelse {
                    try losses.add(.formatting);
                    continue;
                };
            } else if (src.eq(name, "PrintInfo") and prints == 1 and report.other_elements == 0) {
                result.print = Print.fromXml(items);
                if (result.print == null) try losses.add(.formatting);
            }
        }
        if (copies > 1) try losses.add(.tracked_change);
        return result;
    }
};

// Word IDs and four-byte PIT_UI1/PIT_UI2 payloads observed in HWP files
// including noori and aift. Keep the seven- and eight-item forms distinct.
// Crop marks use 0 or 1. The other flags stay zero and both zooms stay at 100.
// An unverified non-default value must not be assigned to a guessed key.
const Option = struct { name: S, kind: S = "short", id: u16, pit: u16 = 6, value: u32 = 0 };
const options = [_]Option{
    .{ .name = "PrintAutoFootNote", .kind = "boolean", .id = 0x400a },
    .{ .name = "PrintAutoHeadNote", .kind = "boolean", .id = 0x400e },
    .{ .name = "PrintMethod", .id = 0x4006 },
    .{ .name = "OverlapSize", .id = 0x4010, .pit = 7 },
    .{ .name = "PrintCropMark", .id = 0x401a },
    .{ .name = "BinderHoleType", .id = 0x401d },
    .{ .name = "ZoomX", .id = 0x401f, .pit = 7, .value = 100 },
    .{ .name = "ZoomY", .id = 0x4020, .pit = 7, .value = 100 },
};
const method_id = 0x4006;
const overlap_id = 0x4010;
const crop_id = 0x401a;
const prefix = "\x1c\x02\x01\x00\x00\x00\x07\x02\x00\x80\x07\x02";

pub const Print = struct {
    method: u8 = 0,
    overlap: bool = false,
    crop_mark: bool = false,

    fn accept(self: *Print, seen: *u8, index: usize, value: u32) bool {
        const bit = @as(u8, 1) << @intCast(index);
        if (seen.* & bit != 0) return false;
        seen.* |= bit;
        const opt = options[index];
        if (opt.id == method_id) {
            if (value != 0 and value != 1 and value != 4) return false;
            self.method = @intCast(value);
        } else if (opt.id == crop_id) {
            if (value > 1) return false;
            self.crop_mark = value == 1;
        } else if (value != opt.value) return false;
        if (opt.id == overlap_id) self.overlap = true;
        return true;
    }

    fn fromXml(items: []const xml.ConfigItem) ?Print {
        if (items.len != 7 and items.len != 8) return null;
        var result = Print{};
        var seen: u8 = 0;
        for (items) |item| {
            const name = item.name orelse return null;
            const index = for (options, 0..) |opt, i| {
                if (src.eq(name, opt.name)) break i;
            } else return null;
            const kind = item.type_name orelse return null;
            if (!src.eq(kind, options[index].kind)) return null;
            const value = item.value.items;
            const n: u32 = if (src.eq(kind, "boolean"))
                @intFromBool(@import("../hwpx/xml_values.zig").boolean(value) catch return null)
            else
                std.fmt.parseInt(u32, value, 10) catch return null;
            if (!result.accept(&seen, index, n)) return null;
        }
        if (items.len != result.count()) return null;
        return result;
    }

    pub fn fromHwp(data: S) ?Print {
        if ((data.len != 72 and data.len != 80) or !std.mem.startsWith(u8, data, prefix)) return null;
        const count_field = std.mem.readInt(u32, data[12..16], .little);
        if (count_field != (data.len - 16) / 8) return null;
        var seen: u8 = 0;
        var result = Print{};
        for (0..count_field) |i| {
            const part = data[16 + i * 8 ..][0..8];
            const id = std.mem.readInt(u16, part[0..2], .little);
            const index = for (options, 0..) |opt, j| {
                if (id == opt.id) break j;
            } else return null;
            if (std.mem.readInt(u16, part[2..4], .little) != options[index].pit or
                !result.accept(&seen, index, std.mem.readInt(u32, part[4..8], .little))) return null;
        }
        if (result.count() != count_field) return null;
        return result;
    }

    fn optionValue(self: Print, opt: Option) u32 {
        return switch (opt.id) {
            method_id => self.method,
            crop_id => @intFromBool(self.crop_mark),
            else => opt.value,
        };
    }

    fn count(self: Print) u32 {
        return if (self.overlap) 8 else 7;
    }

    pub fn writeHwp(self: Print, out: *src.Buffer) !void {
        var buf = src.Buffer{ .a = out.a };
        try buf.add(prefix);
        try buf.long(self.count());
        // Match the ordering used by aift.hwp.
        for ([_]usize{ 2, 1, 0, 3, 5, 4, 6, 7 }) |index| {
            const opt = options[index];
            if (!self.overlap and opt.id == overlap_id) continue;
            try buf.word(opt.id);
            try buf.word(opt.pit);
            try buf.long(self.optionValue(opt));
        }
        try out.record(27, 0, buf.bytes());
    }

    pub fn writeXml(self: Print, out: *Out) !void {
        try out.raw("<config:config-item-set name=\"PrintInfo\">");
        for (options) |opt| {
            if (!self.overlap and opt.id == overlap_id) continue;
            try out.print("<config:config-item name=\"{s}\" type=\"{s}\">", .{ opt.name, opt.kind });
            if (src.eq(opt.kind, "boolean")) try out.raw("false") else try out.print("{d}", .{self.optionValue(opt)});
            try out.raw("</config:config-item>");
        }
        try out.raw("</config:config-item-set>");
    }
};
