//! Collapse a newly emptied table paragraph only at the file boundary.
//! Live edit checkpoints and object anchors still refer to physical node numbers.
const std = @import("std");
const framing = @import("../record.zig");
const Header = @import("../body/paragraph_header.zig").Header;
const Source = @import("../text_source.zig").Source;
const Control = @import("../body/control_header.zig").Header;
const table_id = @import("../body/control_rules.zig").table_id;

const Empty = struct { header: framing.Record, text: framing.Record };
const Cells = struct {
    it: framing.Iterator,
    tables: std.StaticBitSet(1024) = .empty,
    header: ?framing.Record = null,
    text: ?framing.Record = null,

    fn next(self: *Cells) !?Empty {
        while (try self.it.next()) |record| {
            const level = record.level;
            const table = record.tag == 71 and record.payload.len >= 4 and
                (try Control.parse(record.payload)).id == table_id;
            self.tables.setValue(level, table);
            if (self.text) |text| {
                const header = self.header.?;
                self.text = null;
                self.header = null;
                if (record.tag == 68 and level == text.level and record.payload.len == 8 and
                    std.mem.readInt(u32, record.payload[0..4], .little) == 0)
                    return .{ .header = header, .text = text };
            }
            if (self.header) |header| {
                if (record.tag == 67 and level > 0 and level - 1 == header.level and std.mem.eql(u8, record.payload, &.{ 13, 0 })) {
                    self.text = record;
                    continue;
                }
                self.header = null;
            }
            if (record.tag != 66 or level == 0 or !self.tables.isSet(level - 1)) continue;
            // Only plain one-unit paragraphs with one character run, no
            // controls, ranges or line cache. Leave extensions untouched.
            const b = record.payload;
            if ((b.len == 22 or b.len == 24) and
                std.mem.readInt(u32, b[0..4], .little) & 0x7fffffff == 1 and
                std.mem.readInt(u32, b[Header.control_mask_offset..][0..4], .little) == 0 and
                std.mem.readInt(u16, b[Header.char_shape_count_offset..][0..2], .little) == 1 and
                std.mem.readInt(u32, b[Header.range_tag_count_offset..][0..4], .little) == 0 and
                (b.len == 22 or std.mem.readInt(u16, b[22..24], .little) == 0))
                self.header = record;
        }
        return null;
    }
};

/// Scratch storage belongs to the save arena. Do not normalize existing
/// explicit breaks merely because another paragraph in the section changed.
pub fn prepare(scratch: std.mem.Allocator, source: *const Source, section: usize, bytes: []const u8) ![]const u8 {
    var marker: [4]u8 = undefined;
    std.mem.writeInt(u32, &marker, table_id, .little);
    if (std.mem.indexOf(u8, bytes, &marker) == null) return bytes;
    var cells: Cells = .{ .it = framing.Iterator.init(bytes, .{}) };
    var cell = try cells.next() orelse return bytes;
    var retained: std.StringHashMapUnmanaged(usize) = .empty;
    if (section < source.section_count) {
        const before = try source.decodeSection(scratch, section);
        var original: Cells = .{ .it = framing.Iterator.init(before, .{}) };
        while (try original.next()) |item| {
            const entry = try retained.getOrPut(scratch, item.header.raw);
            if (!entry.found_existing) entry.value_ptr.* = 0;
            entry.value_ptr.* += 1;
        }
    }
    var output: ?[]u8 = null;
    var start: usize = 0;
    var end: usize = 0;
    while (true) {
        const count = retained.getPtr(cell.header.raw);
        if (count != null and count.?.* != 0) {
            count.?.* -= 1;
        } else {
            if (output == null) output = try scratch.alloc(u8, bytes.len);
            const part = bytes[start..cell.text.offset];
            @memcpy(output.?[end..][0..part.len], part);
            end += part.len;
            start = cell.text.offset + cell.text.raw.len;
        }
        cell = try cells.next() orelse break;
    }
    const out = output orelse return bytes;
    @memcpy(out[end..][0 .. bytes.len - start], bytes[start..]);
    return out[0 .. end + bytes.len - start];
}
