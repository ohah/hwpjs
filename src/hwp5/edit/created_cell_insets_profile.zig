//! The published HWP5 5.0.3.0 and 5.1.0.1 generated-table inset profile.
const std = @import("std");
const Version = @import("../version.zig").Version;
const records = @import("created_table_records.zig");

pub fn supportsVersion(version: Version) bool {
    return switch (version.raw) {
        0x05000300, 0x05010001 => true,
        else => false,
    };
}

pub fn supportsCell(version: Version, cell: @import("created_table_cell_records.zig").Options) bool {
    return supportsVersion(version) and cell.layout == .observed8 and
        cell.unknown == 0 and cell.attributes == 0 and std.mem.allEqual(i16, &cell.margins, 0);
}

pub fn supports(version: Version, options: records.Options) bool {
    return supportsCell(version, options.cell) and std.mem.allEqual(i16, &options.table.margins, 0);
}
