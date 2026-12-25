//! Insert an already admitted note into one materialized top-level paragraph.
const std = @import("std");
const model = @import("../../model/document.zig");
const Version = @import("../version.zig").Version;
const records = @import("note_create_records.zig");
const inline_section = @import("inline_create_section.zig");
const note = @import("../body/note_control.zig");

pub fn write(a: std.mem.Allocator, raw: []const u8, version: Version, current: model.Section, paragraph: usize, unit: u32, options: records.Options, character_count: usize, limit: usize) !inline_section.Result {
    var fragment = try records.create(a, version, options, options.host_level, limit);
    defer fragment.deinit();
    var result = try inline_section.write(a, raw, version, current, paragraph, unit, .{
        .anchor = fragment.anchor_bytes,
        .records = fragment.records,
        .record_count = fragment.recordCount(),
        .in_cell = options.host_level != 0,
    }, character_count, limit);
    errdefer result.deinit(a);

    var tree = try @import("source_tree.zig").parse(a, result.raw, version, .{});
    defer tree.deinit(a);
    var groups = try @import("../body/list_groups.zig").Groups.build(a, tree);
    defer groups.deinit(a);
    const node = tree.nodes[result.control_node].record.value.control_header;
    const profile = note.Profile.of(version) orelse return error.UnsupportedNoteCreationProfile;
    const properties = (try note.Properties.parse(node.properties, profile.layout)).observed orelse return error.InvalidCreatedNote;
    if (note.kind(node.id) != options.kind or properties.number != options.number or (properties.instance_id orelse options.instance_id) != options.instance_id)
        return error.InvalidCreatedNote;
    for (groups.items) |group| {
        if (group.parent_node != result.control_node) continue;
        if (group.paragraph_count != fragment.paragraph_count) return error.InvalidCreatedNote;
        return result;
    }
    return error.InvalidCreatedNote;
}

const numbering = @import("note_create_numbering.zig");

pub const Numbered = struct {
    section: inline_section.Result,
    number: u16,
    next: numbering.Sequence,
};

/// Number within a proven document-start or independent section scope.
pub fn writeNumbered(a: std.mem.Allocator, raw: []const u8, version: Version, current: model.Section, paragraph: usize, unit: u32, options: records.Options, character_count: usize, limit: usize, scope: numbering.Scope) !Numbered {
    var provisional = options;
    provisional.number = 1;
    provisional.decorations = try numbering.decorations(a, raw, version, options.kind);
    var result = try write(a, raw, version, current, paragraph, unit, provisional, character_count, limit);
    errdefer result.deinit(a);
    const result_numbers = try numbering.renumber(a, result.raw, version, options.kind, result.control_node, scope);
    return .{ .section = result, .number = result_numbers.assigned.?, .next = result_numbers.next };
}
