const Reader = @import("../../binary/reader.zig").Reader;
/// Observed six-byte drawing suffix. The original raw field name is kept for migration callers.
pub const Metadata = struct {
    instance_id: u32,
    reserved: u8,
    shadow_alpha: u8,
    /// In the six-byte drawing tail, the byte before shadow_alpha is
    /// stroke transparency. It is independent of the fill and picture.
    pub fn lineAlpha(self: Metadata) u8 {
        return self.reserved;
    }

    pub fn read(reader: *Reader) !Metadata {
        var r = reader.*;
        const value: Metadata = .{
            .instance_id = try r.readInt(u32),
            .reserved = try r.readInt(u8),
            .shadow_alpha = try r.readInt(u8),
        };
        reader.* = r;
        return value;
    }
};
