//! New note fragment from explicitly validated fields; no template bytes.
//! Observed official public-UI 2011 structure, not a normative XSD claim.
const std = @import("std");
pub const profile = @import("note_create_profile.zig");
const ParagraphLines = @import("note_create_body_lines.zig").ParagraphLines;
pub fn create(a: std.mem.Allocator, input: profile.Input, resources: *const @import("header_resources.zig").Report, limits: profile.Limits) ![]u8 {
    try profile.validate(input, resources, limits);
    var encoded: [4][]u8 = undefined;
    var ready: usize = 0;
    defer for (encoded[0..ready]) |value| a.free(value);
    const raw = [_][]const u8{ input.format.number_type, input.format.user_char, input.format.prefix_char, input.format.suffix_char };
    for (raw, &encoded) |value, *output| {
        output.* = try @import("../xml/attribute_writer.zig").encode(a, value, limits.max_xml_bytes);
        ready += 1;
    }
    const tag = if (input.kind == .foot) "footNote" else "endNote";
    const number_type = if (input.kind == .foot) "FOOTNOTE" else "ENDNOTE";
    var output: std.ArrayList(u8) = .empty;
    defer output.deinit(a);
    try append(a, &output, limits.max_xml_bytes, "<hp:ctrl xmlns:hp=\"{s}\"><hp:{s} id=\"\"><hp:subList id=\"\" textDirection=\"HORIZONTAL\" lineWrap=\"BREAK\" vertAlign=\"TOP\" linkListIDRef=\"0\" linkListNextIDRef=\"0\" textWidth=\"0\" textHeight=\"0\" hasTextRef=\"0\" hasNumRef=\"0\">", .{ @import("document_xml.zig").paragraph_uri, tag });
    var lines = ParagraphLines.init(input.body, input.following_paragraph_ids.len != 0);
    var ordinal: usize = 0;
    while (lines.next()) |line| : (ordinal += 1) {
        const id = if (ordinal == 0) input.paragraph_id else if (ordinal - 1 < input.following_paragraph_ids.len) input.following_paragraph_ids[ordinal - 1] else return error.InvalidNoteCreateParagraphCount;
        const body = try @import("text_content_xml.zig").encode(a, "hp:", line, limits.max_xml_bytes - output.items.len);
        defer a.free(body);
        try append(a, &output, limits.max_xml_bytes, "<hp:p id=\"{d}\" paraPrIDRef=\"{d}\" styleIDRef=\"{d}\" pageBreak=\"0\" columnBreak=\"0\" merged=\"0\"><hp:run charPrIDRef=\"{d}\">", .{ id, input.resources.paragraph, input.resources.style, input.resources.character });
        if (ordinal == 0) try append(a, &output, limits.max_xml_bytes, "<hp:ctrl><hp:autoNum num=\"{d}\" numType=\"{s}\"><hp:autoNumFormat type=\"{s}\" userChar=\"{s}\" prefixChar=\"{s}\" suffixChar=\"{s}\" supscript=\"{d}\"/></hp:autoNum></hp:ctrl>", .{ input.number, number_type, encoded[0], encoded[1], encoded[2], encoded[3], @intFromBool(input.format.superscript) });
        try append(a, &output, limits.max_xml_bytes, "<hp:t>{s}</hp:t></hp:run></hp:p>", .{body});
    }
    if (ordinal - 1 != input.following_paragraph_ids.len) return error.InvalidNoteCreateParagraphCount;
    try append(a, &output, limits.max_xml_bytes, "</hp:subList></hp:{s}></hp:ctrl>", .{tag});
    return output.toOwnedSlice(a);
}

fn append(a: std.mem.Allocator, out: *std.ArrayList(u8), limit: usize, comptime format: []const u8, args: anytype) !void {
    if (std.fmt.count(format, args) > limit - out.items.len) return error.LimitExceeded;
    try out.print(a, format, args);
}
