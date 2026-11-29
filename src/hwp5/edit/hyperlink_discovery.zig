//! Resolve one web field on the same UTF-16 axis as retained Canvas text.
const std = @import("std");
const model = @import("../../model/document.zig");
const Version = @import("../version.zig").Version;
const web = @import("hyperlink_web.zig");

pub const Match = struct { control_node: u32, address: []u8 };

pub fn read(a: std.mem.Allocator, raw: []const u8, version: Version, section: model.Section, paragraph: usize, start: u32, end: u32) !?Match {
    const p = section.paragraphs[paragraph];
    if (start > end) return error.InvalidDisplayPosition;
    if (!p.text_present) {
        if (p.tokens.len != 0 or p.declared_units > 1) return error.SourceBindingMismatch;
        if (end != 0) return error.InvalidDisplayPosition;
        return null;
    }
    // Search projection and Canvas retained text count the same controls on
    // this admitted subset. Canvas falls back on other control shapes.
    for (p.tokens) |token| {
        if (token.encoding != .utf16le) return error.SourceBindingMismatch;
        if (token.kind != .control) continue;
        if (token.raw.len < 2) return error.SourceBindingMismatch;
        switch (std.mem.readInt(u16, token.raw[0..2], .little)) {
            2, 3, 4, 8, 9, 11, 16, 17, 18, 21, 22, 23 => if (token.raw.len != 16) return error.UnsupportedHyperlinkDisplay,
            10, 13, 24, 30, 31 => if (token.raw.len != 2) return error.UnsupportedHyperlinkDisplay,
            else => return error.UnsupportedHyperlinkDisplay,
        }
    }
    const bytes = try @import("plain_text_content.zig").textBytes(a, p);
    defer a.free(bytes);
    if (bytes.len / 2 != p.declared_units) return error.SourceBindingMismatch;
    var projection = try @import("document_text_projection.zig").read(a, bytes);
    defer projection.deinit(a);
    var cursor: @import("../../text/utf8_utf16_splice.zig").Cursor = .{ .text = projection.text };
    _ = try cursor.seek(start);
    _ = try cursor.seek(end);
    const left = sourcePosition(projection, start);
    const right = sourcePosition(projection, end);

    const bindings = try @import("field_bindings.zig").collectReadable(a, raw, version, section);
    defer a.free(bindings);
    var selected: ?@import("field_bindings.zig").Binding = null;
    for (bindings) |binding| {
        const span = binding.span;
        if (span.field_id != web.id or paragraph < span.begin.paragraph or paragraph > span.end.paragraph) continue;
        const from = if (span.begin.paragraph == paragraph) span.begin.unit else 0;
        const to = if (span.end.paragraph == paragraph) span.end.unit else projection.source_units;
        if (from >= to) continue;
        const overlaps = if (left == right) left >= from and left <= to else left < to and right > from;
        if (!overlaps) continue;
        if (selected != null or left < from or right > to or span.begin.paragraph != span.end.paragraph)
            return error.AmbiguousHyperlinkSelection;
        selected = binding;
    }
    const binding = selected orelse return null;
    const address = web.address(a, binding.properties.command) catch |err| switch (err) {
        error.UnsupportedHyperlinkCommand, error.InvalidHyperlinkAddress => return null,
        else => return err,
    };
    return .{ .control_node = binding.source_node, .address = address };
}

fn sourcePosition(projection: @import("document_text_projection.zig").Projection, unit: u32) u32 {
    for (projection.spans) |span| {
        if (unit == span.end) return span.source_end;
        if (unit >= span.start and unit < span.end) return span.source_start + unit - span.start;
    }
    return projection.source_units;
}
