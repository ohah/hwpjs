//! Local-axis resize of a direct picture inside a physical table cell.
//! Neighboring cell edits prove every retained picture against the current
//! source section. Publish the size there instead of leaving a save-time intent.
const std = @import("std");
const model = @import("../../model/document.zig");
const Version = @import("../version.zig").Version;
const rules = @import("../body/control_rules.zig");
const Edit = @import("picture_current_size_values.zig").Edit;

/// Null keeps the existing owner: body, caption, textbox and grouped pictures.
pub fn write(a: std.mem.Allocator, raw: []const u8, version: Version, section: model.Section, edit: Edit, limit: usize) !?union(enum) { unchanged, bytes: []u8 } {
    if (edit.picture_node >= section.source_record_count) return error.InvalidPictureOwner;
    if (!try direct(a, raw, version, edit.picture_node)) return null;
    const current = try @import("picture_anchored_resize.zig").effective(a, raw, version, section, edit.picture_node);
    defer a.free(current);
    const bytes = try @import("picture_resize_section.zig").write(a, current, version, edit.picture_node, .{ edit.width, edit.height }, limit);
    if (std.mem.eql(u8, bytes, current)) {
        a.free(bytes);
        return .unchanged;
    }
    return .{ .bytes = bytes };
}

fn direct(a: std.mem.Allocator, raw: []const u8, version: Version, node: usize) !bool {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const control = try @import("picture_size_protection.zig").rootOwner(tree, node);
    const component = tree.nodes[node].parent orelse return false;
    if (tree.nodes[component].parent != control) return false;
    const paragraph = tree.nodes[control].parent orelse return false;
    const table = tree.nodes[paragraph].parent orelse return false;
    const owner = tree.nodes[table].record.value;
    return owner == .control_header and owner.control_header.id == rules.table_id;
}
