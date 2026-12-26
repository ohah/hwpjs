//! The picture that a bullet definition of the header shows in place of a letter.
const std = @import("std");
const editor = @import("editor_session.zig");
const fields = @import("table_xml_fields.zig");
const links = @import("binary_reference_links.zig");
const core = "http://www.hancom.co.kr/hwpml/2011/core";

/// The reader of table backgrounds gives these pictures too. No element has a number this high.
pub const first_node: usize = 0xf0000000;

pub fn read(a: std.mem.Allocator, session: *const editor.Session, id: usize, max_bytes: usize) ![]u8 {
    var document = try @import("package.zig").inspectDocument(a, session.source, .{});
    defer document.deinit(a);
    var header = try document.readHeaderTree(a, .{});
    defer header.deinit(a);
    var found: ?usize = null;
    for (header.elements, 0..) |_, index| {
        if (!@import("paragraph_heading_display.zig").isBulletDeclaration(&header, index)) continue;
        const own = (fields.optionalUnsigned(a, &header, index, "id", 64) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => continue,
        }) orelse continue;
        if (own != id) continue;
        if (found != null) return error.DuplicateBulletId;
        found = index;
    }
    const image = (try @import("paragraph_display_children.zig").child(a, &header, found orelse return error.MissingBulletPicture, core, "img")) orelse return error.MissingBulletPicture;
    const reference = (try header.attributeValue(a, image, "", "binaryItemIDRef")) orelse return error.MissingBulletPicture;
    const name = try reference.toUtf8(a, 4096);
    defer a.free(name);
    var index = try links.Index.init(a, document.manifest);
    defer index.deinit(a);
    const target = links.resolve(&index, document.manifest, name);
    if (target.state != .embedded) return error.MissingBulletPicture;
    return @import("embedded_image_source_bytes.zig").read(document.archive, document.manifest, target.item_index.?, max_bytes);
}
