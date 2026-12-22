//! Only new SOURCE-grid cell paragraphs use the implicit one-unit terminator.
const std = @import("std");
const Tree = @import("../body/tree.zig").Tree;
const Header = @import("../body/reader.zig").Header;

/// The header of the only paragraph in a new cell. It follows the first paragraph
/// of the template and takes only the opaque high bit of the character count from
/// the last one. This is a template policy, not a new interpretation of that bit.
/// The template may hold objects or start a column layout. The new cell is empty.
pub fn header(a: std.mem.Allocator, tree: Tree, first: usize, last: usize, id: u32) ![]u8 {
    const bytes = try a.dupe(u8, tree.nodes[first].record.framing.payload);
    std.mem.writeInt(u32, bytes[Header.character_count_offset..][0..4], tree.nodes[last].record.value.header.chars_raw, .little);
    Header.writeTextCounts(bytes, 1, 1, 0);
    bytes[Header.break_flags_offset] = 0;
    std.mem.writeInt(u32, bytes[Header.control_mask_offset..][0..4], 0, .little);
    std.mem.writeInt(u32, bytes[Header.instance_id_offset..][0..4], id, .little);
    return bytes;
}

pub fn append(a: std.mem.Allocator, out: *std.ArrayList(u8), level: u10, text: []const u8, limit: usize) !void {
    try @import("plain_text_content.zig").validatePlain(text);
    if (std.mem.eql(u8, text, &.{ 13, 0 })) return;
    try @import("../record_writer.zig").append(a, out, 67, level, text, limit);
}
