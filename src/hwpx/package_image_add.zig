//! Adds a PNG or JPEG file to a package: a name of its own, an item of the manifest and an entry.
//! `own` is an arena of the caller that the document was opened with. It holds everything except the
//! new package.
const std = @import("std");
const package = @import("package.zig");
const store = @import("../zip/store_writer.zig");
const document_xml = @import("document_xml.zig");
const picture_input = @import("../image/picture_input.zig");
const opf_uri = "http://www.idpf.org/2007/opf/";
const xml_limit = 16 * 1024 * 1024;
const total_limit = 96 * 1024 * 1024;

pub const Part = struct { name: []const u8, bytes: []const u8 };
pub const Added = struct { id: []const u8, file: Part, manifest: Part };

const ManifestEnd = struct {
    source: []const u8,
    at: ?usize = null,
    fn tag(raw: *anyopaque, value: @import("../xml/root.zig").tags.Tag, scope: *const @import("../xml/root.zig").namespaces.State, depth: usize) anyerror!void {
        const self: *@This() = @ptrCast(@alignCast(raw));
        if (depth != 2 or value.kind != .end or !try @import("xml_attributes.zig").element(value, scope, opf_uri, "manifest")) return;
        if (self.at != null) return error.AmbiguousContentManifest;
        self.at = @intFromPtr(value.raw.ptr) - @intFromPtr(self.source.ptr);
    }
};

pub fn prepare(own: std.mem.Allocator, document: *const package.Document, image: []const u8) !Added {
    const media = try picture_input.inspectImage(image, picture_input.max_image_bytes);
    var names: std.StringHashMapUnmanaged(void) = .empty;
    for (document.archive.entries) |entry| try names.put(own, entry.name, {});
    for (document.manifest.items) |item| try names.put(own, item.id, {});
    var counter: usize = 0;
    const id, const path = while (true) : (counter += 1) {
        const id = try std.fmt.allocPrint(own, "hwpjs-background-{d}", .{counter});
        const path = try std.fmt.allocPrint(own, "BinData/{s}.{s}", .{ id, media.extension });
        if (!names.contains(id) and !names.contains(path)) break .{ id, path };
    };
    const entry = document.archive.find(document.container.path) orelse return error.MissingContentManifest;
    const opf = try document.archive.decode(entry, xml_limit);
    var end: ManifestEnd = .{ .source = opf };
    _ = try document_xml.visitBytes(own, opf, xml_limit, .{}, .{ .context = &end, .on_tag = ManifestEnd.tag });
    const at = end.at orelse return error.MissingContentManifest;
    const item = try std.fmt.allocPrint(own, "<item xmlns=\"{s}\" id=\"{s}\" href=\"{s}\" media-type=\"{s}\" isEmbeded=\"1\"/>", .{ opf_uri, id, path, media.mime });
    return .{
        .id = id,
        .file = .{ .name = path, .bytes = image },
        .manifest = .{ .name = document.container.path, .bytes = try @import("xml_source_writer.zig").write(own, opf, &.{.{ .start = at, .end = at, .text = "", .serialized_xml = item }}, xml_limit) },
    };
}

/// The package with these parts in place of the old ones, and the new file behind them.
pub fn write(a: std.mem.Allocator, own: std.mem.Allocator, document: *const package.Document, parts: []const Part, added: Added, limit: usize) ![]u8 {
    var sources: std.ArrayList(store.Source) = .empty;
    var total = added.file.bytes.len;
    for (document.archive.entries) |entry| {
        const bytes = for (parts) |part| {
            if (std.mem.eql(u8, part.name, entry.name)) break part.bytes;
        } else if (std.mem.eql(u8, added.manifest.name, entry.name)) added.manifest.bytes else try document.archive.decode(entry, total_limit -| total);
        if (bytes.len > total_limit -| total) return error.LimitExceeded;
        total += bytes.len;
        try sources.append(own, .{ .name = entry.name, .bytes = bytes });
    }
    try sources.append(own, .{ .name = added.file.name, .bytes = added.file.bytes });
    return store.write(a, sources.items, .{ .max_output_bytes = @min(limit, picture_input.max_document_bytes) });
}
