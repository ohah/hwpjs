//! Remove the exact bound note control and keep both stored numbering sites synchronized.
const std = @import("std");
const model = @import("../../model/document.zig");
const note = @import("../body/note_control.zig");
const Version = @import("../version.zig").Version;
const writer = @import("inline_create_section.zig");
const numbering = @import("note_create_numbering.zig");

pub const Numbered = struct {
    section: writer.Result,
    kind: note.Kind,
    next: numbering.Sequence,
};

pub fn write(a: std.mem.Allocator, raw: []const u8, version: Version, current: model.Section, index: usize, unit: u32, character_count: usize, limit: usize, preceding: []const []u8) !Numbered {
    if (note.Profile.of(version) == null) return error.UnsupportedNoteDeletionProfile;
    if (index >= current.paragraphs.len) return error.InvalidParagraph;
    const owner = try current.paragraphs[index].originalNode();
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);

    for (links.items) |link| {
        if (link.paragraph_node != owner or link.start_unit != unit or link.code != 17 or link.identity != .exact) continue;
        const kind = note.kind(link.id) orelse continue;
        const scope = try @import("note_continuation.zig").scopeAt(a, preceding, raw, version, kind);
        const end = tree.nodes[link.control_node].subtree_end;
        for (tree.nodes[link.control_node + 1 .. end]) |child| {
            switch (child.record.value) {
                .list_header, .header, .text, .char_runs, .line_segments => {},
                .control_header => |control| {
                    if (control.id != @import("../body/control_rules.zig").id("atno"))
                        return error.UnsupportedNoteDeletionBody;
                },
                else => return error.UnsupportedNoteDeletionBody,
            }
        }
        const copy = try a.dupe(u8, raw);
        defer a.free(copy);
        const result_numbers = try numbering.remove(a, copy, version, kind, @intCast(link.control_node), scope);
        var result = try writer.removeNote(a, copy, version, current, index, unit, character_count, limit);
        errdefer result.deinit(a);
        if (result.control_node != link.control_node) return error.SourceBindingMismatch;
        return .{ .section = result, .kind = kind, .next = result_numbers.next };
    }
    return error.MissingNoteAnchor;
}
