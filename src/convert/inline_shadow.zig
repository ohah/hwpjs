//! In Viewer 12.31.10 the HWPX layout reserves the lower-right shadow
//! around an inline shape. HWP paints the same shadow outside its line.
//! Record only fingerprints of corrected wire records so that another
//! conversion never subtracts space from an unrelated or edited object.
const std = @import("std");
const Node = @import("hwp5_source.zig").Node;
const Sha = std.crypto.hash.sha2.Sha256;
const Properties = @import("../hwp5/body/object_common.zig").Properties;
const Style = @import("../hwp5/body/drawing_style.zig").Style;
const A = std.mem.Allocator;
const Bytes = []const u8;
const max_shapes = 4096;
const name = "HWPJS.InlineShadow.v1";
pub const path = "/" ++ name;
pub const Fingerprint = [32]u8;

fn hash(bytes: Bytes) Fingerprint {
    var result: Fingerprint = undefined;
    Sha.hash(bytes, &result, .{});
    return result;
}

fn key(header: Fingerprint, component: Bytes) Fingerprint {
    return hash(&(header ++ hash(component)));
}

// Measured with different font sizes, line spacing, shape heights, stroke
// widths and nonnegative offsets. Do not extrapolate to other shadow styles.
fn clearance(offset: i32) ?i16 {
    if (offset < 0 or offset > std.math.maxInt(i16) - 600) return null;
    return @intCast(offset + 600);
}

pub const Index = struct {
    keys: std.AutoArrayHashMapUnmanaged(Fingerprint, void) = .empty,

    pub fn adjust(self: *const Index, n: *const Node, control: []u8) ?Fingerprint {
        if (self.keys.count() >= max_shapes or !(n.is("rect") or n.is("polygon")) or
            n.get("pos").flag("treatAsChar") == 0 or n.has("caption") or n.has("drawText") or
            n.get("rotationInfo").int(i32, "angle", 0) != 0 or n.get("sz").int(u32, "height", 0) == 0) return null;
        const shadow = n.get("shadow");
        if (!std.mem.eql(u8, shadow.value("type", ""), "PARELLEL_RIGHTBOTTOM")) return null;
        const dx = clearance(shadow.int(i32, "offsetX", -1)) orelse return null;
        const dy = clearance(shadow.int(i32, "offsetY", -1)) orelse return null;
        // The common control starts with its ID. Compute both margins
        // before touching either one so overflow cannot leave a partial fix.
        const right = control[30..32];
        const bottom = control[34..36];
        const x = std.mem.readInt(i16, right, .little);
        const y = std.mem.readInt(i16, bottom, .little);
        if (x < 0 or y < 0) return null;
        const adj_x = std.math.add(i16, x, dx) catch return null;
        const adj_y = std.math.add(i16, y, dy) catch return null;
        std.mem.writeInt(i16, right, adj_x, .little);
        std.mem.writeInt(i16, bottom, adj_y, .little);
        return hash(control);
    }

    pub fn remember(self: *Index, a: A, header: Fingerprint, component: Bytes) !void {
        try self.keys.put(a, key(header, component), {});
    }

    pub fn append(self: *Index, a: A, nodes: *std.ArrayList(@import("../cfb/writer.zig").Node)) !void {
        if (self.keys.count() == 0) return;
        try nodes.append(a, .{ .parent = 0, .name = name, .content = std.mem.sliceAsBytes(self.keys.keys()) });
    }

    pub fn load(self: *Index, a: A, bytes: Bytes) !void {
        if (bytes.len == 0 or bytes.len % 32 != 0 or bytes.len > 32 * max_shapes) return error.InvalidShadowIndex;
        var rows = std.mem.window(u8, bytes, 32, 32);
        while (rows.next()) |row| try self.keys.put(a, row[0..32].*, {});
    }

    pub fn restore(self: *const Index, value: Properties, control: Bytes, component: Bytes, extra: Bytes) Properties {
        if (self.keys.count() == 0 or value.flags & 1 == 0 or !self.keys.contains(key(hash(control), component))) return value;
        const parsed = Style.parseWithTail(extra, .observed13, .alpha_shadow_metadata) catch return value;
        const shadow = switch (parsed.tail) {
            .known => |tail| tail.shadow,
            else => return value,
        };
        if (shadow.kind != 4) return value;
        const dx = clearance(shadow.offset_x) orelse return value;
        const dy = clearance(shadow.offset_y) orelse return value;
        if (value.margins[1] < dx or value.margins[3] < dy) return value;
        var original = value;
        original.margins[1] -= dx;
        original.margins[3] -= dy;
        return original;
    }
};
