//! Resolve a generated HWP5 cell in a private rendering of this section.
//! Tables 75, 79 and 80. No ordinal or serialized object comes from the caller.
const std = @import("std");
const model = @import("../../model/document.zig");
const tables = @import("created_table_values.zig");
const records = @import("created_table_records.zig");
const Version = @import("../version.zig").Version;
pub const Request = struct {
    point: @import("created_cell_text.zig").Point,
    unit: u32,
    binding: @import("../../model/history_mutation_epoch.zig").Ticket,
    expected_text_utf16le: []const u8,
    box: @import("equation_create_request.zig").Box,
    image: []const u8,
};

pub const Inputs = struct {
    request: @import("image_create_request.zig").Request,
    document: model.Document,
    decoded: []const []u8,
    pending: []const tables.Values,
};

pub fn materialize(a: std.mem.Allocator, decoded: []const []u8, doc: *const model.Document, pending: []const tables.Values, version: Version, input: Request, resources: records.Resources, limits: records.Limits) !Inputs {
    const basis = @import("created_cell_insert_host.zig").materialize(a, decoded, doc, pending, version, input.point, input.unit, resources, limits) catch |err| switch (err) {
        error.UnsupportedCreatedCellInsertHost => return error.UnsupportedPictureInsertionHost,
        else => return err,
    };
    return .{
        .decoded = basis.decoded,
        .document = basis.document,
        .pending = basis.pending,
        .request = .{ .target = .{ .section = input.point.section, .anchor = basis.anchor, .binding = input.binding }, .expected_text_utf16le = input.expected_text_utf16le, .box = input.box, .image = input.image },
    };
}
