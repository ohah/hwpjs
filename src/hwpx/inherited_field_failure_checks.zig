//! Shared failure assertions for both the start and continuation rows.
const std = @import("std");
const editor = @import("editor_session.zig");

pub fn check(s: *const editor.Session, p: usize, begin: u32) !void {
    const sweep = @import("../testing/allocation_failures.zig");
    try sweep.check(queryFailure, .{ s, p });
    try sweep.check(mutationFailure, .{ s, p, begin });
}

fn queryFailure(allocator: std.mem.Allocator, source: *const editor.Session, p: usize) !void {
    var proxy = source.*;
    proxy.allocator = allocator;
    const labels = try proxy.fieldLabels(0, p);
    defer allocator.free(labels);
    try std.testing.expectEqual(@as(usize, 1), labels.len);
}
fn mutationFailure(allocator: std.mem.Allocator, source: *const editor.Session, p: usize, begin: u32) !void {
    var proxy = source.*;
    proxy.allocator = allocator;
    proxy.sections = try allocator.dupe(editor.Section, source.sections);
    defer allocator.free(proxy.sections);
    proxy.sections[0].structure_values = try source.sections[0].structure_values.?.clone(allocator);
    defer proxy.sections[0].structure_values.?.deinit(allocator);
    proxy.sections[0].field_dirty = .empty;
    defer proxy.sections[0].field_dirty.deinit(allocator);
    try proxy.sections[0].field_dirty.appendSlice(allocator, source.sections[0].field_dirty.items);
    const changed = proxy.spliceFieldLabel(0, p, begin, 0, 0, "OOM😀<&") catch |err| {
        for (source.sections[0].structure_values.?.paragraphs, proxy.sections[0].structure_values.?.paragraphs) |old, now| {
            try std.testing.expectEqual(old.template_element, now.template_element);
            try std.testing.expectEqual(old.source_ordinal, now.source_ordinal);
            try std.testing.expectEqual(old.sites.items.len, now.sites.items.len);
            for (old.sites.items, now.sites.items) |left, right| try std.testing.expectEqualStrings(left.text, right.text);
            try std.testing.expectEqualDeep(old.character_styles, now.character_styles);
        }
        try std.testing.expectEqualSlices(@import("text_sites_save.zig").FieldDirty, source.sections[0].field_dirty.items, proxy.sections[0].field_dirty.items);
        return err;
    };
    try std.testing.expect(changed);
}
