//! Optional package metadata and previews, independent of body content.
//! All decoded bytes are owned by the caller's conversion arena.
const std = @import("std");
const Document = @import("../hwpx/package.zig").Document;
const Node = @import("../cfb/writer.zig").Node;
const summary = @import("../hwp5/edit/document_info.zig");
const xml = @import("../hwpx/document_info.zig");

pub fn append(a: std.mem.Allocator, doc: *const Document, nodes: *std.ArrayList(Node), version: ?@import("../hwpx/version_xml.zig").Version, sections: []const @import("../hwpx/xml_part_tree.zig").Tree) !void {
    const properties = xml.summary(a, doc) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => null,
    };
    if (properties) |data| {
        const info = try summary.create(a, data);
        if (info) |bytes| try nodes.append(a, .{ .name = summary.path[1..], .parent = 0, .content = bytes });
        try @import("local_times.zig").append(a, nodes, info orelse "", data.local_times);
    }
    if (try optional(doc, "Preview/PrvText.txt", 1 << 20)) |bytes| {
        if (try @import("preview_text.zig").text(a, bytes, version, sections)) |text|
            try nodes.append(a, .{ .name = "PrvText", .parent = 0, .content = text });
    }
    if (try optional(doc, "Preview/PrvImage.png", 8 << 20)) |bytes| {
        const image = @import("preview_image.zig").image(a, bytes, version) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => return,
        };
        if (image) |data| try nodes.append(a, .{ .name = "PrvImage", .parent = 0, .content = data });
    }
}

fn optional(doc: *const Document, name: []const u8, limit: usize) !?[]const u8 {
    const item = doc.archive.find(name) orelse return null;
    const bytes = doc.archive.decode(item, limit) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return null,
    };
    return if (bytes.len == 0) null else bytes;
}
