//! Optional package metadata and previews, independent of body content.
//! All decoded bytes are owned by the caller's conversion arena.
const std = @import("std");
const Document = @import("../hwpx/package.zig").Document;
const Node = @import("../cfb/writer.zig").Node;
const summary = @import("../hwp5/edit/document_info.zig");
const xml = @import("../hwpx/document_info.zig");

pub fn append(a: std.mem.Allocator, doc: *const Document, nodes: *std.ArrayList(Node)) !void {
    const properties = xml.summary(a, doc) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => null,
    };
    if (properties) |data| {
        if (try summary.create(a, data)) |bytes|
            try nodes.append(a, .{ .name = summary.path[1..], .parent = 0, .content = bytes });
    }
    if (try optional(doc, "Preview/PrvText.txt", 1 << 20)) |bytes| {
        if (std.unicode.utf8ValidateSlice(bytes)) {
            const units = try std.unicode.utf8ToUtf16LeAlloc(a, bytes);
            try nodes.append(a, .{ .name = "PrvText", .parent = 0, .content = std.mem.sliceAsBytes(units) });
        }
    }
    if (try optional(doc, "Preview/PrvImage.png", 8 << 20)) |bytes| {
        // PrvImage is uncompressed at the CFB level. Never trust an extension
        // alone, and never read a linked or unrelated image as a preview.
        _ = @import("../image/png/pixels.zig").inspect(a, bytes, .{
            .structure = .{ .max_pixels = 4 * 1024 * 1024 },
            .max_decoded_bytes = 32 << 20,
            .max_text_bytes = 1 << 20,
        }) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => return,
        };
        try nodes.append(a, .{ .name = "PrvImage", .parent = 0, .content = bytes });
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
