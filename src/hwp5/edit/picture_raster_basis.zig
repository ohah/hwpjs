//! The observed HWP5 zero-dimension raster basis used by the Canvas renderer.
const Version = @import("../version.zig").Version;

pub const zero_basis_version: u32 = 0x05010001;

pub fn usesRaster(version: Version, attributes: ?u32, width: u32, height: u32) bool {
    return version.raw == zero_basis_version and attributes == 0x20000000 and width == 0 and height == 0;
}
