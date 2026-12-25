const Reader = @import("../../binary/reader.zig").Reader;
const rules = @import("control_rules.zig");
pub const Kind = enum { footnote, endnote };
pub fn kind(control_id: u32) ?Kind {
    if (control_id == rules.id("fn  ")) return .footnote;
    if (control_id == rules.id("en  ")) return .endnote;
    return null;
}
/// No version/length fallback: the specification gives no meaning to its eight bytes.
pub const Layout = enum { spec8, observed16, observed12 };
/// How files of a version store a note. Saved files of 5.0.3.0 and 5.1.0.1 have the instance id at
/// the end of the control, and those of 5.0.1.7 end before it. Lists grew by eight bytes between the
/// same two versions. A version between observed ones is written like the next earlier one.
pub const Profile = struct {
    layout: Layout,
    /// With the control id.
    control_size: usize,
    list_size: usize,

    pub fn of(version: @import("../version.zig").Version) ?Profile {
        if (version.raw < 0x05000107) return null;
        return if (version.raw < 0x05000300)
            .{ .layout = .observed12, .control_size = 16, .list_size = 8 }
        else
            .{ .layout = .observed16, .control_size = 20, .list_size = 16 };
    }
};
pub const Observed = struct { number: u32, prefix: u16, suffix: u16, number_shape: u32, instance_id: ?u32 };
pub const Properties = struct {
    raw: []const u8,
    observed: ?Observed,
    extra: []const u8,
    pub fn parse(bytes: []const u8, layout: Layout) !Properties {
        var r: Reader = .{ .bytes = bytes };
        const observed: ?Observed = switch (layout) {
            .spec8 => blk: {
                _ = try r.take(8);
                break :blk null;
            },
            .observed16, .observed12 => .{
                .number = try r.readInt(u32),
                .prefix = try r.readInt(u16),
                .suffix = try r.readInt(u16),
                .number_shape = try r.readInt(u32),
                .instance_id = if (layout == .observed16) try r.readInt(u32) else null,
            },
        };
        return .{ .raw = bytes[0..r.offset], .observed = observed, .extra = bytes[r.offset..] };
    }
};
