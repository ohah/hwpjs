//! Current model UTF16 coordinate, not a source byte offset or display placeholder.
const std = @import("std");
const Token = @import("../../model/document.zig").Token;
const Declaration = @import("column_sources_snapshot.zig").Declaration;

/// The tree yields sibling CTRL_HEADERs in source order. Bind one paragraph
/// at a time and require a distinct ordered token for every declaration.
pub fn bind(tokens: []const Token, rows: []Declaration) !void {
    var count: usize = 0;
    var previous: ?u32 = null;
    for (tokens) |token| {
        if (token.kind != .control or token.raw.len != 16) continue;
        if (std.mem.readInt(u16, token.raw[0..2], .little) != 2 or std.mem.readInt(u32, token.raw[2..6], .little) != @import("../body/column_def.zig").control_id) continue;
        if (count >= rows.len) return error.AmbiguousColumnAnchor;
        if (previous) |last| {
            if (token.start_unit < last or token.start_unit - last < 8 or
                rows[count - 1].source_node >= rows[count].source_node or
                rows[count - 1].paragraph_node != rows[count].paragraph_node)
                return error.AmbiguousColumnAnchor;
        }
        rows[count].current_unit = token.start_unit;
        previous = token.start_unit;
        count += 1;
    }
    if (count != rows.len) return error.MissingColumnAnchor;
}
